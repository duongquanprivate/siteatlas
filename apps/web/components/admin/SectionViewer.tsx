"use client";
import { useState } from "react";
import { imageUrl } from "../../lib/supabase";
import { save } from "./DownloadMenu";
import Icon from "./Icon";
export interface SectionItem { i: number; path: string; y: number; height: number; tag: string; heading?: string; part?: number }
type Device = "desktop" | "mobile";
const name = (host: string, device: Device, s: SectionItem) => `${host}-${device}-section-${String(s.i).padStart(2, "0")}.jpg`;
/** Xem ảnh từng section của một trang, tải riêng từng section hoặc tất cả. */
export default function SectionViewer({ host, sections, fallback }: {
  host: string;
  sections: Record<Device, SectionItem[]>;
  fallback: Record<Device, string | null>; // ảnh toàn trang, dùng khi trang chưa có ảnh section
}) {
  const has = (d: Device) => sections[d].length > 0 || Boolean(fallback[d]);
  const [device, setDevice] = useState<Device>(has("desktop") ? "desktop" : "mobile");
  const [busy, setBusy] = useState(false);
  const list: SectionItem[] = sections[device].length
    ? sections[device]
    : fallback[device] ? [{ i: 1, path: fallback[device]!, y: 0, height: 0, tag: "toàn trang" }] : [];
  const downloadAll = async () => {
    setBusy(true);
    for (const [k, s] of list.entries()) {
      if (k) await new Promise((r) => setTimeout(r, 400));
      await save(s.path, name(host, device, s));
    }
    setBusy(false);
  };
  return (
    <div className="sv">
      <div className="sv-bar">
        <div className="sv-tabs" role="tablist">
          {(["desktop", "mobile"] as Device[]).filter(has).map((d) => (
            <button key={d} type="button" role="tab" aria-selected={device === d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>
              {d === "desktop" ? "Desktop" : "Mobile"} · {sections[d].length || 1}
            </button>
          ))}
        </div>
        {list.length > 0 && (
          <button type="button" className="adm-btn" disabled={busy} onClick={downloadAll}>
            <Icon name="download" size={14} />{busy ? "Đang tải…" : `Tải tất cả (${list.length})`}
          </button>
        )}
      </div>
      {list.length === 0 && <div className="adm-emptybox"><b>Chưa có ảnh section</b><span>Bấm “Chụp lại section” để extension chụp.</span></div>}
      <ol className={`sv-list ${device}`}>
        {list.map((s) => (
          <li key={s.path} className="sv-item">
            <div className="sv-head">
              <span className="sv-n">{String(s.i).padStart(2, "0")}</span>
              <b>{s.heading || s.tag}</b>
              <small>{s.tag}{s.part ? ` · phần ${s.part}` : ""}{s.height ? ` · ${s.height}px` : ""}</small>
              <button type="button" className="sv-dl" onClick={() => save(s.path, name(host, device, s))} aria-label={`Tải section ${s.i}`}>
                <Icon name="download" size={14} />Tải
              </button>
            </div>
            <a href={imageUrl(s.path)} target="_blank" rel="noreferrer" className="sv-img">
              <img src={imageUrl(s.path)} alt={s.heading || s.tag} loading="lazy" />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
