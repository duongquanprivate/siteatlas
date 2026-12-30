"use client";
import { useState } from "react";
import Icon from "./Icon";
// Mở URL trong tab mới kèm hash; extension Siteatlas Capture nhận hash, tự quét và lưu ảnh.
export default function AddUrlForm() {
  const [value, setValue] = useState("");
  const [mode, setMode] = useState("page");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let u: URL;
    try { u = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`); }
    catch { return setMsg({ ok: false, text: "URL không hợp lệ." }); }
    if (!u.hostname.includes(".")) return setMsg({ ok: false, text: "URL không hợp lệ." });
    u.hash = `siteatlas-scan=${mode === "page" ? 1 : mode}`;
    const w = window.open(u.href, "_blank");
    if (!w) return setMsg({ ok: false, text: "Trình duyệt chặn mở tab mới. Hãy cho phép popup cho trang này." });
    setMsg({ ok: true, text: "Đã mở tab mới. Extension tự quét từng section, AI kiểm tra và chụp lại phần bị trống, rồi phân tích và tự duyệt. Xong tab tự đóng. Cần extension bản mới nhất và đã đăng nhập." });
    setValue("");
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
      <button type="submit" className="adm-btn primary"><Icon name="plug" size={14} />Quét &amp; phân tích</button>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
    </form>
  );
}
