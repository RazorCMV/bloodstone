// Puts notes into this Mac's own search index and hears which one was clicked there. CoreSpotlight is loaded only when
// the user turned this on. It works for an app with a signature of its own making, but only inside a bundle with an identifier.
#import <AppKit/AppKit.h>
#import <CoreSpotlight/CoreSpotlight.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <dlfcn.h>
#include <fcntl.h>
#import <objc/runtime.h>
#include <string.h>
#include <sys/file.h>
#include <unistd.h>

enum { WAIT_SECONDS = 20 };

static CSSearchableIndex *index_of_this_mac(void) {
    if (NSBundle.mainBundle.bundleIdentifier == nil) return nil;
    if (dlopen("/System/Library/Frameworks/CoreSpotlight.framework/CoreSpotlight", RTLD_LAZY) == NULL) return nil;
    Class kind = NSClassFromString(@"CSSearchableIndex");
    return [kind isIndexingAvailable] ? [kind defaultSearchableIndex] : nil;
}

// 0 when the index took it, or -1.
static int64_t wait_for(void (^work)(void (^)(NSError *))) {
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    __block bool ok = false;
    work(^(NSError *why) {
        ok = why == nil;
        dispatch_semaphore_signal(done);
    });
    return dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, WAIT_SECONDS * NSEC_PER_SEC)) == 0 && ok ? 0 : -1;
}

static NSString *text_from(const uint8_t *at, size_t n) {
    return [[NSString alloc] initWithBytes:at length:n encoding:NSUTF8StringEncoding];
}

// `items` holds for each note its identifier, title and text, each as 4 bytes with the length, the low one first, and the
// letters. Call these on a thread of their own: they wait for the index.
int64_t bloodstone_spotlight_put(const uint8_t *vault, size_t vault_n, const uint8_t *items, size_t n) {
    @autoreleasepool {
        CSSearchableIndex *index = index_of_this_mac();
        NSString *domain = text_from(vault, vault_n);
        if (index == nil || domain.length == 0) return -1;
        NSMutableArray *all = [NSMutableArray array];
        for (size_t at = 0; at < n;) {
            NSString *parts[3];
            for (int i = 0; i < 3; i++) {
                if (n - at < 4) return -1;
                size_t len = items[at] | items[at + 1] << 8 | items[at + 2] << 16 | (size_t)items[at + 3] << 24;
                at += 4;
                if (len > n - at || (parts[i] = text_from(items + at, len)) == nil) return -1;
                at += len;
            }
            CSSearchableItemAttributeSet *facts = [[NSClassFromString(@"CSSearchableItemAttributeSet") alloc] initWithContentType:UTTypePlainText];
            facts.title = parts[1];
            facts.displayName = parts[1];
            facts.textContent = parts[2];
            facts.contentDescription = parts[2].length > 200 ? [parts[2] substringToIndex:[parts[2] rangeOfComposedCharacterSequenceAtIndex:200].location] : parts[2];
            CSSearchableItem *item = [[NSClassFromString(@"CSSearchableItem") alloc] initWithUniqueIdentifier:parts[0] domainIdentifier:domain attributeSet:facts];
            // Without this the index forgets it after a month.
            item.expirationDate = NSDate.distantFuture;
            [all addObject:item];
        }
        return wait_for(^(void (^done)(NSError *)) { [index indexSearchableItems:all completionHandler:done]; });
    }
}

// `ids` are identifiers with a zero after each.
int64_t bloodstone_spotlight_drop(const uint8_t *ids, size_t n) {
    @autoreleasepool {
        CSSearchableIndex *index = index_of_this_mac();
        NSString *text = text_from(ids, n);
        if (index == nil || text == nil) return -1;
        NSMutableArray *all = [[text componentsSeparatedByString:@"\0"] mutableCopy];
        [all removeObject:@""];
        return wait_for(^(void (^done)(NSError *)) { [index deleteSearchableItemsWithIdentifiers:all completionHandler:done]; });
    }
}

int64_t bloodstone_spotlight_clear(const uint8_t *vault, size_t n) {
    @autoreleasepool {
        CSSearchableIndex *index = index_of_this_mac();
        NSString *domain = text_from(vault, n);
        if (index == nil || domain.length == 0) return -1;
        return wait_for(^(void (^done)(NSError *)) { [index deleteSearchableItemsWithDomainIdentifiers:@[domain] completionHandler:done]; });
    }
}

// Only one running copy of the app at a time changes the index and the record of it. The lock is on the folder with the
// records, and the system takes it away when the program ends. Returns what to unlock, or -1 while another copy has it.
int64_t bloodstone_spotlight_lock(const uint8_t *folder, size_t n) {
    char path[4096];
    if (n == 0 || n >= sizeof path) return -1;
    memcpy(path, folder, n);
    path[n] = 0;
    int f = open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (f < 0) return -1;
    if (flock(f, LOCK_EX | LOCK_NB) == 0) return f;
    close(f);
    return -1;
}

int64_t bloodstone_spotlight_unlock(int64_t f) { return close((int)f); }

// The note that was clicked last and not opened yet. Main thread only.
static NSData *clicked;

static BOOL go_on(id self, SEL name, NSApplication *app, NSUserActivity *what, id restore) {
    (void)self; (void)name; (void)app; (void)restore;
    if (![what.activityType isEqualToString:@"com.apple.corespotlightitem"]) return NO;
    NSString *id_ = what.userInfo[@"kCSSearchableItemActivityIdentifier"];
    if (![id_ isKindOfClass:NSString.class]) return NO;
    clicked = [id_ dataUsingEncoding:NSUTF8StringEncoding];
    return YES;
}

// The Mac tells the app's delegate about a click, and Blood's delegate does not listen. Call it before the first window.
void bloodstone_spotlight_listen(void) {
    Class host = NSClassFromString(@"UiAppDelegate");
    if (host != nil) class_addMethod(host, @selector(application:continueUserActivity:restorationHandler:), (IMP)go_on, "B@:@@@?");
}

int64_t bloodstone_spotlight_clicked(uint8_t *into, size_t cap) {
    NSData *it = clicked;
    clicked = nil;
    if (it.length == 0 || it.length > cap) return 0;
    memcpy(into, it.bytes, it.length);
    return (int64_t)it.length;
}
