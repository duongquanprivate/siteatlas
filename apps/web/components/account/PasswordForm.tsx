"use client";
import { useActionState } from "react";
import { updatePassword, type AuthState } from "../../app/account/actions";
export default function PasswordForm() {
  const [s, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});
  return (
    <form action={action} className="ac-form" style={{ maxWidth: 380 }}>
      <label className="ac-field">Mật khẩu mới
        <input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </label>
      <label className="ac-field">Nhập lại mật khẩu mới
        <input name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </label>
      {s.error && <p className="ac-alert err" role="alert">{s.error}</p>}
      {s.notice && <p className="ac-alert ok" role="status">{s.notice}</p>}
      <button className="ac-btn primary" disabled={pending} style={{ alignSelf: "flex-start" }}>{pending ? "Đang lưu…" : "Đổi mật khẩu"}</button>
    </form>
  );
}
