#define _POSIX_C_SOURCE 200809L
/* Đấu giá: a single-threaded nonblocking poll reactor. No web framework. */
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
/* 1. Shared state, JSON output buffers, and SQLite helpers. */
static sqlite3 *db;
static volatile sig_atomic_t running = 1;
static int changed = 0;
static long long now_s(void) {
    return (long long)time(NULL);
}
static void die(const char *s) {
    perror(s);
    exit(1);
}
static void stop(int s) {
    (void)s;
    running = 0;
}
typedef struct {
    char *p;
    size_t n, cap;
} Buf;
static void addn(Buf *b, const char *s, size_t n) {
    if (b->n + n + 1 > b->cap) {
        b->cap = (b->n + n + 1) * 2;
        b->p = realloc(b->p, b->cap);
        if (!b->p)
            die("realloc");
    }
    memcpy(b->p + b->n, s, n);
    b->n += n;
    b->p[b->n] = 0;
}
static void add(Buf *b, const char *s) {
    addn(b, s, strlen(s));
}
static void fmt(Buf *b, const char *f, ...) {
    va_list a, c;
    va_start(a, f);
    va_copy(c, a);
    int n = vsnprintf(NULL, 0, f, c);
    va_end(c);
    char *p = malloc((size_t)n + 1);
    if (!p)
        die("malloc");
    vsnprintf(p, (size_t)n + 1, f, a);
    va_end(a);
    addn(b, p, (size_t)n);
    free(p);
}
static void quote(Buf *b, const char *s) {
    add(b, "\"");
    for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
        if (*p == '"' || *p == '\\') {
            add(b, "\\");
            addn(b, (const char *)p, 1);
        } else if (*p < 32)
            fmt(b, "\\u%04x", *p);
        else
            addn(b, (const char *)p, 1);
    }
    add(b, "\"");
}
static sqlite3_stmt *prepare(const char *s) {
    sqlite3_stmt *q = NULL;
    if (sqlite3_prepare_v2(db, s, -1, &q, NULL) != SQLITE_OK) {
        fprintf(stderr, "SQL: %s\n", sqlite3_errmsg(db));
        exit(1);
    }
    return q;
}
static void bindstr(sqlite3_stmt *q, int i, const char *s) {
    sqlite3_bind_text(q, i, s, -1, SQLITE_TRANSIENT);
}
static void execsql(const char *s) {
    char *e = NULL;
    if (sqlite3_exec(db, s, NULL, NULL, &e) != SQLITE_OK) {
        fprintf(stderr, "SQL: %s\n", e);
        sqlite3_free(e);
        exit(1);
    }
}
static long long scalar(const char *s, long long id) {
    sqlite3_stmt *q = prepare(s);
    sqlite3_bind_int64(q, 1, id);
    long long x = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
    sqlite3_finalize(q);
    return x;
}
static void rows(Buf *b, sqlite3_stmt *q) {
    add(b, "[");
    int k = 0;
    while (sqlite3_step(q) == SQLITE_ROW) {
        if (k++)
            add(b, ",");
        add(b, "{");
        for (int i = 0; i < sqlite3_column_count(q); i++) {
            if (i)
                add(b, ",");
            quote(b, sqlite3_column_name(q, i));
            add(b, ":");
            int t = sqlite3_column_type(q, i);
            if (t == SQLITE_NULL)
                add(b, "null");
            else if (t == SQLITE_INTEGER)
                fmt(b, "%lld", sqlite3_column_int64(q, i));
            else if (t == SQLITE_FLOAT)
                fmt(b, "%.8g", sqlite3_column_double(q, i));
            else
                quote(b, (const char *)sqlite3_column_text(q, i));
        }
        add(b, "}");
    }
    add(b, "]");
    sqlite3_finalize(q);
}
/* SQLite JSON functions validate/decode strings, including Vietnamese and escapes. */
static char fields[32][4096];
static int field_idx;
static const char *get(const char *json, const char *key) {
    char *out = fields[(field_idx++) % 32];
    char path[100];
    snprintf(path, sizeof(path), "$.%s", key);
    sqlite3_stmt *q = prepare("SELECT json_extract(?1,?2)");
    bindstr(q, 1, json);
    bindstr(q, 2, path);
    out[0] = 0;
    if (sqlite3_step(q) == SQLITE_ROW) {
        const char *p = (const char *)sqlite3_column_text(q, 0);
        if (p)
            snprintf(out, 4096, "%s", p);
    }
    sqlite3_finalize(q);
    return out;
}
static long long num(const char *j, const char *k) {
    const char *s = get(j, k);
    char *e;
    errno = 0;
    long long n = strtoll(s, &e, 10);
    return !*s || *e || errno ? 0 : n;
}
/* 2. Authentication: cryptographic randomness, salted password KDF, opaque sessions. */
static void randomhex(char *out, int bytes) {
    unsigned char raw[64];
    FILE *f = fopen("/dev/urandom", "rb");
    if (!f || fread(raw, 1, (size_t)bytes, f) != (size_t)bytes)
        die("random");
    fclose(f);
    for (int i = 0; i < bytes; i++)
        sprintf(out + 2 * i, "%02x", raw[i]);
}
static void hashpass(const char *pass, const char *salt, char *out) {
    unsigned char raw[32];
#ifdef __APPLE__
    if (CCKeyDerivationPBKDF(kCCPBKDF2, pass, strlen(pass), (const unsigned char *)salt,
                             strlen(salt), kCCPRFHmacAlgSHA256, 120000, raw, 32) != 0)
        die("PBKDF2");
#else
    if (!PKCS5_PBKDF2_HMAC(pass, (int)strlen(pass), (const unsigned char *)salt, (int)strlen(salt),
                           120000, EVP_sha256(), 32, raw))
        die("PBKDF2");
#endif
    for (int i = 0; i < 32; i++)
        sprintf(out + 2 * i, "%02x", raw[i]);
}
static int constant_equal(const char *a, const char *b) {
    unsigned char diff = 0;
    size_t x = strlen(a), y = strlen(b);
    if (x != y)
        return 0;
    for (size_t i = 0; i < x; i++)
        diff |= (unsigned char)(a[i] ^ b[i]);
    return diff == 0;
}
static void audit(long long uid, long long room, const char *action, const char *detail) {
    sqlite3_stmt *q = prepare(
        "INSERT INTO logs(user_id,room_id,action,detail,created_at) VALUES(?,?,?,?,unixepoch())");
    sqlite3_bind_int64(q, 1, uid);
    sqlite3_bind_int64(q, 2, room);
    bindstr(q, 3, action);
    bindstr(q, 4, detail);
    sqlite3_step(q);
    sqlite3_finalize(q);
    fprintf(stdout, "[%lld] user=%lld room=%lld action=%s %s\n", now_s(), uid, room, action,
            detail);
    fflush(stdout);
}
static long long auth(const char *token) {
    sqlite3_stmt *q =
        prepare("SELECT user_id FROM sessions WHERE token=? AND expires_at>unixepoch()");
    bindstr(q, 1, token);
    long long u = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
    sqlite3_finalize(q);
    return u;
}
static int is_admin(long long u) {
    return scalar("SELECT role='admin' FROM users WHERE id=?", u);
}
static long long spent_by(long long u) {
    return scalar("SELECT coalesce(sum(current_price),0) FROM items WHERE winner_id=? AND status='sold'", u);
}
static long long remaining_for(long long u) {
    return scalar("SELECT spending_limit FROM users WHERE id=?", u) - spent_by(u);
}
static long long leading_price(long long u) {
    return scalar("SELECT coalesce(max(current_price),0) FROM items WHERE winner_id=? AND status='live'", u);
}
static int has_column(const char *name) {
    sqlite3_stmt *q = prepare("SELECT count(*) FROM pragma_table_info('users') WHERE name=?");
    bindstr(q, 1, name);
    int found = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    return found;
}
static int image_key_ok(const char *key) {
    static const char *keys[] = {
        "canon-fd",
        "fujifilm-x100",
        "olympus-trip",
        "camera",
        "camera2",
        "headphones",
        "headphones2",
        "watch",
        "watch2",
        "mouse",
        "keyboard",
        "computer",
        "monitor",
        "speaker",
        "lamp",
        "book",
        "scooter",
        "postcard",
        "lens",
        "tripod-real",
        "turntable-real",
        "watch3",
        "studio",
        "nikon-fm2",
        "canon-eos-m50", NULL
    };
    for (int i = 0; keys[i]; i++)
        if (!strcmp(key, keys[i])) return 1;
    return 0;
}
static int username_ok(const char *s);
static void initialize(void) {
    execsql(
        "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;"
        "CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY,name TEXT NOT NULL,description "
        "TEXT NOT NULL,owner_id INTEGER NOT NULL,password_hash TEXT NOT NULL DEFAULT '',salt TEXT "
        "NOT NULL DEFAULT '',running INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);"
        "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT NOT NULL UNIQUE "
        "COLLATE NOCASE,display_name TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT "
        "NULL,room_id INTEGER REFERENCES rooms(id),created_at INTEGER NOT NULL);"
        "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL "
        "REFERENCES users(id),expires_at INTEGER NOT NULL);"
        "CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,room_id INTEGER NOT NULL "
        "REFERENCES rooms(id),seller_id INTEGER NOT NULL REFERENCES users(id),name TEXT NOT "
        "NULL,description TEXT NOT NULL,category TEXT NOT NULL,start_price INTEGER NOT "
        "NULL,current_price INTEGER NOT NULL,buy_now INTEGER NOT NULL,duration INTEGER NOT "
        "NULL,scheduled_at INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT "
        "'queued',ends_at INTEGER NOT NULL DEFAULT 0,winner_id INTEGER REFERENCES users(id),warned "
        "INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,ended_at INTEGER,reason TEXT);"
        "CREATE UNIQUE INDEX IF NOT EXISTS one_live_per_room ON items(room_id) WHERE status='live';"
        "CREATE TABLE IF NOT EXISTS bids(id INTEGER PRIMARY KEY,item_id INTEGER NOT NULL "
        "REFERENCES items(id),user_id INTEGER NOT NULL REFERENCES users(id),amount INTEGER NOT "
        "NULL,kind TEXT NOT NULL,created_at INTEGER NOT NULL);"
        "CREATE TABLE IF NOT EXISTS participations(item_id INTEGER NOT NULL REFERENCES items(id),"
        "user_id INTEGER NOT NULL REFERENCES users(id),joined_at INTEGER NOT NULL,"
        "PRIMARY KEY(item_id,user_id));"
        "CREATE INDEX IF NOT EXISTS participations_user ON participations(user_id,item_id);"
        "CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY,user_id INTEGER,room_id "
        "INTEGER,action TEXT NOT NULL,detail TEXT NOT NULL,created_at INTEGER NOT NULL);"
        "CREATE INDEX IF NOT EXISTS bids_item ON bids(item_id,id);CREATE INDEX IF NOT EXISTS "
        "items_room ON items(room_id,status,id);");
    execsql("BEGIN IMMEDIATE");
    if (!scalar("SELECT count(*) FROM pragma_table_info('items') WHERE name='image_key' AND ?=0", 0))
        execsql("ALTER TABLE items ADD COLUMN image_key TEXT NOT NULL DEFAULT ''");
    int legacy = !has_column("spending_limit");
    if (!has_column("role"))
        execsql("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'participant' CHECK(role IN ('admin','participant'))");
    if (legacy) {
        execsql("ALTER TABLE users ADD COLUMN spending_limit INTEGER NOT NULL DEFAULT 0 CHECK(spending_limit BETWEEN 0 AND 1000000000000)");
        /* Preserve previous purchases and outstanding legacy bids without inventing available credit. */
        execsql("UPDATE users SET spending_limit=(SELECT coalesce(sum(current_price),0) FROM items "
                "WHERE winner_id=users.id AND status IN ('sold','live'))");
    }
    execsql("CREATE UNIQUE INDEX IF NOT EXISTS one_admin ON users(role) WHERE role='admin';"
            "CREATE INDEX IF NOT EXISTS items_winner_status ON items(winner_id,status)");
    if (!scalar("SELECT count(*) FROM users WHERE role='admin' AND ?=0", 0)) {
        const char *name = getenv("AUCTION_ADMIN_USERNAME"), *pass = getenv("AUCTION_ADMIN_PASSWORD");
        if (!name || !username_ok(name)) {
            fprintf(stderr, "Set AUCTION_ADMIN_USERNAME to provision the sole admin (existing username or new account).\n");
            exit(1);
        }
        sqlite3_stmt *q = prepare("SELECT id FROM users WHERE username=?");
        bindstr(q, 1, name);
        long long admin = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
        sqlite3_finalize(q);
        if (!admin) {
            if (!pass || strlen(pass) < 8 || strlen(pass) > 128) {
                fprintf(stderr, "New admin requires AUCTION_ADMIN_PASSWORD (8-128 bytes).\n");
                exit(1);
            }
            char salt[33], hash[65];
            randomhex(salt, 16);
            hashpass(pass, salt, hash);
            q = prepare("INSERT INTO users(username,display_name,password_hash,salt,created_at,role) VALUES(?,?,?,?,unixepoch(),'admin')");
            bindstr(q, 1, name); bindstr(q, 2, "admin");
            bindstr(q, 3, hash); bindstr(q, 4, salt);
            if (sqlite3_step(q) != SQLITE_DONE) { fprintf(stderr, "Admin provisioning failed\n"); exit(1); }
            sqlite3_finalize(q);
            admin = sqlite3_last_insert_rowid(db);
        } else {
            q = prepare("UPDATE users SET role='admin' WHERE id=?");
            sqlite3_bind_int64(q, 1, admin); sqlite3_step(q); sqlite3_finalize(q);
        }
        /* Consolidate old management rights; completed sales retain their historical seller. */
        q = prepare("UPDATE rooms SET owner_id=?");
        sqlite3_bind_int64(q, 1, admin); sqlite3_step(q); sqlite3_finalize(q);
        q = prepare("UPDATE items SET seller_id=? WHERE status IN ('queued','live')");
        sqlite3_bind_int64(q, 1, admin); sqlite3_step(q); sqlite3_finalize(q);
        audit(admin, 0, "ADMIN_PROVISIONED", "Đã thiết lập quản trị viên duy nhất");
    }
    /* Recover known participation from bids and current live memberships on upgrade. */
    execsql("INSERT OR IGNORE INTO participations(item_id,user_id,joined_at) "
            "SELECT item_id,user_id,min(created_at) FROM bids GROUP BY item_id,user_id;"
            "INSERT OR IGNORE INTO participations(item_id,user_id,joined_at) "
            "SELECT i.id,u.id,unixepoch() FROM items i JOIN users u ON u.room_id=i.room_id "
            "WHERE i.status='live' AND u.role='participant';");
    execsql("COMMIT");
}
/* 3. Auction scheduler. Only this reactor changes prices, deadlines, or item states. */
static void advance_room(long long room) {
    if (!scalar("SELECT running FROM rooms WHERE id=?", room) ||
        scalar("SELECT count(*) FROM items WHERE room_id=? AND status='live'", room))
        return;
    sqlite3_stmt *q = prepare("SELECT id,scheduled_at FROM items WHERE room_id=? AND "
                              "status='queued' ORDER BY id LIMIT 1");
    sqlite3_bind_int64(q, 1, room);
    long long id = 0;
    if (sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int64(q, 1) <= now_s())
        id = sqlite3_column_int64(q, 0);
    sqlite3_finalize(q);
    if (!id)
        return;
    q = prepare("UPDATE items SET status='live',ends_at=unixepoch()+duration,warned=0 WHERE id=?");
    sqlite3_bind_int64(q, 1, id);
    sqlite3_step(q);
    sqlite3_finalize(q);
    q = prepare("INSERT OR IGNORE INTO participations(item_id,user_id,joined_at) "
                "SELECT ?,id,unixepoch() FROM users WHERE room_id=? AND role='participant'");
    sqlite3_bind_int64(q, 1, id);
    sqlite3_bind_int64(q, 2, room);
    sqlite3_step(q);
    sqlite3_finalize(q);
    audit(0, room, "ITEM_STARTED", "Vật phẩm tiếp theo đã bắt đầu");
    changed = 1;
}
static void tick(void) {
    execsql("BEGIN IMMEDIATE");
    sqlite3_stmt *q =
        prepare("SELECT id,room_id FROM items WHERE status='live' AND ends_at<=unixepoch()");
    long long ids[1024], rooms_[1024];
    int n = 0;
    while (n < 1024 && sqlite3_step(q) == SQLITE_ROW) {
        ids[n] = sqlite3_column_int64(q, 0);
        rooms_[n++] = sqlite3_column_int64(q, 1);
    }
    sqlite3_finalize(q);
    for (int i = 0; i < n; i++) {
        long long winner = scalar("SELECT coalesce(winner_id,0) FROM items WHERE id=?", ids[i]);
        long long price = scalar("SELECT current_price FROM items WHERE id=?", ids[i]);
        int affordable = winner && !is_admin(winner) && remaining_for(winner) >= price;
        q = prepare("UPDATE items SET status=CASE WHEN ? THEN 'sold' ELSE 'unsold' END,"
                    "winner_id=CASE WHEN ? THEN winner_id ELSE NULL END,ended_at=unixepoch(),"
                    "reason=CASE WHEN ? THEN 'limit_exceeded' ELSE 'timeout' END WHERE id=? AND status='live'");
        sqlite3_bind_int(q, 1, affordable);
        sqlite3_bind_int(q, 2, affordable);
        sqlite3_bind_int(q, 3, winner && !affordable);
        sqlite3_bind_int64(q, 4, ids[i]);
        sqlite3_step(q);
        sqlite3_finalize(q);
        audit(0, rooms_[i], "ITEM_ENDED", winner && !affordable ? "Không đủ hạn mức khi chốt; vật phẩm chưa bán" : "Hết thời gian đấu giá");
        changed = 1;
    }
    q = prepare("SELECT id,room_id FROM items WHERE status='live' AND warned=0 AND "
                "ends_at-unixepoch()<=30");
    while (sqlite3_step(q) == SQLITE_ROW) {
        audit(0, sqlite3_column_int64(q, 1), "ENDING_SOON",
              "Còn tối đa 30 giây. Giá mới sẽ đặt lại 30 giây.");
        changed = 1;
    }
    sqlite3_finalize(q);
    execsql("UPDATE items SET warned=1 WHERE status='live' AND ends_at-unixepoch()<=30");
    q = prepare("SELECT id FROM rooms WHERE running=1");
    while (sqlite3_step(q) == SQLITE_ROW)
        advance_room(sqlite3_column_int64(q, 0));
    sqlite3_finalize(q);
    execsql("DELETE FROM sessions WHERE expires_at<=unixepoch(); COMMIT");
}
static const char *ITEM_SQL =
    "SELECT i.*,s.display_name seller_name,w.display_name winner_name,r.name room_name FROM items "
    "i JOIN users s ON s.id=i.seller_id LEFT JOIN users w ON w.id=i.winner_id JOIN rooms r ON "
    "r.id=i.room_id ";
