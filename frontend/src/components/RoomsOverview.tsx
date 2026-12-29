import React from "react";
import { ArrowRight, ArrowUpRight, DoorOpen, LockKeyhole, Package, Plus, Radio, Search, Trash2, Users, X } from "lucide-react";
import type { Modal, Room, User } from "../types";

type Props = {
  isAdmin: boolean; rooms: Room[]; visibleRooms: Room[]; roomQuery: string;
  setRoomQuery: (value: string) => void; query: string; setQuery: (value: string) => void;
  doSearch: (event?: React.FormEvent) => void; filter: string; setFilter: (value: string) => void;
  privacyFilter: string; setPrivacyFilter: (value: string) => void; loading: boolean; online: boolean;
  user: User | null; busy: boolean; setModal: (value: Modal) => void;
  mutate: (action: string, params?: Record<string, unknown>, success?: string) => Promise<void>;
  openRoom: (room: Room) => Promise<void>;
};

export function RoomsOverview(props: Props) {
  const { isAdmin, rooms, visibleRooms, roomQuery, setRoomQuery, query, setQuery, doSearch,
    filter, setFilter, privacyFilter, setPrivacyFilter, loading, online, user, busy, setModal,
    mutate, openRoom } = props;
  return (
<>
              <div className="page-heading">
                <div>
                  <h1>{isAdmin ? "Tổng quan quản trị" : "Phòng đấu giá"}</h1>
                  {isAdmin && <p>Theo dõi hoạt động các phòng và điều phối hàng đợi đấu giá.</p>}
                </div>
                {isAdmin && (
                  <button className="button" onClick={() => setModal("room")}>
                    <Plus size={18} /> Tạo phòng đấu giá
                  </button>
                )}
              </div>
              {isAdmin && (
                <section className="admin-summary" aria-label="Số liệu quản trị">
                  <article className="admin-stat">
                    <span>Tổng số phòng</span>
                    <strong>{rooms.length}</strong>
                    <small>Phòng trong hệ thống</small>
                  </article>
                  <article className="admin-stat">
                    <span>Đang đấu giá</span>
                    <strong>{rooms.reduce((total, r) => total + r.live, 0)}</strong>
                    <small>Vật phẩm trên sàn</small>
                  </article>
                  <article className="admin-stat">
                    <span>Trong hàng đợi</span>
                    <strong>{rooms.reduce((total, r) => total + r.queued, 0)}</strong>
                    <small>Chờ mở phiên</small>
                  </article>
                  <article className="admin-stat">
                    <span>Đã hoàn tất</span>
                    <strong>{rooms.reduce((total, r) => total + r.sold, 0)}</strong>
                    <small>Vật phẩm đã chốt</small>
                  </article>
                </section>
              )}
              <section id="room-list">
                <div className="section-heading">
                  <div>
                      <h2>
                      {isAdmin ? "Quản lý phòng đấu giá" : "Danh sách phòng"}{" "}
                      <span className="count-pill">{visibleRooms.length}/{rooms.length}</span>
                    </h2>
                  </div>
                  <label className="inline-search">
                    <Search size={16} />
                    <input aria-label="Tìm phòng đấu giá" placeholder="Tìm phòng..." value={roomQuery} onChange={(e) => setRoomQuery(e.target.value)} />
                    {roomQuery && <button type="button" aria-label="Xóa tìm kiếm phòng" onClick={() => setRoomQuery("")}><X size={14} /></button>}
                  </label>
                  <form className="search-box" onSubmit={doSearch}>
                    <Search size={17} />
                    <input
                      aria-label="Tìm vật phẩm"
                      placeholder="Tìm kiếm vật phẩm..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <button title="Tìm kiếm">
                      <ArrowRight size={17} />
                    </button>
                  </form>
                </div>
                <div className="filters">
                  {(isAdmin ? [
                    ["all", "Tất cả phòng"],
                    ["live", "Đang diễn ra"],
                    ["waiting", "Đang chờ vật phẩm"],
                  ] : [
                    ["all", "Tất cả phòng"],
                    ["live", "Đang diễn ra"],
                    ["mine", "Phòng đang tham gia"],
                    ["private", "Phòng riêng tư"],
                  ]).map(([k, l]) => (
                    <button
                      className={filter === k ? "selected" : ""}
                      onClick={() => setFilter(k)}
                      key={k}
                    >
                      {k === "live" && <span className="dot green" />}
                      {l}
                      {k === "all" && <span>{rooms.length}</span>}
                    </button>
                  ))}
                  {isAdmin && (
                    <label className="visibility-filter">
                      <span>Loại phòng</span>
                      <select aria-label="Lọc loại phòng" value={privacyFilter} onChange={(e) => setPrivacyFilter(e.target.value)}>
                        <option value="all">Tất cả</option>
                        <option value="public">Công khai</option>
                        <option value="private">Riêng tư</option>
                      </select>
                    </label>
                  )}
                </div>
                {loading ? (
                  <div className="empty-state">
                    <Radio />
                    <h3>Đang kết nối đến sàn đấu giá…</h3>
                  </div>
                ) : visibleRooms.length ? (
                  <div className="room-grid">
                    {visibleRooms.map((r) => (
                      <article className="room-card" key={r.id}>
                        <div className="room-cover">
                          <span className={`badge ${r.live ? "live" : ""}`}>
                            {r.live ? (
                              <>
                                <span className="dot green" /> Đang diễn ra
                              </>
                            ) : r.queued ? (
                              "Sắp diễn ra"
                            ) : (
                              "Chờ vật phẩm"
                            )}
                          </span>
                          {!!r.private && (
                            <span
                              className="lock-badge"
                              title="Phòng có mật khẩu"
                            >
                              <LockKeyhole size={15} />
                            </span>
                          )}
                        </div>
                        <div className="room-body">
                          <div className="card-eyebrow">
                            PHÒNG #{String(r.id).padStart(3, "0")}{" "}
                            <span>{r.private ? "RIÊNG TƯ" : "CÔNG KHAI"}</span>
                          </div>
                          <h3>{r.name}</h3>
                          <p>
                            {r.description ||
                              "Một bộ sưu tập mới đang chờ bạn khám phá."}
                          </p>
                          <div className="room-meta">
                            <span>
                              <Users size={15} />
                              {r.members} thành viên
                            </span>
                            <span>
                              <Package size={15} />
                              {r.queued} đang chờ
                            </span>
                          </div>
                          <div className="room-footer">
                            <span className="owner-avatar">
                              {r.owner_name.charAt(0)}
                            </span>
                            <span>
                              {r.owner_name}
                              <small>Quản trị viên</small>
                            </span>
                            {isAdmin && !r.live && !r.sold && (
                              <button
                                className="room-delete-button"
                                title="Xóa phòng chưa diễn ra đấu giá"
                                aria-label={`Xóa phòng ${r.name}`}
                                disabled={busy}
                                onClick={() => {
                                  if (window.confirm(`Xóa phòng “${r.name}” cùng các vật phẩm còn trong hàng đợi? Phòng đã có phiên đấu giá sẽ được giữ lại.`)) {
                                    void mutate("delete_room", { room_id: r.id }, "Đã xóa phòng đấu giá");
                                  }
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                            <button onClick={() => void openRoom(r)}>
                              <span>
                                {isAdmin
                                  ? "Quản lý phòng"
                                  : user?.room_id === r.id
                                  ? "Vào lại phòng"
                                  : "Vào phòng"}
                              </span>
                              <ArrowUpRight size={16} />
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <DoorOpen />
                    <h3>
                          {roomQuery && online
                            ? "Không tìm thấy phòng phù hợp"
                            : !online
                        ? "Không thể tải phòng đấu giá"
                        : "Chưa có phòng đấu giá"}
                    </h3>
                    <p>
                      {!online
                        ? "Vui lòng kiểm tra kết nối và thử lại."
                          : roomQuery
                            ? "Thử tên phòng, mô tả hoặc mã phòng khác."
                            : isAdmin
                          ? "Tạo phòng để mở phiên đấu giá đầu tiên."
                          : "Quản trị viên sẽ bổ sung phòng đấu giá."}
                    </p>
                    {isAdmin && (
                      <button
                        className="button"
                        onClick={() => setModal("room")}
                      >
                        <Plus size={17} />
                        Tạo phòng đầu tiên
                      </button>
                    )}
                  </div>
                )}
              </section>
            </>
  );
}
