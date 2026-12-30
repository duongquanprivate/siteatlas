import { redirect } from "next/navigation";
import { createSessionClient, isAdmin } from "../../../lib/supabase-server";
import Sidebar from "../../../components/admin/Sidebar";
import LiveRefresh from "../../../components/admin/LiveRefresh";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../../lib/env";
import "../admin.css";

export const dynamic = "force-dynamic";

// Kiểm tra lần hai ở server (ngoài middleware) trước khi render trang admin.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) redirect("/admin/login");
  const { count } = await db.from("pages").select("*", { count: "exact", head: true })
    .eq("pool", "unqualified").not("screenshot_path", "is", null);

  return (
    <div className="adm">
      <Sidebar email={user!.email ?? ""} pending={count ?? 0} />
      <main className="adm-main">{children}</main>
      <LiveRefresh url={SUPABASE_URL} anonKey={SUPABASE_ANON_KEY} />
    </div>
  );
}
