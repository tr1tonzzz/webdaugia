#include "server.h"
/* 5. Per-connection transport state: incremental input and partial output. */
Client clients[MAX_CLIENTS];
void close_client(Client *c) {
    close(c->fd);
    free(c->out.p);
    memset(c, 0, sizeof(*c));
    c->fd = -1;
}
int pending(Client *c) {
    return c->out.n > c->sent;
}
void queue(Client *c, const char *s, size_t n) {
    if (c->out.n - c->sent + n > MAX_PENDING) {
        close_client(c);
        return;
    }
    if (c->sent) {
        memmove(c->out.p, c->out.p + c->sent, c->out.n - c->sent);
        c->out.n -= c->sent;
        c->sent = 0;
    }
    addn(&c->out, s, n);
}
void response(Client *c, int code, const char *body) {
    char h[400];
    int n = snprintf(h, sizeof(h),
                     "HTTP/1.1 %d %s\r\nContent-Type: application/json; "
                     "charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: "
                     "nosniff\r\nConnection: close\r\nContent-Length: %zu\r\n\r\n",
                     code, code == 200 ? "OK" : "Error", strlen(body));
    queue(c, h, (size_t)n);
    if (c->fd >= 0)
        queue(c, body, strlen(body));
    c->close_after = 1;
}
void consume(Client *c, size_t n) {
    memmove(c->in, c->in + n, c->in_n - n);
    c->in_n -= n;
    c->in[c->in_n] = 0;
}
void process(Client *c) {
    if (c->raw) {
        while (c->in_n >= 4) {
            uint32_t size;
            memcpy(&size, c->in, 4);
            size = ntohl(size);
            if (!size || size > MAX_FRAME) {
                close_client(c);
                return;
            }
            if (c->in_n < size + 4)
                return;
            char *j = malloc(size + 1);
            memcpy(j, c->in + 4, size);
            j[size] = 0;
            if (memchr(j, 0, size)) {
                free(j);
                close_client(c);
                return;
            }
            Buf b = {0};
            action(j, &b);
            free(j);
            uint32_t n = htonl((uint32_t)b.n);
            queue(c, (char *)&n, 4);
            if (c->fd >= 0)
                queue(c, b.p, b.n);
            free(b.p);
            if (c->fd < 0)
                return;
            consume(c, size + 4);
        }
        return;
    }
    if (c->sse || c->close_after)
        return;
    char *split = strstr(c->in, "\r\n\r\n");
    if (!split) {
        if (c->in_n > 8192)
            response(c, 431, "{\"ok\":false,\"error\":\"Header too large\"}");
        return;
    }
    size_t headers = (size_t)(split - c->in) + 4;
    if (headers > 8192) {
        response(c, 431, "{\"ok\":false,\"error\":\"Header too large\"}");
        return;
    }
    char method[12], path[1024], version[16];
    if (sscanf(c->in, "%11s %1023s %15s", method, path, version) != 3) {
        response(c, 400, "{}");
        return;
    }
    if (!strcmp(method, "GET") && !strcmp(path, "/api/health")) {
        Buf health = {0};
        fmt(&health, "{\"ok\":true,\"transport\":\"C / poll / TCP\",\"sqlite_version\":\"%s\",\"max_clients\":%d}",
            sqlite3_libversion(), MAX_CLIENTS);
        response(c, 200, health.p);
        free(health.p);
        return;
    }
    if (!strcmp(method, "GET") && !strncmp(path, "/api/events?token=", 18)) {
        const char *t = path + 18;
        if (strlen(t) != 64 || !auth(t)) {
            response(c, 401, "{\"ok\":false,\"error\":\"Unauthorized\"}");
            return;
        }
        snprintf(c->token, sizeof(c->token), "%s", t);
        c->sse = 1;
        c->heartbeat = now_s();
        const char *h = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: "
                        "no-cache\r\nConnection: keep-alive\r\nX-Accel-Buffering: no\r\n\r\nevent: "
                        "connected\ndata: {}\n\n";
        queue(c, h, strlen(h));
        c->in_n = 0;
        return;
    }
    if (strcmp(method, "POST") || strcmp(path, "/api/action")) {
        response(c, 404, "{\"ok\":false,\"error\":\"Not found\"}");
        return;
    }
    size_t len = 0;
    int count = 0;
    char *line = strstr(c->in, "\r\n");
    while (line && line < split) {
        line += 2;
        char *e = strstr(line, "\r\n");
        if (!e)
            break;
        if (!strncasecmp(line, "Content-Length:", 15)) {
            char *tail;
            errno = 0;
            unsigned long x = strtoul(line + 15, &tail, 10);
            while (*tail == ' ' || *tail == '\t')
                tail++;
            if (tail != e || errno) {
                response(c, 400, "{}");
                return;
            }
            len = (size_t)x;
            count++;
        }
        if (!strncasecmp(line, "Transfer-Encoding:", 18)) {
            response(c, 400, "{}");
            return;
        }
        line = e;
    }
    if (count != 1 || !len || len > MAX_FRAME) {
        response(c, 413, "{\"ok\":false,\"error\":\"Invalid Content-Length\"}");
        return;
    }
    if (c->in_n < headers + len)
        return;
    char *j = malloc(len + 1);
    memcpy(j, c->in + headers, len);
    j[len] = 0;
    Buf b = {0};
    if (memchr(j, 0, len))
        add(&b, "{\"ok\":false,\"error\":\"NUL byte\"}");
    else
        action(j, &b);
    free(j);
    response(c, 200, b.p);
    free(b.p);
}
/* 6. POSIX sockets and the readiness-based event loop. */
int listen_on(int port, const char *host) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0)
        die("socket");
    int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    struct sockaddr_in a = {0};
    a.sin_family = AF_INET;
    a.sin_port = htons((uint16_t)port);
    if (inet_pton(AF_INET, host, &a.sin_addr) != 1) {
        fprintf(stderr, "Invalid IPv4 bind address\n");
        exit(1);
    }
    if (bind(fd, (struct sockaddr *)&a, sizeof(a)) || listen(fd, 128))
        die("bind/listen");
    fcntl(fd, F_SETFL, O_NONBLOCK);
    return fd;
}
void broadcast(void) {
    char event[200];
    snprintf(event, sizeof(event), "event: refresh\ndata: {\"server_time\":%lld}\n\n", now_s());
    for (int i = 0; i < MAX_CLIENTS; i++) {
        if (clients[i].fd >= 0 && clients[i].sse && !auth(clients[i].token)) {
            close_client(&clients[i]);
            continue;
        }
        if (clients[i].fd >= 0 && clients[i].sse)
            queue(&clients[i], event, strlen(event));
    }
    changed = 0;
}
