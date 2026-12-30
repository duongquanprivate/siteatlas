"use client";
import { useState } from "react";
import Link from "next/link";
import { discoverNow, requestRunNow, saveAutomation } from "../../app/admin/automation-actions";
import type { Automation } from "../../lib/automation";
import { fmtDate } from "../../lib/format";

/** Tự động hoá: lấy website mới từ Siteinspire và quét đúng giờ. Extension (đang mở trong Chrome) là bên chạy lịch. */
export default function AutomationPanel({ initial, connected }: { initial: Automation; connected: boolean }) {
  const [a, setA] = useState<Automation>(initial);
  const [times, setTimes] = useState(initial.times.join(", "));
  const [busy, setBusy] = useState<"" | "save" | "discover" | "run">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof Automation>(k: K, v: Automation[K]) => setA((x) => ({ ...x, [k]: v }));
  const parsed = () => times.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
  const save = async () => {
    setBusy("save"); setMsg(null);
    const r = await saveAutomation({ ...a, times: parsed() });
    setBusy("");
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setA(r.automation); setTimes(r.automation.times.join(", "));
    setMsg({ ok: true, text: r.automation.enabled ? `Đã lưu. Extension sẽ chạy lúc ${r.automation.times.join(", ")} mỗi ngày.` : "Đã lưu. Lịch tự động đang tắt." });
  };
  const discover = async () => {
    setBusy("discover"); setMsg(null);
    const r = await discoverNow(a.discover_max, a.stop_after);
    setBusy("");
    setMsg(r.ok
      ? { ok: true, text: `Duyệt ${r.seen} website, thêm ${r.added} vào hàng đợi${r.skipped ? `, bỏ qua ${r.skipped} trùng tên miền` : ""}${r.titles.length ? `: ${r.titles.join(", ")}` : ""}.` }
      : { ok: false, text: r.error });
  };
  const runNow = async () => {
    setBusy("run"); setMsg(null);
    const r = await requestRunNow();
    setBusy("");
    setMsg(r.ok ? { ok: true, text: "Đã gửi yêu cầu. Extension sẽ chạy trong vòng 1 phút (cần Chrome đang mở và extension đã đăng nhập)." } : { ok: false, text: r.error });
  };
  const num = (k: "discover_max" | "stop_after" | "scan_sites" | "scan_pages", min: number, max: number) => (
    <input className="tp-num" type="number" min={min} max={max} value={a[k]} onChange={(e) => set(k, Number(e.target.value))} />
  );
  return (
    <div className="tp">
      <div className="tp-row">
        <label className="tp-switch"><input type="checkbox" checked={a.enabled} onChange={(e) => set("enabled", e.target.checked)} /><i />Tự chạy mỗi ngày</label>
        <label className="tp-inline" title="Giờ theo múi giờ của trình duyệt chạy extension (HH:MM, cách nhau bằng dấu phẩy)">Giờ
          <input className="tp-times" value={times} onChange={(e) => setTimes(e.target.value)} placeholder="08:00, 20:00" />
        </label>
        <button type="button" className="adm-btn primary sm" disabled={!!busy} onClick={save}>{busy === "save" ? "Đang lưu…" : "Lưu lịch"}</button>
      </div>
      <div className="tp-row tp-opts">
        <label className="tp-inline" title="Duyệt tối đa bao nhiêu website mỗi lần lấy danh sách">Duyệt tối đa {num("discover_max", 5, 300)} website</label>
        <label className="tp-inline" title="Dừng khi gặp liên tiếp bấy nhiêu website đã có trong hệ thống">Dừng sau {num("stop_after", 1, 100)} website đã có</label>
        <label className="tp-inline" title="Sau khi lấy danh sách, quét luôn bấy nhiêu website (0 = chỉ lấy danh sách)">Quét luôn {num("scan_sites", 0, 50)} website</label>
        <label className="tp-inline" title="Số trang tối đa mỗi website">{num("scan_pages", 1, 100)} trang/website</label>
      </div>
      <div className="tp-row">
        <button type="button" className="adm-btn sm" disabled={!!busy || !connected} onClick={discover}>{busy === "discover" ? "Đang lấy danh sách…" : "Tìm website mới ngay"}</button>
        <button type="button" className="adm-btn sm" disabled={!!busy} onClick={runNow}>{busy === "run" ? "Đang gửi…" : "Chạy cả quy trình ngay"}</button>
        {!connected && <span className="tp-warn">Chưa kết nối Siteinspire · <Link href="/admin/integrations">Kết nối</Link></span>}
      </div>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      {a.last_result && (
        <p className="tp-hint">Lần chạy gần nhất ({fmtDate(a.last_result.at)}): <span style={{ color: a.last_result.ok ? undefined : "var(--err)" }}>{a.last_result.message}</span></p>
      )}
      <p className="tp-hint">Extension phải đang mở trong Chrome. Nếu Chrome đóng đúng giờ chạy, extension chạy bù ngay khi mở lại.</p>
    </div>
  );
}
