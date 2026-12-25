import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  DoorOpen,
  Hammer,
  Headphones,
  History,
  LayoutGrid,
  ListOrdered,
  LockKeyhole,
  LogOut,
  Menu,
  Monitor,
  Package,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Wallet,
  Watch,
  X,
  Zap,
} from "lucide-react";
import "./style.css";
import { defaultImage, imageOptions } from "./item-images";
type User = {
  id: number;
  username: string;
  display_name: string;
  room_id: number | null;
  role: "admin" | "participant";
  spending_limit: number;
  spent: number;
  remaining_limit: number;
  leading: number;
};
type Room = {
  id: number;
  name: string;
  description: string;
  owner_id: number;
  owner_name: string;
  private: number;
  members: number;
  live: number;
  queued: number;
  sold: number;
  running: number;
};
type Item = {
  id: number;
  room_id: number;
  seller_id: number;
  name: string;
  description: string;
  category: string;
  image_key?: string;
  start_price: number;
  current_price: number;
  buy_now: number;
  duration: number;
  scheduled_at: number;
  status: string;
  ends_at: number;
  winner_id: number | null;
  winner_name: string | null;
  seller_name: string;
  room_name: string;
  reason: string | null;
  my_bid?: number | null;
};
type Bid = {
  id: number;
  item_id: number;
  amount: number;
  kind: string;
  created_at: number;
  display_name: string;
};
type Event = {
  id: number;
  action: string;
  detail: string;
  created_at: number;
  room_id?: number;
};
type Detail = {
  items: Item[];
  members: { id: number; display_name: string }[];
  bids: Bid[];
  events: Event[];
  server_time: number;
};
type Modal =
  "login" | "register" | "room" | "item" | "image" | "join" | "buy" | "delete" | null;
const actionLabel: Record<string, string> = {
  REGISTER: "Đăng ký tài khoản",
  LOGIN: "Đăng nhập",
  LOGOUT: "Đăng xuất",
  profile: "Cập nhật tài khoản",
  set_limit: "Điều chỉnh hạn mức",
  ADMIN_PROVISIONED: "Thiết lập quản trị viên",
  create_room: "Tạo phòng",
  join: "Tham gia phòng",
  leave: "Rời phòng",
  create_item: "Đăng bán vật phẩm",
  set_item_image: "Đổi ảnh minh họa",
  delete_item: "Xóa vật phẩm",
  start_room: "Bắt đầu hàng đợi",
  pause_room: "Tạm dừng hàng đợi",
  bid: "Đặt giá",
  buy_now: "Mua ngay",
  ITEM_STARTED: "Bắt đầu đấu giá",
  ITEM_ENDED: "Kết thúc đấu giá",
  ENDING_SOON: "Sắp hết giờ",
};
class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
const date = (n: number) =>
  n
    ? new Date(n * 1000).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : "Theo thứ tự hàng đợi";
const duration = (n: number) =>
  `${String(Math.floor(Math.max(0, n) / 60)).padStart(2, "0")}:${String(Math.max(0, n) % 60).padStart(2, "0")}`;
const stateLabel: Record<string, string> = {
  live: "Đang đấu giá",
  queued: "Sắp diễn ra",
  sold: "Đã bán",
  unsold: "Chưa bán",
};
const iconFor = (c = "") =>
  c.includes("Ảnh")
    ? Camera
    : c.includes("Âm")
      ? Headphones
      : c.includes("Đồng")
        ? Watch
        : c.includes("Công")
          ? Monitor
          : Package;
