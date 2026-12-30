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
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Tự động hoá</h2>
        <div className="sa-actions">
          <button type="button" className="adm-btn" disabled={!!busy || !connected} onClick={discover}>{busy === "discover" ? "Đang lấy danh sách…" : "Tìm website mới ngay"}</button>
          <button type="button" className="adm-btn" disabled={!!busy} onClick={runNow}>{busy === "run" ? "Đang gửi…" : "Chạy cả quy trình ngay"}</button>
        </div>
      </div>
      {!connected && <p className="adm-alert err">Chưa kết nối Siteinspire. <Link href="/admin/integrations">Vào Kết nối để đăng nhập</Link> rồi quay lại.</p>}
      <div className="sa-form">
        <label className="wide" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={a.enabled} onChange={(e) => set("enabled", e.target.checked)} />
          Tự chạy mỗi ngày (extension phải đang mở trong Chrome)
        </label>
        <label>Giờ chạy (HH:MM, cách nhau bằng dấu phẩy)
          <input className="sv-input" value={times} onChange={(e) => setTimes(e.target.value)} placeholder="08:00, 20:00" />
        </label>
        <label>Duyệt tối đa bao nhiêu website mỗi lần
          <input className="sv-input" type="number" min={5} max={300} value={a.discover_max} onChange={(e) => set("discover_max", Number(e.target.value))} />
        </label>
        <label>Dừng khi gặp liên tiếp bao nhiêu website đã có
          <input className="sv-input" type="number" min={1} max={100} value={a.stop_after} onChange={(e) => set("stop_after", Number(e.target.value))} />
        </label>
        <label>Sau khi lấy danh sách, quét luôn bao nhiêu website (0 = chỉ lấy danh sách)
          <input className="sv-input" type="number" min={0} max={50} value={a.scan_sites} onChange={(e) => set("scan_sites", Number(e.target.value))} />
        </label>
        <label>Số trang tối đa mỗi website
          <input className="sv-input" type="number" min={1} max={100} value={a.scan_pages} onChange={(e) => set("scan_pages", Number(e.target.value))} />
        </label>
        <div className="sa-actions wide">
          <button type="button" className="adm-btn primary" disabled={!!busy} onClick={save}>{busy === "save" ? "Đang lưu…" : "Lưu lịch"}</button>
        </div>
      </div>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      {a.last_result && (
        <p className="muted small">Lần chạy gần nhất ({fmtDate(a.last_result.at)}): <span style={{ color: a.last_result.ok ? undefined : "#c0392b" }}>{a.last_result.message}</span></p>
      )}
      <p className="muted small">Giờ tính theo múi giờ của trình duyệt chạy extension. Nếu Chrome đóng đúng giờ chạy, extension chạy bù ngay khi mở lại.</p>
    </section>
  );
}
