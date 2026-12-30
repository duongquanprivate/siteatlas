import Link from "next/link";
import LoginForm from "./LoginForm";
import { safeNext } from "../../../lib/next-path";
import "../admin.css";

export const metadata = { title: "Đăng nhập · Siteatlas" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next, "");
  const forMcp = next.startsWith("/oauth/authorize");
  return (
    <main className="adm-auth split">
      <section className="adm-auth-hero">
        <Link href="/" className="adm-brand"><span className="adm-logo">S</span><span><b>Siteatlas</b><small>{forMcp ? "Kết nối MCP" : "Admin"}</small></span></Link>
        <div>
          <h2>Atlas của <em>giao diện</em> web.</h2>
          <p>Thu thập, duyệt và gắn tag giao diện website, để designer và trợ lý AI tra cứu.</p>
        </div>
        <div className="rule"><span>Thư viện giao diện</span><span>{forMcp ? "MCP" : "Quản trị"}</span></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="atlas" src="/logo.png" alt="" aria-hidden="true" />
      </section>
      <section className="adm-auth-panel">
        <LoginForm next={next || undefined}
          title={forMcp ? "Đăng nhập để kết nối" : undefined}
          subtitle={forMcp ? "Một ứng dụng AI đang xin quyền đọc thư viện Siteatlas. Đăng nhập để xem và xác nhận." : undefined} />
        <p className="muted small">Chỉ dành cho quản trị viên.</p>
      </section>
    </main>
  );
}
