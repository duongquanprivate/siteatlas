"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const ITEMS = [
  { href: "/account", label: "Khoá MCP & kết nối", exact: true },
  { href: "/account/security", label: "Bảo mật" },
] as const;
export default function AccountNav({ admin }: { admin: boolean }) {
  const path = usePathname();
  return (
    <nav>
      <div className="ac-nav-label">Tài khoản</div>
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className={`ac-nav ${path === i.href ? "on" : ""}`}>{i.label}</Link>
      ))}
      <div className="ac-nav-label" style={{ marginTop: 14 }}>Thư viện</div>
      <Link href="/explore" className="ac-nav">Khám phá</Link>
      {admin && <Link href="/admin" className="ac-nav">Quản trị</Link>}
    </nav>
  );
}
