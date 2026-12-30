#ifndef XIANGQI_NETWORK_H
#define XIANGQI_NETWORK_H

#include <SDL.h>
#include <stdio.h>
#include <string.h>

// Stable libcurl ABI values. muOS supplies the library at runtime.
enum {
    NET_URL = 10002, NET_WRITEFUNCTION = 20011, NET_POSTFIELDS = 10015,
    NET_HTTPHEADER = 10023, NET_NOPROGRESS = 43, NET_VERIFYPEER = 64,
    NET_VERIFYHOST = 81, NET_NOSIGNAL = 99, NET_TIMEOUT_MS = 155,
    NET_CONNECTTIMEOUT_MS = 156, NET_XFERINFOFUNCTION = 20219,
    NET_RESPONSE_CODE = 0x200002
};

static struct {
    void *library, *easy;
    int (*global_init)(long);
    void (*global_cleanup)(void);
    void *(*easy_init)(void);
    void (*easy_cleanup)(void *);
    void (*easy_reset)(void *);
    int (*easy_setopt)(void *, int, ...);
    int (*easy_getinfo)(void *, int, ...);
    int (*easy_perform)(void *);
    void *(*slist_append)(void *, const char *);
    void (*slist_free_all)(void *);
} netCurl;

// Only the UI thread starts, polls and closes requests. The worker owns the
// transfer buffers until the UI thread joins it. Keep the last reply separate.
static struct {
    SDL_Thread *worker;
    SDL_atomic_t done, stop;
    char url[96], playerHeader[48], body[2049];
    char response[16385];
    size_t used;
} netRequest;

static const char *netId(void) {
    static char id[33];
    static const char hex[] = "0123456789abcdef";
    unsigned char random[16];
    FILE *source = fopen("/dev/urandom", "rb");
    if (!source) return NULL;
    size_t count = fread(random, 1, sizeof random, source);
    fclose(source);
    if (count != sizeof random) return NULL;
    for (size_t i = 0; i < count; ++i) {
        id[i * 2] = hex[random[i] >> 4];
        id[i * 2 + 1] = hex[random[i] & 15];
    }
    return id;
}

static int netLoad(void) {
    if (netCurl.easy) return 1;
#ifdef __APPLE__
    netCurl.library = SDL_LoadObject("/usr/lib/libcurl.dylib");
#else
    netCurl.library = SDL_LoadObject("libcurl.so.4");
#endif
    if (!netCurl.library) return 0;
#define NET_LOAD(name) do { \
    netCurl.name = SDL_LoadFunction(netCurl.library, "curl_" #name); \
    if (!netCurl.name) goto fail; \
} while (0)
    NET_LOAD(global_init);
    NET_LOAD(global_cleanup);
    NET_LOAD(easy_init);
    NET_LOAD(easy_cleanup);
    NET_LOAD(easy_reset);
    NET_LOAD(easy_setopt);
    NET_LOAD(easy_getinfo);
    NET_LOAD(easy_perform);
    NET_LOAD(slist_append);
    NET_LOAD(slist_free_all);
#undef NET_LOAD
    if (netCurl.global_init(3L) != 0) goto fail;
    netCurl.easy = netCurl.easy_init();
    if (netCurl.easy) return 1;
    netCurl.global_cleanup();
fail:
    SDL_UnloadObject(netCurl.library);
    netCurl.library = NULL;
    return 0;
}

static size_t netWrite(char *data, size_t size, size_t count, void *unused) {
    (void)unused;
    size_t available = sizeof netRequest.response - 1 - netRequest.used;
    if (!size || count > available / size) return 0;
    size_t bytes = size * count;
    if (memchr(data, '\0', bytes)) return 0;
    memcpy(netRequest.response + netRequest.used, data, bytes);
    netRequest.used += bytes;
    netRequest.response[netRequest.used] = '\0';
    return bytes;
}

static int netStopRequested(void *unused, Sint64 a, Sint64 b, Sint64 c, Sint64 d) {
    (void)unused; (void)a; (void)b; (void)c; (void)d;
    return SDL_AtomicGet(&netRequest.stop);
}

