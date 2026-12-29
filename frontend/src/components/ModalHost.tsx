import React from "react";
import {
  ArrowRight, DoorOpen, LockKeyhole, Package, ShieldCheck, Trash2, Users, X, Zap,
} from "lucide-react";
import { imageOptions } from "../item-images";
import { type Item, type Modal, type Room, type User } from "../types";
import { localDateTime, money, uploadedImage } from "../utils";

type ModalHostProps = {
  modal: Modal;
  busy: boolean;
  setModal: (modal: Modal) => void;
  submit: (event: React.FormEvent<HTMLFormElement>) => void | Promise<void>;
  user: User | null;
  targetRoom: Room | null;
  targetItem: Item | null;
  isAdmin: boolean | undefined;
  rooms: Room[];
  selected: number | null;
  imageChoice: string;
  setImageChoice: (choice: string) => void;
  notify: (text: string, error?: boolean) => void;
};

export function ModalHost({
  modal, busy, setModal, submit, user, targetRoom, targetItem, isAdmin,
  rooms, selected, imageChoice, setImageChoice, notify,
}: ModalHostProps) {
  return (
    <>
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
              ) : modal === "edit_item" ? (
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
                  edit_item: "Sửa vật phẩm",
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
                  edit_item: targetItem?.name || "Chỉ vật phẩm đang chờ mới được sửa.",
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
              {(modal === "item" || modal === "edit_item") && (
                <>
                  {modal === "item" && isAdmin && !selected && (
                    <label>
                      Phòng đấu giá
                      <select name="room_id" defaultValue={targetRoom?.id || rooms[0]?.id || ""} required>
                        {rooms.map((roomOption) => <option key={roomOption.id} value={roomOption.id}>{roomOption.name}</option>)}
                      </select>
                    </label>
                  )}
                  <label>
                    Tên vật phẩm
                    <input
                      name="name"
                      required
                      maxLength={60}
                      placeholder="Tên vật phẩm"
                      defaultValue={modal === "edit_item" ? targetItem?.name : ""}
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
                      defaultValue={modal === "edit_item" ? targetItem?.description : ""}
                    />
                  </label>
                  <label>
                    Danh mục
                    <select name="category" defaultValue={modal === "edit_item" ? targetItem?.category : "Công nghệ"}>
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
                    Ảnh có sẵn
                    <select value={imageChoice} onChange={(e) => setImageChoice(e.target.value)}>
                      <option value="">Tự chọn theo danh mục</option>
                      {Object.entries(imageOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                  <label>
                    Hoặc tải ảnh từ máy
                    <input type="file" accept="image/*" onChange={async (e) => {
                      const file = e.currentTarget.files?.[0];
                      if (!file) return;
                      try {
                        setImageChoice(await uploadedImage(file));
                      } catch (error) {
                        notify((error as Error).message, true);
                        e.currentTarget.value = "";
                      }
                    }} />
                    <small>Ảnh được thu gọn và lưu cùng dữ liệu vật phẩm. Tối đa 8 MB trước khi nén.</small>
                  </label>
                  {imageChoice && <img className="image-preview" src={imageChoice.startsWith("data:image/") ? imageChoice : `/items/${imageChoice}.webp`} alt="Xem trước ảnh minh họa" />}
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
                        defaultValue={modal === "edit_item" ? targetItem?.start_price : 100000}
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
                        defaultValue={modal === "edit_item" ? targetItem?.buy_now : 1000000}
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Thời lượng cơ bản (giây)
                      <input
                        name="duration"
                        type="number"
                        min={1}
                        max={86400}
                        step={1}
                        required
                        defaultValue={modal === "edit_item" ? targetItem?.duration : 180}
                      />
                    </label>
                    <label>
                      Giờ bắt đầu sớm nhất <span>Tùy chọn</span>
                      <input name="scheduled_at" type="datetime-local" defaultValue={modal === "edit_item" ? localDateTime(targetItem?.scheduled_at || 0) : ""} />
                    </label>
                  </div>
                  <small className="muted">
                    Hàng đợi chạy theo thứ tự đăng bán. Phiên bắt đầu sau khi
                    món trước kết thúc và đến giờ hẹn. Thời lượng là thời gian
                    cơ bản; bid trong 30 giây cuối gia hạn thêm 30 giây, nên
                    giờ dự kiến của các món sau sẽ tự lùi. Các phiên không chạy chồng nhau.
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
                      edit_item: "Lưu thay đổi",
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
    </>
  );
}
