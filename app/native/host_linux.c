// What the app needs from Linux beyond Blood's own window. See host_mac.m for what each function returns.
#include <malloc.h>
#include <stdint.h>
#include <stddef.h>
#include <unistd.h>

// Fixed limits stop the heap from keeping ever larger pieces once a picture was opened.
void bloodstone_heap_keep_small(void) {
    mallopt(M_MMAP_THRESHOLD, 131072);
    mallopt(M_TRIM_THRESHOLD, 131072);
}
void bloodstone_heap_give_back(void) { malloc_trim(0); }

int64_t bloodstone_program_path(uint8_t *into, size_t cap) {
    ssize_t n = readlink("/proc/self/exe", (char *)into, cap);
    return n < 0 || (size_t)n >= cap ? -1 : n;
}
// Linux starts with a folder on the command line, and pastes pictures through wl-paste.
int64_t bloodstone_choose_folder(uint8_t *into, size_t cap) { (void)into; (void)cap; return -1; }
int64_t bloodstone_copied_png(uint8_t *into, size_t cap) { (void)into; (void)cap; return 0; }
