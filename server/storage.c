#include "server.h"
/* 1. Shared state, JSON output buffers, and SQLite helpers. */
sqlite3 *db;
volatile sig_atomic_t running = 1;
int changed = 0;
long long now_s(void) {
    return (long long)time(NULL);
}
void die(const char *s) {
    perror(s);
    exit(1);
}
void stop(int s) {
    (void)s;
    running = 0;
}
void addn(Buf *b, const char *s, size_t n) {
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
void add(Buf *b, const char *s) {
    addn(b, s, strlen(s));
}
void fmt(Buf *b, const char *f, ...) {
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
void quote(Buf *b, const char *s) {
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
sqlite3_stmt *prepare(const char *s) {
    sqlite3_stmt *q = NULL;
    if (sqlite3_prepare_v2(db, s, -1, &q, NULL) != SQLITE_OK) {
        fprintf(stderr, "SQL: %s\nQuery: %s\n", sqlite3_errmsg(db), s);
        exit(1);
    }
    return q;
}
void bindstr(sqlite3_stmt *q, int i, const char *s) {
    sqlite3_bind_text(q, i, s, -1, SQLITE_TRANSIENT);
}
void execsql(const char *s) {
    char *e = NULL;
    if (sqlite3_exec(db, s, NULL, NULL, &e) != SQLITE_OK) {
        fprintf(stderr, "SQL: %s\n", e);
        sqlite3_free(e);
        exit(1);
    }
}
long long scalar(const char *s, long long id) {
    sqlite3_stmt *q = prepare(s);
    sqlite3_bind_int64(q, 1, id);
    long long x = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
    sqlite3_finalize(q);
    return x;
}
void rows(Buf *b, sqlite3_stmt *q) {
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
static char fields[32][100000];
int field_idx;
const char *get(const char *json, const char *key) {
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
            snprintf(out, 100000, "%s", p);
    }
    sqlite3_finalize(q);
    return out;
}
long long num(const char *j, const char *k) {
    const char *s = get(j, k);
    char *e;
    errno = 0;
    long long n = strtoll(s, &e, 10);
    return !*s || *e || errno ? 0 : n;
}
/* 2. Authentication: cryptographic randomness, salted password KDF, opaque sessions. */
void randomhex(char *out, int bytes) {
    unsigned char raw[64];
    FILE *f = fopen("/dev/urandom", "rb");
    if (!f || fread(raw, 1, (size_t)bytes, f) != (size_t)bytes)
        die("random");
    fclose(f);
    for (int i = 0; i < bytes; i++)
        sprintf(out + 2 * i, "%02x", raw[i]);
}
void hashpass(const char *pass, const char *salt, char *out) {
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
int constant_equal(const char *a, const char *b) {
    unsigned char diff = 0;
    size_t x = strlen(a), y = strlen(b);
    if (x != y)
        return 0;
    for (size_t i = 0; i < x; i++)
        diff |= (unsigned char)(a[i] ^ b[i]);
    return diff == 0;
}
void audit(long long uid, long long room, const char *action, const char *detail) {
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
long long auth(const char *token) {
    sqlite3_stmt *q =
        prepare("SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id "
                "WHERE s.token=? AND s.expires_at>unixepoch() AND u.blocked=0");
    bindstr(q, 1, token);
    long long u = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
    sqlite3_finalize(q);
    return u;
}
int is_admin(long long u) {
    return scalar("SELECT role='admin' FROM users WHERE id=?", u);
}
int admin_only_action(const char *action) {
    static const char *actions[] = {
        "users", "admin_history", "block_user", "create_room", "delete_room", "set_item_image", "update_item",
        "delete_item", "start_room", "pause_room", NULL
    };
    for (int i = 0; actions[i]; i++)
        if (!strcmp(action, actions[i])) return 1;
    return 0;
}
long long spent_by(long long u) {
    return scalar("SELECT coalesce(sum(current_price),0) FROM items WHERE winner_id=? AND status='sold'", u);
}
long long remaining_for(long long u) {
    return scalar("SELECT spending_limit FROM users WHERE id=?", u) - spent_by(u);
}
long long leading_price(long long u) {
    return scalar("SELECT coalesce(max(current_price),0) FROM items WHERE winner_id=? AND status='live'", u);
}
static int has_column(const char *table, const char *name) {
    char sql[128];
    snprintf(sql, sizeof(sql), "SELECT count(*) FROM pragma_table_info('%s') WHERE name=?", table);
    sqlite3_stmt *q = prepare(sql);
    bindstr(q, 1, name);
    int found = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    return found;
}
int image_key_ok(const char *key) {
    static const char uploaded_prefix[] = "data:image/webp;base64,";
    if (!strncmp(key, uploaded_prefix, sizeof(uploaded_prefix) - 1)) {
        size_t n = strlen(key);
        if (n > sizeof(uploaded_prefix) - 1 && n <= 90000) {
            for (const char *p = key + sizeof(uploaded_prefix) - 1; *p; p++)
                if (!( (*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z') ||
                       (*p >= '0' && *p <= '9') || *p == '+' || *p == '/' || *p == '='))
                    return 0;
            return 1;
        }
        return 0;
    }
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
int username_ok(const char *s);
void initialize(void) {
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
    int legacy = !has_column("users", "spending_limit");
    if (!has_column("users", "role"))
        execsql("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'participant' CHECK(role IN ('admin','participant'))");
    if (!has_column("users", "blocked"))
        execsql("ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1))");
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
