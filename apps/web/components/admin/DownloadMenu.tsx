"use client";
import { useEffect, useRef, useState } from "react";
import { imageUrl } from "../../lib/supabase";
import Icon from "./Icon";
type Kind = "desktop" | "mobile";
interface Props {
  url: string;
  desktopPath?: string | null;
  mobilePath?: string | null;
  variant?: "deck" | "card";
}
// Tên file: <host>-<đường-dẫn>-<desktop|mobile>.jpg
export function fileName(url: string, kind: Kind) {
  const u = new URL(url);
  const slug = (u.hostname.replace(/^www\./, "") + u.pathname).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 80);
  return `${slug || "trang"}-${kind}.jpg`;
}
export async function save(path: string, name: string) {
  try {
    const blob = await (await fetch(imageUrl(path))).blob();
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  } catch {
    window.open(imageUrl(path), "_blank", "noopener"); // không tải được thẳng thì mở ảnh ra
  }
}
/** Nút tải ảnh: chọn desktop, mobile hoặc cả hai. */
export default function DownloadMenu({ url, desktopPath, mobilePath, variant = "card" }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const items: { kind: Kind; path: string }[] = [];
  if (desktopPath) items.push({ kind: "desktop", path: desktopPath });
  if (mobilePath) items.push({ kind: "mobile", path: mobilePath });
  if (!items.length) return null;
  const run = async (list: typeof items) => {
    setOpen(false);
    setBusy(true);
    for (const [i, it] of list.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 400)); // giãn ra để trình duyệt không chặn tải nhiều file
      await save(it.path, fileName(url, it.kind));
    }
    setBusy(false);
  };
  return (
    <div className={`dl dl-${variant}`} ref={box}>
      <button type="button" className="dl-btn" disabled={busy} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="download" size={variant === "deck" ? 20 : 14} />
        <span>{busy ? "Đang tải…" : "Tải ảnh"}</span>
      </button>
      {open && (
        <div className="dl-menu" role="menu">
          {items.map((it) => (
            <button key={it.kind} type="button" role="menuitem" onClick={() => run([it])}>{it.kind === "desktop" ? "Desktop" : "Mobile"}</button>
          ))}
          {items.length > 1 && <button type="button" role="menuitem" onClick={() => run(items)}>Cả hai</button>}
        </div>
      )}
    </div>
  );
}
