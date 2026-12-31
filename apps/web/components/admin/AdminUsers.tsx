"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createAdmin, promoteAdmin, removeAdmin } from "../../app/admin/admin-users-actions";
import CopyText from "./CopyText";
export interface AdminRow { id: string; email: string; full_name: string | null; created_at: string; last_sign_in_at: string | null }
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa đăng nhập");
export default function AdminUsers({ rows, meId }: { rows: AdminRow[]; meId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ email: "", name: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const [made, setMade] = useState<{ email: string; password: string; loginUrl: string } | null>(null);
  const close = () => { setOpen(false); setError(null); setExists(false); setF({ email: "", name: "", password: "" }); };
  const submit = () => start(async () => {
    setError(null); setExists(false);
    const r = await createAdmin(f);
    if (!r.ok) { setError(r.error); setExists(!!r.exists); return; }
    close(); setMade({ email: r.email, password: r.password, loginUrl: r.loginUrl });
    router.refresh();
  });
  const promote = () => start(async () => {
    const r = await promoteAdmin(f.email);
    if (!r.ok) return setError(r.error);
    close(); router.refresh();
  });
  const remove = (a: AdminRow) => {
    if (!window.confirm(`Gỡ quyền admin của ${a.email}? Người này sẽ bị đăng xuất khỏi mọi thiết bị.`)) return;
    start(async () => {
      const r = await removeAdmin(a.id);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  };
  return (
    <>
      <div className="adm-actions" style={{ justifyContent: "flex-end", marginBottom: 12 }}>
        <button type="button" className="adm-btn primary" onClick={() => { setError(null); setOpen(true); }}>+ Thêm quản trị viên</button>
      </div>
      {error && !open && <p className="adm-alert err" role="alert">{error}</p>}
      <section className="adm-panel flush">
        <table className="adm-table">
          <thead><tr><th>Tài khoản</th><th>Tên</th><th>Tạo lúc</th><th>Đăng nhập gần nhất</th><th /></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td><b>{a.email}</b>{a.id === meId && <span className="adm-chip" style={{ marginLeft: 8 }}>Bạn</span>}</td>
                <td className="muted">{a.full_name ?? "—"}</td>
                <td className="muted">{fmt(a.created_at)}</td>
                <td className="muted">{fmt(a.last_sign_in_at)}</td>
                <td className="num">{a.id !== meId && <button type="button" className="adm-btn sm" disabled={pending} onClick={() => remove(a)}>Gỡ quyền</button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="adm-empty">Không đọc được danh sách. Kiểm tra migration 0027.</td></tr>}
          </tbody>
        </table>
      </section>
      {open && (
        <div className="adm-modal-bg" role="dialog" aria-modal="true" aria-label="Thêm quản trị viên" style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", background: "rgba(20,20,20,.45)", padding: 20 }}>
          <form className="adm-panel" style={{ width: "100%", maxWidth: 440, display: "flex", flexDirection: "column", gap: 14, padding: 24 }}
            onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Thêm quản trị viên</h2>
            <p className="muted small" style={{ margin: 0 }}>Tạo tài khoản mới với quyền admin đầy đủ: duyệt ảnh, chạy AI, đọc và ghi dữ liệu. Email được coi là đã xác nhận.</p>
            <label className="adm-field">Email
              <input type="email" required autoFocus value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setExists(false); }} />
            </label>
            <label className="adm-field">Tên hiển thị (không bắt buộc)
              <input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </label>
            <label className="adm-field">Mật khẩu ban đầu
              <input type="text" value={f.password} minLength={8} maxLength={72} autoComplete="off" placeholder="Để trống để tự tạo mật khẩu ngẫu nhiên" onChange={(e) => setF({ ...f, password: e.target.value })} />
            </label>
            {error && <p className="adm-alert err" role="alert">{error}</p>}
            {exists && (
              <div className="adm-alert warn" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
                <span>Cấp quyền admin cho tài khoản này?</span>
                <button type="button" className="adm-btn sm" disabled={pending} onClick={promote}>Cấp quyền</button>
              </div>
            )}
            <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="adm-btn" onClick={close}>Huỷ</button>
              <button className="adm-btn primary" disabled={pending}>{pending ? "Đang tạo…" : "Tạo tài khoản"}</button>
            </div>
          </form>
        </div>
      )}
      {made && (
        <div role="dialog" aria-modal="true" aria-label="Thông tin đăng nhập" style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", background: "rgba(20,20,20,.45)", padding: 20 }}>
          <div className="adm-panel" style={{ width: "100%", maxWidth: 480, display: "flex", flexDirection: "column", gap: 14, padding: 24 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Đã tạo tài khoản</h2>
            <p className="muted small" style={{ margin: 0 }}>Mật khẩu chỉ hiện <b>một lần</b>. Gửi cho người đó qua kênh an toàn và nhắc đổi mật khẩu sau khi đăng nhập (Tài khoản → Bảo mật).</p>
            <div className="adm-label">Email</div><CopyText text={made.email} />
            <div className="adm-label">Mật khẩu</div><CopyText text={made.password} />
            <div className="adm-label">Trang đăng nhập</div><CopyText text={made.loginUrl} />
            <div className="adm-actions" style={{ justifyContent: "flex-end" }}><button type="button" className="adm-btn primary" onClick={() => setMade(null)}>Đã lưu, đóng</button></div>
          </div>
        </div>
      )}
    </>
  );
}
