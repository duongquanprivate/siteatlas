import { redirect } from "next/navigation";
import { createSessionClient, isAdmin } from "../../../lib/supabase-server";
import Link from "next/link";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

// Kiểm tra lần hai ở server (ngoài middleware) trước khi render trang admin.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSessionClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!isAdmin(user)) redirect("/admin/login");
  return (
    <div className="admin">
      <header className="bar">
        <strong>Siteatlas Admin</strong>
        <nav className="adminnav">
          <Link href="/admin">Tổng quan</Link>
          <Link href="/admin/sites">Website</Link>
          <Link href="/admin/pool">Duyệt ảnh</Link>
          <Link href="/admin/integrations">Kết nối</Link>
        </nav>
        <span className="muted">{user!.email}</span>
        <form action={logout}><button className="btn ghost">Đăng xuất</button></form>
      </header>
      <main className="wrap">{children}</main>
    </div>
  );
}
