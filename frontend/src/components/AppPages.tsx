import React from "react";
import { ArrowRight, ArrowUpRight, Ban, Camera, Check, CheckCircle2, ChevronLeft, CircleHelp, DoorOpen, Hammer, History, ListOrdered, LockKeyhole, LogOut, Pencil, Plus, Search, ShieldCheck, Trash2, Trophy, UserRound, Users, Wallet, X } from "lucide-react";
import { Art } from "./Art";
import { SignIn } from "./SignIn";
import { defaultImage } from "../item-images";
import type { Event, Item, ManagedUser, Modal, Room, User, UserProfile } from "../types";
import { actionLabel } from "../types";
import { date, duration, money, stateLabel } from "../utils";

type Props = {
  page: string; results: Item[]; query: string; setQuery: (value: string) => void;
  from: string; to: string; setFrom: (value: string) => void; setTo: (value: string) => void;
  doSearch: (event?: React.FormEvent) => void; user: User | null; isAdmin: boolean;
  managedUsers: ManagedUser[]; userQuery: string; setUserQuery: (value: string) => void;
  visibleUsers: ManagedUser[];
  profile: UserProfile | null; profileId: number | null; navigate: (page: string, roomId?: number | null, query?: string, profileId?: number | null) => void;
  history: Item[]; won: Item[]; spent: number; itemFilter: string; setItemFilter: (value: string) => void;
  itemQuery: string; setItemQuery: (value: string) => void; visibleHistory: Item[];
  logs: Event[]; rooms: Room[]; historyRoomFilter: number; setHistoryRoomFilter: (value: number) => void;
  accountTab: string; setAccountTab: (value: string) => void; mutate: (action: string, params?: Record<string, unknown>, success?: string) => Promise<void>;
  busy: boolean; refresh: () => Promise<void>; setModal: (value: Modal) => void;
  openRoom: (room: Room) => Promise<void>; setTargetItem: (item: Item | null) => void;
  setTargetRoom: (room: Room | null) => void; setImageChoice: (value: string) => void;
  notify: (text: string, error?: boolean) => void; setBusy: (value: boolean) => void;
  api: (action: string, params?: Record<string, unknown>) => Promise<unknown>;
};

