#include "server.h"

static const char *ITEM_SQL =
    "SELECT i.*,s.display_name seller_name,w.display_name winner_name,r.name room_name FROM items "
    "i JOIN users s ON s.id=i.seller_id LEFT JOIN users w ON w.id=i.winner_id JOIN rooms r ON "
    "r.id=i.room_id ";
int username_ok(const char *s) {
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
void action(const char *j, Buf *out) {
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
    long long u = auth(token), room = num(j, "room_id"), id = num(j, "item_id"),
              user_id = num(j, "user_id");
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
                "(key IN ('room_id','item_id','user_id','blocked','amount','spending_limit','start_price','buy_now','duration','scheduled_at','from','to') AND (type!='integer' OR typeof(value)!='integer')) "
                "OR (key IN ('action','token','username','password','current_password','new_password','display_name','name','description','category','query') "
                "AND (type!='text' OR length(CAST(value AS BLOB))>4095 OR instr(value,char(0))>0)) "
                "OR (key='image_key' AND (type!='text' OR length(CAST(value AS BLOB))>90000 OR instr(value,char(0))>0))");
    bindstr(q, 1, j);
    int bad_fields = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    q = prepare("SELECT count(*) FROM (SELECT key FROM json_each(?) GROUP BY key HAVING count(*)>1)");
    bindstr(q, 1, j);
    int duplicate = sqlite3_step(q) == SQLITE_ROW && sqlite3_column_int(q, 0);
    sqlite3_finalize(q);
    if (bad_fields || duplicate)
        FAIL("Sai kiểu dữ liệu, trường trùng, chuỗi chứa NUL hoặc quá dài");
    if (admin_only_action(a) && (!u || !is_admin(u)))
        DENY("FORBIDDEN", "Endpoint này chỉ dành cho tài khoản quản trị viên");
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
        if (!u || scalar("SELECT blocked FROM users WHERE id=?", u) || !constant_equal(expected, hash))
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
        } else if (!strcmp(a, "users")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được xem danh sách tài khoản");
            q = prepare("SELECT u.id,u.username,u.display_name,u.role,u.room_id,u.blocked,u.created_at,"
                        "(SELECT count(*) FROM bids b WHERE b.user_id=u.id) bids,"
                        "(SELECT count(*) FROM items i WHERE i.seller_id=u.id) listings "
                        "FROM users u ORDER BY u.role DESC,u.id");
            rows(&data, q);
        } else if (!strcmp(a, "admin_history")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được xem lịch sử hệ thống");
            long long filter_room = num(j, "room_id");
            q = prepare("SELECT l.id,l.action,l.detail,l.created_at,l.room_id,"
                        "coalesce(u.display_name,'Hệ thống') user_name,r.name room_name "
                        "FROM logs l LEFT JOIN users u ON u.id=l.user_id "
                        "LEFT JOIN rooms r ON r.id=l.room_id "
                        "WHERE l.action IN ('create_room','delete_room','create_item','update_item','delete_item',"
                        "'bid','buy_now','ITEM_STARTED','ITEM_ENDED','ENDING_SOON','block_user') "
                        "AND (?1=0 OR l.room_id=?1) ORDER BY l.id DESC LIMIT 500");
            sqlite3_bind_int64(q, 1, filter_room);
            rows(&data, q);
        } else if (!strcmp(a, "user_profile")) {
            if (!scalar("SELECT count(*) FROM users WHERE id=?", user_id))
                DENY("USER_NOT_FOUND", "Tài khoản không tồn tại");
            add(&data, "{\"user\":");
            q = prepare("SELECT id,username,display_name,role,room_id,blocked,created_at FROM users WHERE id=?");
            sqlite3_bind_int64(q, 1, user_id);
            rows(&data, q);
            add(&data, ",\"items\":");
            Buf sql = {0};
            add(&sql, ITEM_SQL);
            add(&sql, " WHERE (i.seller_id=?1 OR i.winner_id=?1 OR EXISTS(SELECT 1 FROM bids b WHERE b.item_id=i.id AND b.user_id=?1) OR EXISTS(SELECT 1 FROM participations p WHERE p.item_id=i.id AND p.user_id=?1)) AND (r.password_hash='' OR r.owner_id=?2 OR r.id=(SELECT room_id FROM users WHERE id=?2)) ORDER BY i.id DESC LIMIT 100");
            q = prepare(sql.p);
            free(sql.p);
            sqlite3_bind_int64(q, 1, user_id);
            sqlite3_bind_int64(q, 2, u);
            rows(&data, q);
            add(&data, "}");
        } else if (!strcmp(a, "block_user")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được khóa tài khoản");
            if (user_id == u || !user_id || !scalar("SELECT count(*) FROM users WHERE id=? AND role!='admin'", user_id))
                DENY("INVALID_USER", "Không thể khóa tài khoản này");
            long long blocked = num(j, "blocked");
            if (!*get(j, "blocked") || (blocked != 0 && blocked != 1))
                FAIL("Trạng thái khóa tài khoản không hợp lệ");
            room = scalar("SELECT coalesce(room_id,0) FROM users WHERE id=?", user_id);
            q = prepare("UPDATE users SET blocked=?,room_id=CASE WHEN ? THEN NULL ELSE room_id END WHERE id=?");
            sqlite3_bind_int64(q, 1, blocked);
            sqlite3_bind_int64(q, 2, blocked);
            sqlite3_bind_int64(q, 3, user_id);
            sqlite3_step(q);
            sqlite3_finalize(q);
            if (blocked) {
                q = prepare("DELETE FROM sessions WHERE user_id=?");
                sqlite3_bind_int64(q, 1, user_id);
                sqlite3_step(q);
                sqlite3_finalize(q);
            }
            snprintf(detail, sizeof(detail), blocked
                ? "Tài khoản #%lld đã bị khóa; session bị thu hồi và kết nối đang hoạt động bị ngắt."
                : "Tài khoản #%lld đã được mở khóa.", user_id);
            mut = 1;
            add(&data, "{}");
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
        } else if (!strcmp(a, "change_password")) {
            const char *old_pass = get(j, "current_password"), *new_pass = get(j, "new_password");
            if (strlen(new_pass) < 8 || strlen(new_pass) > 128)
                FAIL("Mật khẩu mới cần từ 8 đến 128 ký tự");
            q = prepare("SELECT salt,password_hash FROM users WHERE id=?");
            sqlite3_bind_int64(q, 1, u);
            char salt[33] = "", expected[65] = "", actual[65] = "";
            if (sqlite3_step(q) == SQLITE_ROW) {
                snprintf(salt, sizeof(salt), "%s", sqlite3_column_text(q, 0));
                snprintf(expected, sizeof(expected), "%s", sqlite3_column_text(q, 1));
            }
            sqlite3_finalize(q);
            hashpass(old_pass, salt, actual);
            if (!constant_equal(expected, actual))
                DENY("WRONG_PASSWORD", "Mật khẩu hiện tại không chính xác");
            randomhex(salt, 16);
            hashpass(new_pass, salt, expected);
            q = prepare("UPDATE users SET password_hash=?,salt=? WHERE id=?");
            bindstr(q, 1, expected);
            bindstr(q, 2, salt);
            sqlite3_bind_int64(q, 3, u);
            sqlite3_step(q);
            sqlite3_finalize(q);
            q = prepare("DELETE FROM sessions WHERE user_id=? AND token!=?");
            sqlite3_bind_int64(q, 1, u);
            bindstr(q, 2, token);
            sqlite3_step(q);
            sqlite3_finalize(q);
            snprintf(detail, sizeof(detail), "Đổi mật khẩu; các phiên đăng nhập khác đã bị thu hồi");
            mut = 1;
            add(&data, "{}");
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
        } else if (!strcmp(a, "delete_room")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được xóa phòng");
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            if (scalar("SELECT count(*) FROM items WHERE room_id=? AND status='live'", room))
                DENY("ROOM_AUCTION_ACTIVE", "Không thể xóa phòng khi đang có vật phẩm đấu giá");
            if (scalar("SELECT count(*) FROM items WHERE room_id=? AND status!='queued'", room))
                DENY("ROOM_HAS_HISTORY", "Phòng đã có phiên đấu giá; giữ lại để bảo toàn lịch sử");
            q = prepare("SELECT name FROM rooms WHERE id=?");
            sqlite3_bind_int64(q, 1, room);
            char room_name[160] = "";
            if (sqlite3_step(q) == SQLITE_ROW)
                snprintf(room_name, sizeof(room_name), "%s", sqlite3_column_text(q, 0));
            sqlite3_finalize(q);
            q = prepare("UPDATE users SET room_id=NULL WHERE room_id=?");
            sqlite3_bind_int64(q, 1, room);
            sqlite3_step(q);
            sqlite3_finalize(q);
            q = prepare("DELETE FROM items WHERE room_id=? AND status='queued'");
            sqlite3_bind_int64(q, 1, room);
            sqlite3_step(q);
            sqlite3_finalize(q);
            q = prepare("DELETE FROM rooms WHERE id=?");
            sqlite3_bind_int64(q, 1, room);
            sqlite3_step(q);
            sqlite3_finalize(q);
            snprintf(detail, sizeof(detail), "Xóa phòng đấu giá: %s", room_name);
            mut = 1;
            add(&data, "{}");
        } else if (!strcmp(a, "create_room")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được tạo phòng");
            const char *n = get(j, "name"), *d = get(j, "description"), *p = get(j, "password");
            if (!*n || strlen(n) > 120 || strlen(d) > 2000 || strlen(p) > 128)
                FAIL("Tên phòng 1–120 byte; mô tả tối đa 2.000 byte; mật khẩu tối đa 128 byte");
            if (strspn(n, " \t\r\n") == strlen(n))
                FAIL("Tên phòng không được để trống");
            q = prepare("SELECT id FROM rooms WHERE lower(trim(name))=lower(trim(?)) LIMIT 1");
            bindstr(q, 1, n);
            int room_name_exists = sqlite3_step(q) == SQLITE_ROW;
            sqlite3_finalize(q);
            if (room_name_exists)
                DENY("ROOM_NAME_TAKEN", "Tên phòng đã tồn tại. Hãy chọn tên khác.");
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
            snprintf(detail, sizeof(detail), "Tạo phòng đấu giá: %s", n);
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
            q = prepare("SELECT l.id,l.action,l.detail,l.created_at,l.user_id,u.display_name user_name FROM logs l "
                        "LEFT JOIN users u ON u.id=l.user_id WHERE l.room_id=? AND l.action "
                        "IN ('ENDING_SOON','ITEM_STARTED','ITEM_ENDED','bid','buy_now','block_user') ORDER BY "
                        "l.id DESC LIMIT 30");
            sqlite3_bind_int64(q, 1, room);
            rows(&data, q);
            fmt(&data, ",\"server_time\":%lld}", now_s());
        } else if (!strcmp(a, "create_item")) {
            if (!owner)
                DENY("ROOM_NOT_FOUND", "Phòng không tồn tại");
            if (owner != u && current != room)
                DENY("NOT_IN_ROOM", "Tham gia phòng trước khi đăng bán vật phẩm");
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
        } else if (!strcmp(a, "update_item")) {
            if (!is_admin(u))
                DENY("FORBIDDEN", "Chỉ quản trị viên được sửa vật phẩm");
            q = prepare("SELECT room_id,status FROM items WHERE id=?");
            sqlite3_bind_int64(q, 1, id);
            char status[20] = "";
            room = sqlite3_step(q) == SQLITE_ROW ? sqlite3_column_int64(q, 0) : 0;
            if (room) snprintf(status, sizeof(status), "%s", sqlite3_column_text(q, 1));
            sqlite3_finalize(q);
            if (!room) DENY("ITEM_NOT_FOUND", "Vật phẩm không tồn tại");
            if (strcmp(status, "queued"))
                DENY("ITEM_NOT_QUEUED", "Chỉ sửa được vật phẩm đang chờ trong hàng đợi");
            const char *n = get(j, "name"), *d = get(j, "description"), *c = get(j, "category"),
                       *image = get(j, "image_key");
            long long start = num(j, "start_price"), buy = num(j, "buy_now"),
                      duration = num(j, "duration"), scheduled = num(j, "scheduled_at");
            if (!*n || strlen(n) > 180 || strlen(d) > 2000 || strlen(c) > 80 || !image_key_ok(image))
                FAIL("Thông tin vật phẩm không hợp lệ");
            if (start < MIN_STEP || start > MAX_MONEY || buy < start + MIN_STEP || buy > MAX_MONEY)
                FAIL("Giá khởi điểm từ 10.000đ, giá mua ngay phải cao hơn ít nhất 10.000đ");
            if (duration < 1 || duration > 86400 || scheduled < 0 || scheduled > now_s() + 31536000)
                FAIL("Thời lượng từ 1 đến 86.400 giây; lịch hẹn tối đa 1 năm");
            q = prepare("UPDATE items SET name=?,description=?,category=?,image_key=?,start_price=?,current_price=?,buy_now=?,duration=?,scheduled_at=? WHERE id=? AND status='queued'");
            bindstr(q, 1, n); bindstr(q, 2, d); bindstr(q, 3, c); bindstr(q, 4, image);
            sqlite3_bind_int64(q, 5, start); sqlite3_bind_int64(q, 6, start);
            sqlite3_bind_int64(q, 7, buy); sqlite3_bind_int64(q, 8, duration);
            sqlite3_bind_int64(q, 9, scheduled); sqlite3_bind_int64(q, 10, id);
            sqlite3_step(q); sqlite3_finalize(q);
            snprintf(detail, sizeof(detail), "Cập nhật thông tin vật phẩm #%lld", id);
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
