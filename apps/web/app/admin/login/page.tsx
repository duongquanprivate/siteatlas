import Link from "next/link";
import LoginForm from "./LoginForm";
import { safeNext } from "../../../lib/next-path";
import "../admin.css";

export const metadata = { title: "Đăng nhập · Siteatlas" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next, "");
  const forMcp = next.startsWith("/oauth/authorize");
  return (
    <main className="adm-auth">
      <Link href="/" className="adm-brand"><span className="adm-logo">S</span><span><b>Siteatlas</b><small>{forMcp ? "Kết nối MCP" : "Admin"}</small></span></Link>
      <LoginForm next={next || undefined}
        title={forMcp ? "Đăng nhập để kết nối" : undefined}
        subtitle={forMcp ? "Một ứng dụng AI đang xin quyền đọc thư viện Siteatlas. Đăng nhập để xem và xác nhận." : undefined} />
      <p className="muted small">Chỉ dành cho quản trị viên.</p>
    </main>
  );
}
