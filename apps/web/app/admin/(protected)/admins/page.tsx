import PageHeader from "../../../../components/admin/PageHeader";
import AdminUsers, { type AdminRow } from "../../../../components/admin/AdminUsers";
import { createSessionClient } from "../../../../lib/supabase-server";
export const metadata = { title: "Quản trị viên · Siteatlas Admin" };
export default async function AdminsPage() {
  const db = await createSessionClient();
  const [{ data: { user } }, { data, error }] = await Promise.all([db.auth.getUser(), db.rpc("admin_list")]);
  return (
    <>
      <PageHeader kicker="Cài đặt" title="Quản trị viên" subtitle="Tài khoản có quyền vào trang admin. Thêm người mới hoặc gỡ quyền người cũ." />
      {error && <p className="adm-alert err">{/admin_list|is_admin_live/.test(error.message) ? "Chưa chạy migration 0027_admin_users.sql." : error.message}</p>}
      <AdminUsers rows={(data ?? []) as AdminRow[]} meId={user?.id ?? ""} />
      <p className="muted small" style={{ marginTop: 16 }}>
        Người dùng thường tự đăng ký ở <code>/signup</code> không có quyền admin. Nếu họ đã có tài khoản, nhập email của họ ở “Thêm quản trị viên” để cấp quyền.
        Quyền mới có hiệu lực sau khi người đó đăng nhập lại. Gỡ quyền thì mọi phiên của họ bị đăng xuất.
      </p>
    </>
  );
}
