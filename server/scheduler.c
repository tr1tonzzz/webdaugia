#include "server.h"
/* 3. Auction scheduler. Only this reactor changes prices, deadlines, or item states. */
void advance_room(long long room) {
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
void tick(void) {
    execsql("BEGIN IMMEDIATE");
    sqlite3_stmt *q = prepare("SELECT id,room_id FROM items WHERE status='live' AND ends_at<=unixepoch()");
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
        char ended_detail[240];
        if (affordable) {
            q = prepare("SELECT display_name FROM users WHERE id=?");
            sqlite3_bind_int64(q, 1, winner);
            const char *name = sqlite3_step(q) == SQLITE_ROW
                ? (const char *)sqlite3_column_text(q, 0) : "Người tham gia";
            snprintf(ended_detail, sizeof(ended_detail), "Đã bán với giá %lld VND; người thắng: %s", price, name);
            sqlite3_finalize(q);
        } else {
            snprintf(ended_detail, sizeof(ended_detail), "%s",
                     winner ? "Không đủ hạn mức khi chốt; vật phẩm chưa bán" : "Hết thời gian đấu giá");
        }
        audit(affordable ? winner : 0, rooms_[i], "ITEM_ENDED", ended_detail);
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
