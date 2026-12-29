import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight, ArrowUpRight, Bell, Camera, Check, CheckCircle2, ChevronLeft,
  ChevronRight, CircleHelp, Clock3, DoorOpen, Hammer, Headphones, History,
  LayoutGrid, ListOrdered, LockKeyhole, LogOut, Menu, Monitor, Package,
  Pencil, Pause, Play, Plus, Radio, Search, ShieldCheck, Trash2, Trophy,
  Users, Wallet, Watch, X, Zap,
} from "lucide-react";
import "./style.css";
import "./responsive.css";
import { requestTcp } from "./network";
import { imageOptions, defaultImage } from "./item-images";
import { Art } from "./components/Art";
import { RoomsOverview } from "./components/RoomsOverview";
import { RoomDetail } from "./components/RoomDetail";
import { AppPages } from "./components/AppPages";
import { ModalHost } from "./components/ModalHost";
import {
  type Bid, type Detail, type Event, type Item, type ManagedUser, type Modal,
  type PublicProfileUser, type Room, type User, type UserProfile, ApiError, actionLabel,
} from "./types";
import {
  date, dateTimeRange, duration, localDateTime, money, routeFromLocation,
  stateLabel, uploadedImage,
} from "./utils";

function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("auction-token") || "",
  );
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState(() => routeFromLocation().page);
  const [selected, setSelected] = useState<number | null>(() => routeFromLocation().selected);
  const [profileId, setProfileId] = useState<number | null>(() => routeFromLocation().profileId);
  const [accountTab, setAccountTab] = useState(() => routeFromLocation().accountTab);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [history, setHistory] = useState<Item[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUser[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [logs, setLogs] = useState<Event[]>([]);
  const [results, setResults] = useState<Item[]>([]);
  const [query, setQuery] = useState("");
  const [roomQuery, setRoomQuery] = useState("");
  const [itemQuery, setItemQuery] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [historyRoomFilter, setHistoryRoomFilter] = useState(0);
  const [filter, setFilter] = useState("all");
  const [privacyFilter, setPrivacyFilter] = useState("all");
  const [itemFilter, setItemFilter] = useState("all");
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
  const [profileMenu, setProfileMenu] = useState(false);
  const refreshRevision = useRef(0);
  const viewKey = `${token}:${selected}:${profileId}:${page}`;
  const currentView = useRef(viewKey);
  currentView.current = viewKey;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomEventCursor = useRef({ roomId: 0, eventId: 0 });
  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }, []);
  useEffect(() => {
    if (!selected || !detail) {
      if (!selected) roomEventCursor.current = { roomId: 0, eventId: 0 };
      return;
    }
    const latest = detail.events[0];
    if (roomEventCursor.current.roomId !== selected) {
      roomEventCursor.current = { roomId: selected, eventId: latest?.id || 0 };
      return;
    }
    if (latest && latest.id > roomEventCursor.current.eventId) {
      roomEventCursor.current.eventId = latest.id;
      notify(latest.detail || actionLabel[latest.action] || "Có cập nhật mới trong phòng");
    }
  }, [detail, selected, notify]);
  const api = useCallback(
    async <T,>(
      action: string,
      params: Record<string, unknown> = {},
    ): Promise<T> => {
      const body = await requestTcp<T>({ action, token, ...params });
      if (!body.ok)
        throw new ApiError(body.error || "Yêu cầu bị từ chối.", body.code || "ERROR");
      setOnline(true);
      if (body.server_time) setOffset(body.server_time - Date.now() / 1000);
      return body.data as T;
    },
    [token],
  );
  const isAdmin = user?.role === "admin";
  const hasSelectedRoom = selected !== null && Number.isSafeInteger(selected) && selected > 0;
  const now = Math.floor(clock + offset);
  const room = rooms.find((r) => r.id === selected);
  const live = detail?.items.find((i) => i.status === "live");
  const queued = detail?.items.filter((i) => i.status === "queued") || [];
  const remaining = live ? Math.max(0, live.ends_at - now) : 0;
  let queueCursor = live ? Math.max(now, live.ends_at) : now;
  const queueEstimates = new Map<number, { start: number; end: number }>();
  for (const item of queued) {
    const start = Math.max(queueCursor, item.scheduled_at || 0);
    const end = start + item.duration;
    queueEstimates.set(item.id, { start, end });
    queueCursor = end;
  }
  const refresh = useCallback(async () => {
    const revision = ++refreshRevision.current;
    const key = `${token}:${selected}:${profileId}:${page}`;
    const isCurrent = () =>
      revision === refreshRevision.current && currentView.current === key;
    try {
      const nextRooms = await api<Room[]>("rooms");
      if (!isCurrent()) return;
      const me = token ? await api<User[]>("me") : null;
      if (!isCurrent()) return;
      const admin = me?.[0]?.role === "admin";
      const nextDetail =
        selected
          ? await api<Detail>("room", { room_id: selected })
          : null;
      if (!isCurrent()) return;
      const nextHistory =
        token && page === "history" ? await api<Item[]>("history") : null;
      const nextLogs = token && (page === "activity" || (page === "account" && accountTab === "activity"))
        ? await api<Event[]>("logs")
        : token && admin && page === "admin_history"
          ? await api<Event[]>("admin_history", { room_id: historyRoomFilter }) : null;
      const nextManagedUsers = token && admin && page === "users"
        ? await api<ManagedUser[]>("users") : null;
      const nextProfile = token && page === "profile" && profileId
        ? await api<UserProfile>("user_profile", { user_id: profileId }) : null;
      if (!isCurrent()) return;
      setRooms(nextRooms);
      setOnline(true);
      setUser(me?.[0] || null);
      setDetail(nextDetail);
      if (nextHistory) setHistory(nextHistory);
      if (nextLogs) setLogs(nextLogs);
      if (nextManagedUsers) setManagedUsers(nextManagedUsers);
      if (nextProfile) setProfile(nextProfile);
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
  }, [api, token, selected, page, profileId, accountTab, historyRoomFilter, notify]);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 15000);
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => {
    const restoreLocation = () => {
      const route = routeFromLocation();
      setPage(route.page);
      setSelected(route.selected);
      setProfileId(route.profileId);
      setAccountTab(route.accountTab);
      setDetail(null);
      setProfile(null);
      setMobile(false);
      if (route.page === "search") {
        const params = new URLSearchParams(window.location.search);
        const q = params.get("q") || "";
        const start = params.get("from") || "";
        const end = params.get("to") || "";
        setQuery(q);
        setFrom(start);
        setTo(end);
        void api<Item[]>("search", {
          query: q,
          from: start ? Math.floor(new Date(start).getTime() / 1000) : 0,
          to: end ? Math.floor(new Date(end).getTime() / 1000) : 0,
        }).then(setResults).catch((error) => notify((error as Error).message, true));
      }
    };
    window.addEventListener("popstate", restoreLocation);
    return () => window.removeEventListener("popstate", restoreLocation);
  }, [api, notify]);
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
  useEffect(() => {
    if (!profileMenu) return;
    const closeMenu = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".profile-menu-wrap")) {
        setProfileMenu(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileMenu(false);
    };
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileMenu]);
  useEffect(
    () => setAmount(live ? String(live.current_price + 10000) : ""),
    [live?.id, live?.current_price],
  );
  function navigate(p: string, roomId: number | null = null, searchQuery?: string, targetProfileId: number | null = null) {
    const nextRoomId = Number.isSafeInteger(roomId) && (roomId || 0) > 0 ? roomId : null;
    const path = p === "rooms"
      ? nextRoomId === null ? "/rooms" : `/rooms/${nextRoomId}`
      : p === "search"
        ? `/search?${new URLSearchParams({ q: searchQuery || "", ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()}`
        : p === "profile"
          ? `/users/${targetProfileId}`
        : p === "admin_history"
          ? "/admin/history"
        : `/${p}`;
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, "", path);
    }
    setPage(p);
    if (p === "account") setAccountTab("profile");
    setSelected(p === "rooms" ? nextRoomId : null);
    setProfileId(p === "profile" ? targetProfileId : null);
    setProfileMenu(false);
    setDetail(null);
    setProfile(null);
    setMobile(false);
  }
  async function logout() {
    if (busy) return;
    setBusy(true);
    setProfileMenu(false);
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
      navigate("rooms", r.id);
      return;
    }
    if (!user) {
      setModal("login");
      return;
    }
    if (user.room_id === r.id || r.owner_id === user.id) {
      navigate("rooms", r.id);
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
      navigate("search", null, query);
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
        navigate("rooms", targetRoom.id);
        notify("Đã tham gia phòng đấu giá");
      } else if (modal === "item") {
        const roomId = selected || targetRoom?.id || Number(form.room_id);
        if (!roomId) throw new Error("Chọn phòng đấu giá trước khi thêm vật phẩm");
        await api("create_item", {
          ...form,
          image_key: imageChoice,
          room_id: roomId,
          start_price: Number(form.start_price),
          buy_now: Number(form.buy_now),
          duration: Number(form.duration),
          scheduled_at: form.scheduled_at
            ? Math.floor(new Date(String(form.scheduled_at)).getTime() / 1000)
            : 0,
        });
        notify("Vật phẩm đã được thêm vào cuối hàng đợi");
      } else if (modal === "edit_item" && targetItem) {
        await api("update_item", {
          ...form,
          item_id: targetItem.id,
          image_key: imageChoice,
          start_price: Number(form.start_price),
          buy_now: Number(form.buy_now),
          duration: Number(form.duration),
          scheduled_at: form.scheduled_at
            ? Math.floor(new Date(String(form.scheduled_at)).getTime() / 1000)
            : 0,
        });
        notify("Đã cập nhật vật phẩm trong hàng đợi");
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
  const statusRooms = rooms.filter((r) =>
    isAdmin
      ? filter === "live"
        ? r.live > 0
        : filter === "waiting"
          ? r.live === 0
            : true
      : filter === "live"
      ? r.live
      : filter === "mine"
        ? isAdmin
          ? r.owner_id === user?.id
          : r.id === user?.room_id
        : filter === "private"
          ? r.private
          : true,
  );
  const activeRooms = statusRooms.filter((r) =>
    !isAdmin || privacyFilter === "all" ||
    (privacyFilter === "private" ? Boolean(r.private) : !r.private),
  );
  const visibleRooms = activeRooms.filter((r) =>
    `${r.name} ${r.description} ${r.owner_name} ${r.id}`.toLocaleLowerCase("vi").includes(roomQuery.trim().toLocaleLowerCase("vi")),
  );
  const won = history.filter(
    (i) => i.status === "sold" && i.winner_id === user?.id,
  );
  const filteredHistory = isAdmin && itemFilter !== "all"
    ? history.filter((item) => item.status === itemFilter)
    : history;
  const visibleHistory = filteredHistory.filter((item) =>
    `${item.name} ${item.description} ${item.category} ${item.room_name} ${item.seller_name} ${item.winner_name || ""}`
      .toLocaleLowerCase("vi").includes(itemQuery.trim().toLocaleLowerCase("vi")),
  );
  const visibleUsers = managedUsers.filter((member) =>
    `${member.display_name} ${member.username} ${member.id}`.toLocaleLowerCase("vi").includes(userQuery.trim().toLocaleLowerCase("vi")),
  );
  const spent = user?.spent || 0;
  const nav = [
    { id: "rooms", label: isAdmin ? "Quản trị phòng" : "Khám phá phòng", icon: LayoutGrid },
    { id: "history", label: isAdmin ? "Danh sách vật phẩm" : "Thống kê đấu giá", icon: History },
    ...(isAdmin ? [{ id: "admin_history", label: "Lịch sử hoạt động", icon: ListOrdered }] : []),
    ...(isAdmin ? [{ id: "users", label: "Quản lý người dùng", icon: Users }] : []),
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
                : nav.find((n) => n.id === page)?.label || (page === "profile" ? "Hồ sơ người dùng" : "Tìm kiếm vật phẩm")}
            </strong>
          </div>
          <div className="header-right">
            {user ? (
              <div className="profile-menu-wrap">
                <button
                  className="avatar"
                  title={user.display_name}
                  aria-label={`Mở menu tài khoản ${user.display_name}`}
                  aria-expanded={profileMenu}
                  onClick={() => setProfileMenu((open) => !open)}
                >
                  {user.display_name.charAt(0).toUpperCase()}
                </button>
                {profileMenu && (
                  <div className="profile-menu" role="menu">
                    <div className="profile-menu-identity">
                      <strong>{user.display_name}</strong>
                      <small>@{user.username}</small>
                    </div>
                    <button role="menuitem" onClick={() => navigate("account")}>
                      <Users size={16} /> Tài khoản của tôi
                    </button>
                    <button role="menuitem" className="profile-menu-logout" disabled={busy} onClick={() => void logout()}>
                      <LogOut size={16} /> Đăng xuất
                    </button>
                  </div>
                )}
              </div>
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
          {page === "rooms" && !hasSelectedRoom && (
            <RoomsOverview
              isAdmin={isAdmin} rooms={rooms} visibleRooms={visibleRooms}
              roomQuery={roomQuery} setRoomQuery={setRoomQuery} query={query} setQuery={setQuery}
              doSearch={doSearch} filter={filter} setFilter={setFilter}
              privacyFilter={privacyFilter} setPrivacyFilter={setPrivacyFilter}
              loading={loading} online={online} user={user} busy={busy} setModal={setModal}
              mutate={mutate} openRoom={openRoom}
            />
          )}
          {page === "rooms" && hasSelectedRoom && (
            <RoomDetail
              selected={selected!} room={room} user={user} isAdmin={isAdmin} busy={busy}
              detail={detail} live={live} queued={queued} remaining={remaining} amount={amount}
              now={now} queueEstimates={queueEstimates} navigate={navigate} setAmount={setAmount}
              setTargetItem={setTargetItem} setTargetRoom={setTargetRoom} setImageChoice={setImageChoice}
              setModal={setModal} mutate={mutate}
            />
          )}
          {page !== "rooms" && (
            <AppPages
              page={page} results={results} query={query} setQuery={setQuery} from={from} to={to}
              setFrom={setFrom} setTo={setTo} doSearch={doSearch} user={user} isAdmin={isAdmin}
              managedUsers={managedUsers} userQuery={userQuery} setUserQuery={setUserQuery}
              profile={profile} profileId={profileId} navigate={navigate} history={history}
              itemFilter={itemFilter} setItemFilter={setItemFilter} logs={logs} rooms={rooms}
              historyRoomFilter={historyRoomFilter} setHistoryRoomFilter={setHistoryRoomFilter}
              accountTab={accountTab} setAccountTab={setAccountTab} mutate={mutate} busy={busy}
              refresh={refresh} setModal={setModal} openRoom={openRoom}
              visibleUsers={visibleUsers} visibleHistory={visibleHistory} itemQuery={itemQuery}
              setItemQuery={setItemQuery} won={won} spent={spent} setTargetItem={setTargetItem}
              setTargetRoom={setTargetRoom} setImageChoice={setImageChoice} notify={notify}
              setBusy={setBusy} api={api}
            />
          )}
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
      <ModalHost
        modal={modal}
        busy={busy}
        setModal={setModal}
        submit={submit}
        user={user}
        targetRoom={targetRoom}
        targetItem={targetItem}
        isAdmin={isAdmin}
        rooms={rooms}
        selected={selected}
        imageChoice={imageChoice}
        setImageChoice={setImageChoice}
        notify={notify}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
