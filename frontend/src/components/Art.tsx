import { Camera, Headphones, Monitor, Package, Watch } from "lucide-react";
import type { Item } from "../types";
import { defaultImage } from "../item-images";
import { iconFor } from "../utils";

export function Art({
  item,
  large = false,
}: {
  item: Item;
  large?: boolean;
}) {
  const category = item.category;
  const Icon = iconFor(category);
  const key = item.image_key || defaultImage(category);
  const src = key.startsWith("data:image/webp;base64,") ? key : `/items/${key}.webp`;
  return (
    <div
      className={`product-art ${large ? "large" : ""} art-${["Công nghệ", "Âm thanh", "Đồng hồ", "Máy ảnh", "Sưu tầm"].indexOf(category || "") + 1}`}
    >
      <img src={src} alt={`Ảnh minh họa cho ${item.name}`}
        loading={large ? "eager" : "lazy"}
        onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.nextElementSibling?.classList.add("visible"); }} />
      <Icon className="art-fallback" strokeWidth={1.1} />
      {large && !key.startsWith("data:image/") && <a className="image-credit" href="/items/credits.html" target="_blank" rel="noreferrer">Ảnh minh họa · Nguồn ảnh</a>}
    </div>
  );
}