static int username_ok(const char *s) {
    size_t n = strlen(s);
    if (n < 3 || n > 32)
        return 0;
    for (size_t i = 0; i < n; i++)
        if (!((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= 'A' && s[i] <= 'Z') ||
              (s[i] >= '0' && s[i] <= '9') || s[i] == '_'))
            return 0;
    return 1;
}
static void user_data(Buf *b, long long u) {
    sqlite3_stmt *q = prepare("SELECT u.id,u.username,u.display_name,u.room_id,u.role,u.spending_limit,"
        "(SELECT coalesce(sum(current_price),0) FROM items WHERE winner_id=u.id AND status='sold') spent,"
        "u.spending_limit-(SELECT coalesce(sum(current_price),0) FROM items WHERE winner_id=u.id AND status='sold') remaining_limit,"
        "EXISTS(SELECT 1 FROM items WHERE winner_id=u.id AND status='live') leading FROM users u WHERE u.id=?");
    sqlite3_bind_int64(q, 1, u);
    rows(b, q);
}
/* All mutations execute in one transaction in the reactor: validation and update are atomic. */
static void action(const char *j, Buf *out) {
    field_idx = 0;
    sqlite3_stmt *q = prepare("SELECT json_valid(?) AND json_type(?)='object'");
    bindstr(q, 1, j);
    bindstr(q, 2, j);
    int valid = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    if (!valid) {
        add(out, "{\"ok\":false,\"code\":\"INVALID_JSON\",\"error\":\"JSON không hợp lệ\"}");
        return;
    }
    const char *a = get(j, "action");
    const char *token = get(j, "token");
    long long u = auth(token), room = num(j, "room_id"), id = num(j, "item_id");
    const char *err = NULL, *code = "INVALID_ARGUMENT";
    Buf data = {0};
    char detail[240] = "";
    int mut = 0;
    execsql("BEGIN IMMEDIATE");
#define FAIL(s)                                                                                    \
    do {                                                                                           \
        err = (s);                                                                                 \
        goto done;                                                                                 \
    } while (0)
#define DENY(c, s) do { code = (c); FAIL(s); } while (0)
    q = prepare("SELECT count(*) FROM json_each(?) WHERE "
                "(key IN ('room_id','item_id','amount','spending_limit','start_price','buy_now','duration','scheduled_at','from','to') AND (type!='integer' OR typeof(value)!='integer')) "
                "OR (key IN ('action','token','username','password','display_name','name','description','category','query','image_key') "
                "AND (type!='text' OR length(CAST(value AS BLOB))>4095 OR instr(value,char(0))>0))");
    bindstr(q, 1, j);
    int bad_fields = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    q = prepare("SELECT count(*) FROM (SELECT key FROM json_each(?) GROUP BY key HAVING count(*)>1)");
    bindstr(q, 1, j);
    int duplicate = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    if (bad_fields || duplicate)
        FAIL("Sai kiểu dữ liệu, trường trùng, chuỗi chứa NUL hoặc quá dài");
    if (!strcmp(a, "register")) {
        const char *name = get(j, "username"), *pass = get(j, "password"),
                   *display = get(j, "display_name");
        if (!username_ok(name))
            FAIL("Tên đăng nhập gồm 3–32 chữ, số hoặc dấu gạch dưới");
        if (strlen(pass) < 8 || strlen(pass) > 128)
            FAIL("Mật khẩu cần từ 8 đến 128 ký tự");
        if (!*display || strlen(display) > 120)
            FAIL("Tên hiển thị cần từ 1 đến 120 byte");
        long long limit = num(j, "spending_limit");
        if (!*get(j, "spending_limit") || limit < 0 || limit > MAX_MONEY)
            FAIL("Chọn hạn mức tổng từ 0 đến 1.000 tỷ đồng");
        if (*get(j, "role"))
            DENY("FORBIDDEN", "Đăng ký chỉ tạo tài khoản người tham gia");
        char salt[33], hash[65];
        randomhex(salt, 16);
        hashpass(pass, salt, hash);
        q = prepare("INSERT INTO users(username,display_name,password_hash,salt,created_at,spending_limit) "
                    "VALUES(?,?,?,?,unixepoch(),?)");
        bindstr(q, 1, name);
        bindstr(q, 2, display);
        bindstr(q, 3, hash);
        bindstr(q, 4, salt);
        sqlite3_bind_int64(q, 5, limit);
        int rc = sqlite3_step(q);
        sqlite3_finalize(q);
        if (rc != SQLITE_DONE)
            DENY("USERNAME_TAKEN", "Tên đăng nhập đã tồn tại");
        u = sqlite3_last_insert_rowid(db);
        audit(u, 0, "REGISTER", "");
        add(&data, "{}");
    } else if (!strcmp(a, "login")) {
        const char *name = get(j, "username"), *pass = get(j, "password");
        q = prepare("SELECT id,salt,password_hash FROM users WHERE username=?");
        bindstr(q, 1, name);
        u = 0;
        char salt[33] = "00000000000000000000000000000000", expected[65] = "", hash[65];
        if (sqlite3_step(q) == SQLITE_ROW) {
            u = sqlite3_column_int64(q, 0);
            snprintf(salt, sizeof(salt), "%s", sqlite3_column_text(q, 1));
            snprintf(expected, sizeof(expected), "%s", sqlite3_column_text(q, 2));
        }
        sqlite3_finalize(q);
        hashpass(pass, salt, hash);
        if (!u || !constant_equal(expected, hash))
            DENY("INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không đúng");
        char t[65];
        randomhex(t, 32);
        q = prepare("INSERT INTO sessions VALUES(?,?,unixepoch()+86400)");
        bindstr(q, 1, t);
        sqlite3_bind_int64(q, 2, u);
        sqlite3_step(q);
        sqlite3_finalize(q);
        audit(u, 0, "LOGIN", "");
        add(&data, "{\"token\":");
        quote(&data, t);
        add(&data, ",\"user\":");
        user_data(&data, u);
        add(&data, "}");
    } else if (!strcmp(a, "rooms")) {
        q = prepare(
            "SELECT "
            "r.id,r.name,r.description,r.owner_id,r.running,r.created_at,(r.password_hash!='') "
            "private,u.display_name owner_name,(SELECT count(*) FROM users WHERE room_id=r.id) "
            "members,(SELECT count(*) FROM items WHERE room_id=r.id AND status='queued') "
            "queued,(SELECT count(*) FROM items WHERE room_id=r.id AND status='live') live,(SELECT "
            "count(*) FROM items WHERE room_id=r.id AND status='sold') sold FROM rooms r JOIN "
            "users u ON u.id=r.owner_id ORDER BY r.id DESC");
        rows(&data, q);
    } else if (!strcmp(a, "search")) {
        const char *term = get(j, "query");
        long long from = num(j, "from"), to = num(j, "to");
        if (from < 0 || to < 0 || (from && to && from > to))
            FAIL("Khoảng thời gian tìm kiếm không hợp lệ");
        Buf sql = {0};
        add(&sql, ITEM_SQL);
        add(&sql, " WHERE (r.password_hash='' OR r.owner_id=?1 OR r.id=(SELECT room_id FROM users "
                  "WHERE id=?1)) AND (i.name LIKE ?2 OR i.description LIKE ?2) AND (?3=0 OR CASE "
                  "WHEN i.scheduled_at>0 THEN i.scheduled_at ELSE i.created_at END>=?3) AND (?4=0 "
                  "OR CASE WHEN i.scheduled_at>0 THEN i.scheduled_at ELSE i.created_at END<=?4) "
                  "ORDER BY i.id DESC LIMIT 100");
        q = prepare(sql.p);
        free(sql.p);
        char pattern[4200];
        snprintf(pattern, sizeof(pattern), "%%%s%%", term);
        sqlite3_bind_int64(q, 1, u);
        bindstr(q, 2, pattern);
        sqlite3_bind_int64(q, 3, from);
        sqlite3_bind_int64(q, 4, to);
        rows(&data, q);
    } else {
        if (!u && strcmp(a, "room"))
            DENY("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ hoặc đã hết hạn");
        long long current = scalar("SELECT coalesce(room_id,0) FROM users WHERE id=?", u),
                  owner = scalar("SELECT owner_id FROM rooms WHERE id=?", room);
        if (!strcmp(a, "me")) {
            user_data(&data, u);
        } else if (!strcmp(a, "logout")) {
            q = prepare("DELETE FROM sessions WHERE token=?");
            bindstr(q, 1, token);
            sqlite3_step(q);
            sqlite3_finalize(q); /* Other devices retain their session and room. */
            audit(u, current, "LOGOUT", "");
            add(&data, "{}");
        } else if (!strcmp(a, "profile")) {
            const char *d = get(j, "display_name");
            if (!*d || strlen(d) > 120)
                FAIL("Tên hiển thị không hợp lệ");
            q = prepare("UPDATE users SET display_name=? WHERE id=?");
            bindstr(q, 1, d);
            sqlite3_bind_int64(q, 2, u);
            sqlite3_step(q);
            sqlite3_finalize(q);
            mut = 1;
            user_data(&data, u);
        } else if (!strcmp(a, "set_limit")) {
            long long limit = num(j, "spending_limit");
            if (!*get(j, "spending_limit") || limit < 0 || limit > MAX_MONEY)
                FAIL("Hạn mức tổng phải từ 0 đến 1.000 tỷ đồng");
            if (limit < spent_by(u) + leading_price(u))
                DENY("LIMIT_TOO_LOW", "Hạn mức mới phải đủ số tiền đã sử dụng và giá đang dẫn đầu");
            q = prepare("UPDATE users SET spending_limit=? WHERE id=?");
            sqlite3_bind_int64(q, 1, limit); sqlite3_bind_int64(q, 2, u);
            sqlite3_step(q); sqlite3_finalize(q);
            snprintf(detail, sizeof(detail), "Hạn mức tổng: %lld VND", limit);
            mut = 1;
            user_data(&data, u);
        } else if (!strcmp(a, "create_room")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được tạo phòng");
            const char *n = get(j, "name"), *d = get(j, "description"), *p = get(j, "password");
            if (!*n || strlen(n) > 120 || strlen(d) > 2000 || strlen(p) > 128)
                FAIL("Tên phòng 1–120 byte; mô tả tối đa 2.000 byte; mật khẩu tối đa 128 byte");
            char salt[33] = "", hash[65] = "";
            if (*p) {
                randomhex(salt, 16);
                hashpass(p, salt, hash);
            }
            q = prepare(
                "INSERT INTO rooms(name,description,owner_id,password_hash,salt,created_at) "
                "VALUES(?,?,?,?,?,unixepoch())");
            bindstr(q, 1, n);
            bindstr(q, 2, d);
            sqlite3_bind_int64(q, 3, u);
            bindstr(q, 4, hash);
            bindstr(q, 5, salt);
            sqlite3_step(q);
            sqlite3_finalize(q);
            room = sqlite3_last_insert_rowid(db);
            fmt(&data, "{\"id\":%lld}", room);
            mut = 1;
        } else if (!strcmp(a, "join")) {
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            if (current && current != room)
                DENY("ALREADY_IN_ROOM", "Bạn đang ở phòng khác. Hãy rời phòng trước khi tham gia.");
            if (scalar("SELECT count(*) FROM items WHERE winner_id=? AND status='live' AND room_id!=coalesce((SELECT room_id FROM users WHERE id=winner_id),0)", u))
                DENY("LEADING_BID", "Bạn đang dẫn đầu, hãy chờ chốt kết quả trước khi đổi phòng");
            q = prepare("SELECT salt,password_hash FROM rooms WHERE id=?");
            sqlite3_bind_int64(q, 1, room);
            char salt[33] = "", expected[65] = "", hash[65];
            if (sqlite3_step(q) == SQLITE_ROW) {
                snprintf(salt, sizeof(salt), "%s", sqlite3_column_text(q, 0));
                snprintf(expected, sizeof(expected), "%s", sqlite3_column_text(q, 1));
            }
            sqlite3_finalize(q);
            if (*expected && owner != u && current != room) {
                hashpass(get(j, "password"), salt, hash);
                if (!constant_equal(hash, expected))
                    DENY("WRONG_ROOM_PASSWORD", "Mật khẩu phòng không đúng");
            }
            q = prepare("UPDATE users SET room_id=? WHERE id=?");
            sqlite3_bind_int64(q, 1, room);
            sqlite3_bind_int64(q, 2, u);
            sqlite3_step(q);
            sqlite3_finalize(q);
            if (!is_admin(u)) {
                q = prepare("INSERT OR IGNORE INTO participations(item_id,user_id,joined_at) "
                            "SELECT id,?,unixepoch() FROM items WHERE room_id=? AND status='live'");
                sqlite3_bind_int64(q, 1, u);
                sqlite3_bind_int64(q, 2, room);
                sqlite3_step(q);
                sqlite3_finalize(q);
            }
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "leave")) {
            room = current;
            if (leading_price(u))
                DENY("LEADING_BID", "Bạn đang dẫn đầu. Chỉ được rời phòng sau khi bị vượt giá hoặc đã chốt kết quả");
            q = prepare("UPDATE users SET room_id=NULL WHERE id=?");
            sqlite3_bind_int64(q, 1, u);
            sqlite3_step(q);
            sqlite3_finalize(q);
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "room")) {
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            int private_room = (int)scalar("SELECT password_hash!='' FROM rooms WHERE id=?", room);
            if (private_room && current != room && owner != u)
                DENY("NOT_IN_ROOM", "Tham gia phòng riêng để xem chi tiết");
            add(&data, "{\"items\":");
            Buf sql = {0};
            add(&sql, ITEM_SQL);
            add(&sql, " WHERE i.room_id=? ORDER BY i.id");
            q = prepare(sql.p);
            free(sql.p);
            sqlite3_bind_int64(q, 1, room);
            rows(&data, q);
            add(&data, ",\"members\":");
            if (current == room || owner == u) {
                q = prepare("SELECT id,display_name FROM users WHERE room_id=? ORDER BY id");
                sqlite3_bind_int64(q, 1, room);
                rows(&data, q);
            } else {
                add(&data, "[]");
            }
            add(&data, ",\"bids\":");
            q = prepare("SELECT b.id,b.item_id,b.amount,b.kind,b.created_at,u.display_name FROM "
                        "bids b JOIN users u ON b.user_id=u.id JOIN items i ON i.id=b.item_id "
                        "WHERE i.room_id=? ORDER BY b.id DESC LIMIT 60");
            sqlite3_bind_int64(q, 1, room);
            rows(&data, q);
            add(&data, ",\"events\":");
            q = prepare("SELECT id,action,detail,created_at FROM logs WHERE room_id=? AND action "
                        "IN ('ENDING_SOON','ITEM_STARTED','ITEM_ENDED','bid','buy_now') ORDER BY "
                        "id DESC LIMIT 30");
            sqlite3_bind_int64(q, 1, room);
            rows(&data, q);
            fmt(&data, ",\"server_time\":%lld}", now_s());
        } else if (!strcmp(a, "create_item")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được đăng bán vật phẩm");
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            const char *n = get(j, "name"), *d = get(j, "description"), *c = get(j, "category");
            const char *image = get(j, "image_key");
            if (!*image) {
                image = !strcmp(c, "Máy ảnh") ? "camera" :
                        !strcmp(c, "Âm thanh") ? "headphones" :
                        !strcmp(c, "Đồng hồ") ? "watch2" :
                        !strcmp(c, "Công nghệ") ? "monitor" : "book";
            }
            if (!image_key_ok(image))
                FAIL("Ảnh minh họa không hợp lệ");
            long long start = num(j, "start_price"), buy = num(j, "buy_now"),
                      duration = num(j, "duration"), scheduled = num(j, "scheduled_at");
            if (!*n || strlen(n) > 180 || strlen(d) > 2000 || strlen(c) > 80)
                FAIL("Thông tin vật phẩm quá dài hoặc thiếu tên");
            if (start < MIN_STEP || start > MAX_MONEY || buy < start + MIN_STEP || buy > MAX_MONEY)
                FAIL("Giá khởi điểm từ 10.000đ, giá mua ngay phải cao hơn ít nhất 10.000đ (tối đa "
                     "1.000 tỷ)");
            if (duration < 1 || duration > 86400 || scheduled < 0 || scheduled > now_s() + 31536000)
                FAIL("Thời lượng từ 1 đến 86.400 giây; lịch hẹn tối đa 1 năm");
            q = prepare(
                "INSERT INTO "
                "items(room_id,seller_id,name,description,category,start_price,current_price,buy_"
                "now,duration,scheduled_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,unixepoch())");
            sqlite3_bind_int64(q, 1, room);
            sqlite3_bind_int64(q, 2, u);
            bindstr(q, 3, n);
            bindstr(q, 4, d);
            bindstr(q, 5, c);
            sqlite3_bind_int64(q, 6, start);
            sqlite3_bind_int64(q, 7, start);
            sqlite3_bind_int64(q, 8, buy);
            sqlite3_bind_int64(q, 9, duration);
            sqlite3_bind_int64(q, 10, scheduled);
            sqlite3_step(q);
            sqlite3_finalize(q);
            long long item_id = sqlite3_last_insert_rowid(db);
            if (*image) {
                q = prepare("UPDATE items SET image_key=? WHERE id=?");
                bindstr(q, 1, image);
                sqlite3_bind_int64(q, 2, item_id);
                sqlite3_step(q);
                sqlite3_finalize(q);
            }
            fmt(&data, "{\"id\":%lld}", item_id);
            snprintf(detail, sizeof(detail), "Vật phẩm #%lld; giá đầu: %lld VND; mua ngay: %lld VND",
                     sqlite3_last_insert_rowid(db), start, buy);
            mut = 1;
        } else if (!strcmp(a, "set_item_image")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được đổi ảnh minh họa");
            const char *image = get(j, "image_key");
            if (!image_key_ok(image))
                FAIL("Ảnh minh họa không hợp lệ");
            q = prepare("SELECT room_id FROM items WHERE id=?");
            sqlite3_bind_int64(q, 1, id);
            room = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
            sqlite3_finalize(q);
            if (!room) DENY("ITEM_NOT_FOUND", "Vật phẩm không tồn tại");
            q = prepare("UPDATE items SET image_key=? WHERE id=?");
            bindstr(q, 1, image);
            sqlite3_bind_int64(q, 2, id);
            sqlite3_step(q);
            sqlite3_finalize(q);
            snprintf(detail, sizeof(detail), "Ảnh minh họa vật phẩm #%lld: %s", id, image);
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "start_room") || !strcmp(a, "pause_room")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được điều khiển hàng đợi");
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            q = prepare("UPDATE rooms SET running=? WHERE id=?");
            sqlite3_bind_int(q, 1, !strcmp(a, "start_room"));
            sqlite3_bind_int64(q, 2, room);
            sqlite3_step(q);
            sqlite3_finalize(q);
            if (!strcmp(a, "start_room"))
                advance_room(room);
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "delete_item") || !strcmp(a, "bid") || !strcmp(a, "buy_now")) {
            q = prepare("SELECT room_id,seller_id,current_price,buy_now,status,ends_at,winner_id "
                        "FROM items WHERE id=?");
            sqlite3_bind_int64(q, 1, id);
            long long seller = 0, price = 0, buy = 0, end = 0;
            char status[20] = "";
            if (sqlite3_step(q) == SQLITE_ROW) {
                room = sqlite3_column_int64(q, 0);
                seller = sqlite3_column_int64(q, 1);
                price = sqlite3_column_int64(q, 2);
                buy = sqlite3_column_int64(q, 3);
                snprintf(status, sizeof(status), "%s", sqlite3_column_text(q, 4));
                end = sqlite3_column_int64(q, 5);
            }
            sqlite3_finalize(q);
            if (!seller)
                DENY("ITEM_NOT_FOUND", "Vật phẩm không tồn tại");
            owner = scalar("SELECT owner_id FROM rooms WHERE id=?", room);
            if (!strcmp(a, "delete_item")) {
                if (!is_admin(u))
                    DENY("FORBIDDEN", "Chỉ quản trị viên được xóa vật phẩm");
                if (strcmp(status, "queued"))
                    DENY("ITEM_NOT_QUEUED", "Chỉ xóa được vật phẩm đang chờ");
                q = prepare("DELETE FROM items WHERE id=?");
                sqlite3_bind_int64(q, 1, id);
                sqlite3_step(q);
                sqlite3_finalize(q);
                snprintf(detail, sizeof(detail), "Xóa vật phẩm #%lld", id);
            } else {
                if (current != room)
                    DENY("NOT_IN_ROOM", "Bạn chưa tham gia phòng này");
                if (is_admin(u) || seller == u)
                    DENY("FORBIDDEN", "Quản trị viên không được mua hoặc đặt giá vật phẩm");
                q = prepare("SELECT count(*) FROM items WHERE winner_id=? AND status='live' AND room_id!=?");
                sqlite3_bind_int64(q, 1, u); sqlite3_bind_int64(q, 2, room);
                int other_leading = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
                sqlite3_finalize(q);
                if (other_leading)
                    DENY("LEADING_BID", "Bạn còn giá dẫn đầu ở phòng khác, hãy chờ chốt kết quả");
                if (strcmp(status, "live") || end <= now_s())
                    DENY("ITEM_NOT_LIVE", "Vật phẩm không còn trong thời gian đấu giá");
                int direct = !strcmp(a, "buy_now");
                long long amount = direct ? buy : num(j, "amount");
                if (!direct && (amount < price + MIN_STEP || amount >= buy || amount > MAX_MONEY))
                    DENY("INVALID_BID", "Giá mới phải cao hơn ít nhất 10.000đ và thấp hơn giá mua ngay");
                if (amount > remaining_for(u))
                    DENY("LIMIT_EXCEEDED", "Giá vượt hạn mức còn lại. Hãy điều chỉnh hạn mức trong Tài khoản");
                q = prepare(
                    "UPDATE items SET current_price=?,winner_id=?,ends_at=CASE WHEN ? THEN ends_at "
                    "WHEN ends_at-unixepoch()<=30 THEN unixepoch()+30 ELSE ends_at END,status=CASE "
                    "WHEN ? THEN 'sold' ELSE 'live' END,ended_at=CASE WHEN ? THEN unixepoch() ELSE "
                    "NULL END,reason=CASE WHEN ? THEN 'buy_now' ELSE NULL END WHERE id=?");
                sqlite3_bind_int64(q, 1, amount);
                sqlite3_bind_int64(q, 2, u);
                for (int k = 3; k <= 6; k++)
                    sqlite3_bind_int(q, k, direct);
                sqlite3_bind_int64(q, 7, id);
                sqlite3_step(q);
                sqlite3_finalize(q);
                q = prepare("INSERT INTO bids(item_id,user_id,amount,kind,created_at) "
                            "VALUES(?,?,?,?,unixepoch())");
                sqlite3_bind_int64(q, 1, id);
                sqlite3_bind_int64(q, 2, u);
                sqlite3_bind_int64(q, 3, amount);
                bindstr(q, 4, a);
                sqlite3_step(q);
                sqlite3_finalize(q);
                if (direct)
                    advance_room(room);
                snprintf(detail, sizeof(detail), "Vật phẩm #%lld; giá: %lld VND", id, amount);
            }
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "history")) {
            q = prepare("SELECT i.*,s.display_name seller_name,w.display_name winner_name,"
                        "r.name room_name,(SELECT max(b.amount) FROM bids b WHERE b.item_id=i.id "
                        "AND b.user_id=?1) my_bid FROM items i JOIN users s ON s.id=i.seller_id "
                        "LEFT JOIN users w ON w.id=i.winner_id JOIN rooms r ON r.id=i.room_id "
                        "WHERE i.seller_id=?1 OR EXISTS(SELECT 1 FROM participations p "
                        "WHERE p.item_id=i.id AND p.user_id=?1) OR EXISTS(SELECT 1 FROM bids b "
                        "WHERE b.item_id=i.id AND b.user_id=?1) ORDER BY i.id DESC");
            sqlite3_bind_int64(q, 1, u);
            rows(&data, q);
        } else if (!strcmp(a, "logs")) {
            q = prepare("SELECT l.id,l.action,l.detail,l.created_at,l.room_id FROM logs l WHERE "
                        "l.user_id=?1 OR l.room_id IN (SELECT id FROM rooms WHERE owner_id=?1) "
                        "ORDER BY l.id DESC LIMIT 100");
            sqlite3_bind_int64(q, 1, u);
            rows(&data, q);
        } else
            DENY("UNKNOWN_ACTION", "Lệnh không được hỗ trợ");
    }
