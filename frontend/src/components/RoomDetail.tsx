import React from "react";
import { ArrowRight, ArrowUpRight, Bell, Camera, Check, CheckCircle2, ChevronLeft, Clock3, Hammer, History, ListOrdered, LogOut, Package, Pause, Pencil, Play, Plus, Radio, ShieldCheck, Trash2, Trophy, Users, Wallet, Zap } from "lucide-react";
import { Art } from "./Art";
import { defaultImage } from "../item-images";
import type { Detail, Item, Modal, Room, User } from "../types";
import { date, dateTimeRange, duration, money, stateLabel } from "../utils";

type Props = {
  selected: number; room: Room | undefined; user: User | null; isAdmin: boolean; busy: boolean;
  detail: Detail | null; live: Item | undefined; queued: Item[]; remaining: number; amount: string;
  now: number; queueEstimates: Map<number, { start: number; end: number }>;
  navigate: (page: string, roomId?: number | null, searchQuery?: string, profileId?: number | null) => void;
  setAmount: (value: string) => void;
  setTargetItem: (item: Item | null) => void; setTargetRoom: (room: Room | null) => void;
  setImageChoice: (value: string) => void; setModal: (value: Modal) => void;
  mutate: (action: string, params?: Record<string, unknown>, success?: string) => Promise<void>;
};

