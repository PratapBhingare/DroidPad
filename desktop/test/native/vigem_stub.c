/* Test double for ViGEmClient.dll: same exported names and signatures, records the last report. */
#include <stdint.h>
#include <stdlib.h>
#pragma pack(push, 1)
typedef struct { uint16_t wButtons; uint8_t bLeftTrigger; uint8_t bRightTrigger; int16_t sThumbLX, sThumbLY, sThumbRX, sThumbRY; } XUSB_REPORT;
#pragma pack(pop)
#define OK 0x20000000u
static XUSB_REPORT last; static int updates = 0, plugged = 0, connected = 0; static int dc, dt;
void *vigem_alloc(void) { return &dc; }
void vigem_free(void *c) { (void)c; }
uint32_t vigem_connect(void *c) { (void)c; if (getenv("STUB_NO_BUS")) return 0xE0000001u; connected = 1; return OK; }
void vigem_disconnect(void *c) { (void)c; connected = 0; }
void *vigem_target_x360_alloc(void) { return &dt; }
void vigem_target_free(void *t) { (void)t; }
uint32_t vigem_target_add(void *c, void *t) { (void)c; (void)t; plugged = 1; return OK; }
uint32_t vigem_target_remove(void *c, void *t) { (void)c; (void)t; plugged = 0; return OK; }
uint32_t vigem_target_x360_update(void *c, void *t, XUSB_REPORT r) { (void)c; (void)t; if (!plugged) return 0xE0000007u; last = r; updates++; return OK; }
void stub_last(XUSB_REPORT *out) { *out = last; }
int stub_updates(void) { return updates; }
int stub_plugged(void) { return plugged; }
int stub_connected(void) { return connected; }
