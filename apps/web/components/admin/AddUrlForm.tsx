"use client";
import { useState } from "react";
import { runOnBot } from "../../lib/run-on-bot";
import BotPicker from "./BotPicker";
import Icon from "./Icon";
import { useBots } from "./useBots";
// Chạy việc quét trên trình duyệt đã chọn (máy này hoặc máy khác đang mở Chrome có extension).
export default function AddUrlForm() {
  const bots = useBots();
  const [value, setValue] = useState("");
  const [mode, setMode] = useState("page");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let u: URL;
    try { u = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`); }
    catch { return setMsg({ ok: false, text: "URL không hợp lệ." }); }
    if (!u.hostname.includes(".")) return setMsg({ ok: false, text: "URL không hợp lệ." });
    const pages = mode === "page" ? 1 : Number(mode);
    const plain = new URL(u.href); plain.hash = "";
    u.hash = `siteatlas-scan=${pages}`;
    setBusy(true);
    const ok = await runOnBot({ chosen: bots.chosen, local: bots.local, localUrl: u.href, kind: "scan", payload: { url: plain.href, pages }, onMsg: setMsg });
    setBusy(false);
    if (ok) setValue("");
  };
  return (
    <form className="adm-addurl" onSubmit={submit}>
      <input type="text" inputMode="url" placeholder="Dán URL website, ví dụ https://example.com/pricing" value={value}
        onChange={(e) => { setValue(e.target.value); setMsg(null); }} aria-label="URL website" required />
      <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Phạm vi quét">
        <option value="page">Chỉ trang này</option>
        <option value="10">Cả website · tối đa 10 trang</option>
        <option value="20">Cả website · tối đa 20 trang</option>
        <option value="50">Cả website · tối đa 50 trang</option>
        <option value="100">Cả website · tối đa 100 trang</option>
      </select>
      <BotPicker bots={bots} />
      <button type="submit" className="adm-btn primary" disabled={busy}><Icon name="plug" size={14} />{busy ? "Đang gửi…" : "Quét & phân tích"}</button>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
    </form>
  );
}
