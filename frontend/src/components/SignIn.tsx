import { ArrowRight, LockKeyhole } from "lucide-react";

export function SignIn({ onClick }: { onClick: () => void }) {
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