static int netTransfer(void) {
    if (!netLoad()) return 0;
    void *easy = netCurl.easy;
    void *headers = netCurl.slist_append(NULL, netRequest.playerHeader);
    if (!headers) return 0;
    int ok = 0;
    long status = 0;
    if (netRequest.body[0]) {
        void *json = netCurl.slist_append(headers, "Content-Type: application/json");
        if (!json) goto finish;
        headers = json;
        if (netCurl.easy_setopt(easy, NET_POSTFIELDS, netRequest.body)) goto finish;
    }
    if (netCurl.easy_setopt(easy, NET_URL, netRequest.url) ||
        netCurl.easy_setopt(easy, NET_HTTPHEADER, headers) ||
        netCurl.easy_setopt(easy, NET_WRITEFUNCTION, netWrite) ||
        netCurl.easy_setopt(easy, NET_NOSIGNAL, 1L) ||
        netCurl.easy_setopt(easy, NET_CONNECTTIMEOUT_MS, 3500L) ||
        netCurl.easy_setopt(easy, NET_TIMEOUT_MS, 8000L) ||
        netCurl.easy_setopt(easy, NET_VERIFYPEER, 1L) ||
        netCurl.easy_setopt(easy, NET_VERIFYHOST, 2L) ||
        netCurl.easy_setopt(easy, NET_NOPROGRESS, 0L) ||
        netCurl.easy_setopt(easy, NET_XFERINFOFUNCTION, netStopRequested) ||
        netCurl.easy_perform(easy) ||
        netCurl.easy_getinfo(easy, NET_RESPONSE_CODE, &status)) goto finish;

    // Pass through the room service's JSON errors, including stale moves.
    ok = netRequest.used >= 2 && netRequest.response[0] == '{' &&
        netRequest.response[netRequest.used - 1] == '}' &&
        (status == 200 || ((status == 400 || status == 404 || status == 409 || status == 503) &&
                           strstr(netRequest.response, "\"error\"")));
finish:
    // Reset options (including POST) while retaining the connection for polling.
    netCurl.easy_reset(easy);
    netCurl.slist_free_all(headers);
    return ok;
}

static int SDLCALL netRun(void *unused) {
    (void)unused;
    if (!netTransfer()) strcpy(netRequest.response, "{\"error\":\"offline\"}");
    SDL_AtomicSet(&netRequest.done, 1);
    return 0;
}

static int netStart(const char *action, const char *body, const char *player) {
    static const char *const actions[] = {
        "session", "create", "join", "match", "move", "undo", "redo",
        "accept", "decline", "leave", "cancel", "profile"
    };
    if (netRequest.worker || !action || !player || strlen(player) != 32 ||
        strspn(player, "0123456789abcdef") != 32) return 0;
    size_t i = 0;
    while (i < SDL_arraysize(actions) && strcmp(action, actions[i])) ++i;
    if (i == SDL_arraysize(actions)) return 0;
    if (!body || !body[0]) body = "{}";
    if (strlen(body) >= sizeof netRequest.body) return 0;
    snprintf(netRequest.url, sizeof netRequest.url,
             "https://mayureshpatole.com/xiangqi/api/%s", action);
    snprintf(netRequest.playerHeader, sizeof netRequest.playerHeader, "x-player: %s", player);
    strcpy(netRequest.body, strcmp(action, "session") ? body : "");
    netRequest.used = 0;
    SDL_AtomicSet(&netRequest.stop, 0);
    SDL_AtomicSet(&netRequest.done, 0);
    netRequest.worker = SDL_CreateThread(netRun, "xiangqi-http", NULL);
    return netRequest.worker != NULL;
}

static const char *netPoll(void) {
    static char reply[sizeof netRequest.response];
    if (!netRequest.worker || !SDL_AtomicGet(&netRequest.done)) return NULL;
    SDL_WaitThread(netRequest.worker, NULL);
    netRequest.worker = NULL;
    return strcpy(reply, netRequest.response);
}

static void netClose(void) {
    if (netRequest.worker) {
        SDL_AtomicSet(&netRequest.stop, 1);
        SDL_WaitThread(netRequest.worker, NULL);
        netRequest.worker = NULL;
    }
    if (netCurl.easy) {
        netCurl.easy_cleanup(netCurl.easy);
        netCurl.global_cleanup();
        SDL_UnloadObject(netCurl.library);
        netCurl.library = NULL;
        netCurl.easy = NULL;
    }
}

#endif
