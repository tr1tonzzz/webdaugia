#include "server.h"
int main(int argc, char **argv) {
    int http = argc > 1 ? atoi(argv[1]) : 8080, tcp = argc > 2 ? atoi(argv[2]) : 9090;
    const char *file = argc > 3 ? argv[3] : "auction.db", *host = getenv("AUCTION_BIND");
    if (!host)
        host = "127.0.0.1";
    if (http < 1 || http > 65535 || tcp < 1 || tcp > 65535 || http == tcp) {
        fprintf(stderr, "Usage: %s [http_port] [tcp_port] [database]\n", argv[0]);
        return 1;
    }
    signal(SIGINT, stop);
    signal(SIGTERM, stop);
    signal(SIGPIPE, SIG_IGN);
    if (sqlite3_open(file, &db) != SQLITE_OK)
        die("sqlite");
    initialize();
    for (int i = 0; i < MAX_CLIENTS; i++)
        clients[i].fd = -1;
    int listeners[2] = {listen_on(http, host), listen_on(tcp, host)};
    printf("Đấu giá C server: HTTP %s:%d | framed TCP %s:%d | DB %s\n", host, http, host, tcp, file);
    fflush(stdout);
    long long last = 0;
    while (running) {
        struct pollfd p[MAX_CLIENTS + 2];
        p[0] = (struct pollfd){listeners[0], POLLIN, 0};
        p[1] = (struct pollfd){listeners[1], POLLIN, 0};
        for (int i = 0; i < MAX_CLIENTS; i++)
            p[i + 2] = (struct pollfd){clients[i].fd,
                                       (short)(POLLIN | (pending(&clients[i]) ? POLLOUT : 0)), 0};
        int rc = poll(p, MAX_CLIENTS + 2, 200);
        if (rc < 0) {
            if (errno == EINTR)
                continue;
            die("poll");
        }
        for (int k = 0; k < 2; k++)
            if (p[k].revents & POLLIN) {
                for (;;) {
                    int fd = accept(listeners[k], NULL, NULL);
                    if (fd < 0)
                        break;
                    fcntl(fd, F_SETFL, O_NONBLOCK);
                    int idx = -1;
                    for (int i = 0; i < MAX_CLIENTS; i++)
                        if (clients[i].fd < 0) {
                            idx = i;
                            break;
                        }
                    if (idx < 0) {
                        close(fd);
                        continue;
                    }
                    clients[idx] = (Client){.fd = fd, .raw = k, .activity = now_s()};
                }
            }
        for (int i = 0; i < MAX_CLIENTS; i++) {
            Client *c = &clients[i];
            if (c->fd < 0)
                continue;
            short ev = p[i + 2].revents;
            if (ev & (POLLERR | POLLNVAL)) {
                close_client(c);
                continue;
            }
            if (ev & POLLIN) {
                for (;;) {
                    size_t space = sizeof(c->in) - c->in_n - 1;
                    if (!space) {
                        close_client(c);
                        break;
                    }
                    ssize_t n = recv(c->fd, c->in + c->in_n, space, 0);
                    if (n > 0) {
                        c->in_n += (size_t)n;
                        c->in[c->in_n] = 0;
                        c->activity = now_s();
                        process(c);
                        if (c->fd < 0 || c->close_after || c->sse)
                            break;
                    } else if (n == 0) { /* Preserve a queued response after a TCP half-close. */
                        if (pending(c))
                            c->close_after = 1;
                        else
                            close_client(c);
                        break;
                    } else {
                        if (errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR)
                            close_client(c);
                        break;
                    }
                }
            }
            if (c->fd < 0)
                continue;
            if (pending(c)) {
                ssize_t n = send(c->fd, c->out.p + c->sent, c->out.n - c->sent, 0);
                if (n > 0) {
                    c->sent += (size_t)n;
                    if (c->sent == c->out.n) {
                        free(c->out.p);
                        c->out = (Buf){0};
                        c->sent = 0;
                    }
                } else if (n < 0 && errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR) {
                    close_client(c);
                    continue;
                }
            }
            if (c->close_after && !pending(c)) {
                close_client(c);
                continue;
            }
            if (c->sse && now_s() - c->heartbeat >= 15) {
                if (!auth(c->token)) {
                    close_client(c);
                    continue;
                }
                const char *h = ": heartbeat\n\n";
                queue(c, h, strlen(h));
                c->heartbeat = now_s();
            } else if (!c->sse && now_s() - c->activity > 60) {
                close_client(c);
                continue;
            }
            if ((ev & POLLHUP) && !pending(c))
                close_client(c);
        }
        if (now_s() != last) {
            last = now_s();
            tick();
        }
        if (changed)
            broadcast();
    }
    for (int i = 0; i < MAX_CLIENTS; i++)
        if (clients[i].fd >= 0)
            close_client(&clients[i]);
    close(listeners[0]);
    close(listeners[1]);
    sqlite3_close(db);
    return 0;
}
