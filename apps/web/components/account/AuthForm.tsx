"use client";
import Link from "next/link";
import { useActionState } from "react";
import { forgot, login, signup, type AuthState } from "../../app/account/actions";
type Mode = "login" | "signup" | "forgot";
const COPY = {
  login: { title: "Đăng nhập", lead: "Vào tài khoản để tạo khoá MCP và quản lý kết nối.", cta: "Đăng nhập", busy: "Đang đăng nhập…", action: login },
  signup: { title: "Tạo tài khoản", lead: "Miễn phí. Dùng để tạo khoá MCP hoặc kết nối bằng OAuth.", cta: "Tạo tài khoản", busy: "Đang tạo…", action: signup },
  forgot: { title: "Quên mật khẩu", lead: "Nhập email, chúng tôi gửi link đặt lại mật khẩu.", cta: "Gửi link", busy: "Đang gửi…", action: forgot },
} as const;
export default function AuthForm({ mode, next, notice }: { mode: Mode; next?: string; notice?: string }) {
  const c = COPY[mode];
  const [s, action, pending] = useActionState<AuthState, FormData>(c.action, {});
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  if (s.sent) {
    return (
      <div className="ac-form ac-sent">
        <div className="ac-check" aria-hidden="true">✓</div>
        <h1>Kiểm tra email</h1>
        <p className="lead">
          {s.sent === "signup"
            ? <>Nếu <b>{s.email}</b> chưa có tài khoản, chúng tôi đã gửi link xác nhận. Bấm link đó để hoàn tất.</>
            : <>Nếu <b>{s.email}</b> có tài khoản, chúng tôi đã gửi link đặt lại mật khẩu.</>}
        </p>
        <p className="ac-fine">Không thấy email? Xem thư mục spam, hoặc đợi vài phút. Mở link trên cùng trình duyệt với trang này.</p>
        <Link href={`/login${q}`} className="ac-btn">Về đăng nhập</Link>
      </div>
    );
  }
  return (
    <form action={action} className="ac-form">
      <div>
        <h1>{c.title}</h1>
        <p className="lead">{c.lead}</p>
      </div>
      {notice && !s.error && <p className="ac-alert ok" role="status">{notice}</p>}
      {next && <input type="hidden" name="next" value={next} />}
      {mode === "signup" && (
        <label className="ac-field"><span>Tên hiển thị <small>(không bắt buộc)</small></span>
          <input name="name" autoComplete="name" maxLength={80} placeholder="Nguyễn Văn A" />
        </label>
      )}
      <label className="ac-field">Email
        <input name="email" type="email" autoComplete="email" defaultValue={s.email} key={s.email} placeholder="ban@congty.com" required />
      </label>
      {mode !== "forgot" && (
        <label className="ac-field">Mật khẩu
          <input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} maxLength={72} placeholder={mode === "signup" ? "Ít nhất 8 ký tự" : ""} required />
        </label>
      )}
      {mode === "signup" && (
        <label className="ac-field">Nhập lại mật khẩu
          <input name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
        </label>
      )}
      {s.error && <p className="ac-alert err" role="alert">{s.error}</p>}
      <button className="ac-btn primary block" disabled={pending}>{pending ? c.busy : c.cta}</button>
      {mode === "login" && <p className="ac-switch"><Link href="/forgot">Quên mật khẩu?</Link></p>}
      <p className="ac-switch">
        {mode === "signup" ? <>Đã có tài khoản? <Link href={`/login${q}`}>Đăng nhập</Link></>
          : mode === "login" ? <>Chưa có tài khoản? <Link href={`/signup${q}`}>Tạo tài khoản</Link></>
          : <Link href="/login">Quay lại đăng nhập</Link>}
      </p>
      {mode === "signup" && <p className="ac-fine">Bằng việc tạo tài khoản, bạn đồng ý chỉ dùng thư viện cho mục đích tham khảo thiết kế.</p>}
    </form>
  );
}
