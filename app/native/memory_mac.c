// macOS: there is no mallopt; malloc already returns large blocks. Ask every zone to give back what it can.
#include <malloc/malloc.h>
void bloodstone_heap_keep_small(void) {}
void bloodstone_heap_give_back(void) { malloc_zone_pressure_relief(NULL, 0); }
