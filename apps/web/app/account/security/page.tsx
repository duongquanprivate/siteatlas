import { createSessionClient } from "../../../lib/supabase-server";
import PasswordForm from "../../../components/account/PasswordForm";
export const metadata = { title: "Bảo mật · Siteatlas" };
export default async function SecurityPage() {
  const { data: { user } } = await (await createSessionClient()).auth.getUser();
  return (
    <>
      <h1>Bảo <em>mật</em></h1>
      <p className="ac-lead">Đăng nhập bằng <b>{user?.email}</b>.</p>
      <section className="ac-section">
        <div className="ac-section-head"><div><h2>Đổi mật khẩu</h2><p>Ít nhất 8 ký tự.</p></div></div>
        <PasswordForm />
      </section>
    </>
  );
}
