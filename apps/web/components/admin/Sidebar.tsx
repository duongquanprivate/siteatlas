"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";
import { logout } from "../../app/admin/actions";

const GROUPS = [
  { label: null, items: [{ href: "/admin", label: "Tổng quan", icon: "home", exact: true }] },
  { label: "Thu thập", items: [
    { href: "/admin/sites", label: "Website", icon: "globe" },
    { href: "/admin/pool", label: "Duyệt ảnh", icon: "images", badgeKey: "pending" },
  ] },
  { label: "Cài đặt", items: [
    { href: "/admin/ai", label: "Cài đặt AI", icon: "sparkle" },
    { href: "/admin/mcp", label: "MCP cho AI", icon: "sparkle" },
    { href: "/admin/admins", label: "Quản trị viên", icon: "plug" },
    { href: "/admin/bots", label: "Trình duyệt", icon: "monitor" },
    { href: "/admin/integrations", label: "Kết nối", icon: "plug" },
    { href: "/admin/extension", label: "Chrome extension", icon: "puzzle" },
  ] },
] as const;

export default function Sidebar({ email, pending }: { email: string; pending: number }) {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
  return (
    <aside className="adm-side">
      <Link href="/admin" className="adm-brand">
        <span className="adm-logo">S</span>
        <span><b>Siteatlas</b><small>Admin</small></span>
      </Link>
      <nav>
        {GROUPS.map((g, i) => (
          <div key={i} className="adm-group">
            {g.label && <div className="adm-group-label">{g.label}</div>}
            {g.items.map((it) => (
              <Link key={it.href} href={it.href} className={`adm-link ${active(it.href, "exact" in it && it.exact) ? "on" : ""}`}>
                <Icon name={it.icon} />
                <span>{it.label}</span>
                {"badgeKey" in it && pending > 0 && <span className="adm-count">{pending > 999 ? "999+" : pending}</span>}
              </Link>
            ))}
          </div>
        ))}
        <div className="adm-group">
          <div className="adm-group-label">Công khai</div>
          <Link href="/explore" className="adm-link" target="_blank"><Icon name="compass" /><span>Trang Khám phá</span><Icon name="external" size={13} /></Link>
        </div>
      </nav>
      <div className="adm-user">
        <span className="adm-avatar">{email.slice(0, 1).toUpperCase()}</span>
        <span className="adm-email" title={email}>{email}</span>
        <form action={logout}><button className="adm-iconbtn" title="Đăng xuất" aria-label="Đăng xuất"><Icon name="logout" /></button></form>
      </div>
    </aside>
  );
}
