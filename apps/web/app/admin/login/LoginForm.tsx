"use client";
import { useActionState } from "react";
import { login, type LoginState } from "../actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="card form">
      <h1>Đăng nhập admin</h1>
      <label>Email<input name="email" type="email" autoComplete="email" defaultValue={state.email} key={state.email} required /></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Đang đăng nhập..." : "Đăng nhập"}</button>
    </form>
  );
}
