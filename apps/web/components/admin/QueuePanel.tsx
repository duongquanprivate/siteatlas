"use client";
import { useState } from "react";
import { queueSites } from "../../app/admin/queue-actions";
import { runOnBot } from "../../lib/run-on-bot";
import BotPicker from "./BotPicker";
import Icon from "./Icon";
import { useBots } from "./useBots";

/** Hàng đợi quét: thêm nhiều website cùng lúc, và quét hàng loạt bằng extension (hoặc CLI). */
export default function QueuePanel({ pending }: { pending: number }) {
  const bots = useBots();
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
  const scan = async () => {
    const u = new URL("/admin/sites", location.origin);
    u.hash = `siteatlas-queue=${count}x${pages}`;
    await runOnBot({ chosen: bots.chosen, local: bots.local, localUrl: u.href, kind: "queue", payload: { count: Number(count), pages: Number(pages) }, onMsg: setMsg });
  };
  return (
    <div className="tp">
      <form onSubmit={add} className="tp-grid">
        <textarea className="sv-input" rows={3} value={text} aria-label="Danh sách website, mỗi dòng một URL"
          onChange={(e) => { setText(e.target.value); setMsg(null); }} placeholder={"https://example.com\nhttps://another.com"} />
        <div className="tp-side">
          <button type="submit" className="adm-btn" disabled={busy || !text.trim()}>{busy ? "Đang thêm…" : "Thêm vào hàng đợi"}</button>
          <div className="tp-run">
            <BotPicker bots={bots} />
            <select className="adm-select" value={count} onChange={(e) => setCount(e.target.value)} aria-label="Số website mỗi lượt">
              {[1, 3, 5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} website</option>)}
            </select>
            <select className="adm-select" value={pages} onChange={(e) => setPages(e.target.value)} aria-label="Số trang mỗi website">
              {[5, 10, 20, 50, 100].map((n) => <option key={n} value={n}>≤ {n} trang</option>)}
            </select>
            <button type="button" className="adm-btn primary" disabled={pending === 0} onClick={scan}><Icon name="refresh" size={14} />Quét hàng đợi ({pending})</button>
          </div>
        </div>
      </form>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      <p className="tp-hint">Mỗi dòng một URL, tối đa 200. Website mới từ Siteinspire tự vào hàng đợi qua “Tự động hoá”.</p>
    </div>
  );
}