export function RoomDetail(props: Props) {
  const { selected, room, user, isAdmin, busy, detail, live, queued, remaining, amount, now,
    queueEstimates, navigate, setAmount, setTargetItem, setTargetRoom, setImageChoice, setModal, mutate } = props;
  return (
<>
              <button
                className="back-link"
                onClick={() => navigate("rooms")}
              >
                <ChevronLeft size={17} />
                Tất cả phòng đấu giá
              </button>
              <div className="page-heading room-heading">
                <div>
                  <div className="eyebrow">
                    PHÒNG #{String(selected).padStart(3, "0")} ·{" "}
                    {room?.private ? "RIÊNG TƯ" : "CÔNG KHAI"}
                  </div>
                  <h1>{room?.name}</h1>
                  <p>{room?.description}</p>
                </div>
                <div className="button-row">
                  {!isAdmin && (user?.room_id === selected ? (
                    <>
                      <button
                        className="button secondary"
                        disabled={busy || !!user.leading}
                        title={
                          user.leading
                            ? "Chờ bị vượt giá hoặc chốt kết quả để rời phòng"
                            : "Rời phòng"
                        }
                        onClick={() => void mutate("leave", {}, "Đã rời phòng")}
                      >
                        <LogOut size={16} />
                        Rời phòng
                      </button>
                    </>
                  ) : (
                    <button
                      className="button"
                      onClick={() => {
                        if (!user) {
                          setModal("login");
                          return;
                        }
                        if (room) {
                          setTargetRoom(room);
                          setModal("join");
                        }
                      }}
                    >
                      Tham gia phòng
                    </button>
                  ))}
                  {user && (isAdmin || user.room_id === selected) && (
                    <button className="button" onClick={() => { setTargetItem(null); setTargetRoom(room || null); setImageChoice(""); setModal("item"); }}>
                      <Plus size={17} /> {isAdmin ? "Thêm vật phẩm" : "Đăng bán vật phẩm"}
                    </button>
                  )}
                </div>
              </div>
              {!detail ? (
                <div className="empty-state">
                  <Radio />
                  <h3>Đang tải thông tin phòng…</h3>
                </div>
              ) : (
                <>
                  <div className="detail-grid">
                    <section className="auction-panel">
                      <div className="panel-heading">
                        <h2>
                          <Radio size={18} /> Sàn đấu giá trực tiếp
                        </h2>
                        <span className={`badge ${live ? "live" : ""}`}>
                          {live ? "LIVE" : "ĐANG CHỜ"}
                        </span>
                      </div>
                      {live ? (
                        <>
                          <Art item={live} large />
                          <div className="auction-info">
                            <div className="eyebrow">
                              {live.category || "VẬT PHẨM"} · #{live.id}
                            </div>
                            <h2>{live.name}</h2>
                            <p>{live.description}</p>
                            <div className="seller-line">
                              <span className="owner-avatar">
                                {live.seller_name.charAt(0)}
                              </span>
                              Người bán <button className="text-link" onClick={() => navigate("profile", null, undefined, live.seller_id)}>{live.seller_name}</button>
                              <ShieldCheck size={15} />
                            </div>
                            <div className="price-grid">
                              <div>
                                <span>Giá hiện tại</span>
                                <strong>{money(live.current_price)}</strong>
                                <small>
                                  {live.winner_name && live.winner_id ? (
                                    <><button className="text-link" onClick={() => navigate("profile", null, undefined, live.winner_id!)}>{live.winner_name}</button> đang dẫn đầu</>
                                  ) : "Chưa có lượt đặt giá"}
                                </small>
                              </div>
                              <div
                                className={
                                  remaining <= 30
                                    ? "countdown urgent"
                                    : "countdown"
                                }
                              >
                                <span>
                                  <Clock3 size={14} />
                                  Thời gian còn lại
                                </span>
                                <strong>{duration(remaining)}</strong>
                                <small>
                                  {remaining <= 30
                                    ? "Giá mới sẽ đặt lại 30 giây"
                                    : ""}
                                </small>
                              </div>
                            </div>
                            {remaining <= 30 && (
                              <div className="warning">
                                <Clock3 size={16} />
                                Phiên sắp kết thúc. Lượt đặt giá hợp lệ sẽ đặt
                                lại thời gian về 30 giây.
                              </div>
                            )}
                            {isAdmin ? (
                              <div className="info-note">
                                <ShieldCheck size={18} />
                                Bạn đang quản trị phiên đấu giá. Theo dõi giá và
                                kết quả tại đây.
                              </div>
                            ) : user?.room_id !== selected ? (
                              <div className="info-note">
                                Tham gia phòng để đặt giá.
                              </div>
                            ) : live.seller_id === user?.id ? (
                              <div className="info-note">
                                <ShieldCheck size={18} /> Bạn là người bán vật phẩm này nên không thể tự đặt giá hoặc mua ngay.
                              </div>
                            ) : (
                              <>
                                <div className="info-note">
                                  <Wallet size={18} /> Hạn mức còn lại:{" "}
                                  <strong>
                                    {money(user?.remaining_limit || 0)}
                                  </strong>
                                </div>
                                {!!user?.leading && (
                                  <p className="muted">
                                    Bạn đang dẫn đầu. Chờ bị vượt giá hoặc chốt
                                    kết quả để rời phòng.
                                  </p>
                                )}
                                {Number(amount) >
                                  (user?.remaining_limit || 0) && (
                                  <div className="warning">
                                    Giá vượt hạn mức còn lại. Điều chỉnh trong
                                    Tài khoản để tiếp tục.
                                  </div>
                                )}
                                <form
                                  className="bid-form"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    void mutate(
                                      "bid",
                                      {
                                        item_id: live.id,
                                        amount: Number(amount),
                                      },
                                      "Đặt giá thành công!",
                                    );
                                  }}
                                >
                                  <label htmlFor="bid-amount">
                                    Mức giá của bạn{" "}
                                    <span>Bước giá tối thiểu +10.000 ₫</span>
                                  </label>
                                  <div>
                                    <input
                                      id="bid-amount"
                                      type="number"
                                      step="1"
                                      min={live.current_price + 10000}
                                      max={Math.min(
                                        live.buy_now - 1,
                                        user?.remaining_limit || 0,
                                      )}
                                      value={amount}
                                      onChange={(e) =>
                                        setAmount(e.target.value)
                                      }
                                      required
                                    />
                                    <span>VND</span>
                                    <button
                                      className="button"
                                      disabled={
                                        busy ||
                                        !remaining ||
                                        Number(amount) >
                                          (user?.remaining_limit || 0)
                                      }
                                    >
                                      <Hammer size={17} />
                                      Đặt giá
                                    </button>
                                  </div>
                                </form>
                                <div className="quick-bids">
                                  {[10000, 50000, 100000].map((n) => (
                                    <button
                                      disabled={
                                        live.current_price + n >=
                                          live.buy_now ||
                                        live.current_price + n >
                                          (user?.remaining_limit || 0)
                                      }
                                      key={n}
                                      onClick={() =>
                                        setAmount(
                                          String(live.current_price + n),
                                        )
                                      }
                                    >
                                      +{money(n)}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  className="buy-button"
                                  disabled={
                                    busy ||
                                    !remaining ||
                                    live.buy_now > (user?.remaining_limit || 0)
                                  }
                                  onClick={() => {
                                    setTargetItem(live);
                                    setModal("buy");
                                  }}
                                >
                                  <Zap size={17} />
                                  Mua ngay{" "}
                                  <strong>{money(live.buy_now)}</strong>
                                  <ArrowUpRight size={17} />
                                </button>
                                {live.buy_now >
                                  (user?.remaining_limit || 0) && (
                                  <p className="muted">
                                    Giá mua ngay vượt hạn mức còn lại.
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="empty-state inside">
                          <Hammer />
                          <h3>
                            {queued.length
                              ? "Vật phẩm đang chờ lên sàn"
                              : "Sàn đấu giá đang nghỉ"}
                          </h3>
                          <p>
                            {queued[0]?.scheduled_at > now
                              ? `Vật phẩm tiếp theo được hẹn vào ${date(queued[0].scheduled_at)}.`
                              : queued.length
                                ? isAdmin
                                  ? `Có ${queued.length} vật phẩm trong hàng đợi. Bấm Bắt đầu để đưa vật phẩm đầu tiên lên sàn.`
                                  : "Vật phẩm tiếp theo sẽ lên sàn khi quản trị viên bắt đầu hàng đợi."
                                : isAdmin
                                  ? "Hàng đợi đang trống. Hãy thêm vật phẩm để chuẩn bị phiên đấu giá tiếp theo."
                                  : "Chưa có vật phẩm nào được lên lịch cho phiên tiếp theo."}
                          </p>
                        </div>
                      )}
                    </section>
                    <aside className="detail-side">
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>
                            <ListOrdered size={18} />
                            Hàng đợi
                          </h2>
                          <span className="count-pill">{queued.length}</span>
                        </div>
                        {isAdmin && (
                          <div className="queue-control">
                                <span>
                                  {room?.running
                                    ? "Tự động chuyển vật phẩm"
                                    : queued.length
                                      ? `${queued.length} vật phẩm sẵn sàng · hàng đợi đang tạm dừng`
                                      : "Hàng đợi đang tạm dừng"}
                            </span>
                            <button
                              className="button compact secondary"
                              disabled={busy}
                              onClick={() =>
                                void mutate(
                                  room?.running ? "pause_room" : "start_room",
                                  { room_id: selected },
                                  room?.running
                                    ? "Đã dừng tự chạy vật phẩm kế tiếp. Phiên hiện tại tiếp tục."
                                    : "Đã bật hàng đợi đấu giá",
                                )
                              }
                            >
                              {room?.running ? (
                                <Pause size={14} />
                              ) : (
                                <Play size={14} />
                              )}{" "}
                              {room?.running ? "Tạm dừng" : "Bắt đầu"}
                            </button>
                          </div>
                        )}
                        {!isAdmin && (
                          <p className="queue-help">
                            Vật phẩm chạy lần lượt, không cùng lúc. Giờ trong danh sách là ước tính; nếu phiên được gia hạn chống bắn tỉa, các vật phẩm sau sẽ tự lùi lịch.
                          </p>
                        )}
                        {queued.length ? (
                          <div className="queue-list">
                            {queued.map((i, index) => (
                              (() => {
                              const estimate = queueEstimates.get(i.id)!;
                              return (
                              <div className="queue-item" key={i.id}>
                                <span className="queue-number">
                                  {String(index + 1).padStart(2, "0")}
                                </span>
                                <Art item={i} />
                                <div>
                                  <strong>{i.name}</strong>
                                  <span>{money(i.start_price)}</span>
                                  <small>Thời lượng cơ bản: {i.duration} giây</small>
                                  <small>{room?.running
                                    ? `Dự kiến: ${dateTimeRange(estimate.start, estimate.end)}`
                                    : `Chờ bắt đầu hàng đợi · Hẹn sớm nhất: ${i.scheduled_at ? date(i.scheduled_at) : "ngay khi tới lượt"}`}</small>
                                </div>
                                {isAdmin && (
                                  <button className="icon-button" title="Sửa thông tin vật phẩm" aria-label={`Sửa ${i.name}`}
                                    onClick={() => { setTargetItem(i); setImageChoice(i.image_key || defaultImage(i.category)); setModal("edit_item"); }}>
                                    <Pencil size={15} />
                                  </button>
                                )}
                                {isAdmin && (
                                  <button className="icon-button" title="Đổi ảnh minh họa" aria-label={`Đổi ảnh ${i.name}`}
                                    onClick={() => { setTargetItem(i); setImageChoice(i.image_key || defaultImage(i.category)); setModal("image"); }}>
                                    <Camera size={15} />
                                  </button>
                                )}
                                {isAdmin && (
                                  <button
                                    className="icon-button"
                                    aria-label={`Xóa ${i.name}`}
                                    onClick={() => {
                                      setTargetItem(i);
                                      setModal("delete");
                                    }}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}
                              </div>
                              );
                              })()
                            ))}
                          </div>
                        ) : (
                          <p className="panel-empty">
                            Chưa có vật phẩm trong hàng đợi.
                          </p>
                        )}
                      </section>
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>
                            <History size={18} />
                            Lượt đặt giá
                          </h2>
                          <span className="count-pill">
                            {
                              detail.bids.filter((b) => b.item_id === live?.id)
                                .length
                            }
                          </span>
                        </div>
                        <div className="bid-list">
                          {detail.bids.filter((b) => b.item_id === live?.id)
                            .length ? (
                            detail.bids
                              .filter((b) => b.item_id === live?.id)
                              .map((b, i) => (
                                <div className="bid-row" key={b.id}>
                                  <span
                                    className={`bid-avatar ${i === 0 ? "top" : ""}`}
                                  >
                                    {i === 0 ? (
                                      <Trophy size={15} />
                                    ) : (
                                      b.display_name.charAt(0)
                                    )}
                                  </span>
                                  <div>
                                    <button className="text-link" onClick={() => navigate("profile", null, undefined, b.id)}>{b.display_name}</button>
                                    <small>{date(b.created_at)}</small>
                                  </div>
                                  <b>{money(b.amount)}</b>
                                </div>
                              ))
                          ) : (
                            <p className="panel-empty">
                              Lượt đặt giá đầu tiên đang chờ bạn.
                            </p>
                          )}
                        </div>
                      </section>
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>
                            <Users size={18} />
                            Thành viên
                          </h2>
                          <span className="count-pill">
                            {room?.members || 0}
                          </span>
                        </div>
                        <div className="members">
                          {user && (user.room_id === selected || room?.owner_id === user.id)
                            ? detail.members.map((m) => (
                            <span key={m.id}>
                              <span className="owner-avatar">
                                {m.display_name.charAt(0)}
                              </span>
                              <button className="text-link" onClick={() => navigate("profile", null, undefined, m.id)}>{m.display_name}</button>
                              {m.id === room?.owner_id && (
                                <small>Quản trị viên</small>
                              )}
                              {isAdmin && m.id !== user.id && (
                                <button className="member-block" title="Khóa tài khoản và ngắt phiên ngay" onClick={() => {
                                  if (window.confirm(`Khóa ${m.display_name}? Các phiên đăng nhập đang hoạt động sẽ bị ngắt.`)) {
                                    void mutate("block_user", { user_id: m.id, blocked: 1 }, "Đã khóa tài khoản và ngắt các phiên đang hoạt động");
                                  }
                                }}>Chặn</button>
                              )}
                            </span>
                          )) : <p className="muted">Tham gia phòng để xem thành viên.</p>}
                        </div>
                      </section>
                    </aside>
                  </div>
                  {detail.items.some((i) =>
                    ["sold", "unsold"].includes(i.status),
                  ) && (
                    <section className="panel completed">
                      <div className="panel-heading">
                        <h2>
                          <CheckCircle2 size={18} />
                          Vật phẩm đã kết thúc
                        </h2>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Vật phẩm</th>
                              <th>Kết quả</th>
                              <th>Giá cuối</th>
                              <th>Người thắng</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.items
                              .filter((i) =>
                                ["sold", "unsold"].includes(i.status),
                              )
                              .map((i) => (
                                <tr key={i.id}>
                                  <td>
                                    <div className="table-item"><Art item={i} /><strong>{i.name}</strong></div>
                                  </td>
                                  <td>
                                    <span
                                      className={`badge ${i.status === "sold" ? "live" : ""}`}
                                    >
                                      {stateLabel[i.status]}
                                    </span>
                                  </td>
                                  <td>{money(i.current_price)}</td>
                                  <td>
                                    {i.winner_name && i.winner_id ? (
                                      <button className="text-link" onClick={() => navigate("profile", null, undefined, i.winner_id!)}>{i.winner_name}</button>
                                    ) : i.reason === "limit_exceeded" ? "Không đủ hạn mức khi chốt" : "—"}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                  <section className="panel activity">
                    <div className="panel-heading">
                      <h2>
                        <Bell size={18} />
                        Thông báo của phòng
                      </h2>
                    </div>
                    {detail.events.length ? (
                      detail.events.slice(0, 8).map((e) => (
                        <div className="activity-row" key={e.id}>
                          <span
                            className={`dot ${e.action === "ENDING_SOON" ? "orange" : "green"}`}
                          />
                          <span>
                            {e.user_id && (e.action === "ITEM_ENDED" || e.action === "buy_now") ? (
                              <>
                                {e.detail || "Kết quả phiên đấu giá"} · Người dùng: <button className="text-link" onClick={() => navigate("profile", null, undefined, e.user_id!)}>{e.user_name || "Xem hồ sơ"}</button>
                              </>
                            ) : e.detail ||
                              {
                                bid: "Một lượt đặt giá mới đã được chấp nhận",
                                buy_now: "Vật phẩm đã được mua ngay",
                              }[e.action] ||
                              e.action}
                          </span>
                          <time>{date(e.created_at)}</time>
                        </div>
                      ))
                    ) : (
                      <p className="panel-empty">
                        Thông báo gần hết giờ và kết quả sẽ xuất hiện tại đây.
                      </p>
                    )}
                  </section>
                </>
              )}
            </>
  );
}
