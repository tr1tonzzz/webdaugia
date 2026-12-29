import { Camera, Headphones, Monitor, Package, Watch } from "lucide-react";

export const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
export const date = (n: number) =>
  n
    ? new Date(n * 1000).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : "Theo thứ tự hàng đợi";
export const dateTimeRange = (start: number, end: number) => {
  const format = (seconds: number) => new Date(seconds * 1000).toLocaleString("vi-VN", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", day: "2-digit", month: "2-digit",
  });
  return `${format(start)} – ${format(end)}`;
};
export const localDateTime = (n: number) => {
  if (!n) return "";
  const value = new Date(n * 1000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
};
export async function uploadedImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Chọn một tệp ảnh hợp lệ");
  if (file.size > 8 * 1024 * 1024) throw new Error("Ảnh gốc cần nhỏ hơn 8 MB");
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
  let result = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) break;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL("image/webp", 0.78 - attempt * 0.08);
    if (result.length <= 88000) break;
    scale *= 0.78;
  }
  bitmap.close();
  if (!result.startsWith("data:image/webp;base64,") || result.length > 90000)
    throw new Error("Không thể nén ảnh đủ nhỏ. Hãy chọn ảnh khác.");
  return result;
}
export const duration = (n: number) =>
  `${String(Math.floor(Math.max(0, n) / 60)).padStart(2, "0")}:${String(Math.max(0, n) % 60).padStart(2, "0")}`;
export function routeFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/activity" || path === "/account/activity") {
    return { page: "account", selected: null, profileId: null, accountTab: "activity" };
  }
  if (path === "/admin/history") return { page: "admin_history", selected: null, profileId: null, accountTab: "profile" };
  const profileMatch = path.match(/^\/users\/(\d+)$/);
  if (profileMatch) return { page: "profile", selected: null, profileId: Number(profileMatch[1]), accountTab: "profile" };
  const roomMatch = path.match(/^\/rooms\/(\d+)$/);
  if (roomMatch) {
    const roomId = Number(roomMatch[1]);
    if (Number.isSafeInteger(roomId) && roomId > 0)
      return { page: "rooms", selected: roomId, profileId: null, accountTab: "profile" };
  }
  const pages: Record<string, string> = {
    "/": "rooms",
    "/rooms": "rooms",
    "/history": "history",
    "/activity": "activity",
    "/account": "account",
    "/search": "search",
    "/users": "users",
  };
  return { page: pages[path] || "rooms", selected: null, profileId: null, accountTab: "profile" };
}
export const stateLabel: Record<string, string> = {
  live: "Đang đấu giá",
  queued: "Sắp diễn ra",
  sold: "Đã bán",
  unsold: "Chưa bán",
};
export const iconFor = (c = "") =>
  c.includes("Ảnh")
    ? Camera
    : c.includes("Âm")
      ? Headphones
      : c.includes("Đồng")
        ? Watch
        : c.includes("Công")
          ? Monitor
          : Package;
