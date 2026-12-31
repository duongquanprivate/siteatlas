"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createKey, revokeKey } from "../../app/account/actions";
import CopyButton from "./CopyButton";
export interface KeyRow { id: number; name: string; prefix: string; created_at: string; last_used_at: string | null }
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa dùng");
/** Danh sách khoá MCP, tạo khoá mới và thu hồi. Khoá đầy đủ chỉ hiện một lần sau khi tạo (như Chronicle, folk). */
export default function KeyManager({ keys, canCreate }: { keys: KeyRow[]; canCreate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<{ key: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = () => start(async () => {
    setError(null);
    const r = await createKey(name.trim() || "Khoá MCP");
    if (!r.ok) return setError(r.error);
    setAsking(false); setName(""); setFresh({ key: r.key, name: r.name });
    router.refresh();
  });
  const revoke = (k: KeyRow) => {
    if (!window.confirm(`Thu hồi khoá "${k.name}"? Ứng dụng đang dùng khoá này sẽ không đọc được thư viện nữa.`)) return;
    start(async () => {
      const r = await revokeKey(k.id);
      if (!r.ok) setError(r.error ?? "Không thu hồi được.");
      router.refresh();
    });
  };
  return (
    <>
      <div className="ac-section-head">
        <div><h2>Khoá MCP</h2><p>Dán khoá vào ứng dụng AI để đọc thư viện mà không cần đăng nhập trình duyệt.</p></div>
        <button type="button" className="ac-btn primary" disabled={!canCreate} onClick={() => { setError(null); setAsking(true); }}
          title={canCreate ? "" : "Đã đủ 5 khoá đang dùng"}>+ Tạo khoá mới</button>
      </div>
      {error && !asking && <p className="ac-alert err" role="alert">{error}</p>}
      <div className="ac-card">
        <table className="ac-table">
          <thead><tr><th>Tên</th><th>Khoá</th><th>Tạo lúc</th><th>Dùng gần nhất</th><th /></tr></thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <td><b>{k.name}</b></td>
                <td><code>{k.prefix}…</code></td>
                <td className="ac-muted">{fmt(k.created_at)}</td>
                <td className="ac-muted">{fmt(k.last_used_at)}</td>
                <td className="num"><button type="button" className="ac-btn sm danger" disabled={pending} onClick={() => revoke(k)}>Thu hồi</button></td>
              </tr>
            ))}
            {!keys.length && <tr><td colSpan={5} className="ac-empty">Chưa có khoá nào. Bấm “Tạo khoá mới”, hoặc kết nối bằng OAuth ở dưới.</td></tr>}
          </tbody>
        </table>
      </div>
      {asking && (
        <div className="ac-modal-bg" role="dialog" aria-modal="true" aria-label="Tạo khoá MCP">
          <form className="ac-modal" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <h3>Đặt tên cho khoá</h3>
            <div className="ac-note">
              Khoá đầy đủ chỉ hiện <b>một lần</b> ngay sau khi tạo. Không chia sẻ khoá cho người khác. Mất khoá thì thu hồi và tạo khoá mới.
              Khoá chỉ đọc thư viện, không sửa được dữ liệu.
            </div>
            <label className="ac-field">Tên khoá
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="vd. Cursor trên laptop" autoFocus />
              <small>Chọn tên dễ nhớ để biết khoá này dùng cho ứng dụng nào.</small>
            </label>
            {error && <p className="ac-alert err" role="alert">{error}</p>}
            <div className="row">
              <button type="button" className="ac-btn" onClick={() => setAsking(false)}>Huỷ</button>
              <button className="ac-btn primary" disabled={pending}>{pending ? "Đang tạo…" : "Tạo khoá"}</button>
            </div>
          </form>
        </div>
      )}
      {fresh && (
        <div className="ac-modal-bg" role="dialog" aria-modal="true" aria-label="Sao chép khoá">
          <div className="ac-modal">
            <h3>Sao chép khoá ngay</h3>
            <p>Khoá “{fresh.name}” sẽ <b>không hiện lại</b>. Lưu nó vào nơi an toàn rồi dán vào ứng dụng AI.</p>
            <div className="ac-keybox">{fresh.key}</div>
            <div className="row">
              <button type="button" className="ac-btn" onClick={() => setFresh(null)}>Đóng</button>
              <CopyButton text={fresh.key} label="Sao chép khoá" className="ac-btn primary" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
