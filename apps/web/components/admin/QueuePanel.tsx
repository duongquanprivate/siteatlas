"use client";
import { useState } from "react";
import { queueSites } from "../../app/admin/queue-actions";
import Icon from "./Icon";

/** Hàng đợi quét: thêm nhiều website cùng lúc, và quét hàng loạt bằng extension (hoặc CLI). */
export default function QueuePanel({ pending }: { pending: number }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [count, setCount] = useState("5");
  const [pages, setPages] = useState("20");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await queueSites(text);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `Đã thêm ${r.added} website vào hàng đợi${r.duplicate ? `, ${r.duplicate} đã có` : ""}${r.invalid.length ? `, ${r.invalid.length} URL không hợp lệ (${r.invalid.slice(0, 3).join(", ")})` : ""}.` });
    if (r.added) setText("");
  };
  const scan = () => {
    const u = new URL("/admin/sites", location.origin);
    u.hash = `siteatlas-queue=${count}x${pages}`;
    if (!window.open(u.href, "_blank")) setMsg({ ok: false, text: "Trình duyệt chặn mở tab mới. Hãy cho phép popup cho trang này." });
    else setMsg({ ok: true, text: "Đã mở tab mới. Extension lần lượt quét các website đang chờ và đóng tab khi xong. Cần extension bản mới nhất và đã đăng nhập." });
  };
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Hàng đợi quét · {pending} website đang chờ</h2>
        <div className="sa-actions">
          <select className="adm-select" value={count} onChange={(e) => setCount(e.target.value)} aria-label="Số website mỗi lượt">
            {[1, 3, 5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} website</option>)}
          </select>
          <select className="adm-select" value={pages} onChange={(e) => setPages(e.target.value)} aria-label="Số trang mỗi website">
            {[5, 10, 20, 50, 100].map((n) => <option key={n} value={n}>≤ {n} trang/website</option>)}
          </select>
          <button type="button" className="adm-btn primary" disabled={pending === 0} onClick={scan}><Icon name="refresh" size={14} />Quét hàng đợi</button>
        </div>
      </div>
      <form onSubmit={add} className="sa-form">
        <label className="wide">Thêm nhiều website (mỗi dòng một URL, tối đa 200)
          <textarea className="sv-input" rows={4} value={text} onChange={(e) => { setText(e.target.value); setMsg(null); }} placeholder={"https://example.com\nhttps://another.com"} />
        </label>
        <div className="sa-actions wide">
          <button type="submit" className="adm-btn" disabled={busy || !text.trim()}>{busy ? "Đang thêm…" : "Thêm vào hàng đợi"}</button>
        </div>
      </form>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      <p className="muted small">Website mới từ Siteinspire tự vào hàng đợi bằng khối “Tự động hoá” bên dưới.</p>
    </section>
  );
}