export function AppPages(props: Props) {
  const { page, results, query, setQuery, from, to, setFrom, setTo, doSearch, user, isAdmin,
    managedUsers, userQuery, setUserQuery, visibleUsers, profile, profileId, navigate, history,
    won, spent, itemFilter, setItemFilter, itemQuery, setItemQuery, visibleHistory, logs, rooms,
    historyRoomFilter, setHistoryRoomFilter, accountTab, setAccountTab, mutate, busy, refresh,
    setModal, openRoom, setTargetItem, setTargetRoom, setImageChoice, notify, setBusy, api } = props;
  return (
    <>
          {page === "search" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    Tìm kiếm vật phẩm<span>.</span>
                  </h1>
                  <p>Tìm theo tên, mô tả và khoảng thời gian dự kiến.</p>
                </div>
              </div>
              <form className="panel search-form" onSubmit={doSearch}>
                <label>
                  Từ khóa
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tên hoặc mô tả vật phẩm"
                  />
                </label>
                <label>
                  Từ thời gian
                  <input
                    type="datetime-local"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Đến thời gian
                  <input
                    type="datetime-local"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <button className="button">
                  <Search size={17} />
                  Tìm kiếm
                </button>
              </form>
              <p className="muted">
                {results.length} kết quả · Phòng riêng chỉ hiển thị cho chủ
                phòng và thành viên.
              </p>
              <div className="result-grid">
                {results.map((i) => (
                  <article className="panel result-card" key={i.id}>
                    <Art item={i} />
                    <div>
                      <span
                        className={`badge ${i.status === "live" ? "live" : ""}`}
                      >
                        {stateLabel[i.status]}
                      </span>
                      <h3>{i.name}</h3>
                      <p>{i.description}</p>
                      <strong>{money(i.current_price)}</strong>
                      <small>
                        {i.room_name} · {date(i.scheduled_at)}
                      </small>
                      <button
                        className="button secondary"
                        onClick={() => {
                          const r = rooms.find((r) => r.id === i.room_id);
                          if (r) void openRoom(r);
                        }}
                      >
                        {i.status === "live"
                          ? user?.room_id === i.room_id
                            ? "Đặt giá trong phòng"
                            : "Tham gia để đặt giá"
                          : i.status === "queued"
                            ? user?.room_id === i.room_id
                              ? "Theo dõi hàng đợi"
                              : "Tham gia và chờ đấu giá"
                            : "Xem kết quả trong phòng"}
                        <ArrowUpRight size={16} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              {!results.length && (
                <div className="empty-state">
                  <Search />
                  <h3>Chưa tìm thấy vật phẩm</h3>
                  <p>Thử từ khóa khác hoặc mở rộng khoảng thời gian.</p>
                </div>
              )}
            </>
          )}
          {page === "users" && isAdmin && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Quản lý người dùng</h1>
                  <p>Xem hồ sơ và hoạt động đấu giá; khóa tài khoản sẽ thu hồi session, ngắt kết nối trực tiếp.</p>
                </div>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Tài khoản</h2>
                  <label className="inline-search compact-search">
                    <Search size={15} />
                    <input aria-label="Tìm tài khoản" placeholder="Tên hoặc username..." value={userQuery} onChange={(e) => setUserQuery(e.target.value)} />
                    {userQuery && <button type="button" aria-label="Xóa tìm kiếm tài khoản" onClick={() => setUserQuery("")}><X size={14} /></button>}
                  </label>
                  <span className="count-pill">{visibleUsers.length}/{managedUsers.length}</span>
                </div>
                {visibleUsers.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Người dùng</th><th>Phòng</th><th>Lượt đặt giá</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
                      <tbody>{visibleUsers.map((member) => (
                        <tr key={member.id}>
                          <td><button className="text-link" onClick={() => navigate("profile", null, undefined, member.id)}>{member.display_name}</button><small className="user-handle">@{member.username}</small></td>
                          <td>{member.room_id ? `#${member.room_id}` : "—"}</td>
                          <td>{member.bids}</td>
                          <td><span className={`badge ${member.blocked ? "" : "live"}`}>{member.role === "admin" ? "Quản trị viên" : member.blocked ? "Đã khóa" : "Đang hoạt động"}</span></td>
                          <td className="user-actions">
                            <button className="text-button" onClick={() => navigate("profile", null, undefined, member.id)}>Hồ sơ</button>
                            {member.role !== "admin" && <button className={`text-button ${member.blocked ? "" : "danger-text"}`} onClick={() => {
                              const next = member.blocked ? 0 : 1;
                              const verb = next ? "Khóa" : "Mở khóa";
                              if (window.confirm(`${verb} tài khoản ${member.display_name}?${next ? " Các phiên đang hoạt động sẽ bị ngắt ngay." : ""}`)) {
                                void mutate("block_user", { user_id: member.id, blocked: next }, next ? "Đã khóa và ngắt phiên người dùng" : "Đã mở khóa tài khoản");
                              }
                            }}>{member.blocked ? "Mở khóa" : "Khóa tài khoản"}</button>}
                          </td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <p className="panel-empty">{userQuery ? "Không tìm thấy tài khoản phù hợp." : "Chưa có tài khoản để hiển thị."}</p>}
              </section>
            </>
          )}
          {page === "profile" && profile && (
            <>
              <button className="back-link" onClick={() => navigate(isAdmin ? "users" : "history")}><ChevronLeft size={17} /> Quay lại</button>
              <div className="page-heading profile-heading">
                <div className="profile-identity">
                  <span className="avatar big">{profile.user[0]?.display_name.charAt(0).toUpperCase()}</span>
                  <div><div className="eyebrow">HỒ SƠ NGƯỜI DÙNG</div><h1>{profile.user[0]?.display_name}</h1><p>@{profile.user[0]?.username} · {profile.user[0]?.role === "admin" ? "Quản trị viên" : "Thành viên từ " + date(profile.user[0]?.created_at || 0)}</p></div>
                </div>
                {isAdmin && profile.user[0]?.role !== "admin" && (
                  <button className={`button ${profile.user[0]?.blocked ? "secondary" : "danger-outline"}`} onClick={() => {
                    const next = profile.user[0]?.blocked ? 0 : 1;
                    if (window.confirm(`${next ? "Khóa" : "Mở khóa"} tài khoản này?${next ? " Session đang hoạt động sẽ bị thu hồi ngay." : ""}`)) {
                      void mutate("block_user", { user_id: profile.user[0]?.id, blocked: next }, next ? "Đã khóa và ngắt phiên người dùng" : "Đã mở khóa tài khoản");
                    }
                  }}>{profile.user[0]?.blocked ? "Mở khóa tài khoản" : "Khóa tài khoản"}</button>
                )}
              </div>
              {profile.user[0]?.blocked ? <div className="warning">Tài khoản này đang bị khóa. Mọi phiên đăng nhập đã bị thu hồi.</div> : null}
              <section className="stats-grid profile-stats">
                <article className="admin-stat"><span>Vật phẩm liên quan</span><strong>{profile.items.length}</strong><small>Đã bán, đang bán hoặc đã tham gia</small></article>
                <article className="admin-stat"><span>Đã thắng</span><strong>{profile.items.filter((item) => item.status === "sold" && item.winner_id === profile.user[0]?.id).length}</strong><small>Phiên chốt thành công</small></article>
                <article className="admin-stat"><span>Đang tham gia</span><strong>{profile.items.filter((item) => item.status === "live" && item.winner_id === profile.user[0]?.id).length}</strong><small>Đang dẫn đầu</small></article>
              </section>
              <section className="panel">
                <div className="panel-heading"><h2>Lịch sử đấu giá</h2><span className="count-pill">{profile.items.length}</span></div>
                {profile.items.length ? <div className="table-wrap"><table><thead><tr><th>Vật phẩm / Phòng</th><th>Trạng thái</th><th>Giá</th><th>Vai trò</th><th>Hồ sơ phòng</th></tr></thead><tbody>{profile.items.map((item) => <tr key={item.id}>
                  <td><div className="table-item"><Art item={item} /><div><strong>{item.name}</strong><small>{item.room_name}</small></div></div></td>
                  <td><span className={`badge ${item.status === "sold" || item.status === "live" ? "live" : ""}`}>{stateLabel[item.status]}</span></td>
                  <td>{money(item.current_price)}</td>
                  <td>{item.seller_id === profile.user[0]?.id ? "Người bán" : item.winner_id === profile.user[0]?.id ? "Người thắng" : "Người tham gia"}</td>
                  <td><button className="text-button" onClick={() => { const found = rooms.find((r) => r.id === item.room_id); if (found) void openRoom(found); }}>Mở phòng</button></td>
                </tr>)}</tbody></table></div> : <p className="panel-empty">Người dùng chưa có hoạt động đấu giá.</p>}
              </section>
            </>
          )}
          {page === "history" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    {isAdmin ? "Danh sách vật phẩm" : "Thống kê đấu giá"}<span>.</span>
                  </h1>
                  <p>
                    {isAdmin
                      ? "Theo dõi toàn bộ vật phẩm trong các phòng và trạng thái bán."
                      : "Theo dõi những phiên đã tham gia và vật phẩm bạn đăng bán."}
                  </p>
                </div>
                {isAdmin && (
                  <button className="button" onClick={() => { setTargetItem(null); setTargetRoom(null); setImageChoice(""); setModal("item"); }}>
                    <Plus size={17} /> Thêm vật phẩm
                  </button>
                )}
              </div>
              {!user ? (
                <SignIn onClick={() => setModal("login")} />
              ) : (
                <>
                  {!isAdmin && <div className="stats-grid history-stats">
                    {[
                      {
                        label: "Phiên đã tham gia",
                        value: history.filter((i) => i.seller_id !== user.id)
                          .length,
                        icon: Hammer,
                      },
                      {
                        label: "Vật phẩm thắng",
                        value: won.length,
                        icon: Trophy,
                      },
                      {
                        label: "Tổng giá trị đã thắng",
                        value: money(spent),
                        icon: Wallet,
                      },
                    ].map((s) => (
                      <div className="stat" key={s.label}>
                        <span className="stat-icon">
                          <s.icon size={21} />
                        </span>
                        <div>
                          <span>{s.label}</span>
                          <strong>{s.value}</strong>
                        </div>
                      </div>
                    ))}
                  </div>}
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>{isAdmin ? "Kho vật phẩm" : "Tất cả vật phẩm"}</h2>
                      <label className="inline-search compact-search">
                        <Search size={15} />
                        <input aria-label="Tìm vật phẩm" placeholder="Tên vật phẩm, phòng..." value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} />
                        {itemQuery && <button type="button" aria-label="Xóa tìm kiếm vật phẩm" onClick={() => setItemQuery("")}><X size={14} /></button>}
                      </label>
                      <span className="count-pill">{visibleHistory.length}</span>
                    </div>
                    {isAdmin && (
                      <div className="filters inventory-filters" aria-label="Lọc trạng thái vật phẩm">
                        {[
                          ["all", "Tất cả"],
                          ["queued", "Đang chờ"],
                          ["live", "Đang đấu giá"],
                          ["sold", "Đã bán"],
                          ["unsold", "Chưa bán"],
                        ].map(([key, label]) => (
                          <button key={key} className={itemFilter === key ? "selected" : ""} onClick={() => setItemFilter(key)}>
                            {label}
                            {key === "all" && <span>{history.length}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {visibleHistory.length ? (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Vật phẩm / Phòng</th>
                              <th>{isAdmin ? "Người bán" : "Vai trò"}</th>
                              <th>Trạng thái</th>
                              <th>Giá cuối / hiện tại</th>
                              <th>{isAdmin ? "Thao tác" : "Kết quả của bạn"}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleHistory.map((i) => (
                              <tr key={i.id}>
                                <td>
                                  <div className="table-item">
                                    <Art item={i} />
                                    <div><strong>{i.name}</strong><small>{i.room_name}</small></div>
                                  </div>
                                </td>
                                <td>
                                  {isAdmin ? (
                                    <button className="text-link" onClick={() => navigate("profile", null, undefined, i.seller_id)}>{i.seller_name}</button>
                                  ) : i.seller_id === user.id
                                    ? "Người bán"
                                    : i.my_bid != null ? "Người đặt giá" : "Người tham gia"}
                                </td>
                                <td>
                                  <span
                                    className={`badge ${i.status === "live" ? "live" : ""}`}
                                  >
                                    {stateLabel[i.status]}
                                  </span>
                                </td>
                                <td className="money-cell">
                                  {money(i.current_price)}
                                </td>
                                <td>
                                  {isAdmin ? (
                                    <div className="inventory-actions">
                                      {i.status === "queued" && (
                                        <button className="icon-button" title="Sửa thông tin vật phẩm" aria-label={`Sửa ${i.name}`} onClick={() => { setTargetItem(i); setImageChoice(i.image_key || defaultImage(i.category)); setModal("edit_item"); }}><Pencil size={16} /></button>
                                      )}
                                      {i.status === "queued" && (
                                        <button className="icon-button" title="Đổi ảnh minh họa" aria-label={`Đổi ảnh ${i.name}`} onClick={() => { setTargetItem(i); setImageChoice(i.image_key || defaultImage(i.category)); setModal("image"); }}><Camera size={16} /></button>
                                      )}
                                      {i.status === "queued" && (
                                        <button className="icon-button" title="Xóa khỏi hàng đợi" aria-label={`Xóa ${i.name}`} onClick={() => { setTargetItem(i); setModal("delete"); }}><Trash2 size={16} /></button>
                                      )}
                                      {i.status === "live" && <span className="muted">Đang mở phiên</span>}
                                    </div>
                                  ) : i.seller_id === user.id ? (
                                    i.status === "sold" ? (
                                      "Đã bán"
                                    ) : (
                                      "—"
                                    )
                                  ) : i.my_bid == null ? (
                                    "Chưa đặt giá"
                                  ) : i.status === "sold" ? (
                                    i.winner_id === user.id ? (
                                      <span className="won">
                                        <Trophy size={15} />
                                        Thắng đấu giá
                                      </span>
                                    ) : (
                                      "Chưa thắng"
                                    )
                                  ) : i.status === "live" ? (
                                    i.winner_id === user.id ? (
                                      "Đang dẫn đầu"
                                    ) : (
                                      "Đang tham gia"
                                    )
                                  ) : i.reason === "limit_exceeded" ? (
                                    "Không đủ hạn mức khi chốt"
                                  ) : (
                                    "Đã kết thúc"
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="empty-state">
                        <History />
                        <h3>{itemQuery ? "Không tìm thấy vật phẩm phù hợp" : isAdmin ? "Không có vật phẩm ở trạng thái này" : "Lịch sử của bạn đang chờ chương đầu tiên"}</h3>
                        <p>{itemQuery ? "Thử tên vật phẩm hoặc phòng khác." : isAdmin ? "Thử chọn trạng thái khác hoặc thêm vật phẩm vào một phòng." : "Tham gia một phòng và đặt lượt giá đầu tiên."}</p>
                        <button
                          className="button"
                          onClick={() => navigate("rooms")}
                        >
                          Khám phá phòng
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
          {page === "activity" && (
            <>
              <div className="page-heading">
                <h1>Nhật ký hoạt động</h1>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <h2>
                    <History size={18} />
                    Nhật ký hoạt động
                  </h2>
                  <button
                    className="text-button"
                    onClick={() => void refresh()}
                  >
                    Làm mới
                  </button>
                </div>
                {user ? (
                  logs.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Thời gian</th>
                            <th>Hành động</th>
                            <th>Phòng</th>
                            <th>Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody>
                          {logs.map((l) => (
                            <tr key={l.id}>
                              <td>{date(l.created_at)}</td>
                              <td>
                                <span>
                                  {actionLabel[l.action] || "Hoạt động"}
                                </span>
                              </td>
                              <td>{l.room_id ? `#${l.room_id}` : "—"}</td>
                              <td>{l.detail || "Thao tác đã được ghi nhận"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="panel-empty">Chưa có nhật ký.</p>
                  )
                ) : (
                  <p className="panel-empty">
                    Đăng nhập để xem nhật ký của bạn và các phòng bạn quản lý.
                  </p>
                )}
              </section>
            </>
          )}
          {page === "admin_history" && isAdmin && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Lịch sử hoạt động<span>.</span></h1>
                  <p>Theo dõi các thao tác chính và thông báo hệ thống theo dòng thời gian.</p>
                </div>
              </div>
              <section className="panel admin-timeline-panel">
                <div className="panel-heading">
                  <h2><ListOrdered size={18} /> Dòng thời gian</h2>
                  <div className="timeline-controls">
                    <label>
                      Lọc theo phòng
                      <select value={historyRoomFilter} onChange={(e) => setHistoryRoomFilter(Number(e.target.value))}>
                        <option value={0}>Tất cả phòng</option>
                        {rooms.map((r) => <option key={r.id} value={r.id}>#{r.id} · {r.name}</option>)}
                      </select>
                    </label>
                    <button className="text-button" onClick={() => void refresh()}>Làm mới</button>
                  </div>
                </div>
                {logs.length ? <ol className="admin-timeline">
                  {logs.map((event) => <li key={event.id}>
                    <span className={`timeline-marker ${["ITEM_STARTED", "ITEM_ENDED", "ENDING_SOON"].includes(event.action) ? "system" : ""}`} />
                    <div className="timeline-entry">
                      <div className="timeline-entry-top">
                        <strong>{actionLabel[event.action] || event.action}</strong>
                        <time>{date(event.created_at)}</time>
                      </div>
                      <p>{event.detail || "Không có mô tả chi tiết."}</p>
                      <small>
                        Người thực hiện: <b>{event.user_name || "Hệ thống"}</b>
                        {event.room_id ? <> · Phòng: <button className="text-link" onClick={() => navigate("rooms", event.room_id!)}>#{event.room_id} {event.room_name || ""}</button></> : " · Toàn hệ thống"}
                      </small>
                    </div>
                  </li>)}
                </ol> : <p className="panel-empty">Chưa có thao tác chính hoặc thông báo trong bộ lọc này.</p>}
              </section>
            </>
          )}
          {page === "account" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    Tài khoản của tôi<span>.</span>
                  </h1>
                  <p>Quản lý danh tính và phiên tham gia đấu giá.</p>
                </div>
              </div>
              {!user ? (
                <SignIn onClick={() => setModal("login")} />
              ) : (
                <>
                <div className="account-tabs" role="tablist" aria-label="Nội dung tài khoản">
                  <button role="tab" aria-selected={accountTab === "profile"} className={accountTab === "profile" ? "account-tab active" : "account-tab"} onClick={() => {
                    window.history.pushState({}, "", "/account");
                    setAccountTab("profile");
                  }}>Hồ sơ</button>
                  <button role="tab" aria-selected={accountTab === "activity"} className={accountTab === "activity" ? "account-tab active" : "account-tab"} onClick={() => {
                    window.history.pushState({}, "", "/account/activity");
                    setAccountTab("activity");
                  }}>Nhật ký hoạt động</button>
                </div>
                {accountTab === "profile" ? <div className="account-grid">
                  <section className="panel account-panel">
                    <span className="avatar big">
                      {user.display_name.charAt(0)}
                    </span>
                    <h2>{user.display_name}</h2>
                    <p>
                      @{user.username} ·{" "}
                      {isAdmin ? "Quản trị viên" : "Người tham gia"} #{user.id}
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void mutate(
                          "profile",
                          {
                            display_name: new FormData(e.currentTarget).get(
                              "display_name",
                            ),
                          },
                          "Đã cập nhật tên hiển thị",
                        );
                      }}
                    >
                      <label>
                        Tên hiển thị
                        <input
                          name="display_name"
                          defaultValue={user.display_name}
                          required
                          maxLength={40}
                        />
                      </label>
                      <button className="button" disabled={busy}>
                        Lưu thay đổi
                        <Check size={16} />
                      </button>
                    </form>
                    <form
                      className="password-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (busy) return;
                        const form = e.currentTarget;
                        const fields = new FormData(form);
                        const currentPassword = String(fields.get("current_password") || "");
                        const newPassword = String(fields.get("new_password") || "");
                        const confirmPassword = String(fields.get("confirm_password") || "");
                        if (newPassword !== confirmPassword) {
                          notify("Mật khẩu mới nhập lại chưa khớp", true);
                          return;
                        }
                        setBusy(true);
                        try {
                          await api("change_password", {
                            current_password: currentPassword,
                            new_password: newPassword,
                          });
                          form.reset();
                          notify("Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.");
                          await refresh();
                        } catch (error) {
                          notify((error as Error).message, true);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <h3>Đổi mật khẩu</h3>
                      <label>
                        Mật khẩu hiện tại
                        <input name="current_password" type="password" autoComplete="current-password" minLength={8} maxLength={128} required />
                      </label>
                      <label>
                        Mật khẩu mới
                        <input name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
                      </label>
                      <label>
                        Nhập lại mật khẩu mới
                        <input name="confirm_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
                      </label>
                      <button className="button secondary" disabled={busy}>Cập nhật mật khẩu</button>
                    </form>
                  </section>
                  {!isAdmin && (
                    <section className="panel account-panel">
                      <h2>
                        <Wallet size={20} /> Hạn mức chi tiêu
                      </h2>
                      <dl className="budget-summary">
                        <div>
                          <dt>Hạn mức tổng</dt>
                          <dd>{money(user.spending_limit)}</dd>
                        </div>
                        <div>
                          <dt>Đã sử dụng</dt>
                          <dd>{money(user.spent)}</dd>
                        </div>
                        <div>
                          <dt>Còn lại</dt>
                          <dd>{money(user.remaining_limit)}</dd>
                        </div>
                      </dl>
                      <p>
                        Chỉ trừ hạn mức khi mua ngay hoặc thắng đấu giá được
                        chốt. Đặt giá chưa trừ hạn mức.
                      </p>
                      <form
                        key={user.spending_limit}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void mutate(
                            "set_limit",
                            {
                              spending_limit: Number(
                                new FormData(e.currentTarget).get(
                                  "spending_limit",
                                ),
                              ),
                            },
                            "Đã cập nhật hạn mức chi tiêu",
                          );
                        }}
                      >
                        <label>
                          Hạn mức tổng mới (₫)
                          <input
                            name="spending_limit"
                            type="number"
                            min={user.spent}
                            max={1000000000000}
                            step={1}
                            defaultValue={user.spending_limit}
                            required
                          />
                        </label>
                        {!!user.leading && (
                          <small>
                            Bạn đang dẫn đầu. Hạn mức mới cần đủ phần đã sử dụng
                            và giá đang dẫn đầu.
                          </small>
                        )}
                        <button className="button" disabled={busy}>
                          Lưu hạn mức <Check size={16} />
                        </button>
                      </form>
                    </section>
                  )}
                  {!isAdmin && <section className="panel account-panel">
                    <h2>
                      <ShieldCheck size={20} />
                      Phòng đang tham gia
                    </h2>
                    <div className="info-note">
                      <DoorOpen size={18} />
                      {user.room_id
                        ? `Đang tham gia phòng #${user.room_id}`
                        : "Bạn chưa tham gia phòng nào"}
                    </div>
                    {!!user.leading && (
                      <div className="warning">
                        Bạn đang dẫn đầu. Chỉ được rời phòng sau khi bị vượt giá
                        hoặc đã chốt kết quả.
                      </div>
                    )}
                    {user.room_id && (
                      <button
                        className="button secondary"
                        disabled={busy || !!user.leading}
                        onClick={() => void mutate("leave", {}, "Đã rời phòng")}
                      >
                        Rời phòng hiện tại
                        <LogOut size={16} />
                      </button>
                    )}
                  </section>}
                </div>
                : <section className="panel account-activity">
                  <div className="panel-heading">
                    <h2><History size={18} /> Hoạt động gần đây</h2>
                    <button className="text-button" onClick={() => void refresh()}>Làm mới</button>
                  </div>
                  {logs.length ? <div className="table-wrap"><table>
                    <thead><tr><th>Thời gian</th><th>Hành động</th><th>Phòng</th><th>Chi tiết</th></tr></thead>
                    <tbody>{logs.map((l) => <tr key={l.id}>
                      <td>{date(l.created_at)}</td>
                      <td><span>{actionLabel[l.action] || "Hoạt động"}</span></td>
                      <td>{l.room_id ? `#${l.room_id}` : "—"}</td>
                      <td>{l.detail || "Thao tác đã được ghi nhận"}</td>
                    </tr>)}</tbody>
                  </table></div> : <p className="panel-empty">Chưa có nhật ký hoạt động.</p>}
                </section>}
                </>
              )}
            </>
          )}
    </>
  );
}
