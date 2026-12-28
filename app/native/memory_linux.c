// glibc: fixed limits stop the heap from keeping ever larger pieces once a picture was opened.
#include <malloc.h>
void bloodstone_heap_keep_small(void) {
    mallopt(M_MMAP_THRESHOLD, 131072);
    mallopt(M_TRIM_THRESHOLD, 131072);
}
void bloodstone_heap_give_back(void) { malloc_trim(0); }
