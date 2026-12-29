export type User = {
  id: number;
  username: string;
  display_name: string;
  room_id: number | null;
  role: "admin" | "participant";
  spending_limit: number;
  spent: number;
  remaining_limit: number;
  leading: number;
  blocked?: number;
  created_at?: number;
};
export type ManagedUser = User & { bids: number; listings: number };
export type PublicProfileUser = Pick<User, "id" | "username" | "display_name" | "room_id" | "role"> & { blocked: number; created_at: number };
export type UserProfile = { user: PublicProfileUser[]; items: Item[] };
export type Room = {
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
export type Item = {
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
export type Bid = {
  id: number;
  item_id: number;
  amount: number;
  kind: string;
  created_at: number;
  display_name: string;
};
export type Event = {
  id: number;
  action: string;
  detail: string;
  created_at: number;
  room_id?: number;
  user_id?: number;
  user_name?: string;
  room_name?: string;
};
export type Detail = {
  items: Item[];
  members: { id: number; display_name: string }[];
  bids: Bid[];
  events: Event[];
  server_time: number;
};
export type Modal =
  "login" | "register" | "room" | "item" | "edit_item" | "image" | "join" | "buy" | "delete" | null;
export const actionLabel: Record<string, string> = {
  REGISTER: "Đăng ký tài khoản",
  LOGIN: "Đăng nhập",
  LOGOUT: "Đăng xuất",
  profile: "Cập nhật tài khoản",
  set_limit: "Điều chỉnh hạn mức",
  change_password: "Đổi mật khẩu",
  ADMIN_PROVISIONED: "Thiết lập quản trị viên",
  create_room: "Tạo phòng",
  delete_room: "Xóa phòng",
  update_item: "Sửa vật phẩm",
  admin_history: "Lịch sử hoạt động",
  join: "Tham gia phòng",
  leave: "Rời phòng",
  create_item: "Đăng bán vật phẩm",
  block_user: "Khóa tài khoản",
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
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}