done:
    if (err) {
        execsql("ROLLBACK");
        add(out, "{\"ok\":false,\"code\":");
        quote(out, code);
        add(out, ",\"error\":");
        quote(out, err);
        add(out, "}");
    } else {
        if (mut) {
            audit(u, room, a, detail);
            changed = 1;
        }
        execsql("COMMIT");
        add(out, "{\"ok\":true,\"data\":");
        add(out, data.p ? data.p : "{}");
        fmt(out, ",\"server_time\":%lld}", now_s());
    }
    free(data.p);
#undef FAIL
#undef DENY
}

/* 5. Per-connection transport state: incremental input and partial output. */
typedef struct {
    int fd, raw, sse, close_after;
    char in[MAX_FRAME + 8192];
    size_t in_n;
    Buf out;
    size_t sent;
    long long activity, heartbeat;
    char token[65];
} Client;
static Client clients[MAX_CLIENTS];
static void close_client(Client *c) {
    close(c->fd);
    free(c->out.p);
    memset(c, 0, sizeof(*c));
    c->fd = -1;
}
static int pending(Client *c) {
    return c->out.n > c->sent;
}
static void queue(Client *c, const char *s, size_t n) {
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
static void response(Client *c, int code, const char *body) {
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
static void consume(Client *c, size_t n) {
    memmove(c->in, c->in + n, c->in_n - n);
    c->in_n -= n;
    c->in[c->in_n] = 0;
}
static void process(Client *c) {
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
static int listen_on(int port, const char *host) {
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
static void broadcast(void) {
    char event[200];
    snprintf(event, sizeof(event), "event: refresh\ndata: {\"server_time\":%lld}\n\n", now_s());
    for (int i = 0; i < MAX_CLIENTS; i++)
        if (clients[i].fd >= 0 && clients[i].sse)
            queue(&clients[i], event, strlen(event));
    changed = 0;
}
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