function Art({
  item,
  large = false,
}: {
  item: Item;
  large?: boolean;
}) {
  const category = item.category;
  const Icon = iconFor(category);
  const key = item.image_key || defaultImage(category);
  return (
    <div
      className={`product-art ${large ? "large" : ""} art-${["Công nghệ", "Âm thanh", "Đồng hồ", "Máy ảnh", "Sưu tầm"].indexOf(category || "") + 1}`}
    >
      <img src={`/items/${key}.webp`} alt={`Ảnh minh họa cho ${item.name}`}
        loading={large ? "eager" : "lazy"}
        onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.nextElementSibling?.classList.add("visible"); }} />
      <Icon className="art-fallback" strokeWidth={1.1} />
      {large && <a className="image-credit" href="/items/credits.html" target="_blank" rel="noreferrer">Ảnh minh họa · Nguồn ảnh</a>}
    </div>
  );
}
function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("auction-token") || "",
  );
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState("rooms");
  const [selected, setSelected] = useState<number | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [history, setHistory] = useState<Item[]>([]);
  const [logs, setLogs] = useState<Event[]>([]);
  const [results, setResults] = useState<Item[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [modal, setModal] = useState<Modal>(null);
  const [targetRoom, setTargetRoom] = useState<Room | null>(null);
  const [targetItem, setTargetItem] = useState<Item | null>(null);
  const [imageChoice, setImageChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [online, setOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(Date.now() / 1000);
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mobile, setMobile] = useState(false);
  const refreshRevision = useRef(0);
  const viewKey = `${token}:${selected}:${page}`;
  const currentView = useRef(viewKey);
  currentView.current = viewKey;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }, []);
  const api = useCallback(
    async <T,>(
      action: string,
      params: Record<string, unknown> = {},
    ): Promise<T> => {
      const response = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, token, ...params }),
      });
      if (!response.ok)
        throw new Error("Không thể tải dữ liệu. Vui lòng thử lại.");
      const body = await response.json();
      if (!body.ok) throw new ApiError(body.error, body.code);
      setOnline(true);
      if (body.server_time) setOffset(body.server_time - Date.now() / 1000);
      return body.data as T;
    },
    [token],
  );
  const isAdmin = user?.role === "admin";
  const room = rooms.find((r) => r.id === selected);
  const live = detail?.items.find((i) => i.status === "live");
  const queued = detail?.items.filter((i) => i.status === "queued") || [];
  const refresh = useCallback(async () => {
    const revision = ++refreshRevision.current;
    const key = `${token}:${selected}:${page}`;
    const isCurrent = () =>
      revision === refreshRevision.current && currentView.current === key;
    try {
      const nextRooms = await api<Room[]>("rooms");
      if (!isCurrent()) return;
      const me = token ? await api<User[]>("me") : null;
      if (!isCurrent()) return;
      const nextDetail =
        selected
          ? await api<Detail>("room", { room_id: selected })
          : null;
      if (!isCurrent()) return;
      const nextHistory =
        token && page === "history" ? await api<Item[]>("history") : null;
      const nextLogs =
        token && page === "activity" ? await api<Event[]>("logs") : null;
      if (!isCurrent()) return;
      setRooms(nextRooms);
      setOnline(true);
      setUser(me?.[0] || null);
      setDetail(nextDetail);
      if (nextHistory) setHistory(nextHistory);
      if (nextLogs) setLogs(nextLogs);
    } catch (e) {
      if (!isCurrent()) return;
      const msg = (e as Error).message;
      if (e instanceof ApiError && e.code === "UNAUTHORIZED") {
        setToken("");
        setUser(null);
        setSelected(null);
        setDetail(null);
        setHistory([]);
        setLogs([]);
        setResults([]);
        setModal(null);
        sessionStorage.removeItem("auction-token");
        notify("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", true);
      } else if (e instanceof ApiError && e.code === "NOT_IN_ROOM") {
        setSelected(null);
        setDetail(null);
      } else {
        setOnline(false);
        notify(
          msg.includes("fetch")
            ? "Không thể kết nối. Vui lòng thử lại sau."
            : msg,
          true,
        );
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [api, token, selected, page, notify]);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 15000);
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => {
    if (!token) return;
    // Cloudflare Quick Tunnels buffer SSE. Refresh snapshots for temporary demos.
    if (window.location.hostname.endsWith(".trycloudflare.com")) {
      const timer = setInterval(() => void refresh(), 3000);
      return () => clearInterval(timer);
    }
    let debounce: ReturnType<typeof setTimeout>;
    const events = new EventSource(
      `/api/events?token=${encodeURIComponent(token)}`,
    );
    events.addEventListener("connected", () => {
      void refresh();
    });
    events.addEventListener("refresh", () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void refresh(), 100);
    });
    return () => {
      events.close();
      clearTimeout(debounce);
    };
  }, [token, refresh]);
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now() / 1000), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(
    () => setAmount(live ? String(live.current_price + 10000) : ""),
    [live?.id, live?.current_price],
  );
  const now = Math.floor(clock + offset);
  const remaining = live ? Math.max(0, live.ends_at - now) : 0;
  function navigate(p: string) {
    setPage(p);
    setSelected(null);
    setDetail(null);
    setMobile(false);
  }
  async function mutate(
    action: string,
    params: Record<string, unknown> = {},
    success = "Đã cập nhật thành công",
  ) {
    if (busy) return;
    setBusy(true);
    try {
      await api(action, params);
      notify(success);
      await refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  async function openRoom(r: Room) {
    if (!r.private) {
      setSelected(r.id);
      setDetail(null);
      setPage("rooms");
      return;
    }
    if (!user) {
      setModal("login");
      return;
    }
    if (user.room_id === r.id || r.owner_id === user.id) {
      setSelected(r.id);
      setDetail(null);
      setPage("rooms");
      return;
    }
    setTargetRoom(r);
    setModal("join");
  }
  async function doSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const key = currentView.current;
    if (from && to && from > to) {
      notify("Thời gian bắt đầu phải trước thời gian kết thúc", true);
      return;
    }
    try {
      const found = await api<Item[]>("search", {
        query,
        from: from ? Math.floor(new Date(from).getTime() / 1000) : 0,
        to: to ? Math.floor(new Date(to).getTime() / 1000) : 0,
      });
      if (currentView.current !== key) return;
      setResults(found);
      setPage("search");
      setSelected(null);
      setDetail(null);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget).entries());
    setBusy(true);
    try {
      if (modal === "login") {
        const d = await api<{ token: string; user: User[] }>("login", form);
        sessionStorage.setItem("auction-token", d.token);
        setToken(d.token);
        setUser(d.user[0]);
        ++refreshRevision.current;
        setResults([]);
        notify(`Chào ${d.user[0].display_name}!`);
      } else if (modal === "register") {
        await api("register", {
          ...form,
          spending_limit: Number(form.spending_limit),
        });
        setModal("login");
        notify("Tạo tài khoản thành công. Bạn có thể đăng nhập.");
        return;
      } else if (modal === "room") {
        await api("create_room", form);
        notify("Đã tạo phòng. Vào phòng để thêm vật phẩm.");
      } else if (modal === "join" && targetRoom) {
        await api("join", { room_id: targetRoom.id, ...form });
        setSelected(targetRoom.id);
        setDetail(null);
        setPage("rooms");
        notify("Đã tham gia phòng đấu giá");
      } else if (modal === "item" && selected) {
        await api("create_item", {
          ...form,
          image_key: imageChoice,
          room_id: selected,
          start_price: Number(form.start_price),
          buy_now: Number(form.buy_now),
          duration: Number(form.duration),
          scheduled_at: form.scheduled_at
            ? Math.floor(new Date(String(form.scheduled_at)).getTime() / 1000)
            : 0,
        });
        notify("Vật phẩm đã được thêm vào cuối hàng đợi");
      } else if (modal === "image" && targetItem) {
        await api("set_item_image", { item_id: targetItem.id, image_key: imageChoice });
        notify("Đã cập nhật ảnh minh họa");
      } else if (modal === "buy" && targetItem) {
        await api("buy_now", { item_id: targetItem.id });
        notify("Mua ngay thành công! Vật phẩm thuộc về bạn.");
      } else if (modal === "delete" && targetItem) {
        await api("delete_item", { item_id: targetItem.id });
        notify("Đã xóa vật phẩm khỏi hàng đợi");
      }
      setModal(null);
      await refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  const activeRooms = rooms.filter((r) =>
    filter === "live"
      ? r.live
      : filter === "mine"
        ? r.id === user?.room_id
        : filter === "private"
          ? r.private
          : true,
  );
  const won = history.filter(
    (i) => i.status === "sold" && i.winner_id === user?.id,
  );
  const spent = user?.spent || 0;
  const nav = [
    { id: "rooms", label: "Khám phá phòng", icon: LayoutGrid },
    { id: "history", label: "Lịch sử đấu giá", icon: History },
    { id: "activity", label: "Nhật ký hoạt động", icon: ListOrdered },
    { id: "account", label: "Tài khoản của tôi", icon: Users },
  ];
  return (
    <div className="app-shell">
      {mobile && (
        <div className="sidebar-backdrop" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate("rooms");
          }}
        >
          <span className="brand-icon">
            <Hammer size={23} />
          </span>
          daugia
        </a>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              className={page === n.id ? "active" : ""}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={19} />
              {n.label}
              {n.id === "rooms" && (
                <span className="nav-count">{rooms.length}</span>
              )}
            </button>
          ))}
        </nav>
      </aside>
      <div className="main-shell">
        <header>
          <button
            className="mobile-menu icon-button"
            onClick={() => setMobile(true)}
            aria-label="Mở menu"
          >
            <Menu />
          </button>
          <div className="breadcrumb">
            Không gian đấu giá <ChevronRight size={14} />
            <strong>
              {selected
                ? room?.name
                : nav.find((n) => n.id === page)?.label || "Tìm kiếm vật phẩm"}
            </strong>
          </div>
          <div className="header-right">
            {user ? (
              <button
                className="avatar"
                title={user.display_name}
                onClick={() => navigate("account")}
              >
                {user.display_name.charAt(0).toUpperCase()}
              </button>
            ) : (
              <button
                className="button compact"
                onClick={() => setModal("login")}
              >
                Đăng nhập <ArrowRight size={15} />
              </button>
            )}
          </div>
        </header>
        <main>
          {page === "rooms" && !selected && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Phòng đấu giá</h1>
                </div>
                {isAdmin && (
                  <button className="button" onClick={() => setModal("room")}>
                    <Plus size={18} /> Tạo phòng đấu giá
                  </button>
                )}
              </div>
              <section id="room-list">
                <div className="section-heading">
                  <div>
                    <h2>
                      Danh sách phòng{" "}
                      <span className="count-pill">{rooms.length}</span>
                    </h2>
                  </div>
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
                  {[
                    ["all", "Tất cả phòng"],
                    ["live", "Đang diễn ra"],
                    ["mine", "Phòng đang tham gia"],
                    ["private", "Phòng riêng tư"],
                  ].map(([k, l]) => (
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
                </div>
                {loading ? (
                  <div className="empty-state">
                    <Radio />
                    <h3>Đang kết nối đến sàn đấu giá…</h3>
                  </div>
                ) : activeRooms.length ? (
                  <div className="room-grid">
                    {activeRooms.map((r) => (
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
                            <button onClick={() => void openRoom(r)}>
                              {user?.room_id === r.id
                                ? "Vào lại phòng"
                                : "Vào phòng"}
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
                      {!online
                        ? "Không thể tải phòng đấu giá"
                        : "Chưa có phòng đấu giá"}
                    </h3>
                    <p>
                      {!online
                        ? "Vui lòng kiểm tra kết nối và thử lại."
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
          )}
          {page === "rooms" && selected && (
            <>
              <button
                className="back-link"
                onClick={() => {
                  setSelected(null);
                  setDetail(null);
                }}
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
                  {user?.room_id === selected ? (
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
                  )}
                  {isAdmin && (
                    <button className="button" onClick={() => { setImageChoice(""); setModal("item"); }}>
                      <Plus size={17} /> Đăng bán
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
                              Người bán <strong>{live.seller_name}</strong>
                              <ShieldCheck size={15} />
                            </div>
                            <div className="price-grid">
                              <div>
                                <span>Giá hiện tại</span>
                                <strong>{money(live.current_price)}</strong>
                                <small>
                                  {live.winner_name
                                    ? `${live.winner_name} đang dẫn đầu`
                                    : "Chưa có lượt đặt giá"}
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
                                ? "Quản trị viên có thể bật hàng đợi để bắt đầu đấu giá."
                                : "Thêm vật phẩm vào hàng đợi để bắt đầu một phiên mới."}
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
                        {queued.length ? (
                          <div className="queue-list">
                            {queued.map((i, index) => (
                              <div className="queue-item" key={i.id}>
                                <span className="queue-number">
                                  {String(index + 1).padStart(2, "0")}
                                </span>
                                <Art item={i} />
                                <div>
                                  <strong>{i.name}</strong>
                                  <span>{money(i.start_price)}</span>
                                  <small>
                                    {i.scheduled_at
                                      ? date(i.scheduled_at)
                                      : `${i.duration} giây · Chờ tới lượt`}
                                  </small>
                                </div>
                                {isAdmin && (
                                  <button className="icon-button" aria-label={`Đổi ảnh ${i.name}`}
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
                                    <strong>{b.display_name}</strong>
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
                              {m.display_name}
                              {m.id === room?.owner_id && (
                                <small>Quản trị viên</small>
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
                                    {i.winner_name ||
                                      (i.reason === "limit_exceeded"
                                        ? "Không đủ hạn mức khi chốt"
                                        : "—")}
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
                            {e.detail ||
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
          )}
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
                        Đến phòng đấu giá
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
          {page === "history" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    Lịch sử đấu giá<span>.</span>
                  </h1>
                  <p>
                    Theo dõi những phiên đã tham gia và vật phẩm bạn đăng bán.
                  </p>
                </div>
              </div>
              {!user ? (
                <SignIn onClick={() => setModal("login")} />
              ) : (
                <>
                  <div className="stats-grid history-stats">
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
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Tất cả vật phẩm</h2>
                      <span className="count-pill">{history.length}</span>
                    </div>
                    {history.length ? (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Vật phẩm / Phòng</th>
                              <th>Vai trò</th>
                              <th>Trạng thái</th>
                              <th>Giá cuối / hiện tại</th>
                              <th>Kết quả của bạn</th>
                            </tr>
                          </thead>
                          <tbody>
                            {history.map((i) => (
                              <tr key={i.id}>
                                <td>
                                  <div className="table-item">
                                    <Art item={i} />
                                    <div><strong>{i.name}</strong><small>{i.room_name}</small></div>
                                  </div>
                                </td>
                                <td>
                                  {i.seller_id === user.id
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
                                  {i.seller_id === user.id ? (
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
                        <h3>Lịch sử của bạn đang chờ chương đầu tiên</h3>
                        <p>Tham gia một phòng và đặt lượt giá đầu tiên.</p>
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
                <div className="account-grid">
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
                  <section className="panel account-panel">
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
                    <button
                      className="button danger-outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api("logout");
                          ++refreshRevision.current;
                          sessionStorage.removeItem("auction-token");
                          setToken("");
                          setUser(null);
                          setSelected(null);
                          setDetail(null);
                          setHistory([]);
                          setLogs([]);
                          setResults([]);
                          notify("Đã đăng xuất");
                        } catch (e) {
                          notify((e as Error).message, true);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Đăng xuất
                      <LogOut size={16} />
                    </button>
                    <small>
                      Rời phòng là thao tác riêng. Đăng xuất hoặc ngắt kết nối
                      vẫn giữ tư cách thành viên và các lượt giá đã đặt.
                    </small>
                  </section>
                </div>
              )}
            </>
          )}
          <footer className="asset-footer">
            <a href="/items/credits.html" target="_blank" rel="noreferrer">Nguồn ảnh minh họa</a>
          </footer>
        </main>
      </div>
      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`} role="status">
          {toast.error ? <CircleHelp size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Đóng thông báo">
            <X size={16} />
          </button>
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModal(null);
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <button
              className="modal-close icon-button"
              aria-label="Đóng"
              onClick={() => {
                if (!busy) setModal(null);
              }}
            >
              <X size={21} />
            </button>
            <span className="modal-icon">
              {modal === "login" || modal === "register" ? (
                <ShieldCheck />
              ) : modal === "buy" ? (
                <Zap />
              ) : modal === "delete" ? (
                <Trash2 />
              ) : modal === "item" ? (
                <Package />
              ) : (
                <DoorOpen />
              )}
            </span>
            <h2 id="modal-title">
              {
                {
                  login: "Chào mừng trở lại",
                  register: "Bắt đầu cùng daugia",
                  room: "Tạo phòng đấu giá",
                  item: "Đăng bán vật phẩm",
                  image: "Đổi ảnh minh họa",
                  join: "Tham gia phòng",
                  buy: "Xác nhận mua ngay",
                  delete: "Xóa vật phẩm đang chờ",
                }[modal]
              }
            </h2>
            <p>
              {
                {
                  login: "Đăng nhập để tham gia những cuộc đấu giá mới.",
                  register: "Tạo tài khoản và khám phá giá trị của riêng bạn.",
                  room: "Tạo không gian cho bộ sưu tập của bạn.",
                  item: "Vật phẩm sẽ được thêm vào cuối hàng đợi của phòng.",
                  image: targetItem?.name || "",
                  join: targetRoom?.name || "",
                  buy: targetItem?.name || "",
                  delete: targetItem?.name || "",
                }[modal]
              }
            </p>
            <form onSubmit={submit}>
              {(modal === "login" || modal === "register") && (
                <>
                  {modal === "register" && (
                    <>
                      <label>
                        Hạn mức chi tiêu tổng (₫)
                        <input
                          name="spending_limit"
                          type="number"
                          min={0}
                          max={1000000000000}
                          step={1}
                          required
                          placeholder="Số tiền bạn tự chọn"
                        />
                        <small>
                          Chỉ ghi nhận đã sử dụng khi mua thành công. Có thể
                          điều chỉnh trong Tài khoản.
                        </small>
                      </label>
                      <label>
                        Tên hiển thị
                        <input
                          name="display_name"
                          placeholder="Tên hiển thị"
                          required
                          maxLength={40}
                          autoComplete="name"
                          autoFocus
                        />
                      </label>
                    </>
                  )}
                  <label>
                    Tên đăng nhập
                    <input
                      name="username"
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="[A-Za-z0-9_]+"
                      placeholder="Tên đăng nhập"
                      autoComplete="username"
                      autoFocus={modal === "login"}
                    />
                  </label>
                  <label>
                    Mật khẩu
                    <input
                      name="password"
                      type="password"
                      minLength={8}
                      maxLength={128}
                      required
                      placeholder="Tối thiểu 8 ký tự"
                      autoComplete={
                        modal === "login" ? "current-password" : "new-password"
                      }
                    />
                  </label>
                </>
              )}
              {modal === "room" && (
                <>
                  <label>
                    Tên phòng
                    <input
                      name="name"
                      required
                      maxLength={40}
                      placeholder="Tên phòng đấu giá"
                      autoFocus
                    />
                  </label>
                  <label>
                    Mô tả
                    <textarea
                      name="description"
                      maxLength={600}
                      placeholder="Bạn muốn đấu giá những món đồ nào?"
                      rows={3}
                    />
                  </label>
                  <label>
                    Mật khẩu phòng <span>Tùy chọn</span>
                    <input
                      name="password"
                      type="password"
                      maxLength={128}
                      placeholder="Để trống cho phòng công khai"
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}
              {modal === "join" && (
                <>
                  {user?.room_id && user.room_id !== targetRoom?.id ? (
                    <div className="warning">
                      <LockKeyhole size={18} />
                      Bạn đang ở phòng #{user.room_id}. Hãy rời phòng trong mục
                      Tài khoản trước khi tham gia phòng mới.
                    </div>
                  ) : (
                    <div className="info-note">
                      <Users size={18} />
                      Mỗi tài khoản chỉ được tham gia một phòng tại một thời
                      điểm.
                    </div>
                  )}
                  {!!targetRoom?.private &&
                    targetRoom.owner_id !== user?.id && (
                      <label>
                        Mật khẩu phòng
                        <input
                          name="password"
                          type="password"
                          required
                          placeholder="Nhập mật khẩu được quản trị viên cung cấp"
                          autoFocus
                        />
                      </label>
                    )}
                </>
              )}
              {modal === "item" && (
                <>
                  <label>
                    Tên vật phẩm
                    <input
                      name="name"
                      required
                      maxLength={60}
                      placeholder="Tên vật phẩm"
                      autoFocus
                    />
                  </label>
                  <label>
                    Mô tả tình trạng
                    <textarea
                      name="description"
                      maxLength={600}
                      rows={2}
                      placeholder="Thông tin, tình trạng và phụ kiện đi kèm"
                    />
                  </label>
                  <label>
                    Danh mục
                    <select name="category">
                      {[
                        "Công nghệ",
                        "Máy ảnh",
                        "Âm thanh",
                        "Đồng hồ",
                        "Sưu tầm",
                        "Khác",
                      ].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Ảnh minh họa
                    <select value={imageChoice} onChange={(e) => setImageChoice(e.target.value)}>
                      <option value="">Tự chọn theo danh mục</option>
                      {Object.entries(imageOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                  {imageChoice && <img className="image-preview" src={`/items/${imageChoice}.webp`} alt="Xem trước ảnh minh họa" />}
                  <div className="form-grid">
                    <label>
                      Giá khởi điểm (₫)
                      <input
                        name="start_price"
                        type="number"
                        min={10000}
                        max={999999990000}
                        step={1}
                        required
                        defaultValue={100000}
                      />
                    </label>
                    <label>
                      Giá mua ngay (₫)
                      <input
                        name="buy_now"
                        type="number"
                        min={20000}
                        max={1000000000000}
                        step={1}
                        required
                        defaultValue={1000000}
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Thời lượng (giây)
                      <input
                        name="duration"
                        type="number"
                        min={1}
                        max={86400}
                        step={1}
                        required
                        defaultValue={180}
                      />
                    </label>
                    <label>
                      Lịch hẹn <span>Tùy chọn</span>
                      <input name="scheduled_at" type="datetime-local" />
                    </label>
                  </div>
                  <small className="muted">
                    Hàng đợi chạy theo thứ tự đăng bán. Lịch hẹn là thời điểm
                    sớm nhất được lên sàn.
                  </small>
                </>
              )}
              {modal === "image" && (
                <>
                  <label>Ảnh minh họa
                    <select value={imageChoice} onChange={(e) => setImageChoice(e.target.value)} required>
                      {Object.entries(imageOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                  {imageChoice && <img className="image-preview" src={`/items/${imageChoice}.webp`} alt="Xem trước ảnh minh họa" />}
                </>
              )}
              {modal === "buy" && (
                <div className="confirm-price">
                  <span>Giá mua ngay</span>
                  <strong>{money(targetItem?.buy_now || 0)}</strong>
                  <p>Hạn mức còn lại: {money(user?.remaining_limit || 0)}.</p>
                  <p>
                    Mua thành công sẽ ghi nhận {money(targetItem?.buy_now || 0)}{" "}
                    vào đã sử dụng.
                  </p>
                  {(targetItem?.buy_now || 0) >
                    (user?.remaining_limit || 0) && (
                    <div className="warning">
                      Giá mua ngay vượt hạn mức còn lại.
                    </div>
                  )}
                </div>
              )}
              {modal === "delete" && (
                <div className="warning">
                  Vật phẩm sẽ bị xóa khỏi hàng đợi. Bạn có thể đăng bán lại bằng
                  một vật phẩm mới.
                </div>
              )}
              <button
                className={`button full ${modal === "delete" ? "danger" : ""}`}
                disabled={
                  busy ||
                  (modal === "buy" &&
                    (targetItem?.buy_now || 0) >
                      (user?.remaining_limit || 0)) ||
                  (modal === "join" &&
                    !!user?.room_id &&
                    user.room_id !== targetRoom?.id)
                }
              >
                {busy
                  ? "Đang xử lý…"
                  : {
                      login: "Đăng nhập",
                      register: "Tạo tài khoản",
                      room: "Tạo phòng",
                      item: "Thêm vào hàng đợi",
                      image: "Lưu ảnh",
                      join: "Tham gia phòng",
                      buy: "Xác nhận mua ngay",
                      delete: "Xóa vật phẩm",
                    }[modal]}
                <ArrowRight size={17} />
              </button>
            </form>
            {(modal === "login" || modal === "register") && (
              <div className="auth-switch">
                {modal === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
                <button
                  onClick={() =>
                    setModal(modal === "login" ? "register" : "login")
                  }
                >
                  {modal === "login" ? "Đăng ký ngay" : "Đăng nhập"}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function SignIn({ onClick }: { onClick: () => void }) {
  return (
    <div className="empty-state">
      <LockKeyhole />
      <h3>Không gian dành riêng cho bạn</h3>
      <p>Đăng nhập để quản lý tài khoản và theo dõi kết quả đấu giá.</p>
      <button className="button" onClick={onClick}>
        Đăng nhập
        <ArrowRight size={16} />
      </button>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
