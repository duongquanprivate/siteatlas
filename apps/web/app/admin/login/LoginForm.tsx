"use client";
import { useActionState } from "react";
import { login, type LoginState } from "../actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="adm-auth-card">
      <div>
        <h1>Đăng nhập</h1>
        <p className="adm-sub">Quản lý thư viện giao diện Siteatlas.</p>
      </div>
      <label className="adm-field">Email
        <input name="email" type="email" autoComplete="email" defaultValue={state.email} key={state.email} required />
      </label>
      <label className="adm-field">Mật khẩu
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state.error && <p className="adm-alert err" role="alert">{state.error}</p>}
      <button className="adm-btn primary block" disabled={pending}>{pending ? "Đang đăng nhập..." : "Đăng nhập"}</button>
    </form>
  );
}
