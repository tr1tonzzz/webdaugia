#ifndef AUCTION_SERVER_H
#define AUCTION_SERVER_H
#define _POSIX_C_SOURCE 200809L
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <sqlite3.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <CommonCrypto/CommonKeyDerivation.h>
#else
#include <openssl/evp.h>
#endif
#define MAX_CLIENTS 256
#define MAX_FRAME 65536
#define MAX_PENDING (1024 * 1024)
#define SESSION_SECONDS 86400
#define MIN_STEP 10000
#define MAX_MONEY 1000000000000LL
typedef struct { char *p; size_t n, cap; } Buf;
typedef struct {
    int fd, raw, sse, close_after;
    char in[MAX_FRAME + 8192];
    size_t in_n;
    Buf out;
    size_t sent;
    long long activity, heartbeat;
    char token[65];
} Client;
extern sqlite3 *db;
extern volatile sig_atomic_t running;
extern int changed;
extern int field_idx;
extern Client clients[MAX_CLIENTS];
long long now_s(void);
void die(const char *s);
void stop(int s);
void addn(Buf *b, const char *s, size_t n);
void add(Buf *b, const char *s);
void fmt(Buf *b, const char *f, ...);
void quote(Buf *b, const char *s);
sqlite3_stmt *prepare(const char *s);
void bindstr(sqlite3_stmt *q, int i, const char *s);
void execsql(const char *s);
long long scalar(const char *s, long long id);
void rows(Buf *b, sqlite3_stmt *q);
const char *get(const char *json, const char *key);
long long num(const char *j, const char *k);
void randomhex(char *out, int bytes);
void hashpass(const char *pass, const char *salt, char *out);
int constant_equal(const char *a, const char *b);
void audit(long long uid, long long room, const char *action, const char *detail);
long long auth(const char *token);
int is_admin(long long u);
int admin_only_action(const char *action);
long long spent_by(long long u);
long long remaining_for(long long u);
long long leading_price(long long u);
int image_key_ok(const char *key);
int username_ok(const char *s);
void initialize(void);
void advance_room(long long room);
void tick(void);
void action(const char *j, Buf *out);
void close_client(Client *c);
int pending(Client *c);
void queue(Client *c, const char *s, size_t n);
void response(Client *c, int code, const char *body);
void consume(Client *c, size_t n);
void process(Client *c);
int listen_on(int port, const char *host);
void broadcast(void);
#endif
