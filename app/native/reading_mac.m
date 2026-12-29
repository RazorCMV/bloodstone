// Reads the text in pictures and PDFs with Apple's own Vision and PDFKit. It runs in a second process of this program
// (`--read-pictures`), so that the memory they need is given back, and a damaged file can stop only that process.
// Both frameworks are loaded when the first file comes, never by the app itself.
//
// In: one byte for the kind ('I' a picture, 'P' a PDF, small letters: at once), 8 bytes with the length, and the file.
// Out: one byte ('t' text, 'n' it cannot be read), 4 bytes with the length, and the text. Numbers start with the low byte.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <PDFKit/PDFKit.h>
#import <Vision/Vision.h>
#include <dlfcn.h>
#include <sandbox.h>
#include <sys/resource.h>
#include <unistd.h>

enum { MOST_BYTES = 64 * 1024 * 1024, MOST_PIXELS = 50 * 1000 * 1000, LONGEST = 4096, PICTURE_TEXT = 20000, PDF_TEXT = 300000, PDF_PAGES = 500 };

static bool take(void *into, size_t n) {
    uint8_t *at = into;
    while (n > 0) {
        ssize_t got = read(0, at, n);
        if (got <= 0) return false;
        at += got;
        n -= (size_t)got;
    }
    return true;
}

static bool give(uint8_t what, NSData *text) {
    uint32_t n = (uint32_t)text.length;
    uint8_t head[5] = { what, n & 255, n >> 8 & 255, n >> 16 & 255, n >> 24 };
    NSMutableData *all = [NSMutableData dataWithBytes:head length:5];
    if (text != nil) [all appendData:text];
    const uint8_t *at = all.bytes;
    for (size_t left = all.length; left > 0;) {
        ssize_t put = write(1, at, left);
        if (put <= 0) return false;
        at += put;
        left -= (size_t)put;
    }
    return true;
}

// The beginning of `text`, never cut in the middle of a letter.
static NSString *first_part(NSString *text, NSUInteger most) {
    if (text.length <= most) return text;
    return [text substringToIndex:[text rangeOfComposedCharacterSequenceAtIndex:most].location];
}

static NSString *picture_text(NSData *file) {
    CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)file, (__bridge CFDictionaryRef)@{ (id)kCGImageSourceShouldCache: @NO });
    if (source == NULL) return nil;
    NSString *out = nil;
    NSDictionary *facts = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, NULL));
    double w = [facts[(id)kCGImagePropertyPixelWidth] doubleValue], h = [facts[(id)kCGImagePropertyPixelHeight] doubleValue];
    if (w >= 1 && h >= 1 && w * h <= MOST_PIXELS) {
        // Made smaller when it is very large, and turned the way the camera was held.
        CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)@{ (id)kCGImageSourceCreateThumbnailFromImageAlways: @YES, (id)kCGImageSourceCreateThumbnailWithTransform: @YES, (id)kCGImageSourceThumbnailMaxPixelSize: @(MIN(MAX(w, h), LONGEST)) });
        if (image != NULL) {
            VNRecognizeTextRequest *ask = [NSClassFromString(@"VNRecognizeTextRequest") new];
            ask.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
            ask.usesLanguageCorrection = YES;
            ask.automaticallyDetectsLanguage = YES;
            VNImageRequestHandler *hand = [[NSClassFromString(@"VNImageRequestHandler") alloc] initWithCGImage:image options:@{}];
            // Vision refuses pictures of a few points; there is no text in those.
            if (w < 3 || h < 3) out = @"";
            else if (ask != nil && hand != nil && [hand performRequests:@[ask] error:NULL]) {
                NSMutableString *all = [NSMutableString string];
                for (VNRecognizedTextObservation *line in ask.results) {
                    NSString *words = [line topCandidates:1].firstObject.string;
                    if (words.length == 0) continue;
                    if (all.length > 0) [all appendString:@"\n"];
                    [all appendString:words];
                    if (all.length > PICTURE_TEXT) break;
                }
                out = first_part(all, PICTURE_TEXT);
            }
            CGImageRelease(image);
        }
    }
    CFRelease(source);
    return out;
}

// A line with a form feed stands between two pages.
static NSString *pdf_text(NSData *file) {
    PDFDocument *doc = [[NSClassFromString(@"PDFDocument") alloc] initWithData:file];
    if (doc == nil || doc.isLocked) return nil;
    NSMutableString *all = [NSMutableString string];
    NSUInteger pages = MIN(doc.pageCount, (NSUInteger)PDF_PAGES);
    for (NSUInteger i = 0; i < pages && all.length < PDF_TEXT; i++) @autoreleasepool {
        if (i > 0) [all appendString:@"\n\f\n"];
        NSString *words = [doc pageAtIndex:i].string;
        if (words != nil) [all appendString:[words stringByReplacingOccurrencesOfString:@"\f" withString:@" "]];
    }
    return first_part(all, PDF_TEXT);
}

// Files of strangers are read here. So this process first gives up the network, writing files and starting programs.
static bool shut_in(void) {
    char *why = NULL;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    int bad = sandbox_init("(version 1)(allow default)(deny network*)(deny file-write*)(deny process-exec*)(deny process-fork)", 0, &why);
    if (why != NULL) sandbox_free_error(why);
#pragma clang diagnostic pop
    return bad == 0;
}

int64_t bloodstone_read_pictures(void) {
    if (!shut_in()) return 3;
    bool quiet = false;
    for (;;) @autoreleasepool {
        uint8_t head[9];
        if (!take(head, sizeof head)) return 0;
        uint64_t n = 0;
        for (int i = 8; i > 0; i--) n = n << 8 | head[i];
        bool now = head[0] == 'i' || head[0] == 'p', pdf = head[0] == 'P' || head[0] == 'p';
        if ((!now && !pdf && head[0] != 'I') || n > MOST_BYTES) return 2;
        NSMutableData *file = [NSMutableData dataWithLength:(NSUInteger)n];
        if (file == nil || !take(file.mutableBytes, (size_t)n)) return 2;
        // Work that nobody waits for leaves the fast processors and the disk to others.
        if (now == quiet) setpriority(PRIO_DARWIN_PROCESS, 0, now ? 0 : PRIO_DARWIN_BG);
        quiet = !now;
        NSString *text = nil;
        @try {
            if (dlopen(pdf ? "/System/Library/Frameworks/PDFKit.framework/PDFKit" : "/System/Library/Frameworks/Vision.framework/Vision", RTLD_LAZY) == NULL) return 3;
            text = pdf ? pdf_text(file) : picture_text(file);
        } @catch (NSException *e) { (void)e; }
        NSData *out = [text dataUsingEncoding:NSUTF8StringEncoding allowLossyConversion:YES];
        if (!give(out == nil ? 'n' : 't', out)) return 0;
    }
}
