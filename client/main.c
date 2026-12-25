#define _POSIX_C_SOURCE 200809L
/* Interactive JSON client for the server's length-prefixed TCP protocol. */
#include <arpa/inet.h>
#include <errno.h>
#include <signal.h>
#include <sqlite3.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>
#define MAX_FRAME 65536
#define MAX_RESPONSE (1024 * 1024)
static int transfer(int fd, void *buffer, size_t size, int sending) {
    char *p = buffer;
    while (size) {
        ssize_t n = sending ? send(fd, p, size, 0) : recv(fd, p, size, 0);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) {
            if (!n) fprintf(stderr, "Server closed connection mid-frame\n");
            else perror(sending ? "send" : "recv");
            return 0;
        }
        p += n;
        size -= (size_t)n;
    }
    return 1;
}
int main(int argc, char **argv) {
    const char *host = argc > 1 ? argv[1] : "127.0.0.1";
    char *tail;
    long port = argc > 2 ? strtol(argv[2], &tail, 10) : 9090;
    if (argc > 3 || port < 1 || port > 65535 || (argc > 2 && (!*argv[2] || *tail))) {
        fprintf(stderr, "Usage: %s [IPv4] [tcp_port]\n", argv[0]); return 1;
    }
    signal(SIGPIPE, SIG_IGN);
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) { perror("socket"); return 1; }
    struct timeval timeout = {10, 0};
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
    struct sockaddr_in address = {0};
    address.sin_family = AF_INET;
    address.sin_port = htons((uint16_t)port);
    if (inet_pton(AF_INET, host, &address.sin_addr) != 1 ||
        connect(fd, (struct sockaddr *)&address, sizeof(address))) {
        fprintf(stderr, "Cannot connect to %s:%ld\n", host, port); close(fd); return 1;
    }
    sqlite3 *json = NULL;
    if (sqlite3_open(":memory:", &json) != SQLITE_OK) { close(fd); return 1; }
    char token[65] = "", *line = NULL;
    size_t capacity = 0;
    int status = 0;
    if (isatty(STDIN_FILENO))
        fprintf(stderr, "Enter one JSON object per line; login token is reused. Ctrl+D exits.\n");
    ssize_t length;
    while ((length = getline(&line, &capacity, stdin)) >= 0) {
        while (length && (line[length-1] == '\n' || line[length-1] == '\r')) line[--length] = 0;
        if (!length) continue;
        if (length > MAX_FRAME) { fprintf(stderr, "Request exceeds 64 KiB\n"); status = 1; continue; }
        sqlite3_stmt *q = NULL;
        /* Bind text, never interpolate user-provided JSON into SQL. */
        if (sqlite3_prepare_v2(json,
            "SELECT CASE WHEN json_type(?1,'$.token') IS NULL AND ?2!='' "
            "THEN json_set(?1,'$.token',?2) ELSE ?1 END", -1, &q, NULL) != SQLITE_OK) {
            status = 1; break;
        }
        sqlite3_bind_text(q, 1, line, (int)length, SQLITE_TRANSIENT);
        sqlite3_bind_text(q, 2, token, -1, SQLITE_TRANSIENT);
        if (sqlite3_step(q) != SQLITE_ROW) {
            fprintf(stderr, "Invalid JSON\n"); sqlite3_finalize(q); status = 1; continue;
        }
        const char *body = (const char *)sqlite3_column_text(q, 0);
        size_t size = strlen(body);
        if (size > MAX_FRAME) {
            fprintf(stderr, "Request with token exceeds 64 KiB\n");
            sqlite3_finalize(q); status = 1; continue;
        }
        uint32_t header = htonl((uint32_t)size);
        int sent = transfer(fd, &header, 4, 1) && transfer(fd, (void *)body, size, 1);
        sqlite3_finalize(q);
        if (!sent || !transfer(fd, &header, 4, 0)) { status = 1; break; }
        size = ntohl(header);
        if (!size || size > MAX_RESPONSE) { fprintf(stderr, "Invalid response length\n"); status = 1; break; }
        char *response = malloc(size + 1);
        if (!response) { status = 1; break; }
        if (!transfer(fd, response, size, 0)) { free(response); status = 1; break; }
        response[size] = 0;
        puts(response);
        fflush(stdout);
        if (sqlite3_prepare_v2(json, "SELECT json_extract(?,'$.data.token')", -1, &q, NULL) == SQLITE_OK) {
            sqlite3_bind_text(q, 1, response, (int)size, SQLITE_TRANSIENT);
            if (sqlite3_step(q) == SQLITE_ROW) {
                const char *next = (const char *)sqlite3_column_text(q, 0);
                if (next && strlen(next) == 64) snprintf(token, sizeof(token), "%s", next);
            }
        }
        sqlite3_finalize(q);
        free(response);
    }
    free(line);
    sqlite3_close(json);
    close(fd);
    return status;
}
