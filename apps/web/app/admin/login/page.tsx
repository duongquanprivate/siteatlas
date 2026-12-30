import Link from "next/link";
import LoginForm from "./LoginForm";
import "../admin.css";

export const metadata = { title: "Đăng nhập admin · Siteatlas" };
export default function LoginPage() {
  return (
    <main className="adm-auth">
      <Link href="/" className="adm-brand"><span className="adm-logo">S</span><span><b>Siteatlas</b><small>Admin</small></span></Link>
      <LoginForm />
      <p className="muted small">Chỉ dành cho quản trị viên.</p>
    </main>
  );
}
