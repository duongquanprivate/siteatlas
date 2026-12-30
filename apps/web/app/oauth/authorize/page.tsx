import Link from "next/link";
import { redirect } from "next/navigation";
import { createSessionClient, isAdmin } from "../../../lib/supabase-server";
import { getSupabase } from "../../../lib/supabase";
import { logout } from "../../admin/actions";
import Consent from "./Consent";
import "../../admin/admin.css";
import "../oauth.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kết nối MCP · Siteatlas" };

type SP = Record<string, string | undefined>;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="adm-auth">
      <Link href="/" className="adm-brand"><span className="adm-logo">S</span><span><b>Siteatlas</b><small>Kết nối MCP</small></span></Link>
      {children}
    </main>
  );
}
const Problem = ({ text }: { text: string }) => (
  <Shell><div className="oa-card"><h1>Không thể kết nối</h1><p className="adm-alert err">{text}</p><p className="muted small">Thử kết nối lại từ ứng dụng AI của bạn.</p></div></Shell>
);

export default async function Authorize({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  if (sp.response_type !== "code") return <Problem text="Chỉ hỗ trợ response_type=code." />;
  if (!sp.client_id || !sp.redirect_uri) return <Problem text="Thiếu client_id hoặc redirect_uri." />;
  if (!sp.code_challenge || (sp.code_challenge_method ?? "S256") !== "S256") return <Problem text="Cần PKCE với code_challenge_method=S256." />;

  const { data: client } = await getSupabase().rpc("oauth_get_client", { p_client_id: sp.client_id })
    .maybeSingle<{ client_name: string; redirect_uris: string[] }>();
  if (!client) return <Problem text="Ứng dụng chưa đăng ký với Siteatlas." />;
  if (!client.redirect_uris.includes(sp.redirect_uri)) return <Problem text="Địa chỉ trả về không khớp với ứng dụng đã đăng ký." />;

  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) {
    const here = `/oauth/authorize?${new URLSearchParams(sp as Record<string, string>)}`;
    redirect(`/admin/login?next=${encodeURIComponent(here)}`);
  }
  if (!isAdmin(user)) {
    return (
      <Shell>
        <div className="oa-card">
          <h1>Tài khoản không có quyền</h1>
          <p className="muted"><b>{user.email}</b> chưa được cấp quyền dùng MCP của Siteatlas.</p>
          <form action={logout}><button className="adm-btn">Đăng nhập tài khoản khác</button></form>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Consent clientName={client.client_name} email={user.email ?? ""}
        req={{ client_id: sp.client_id, redirect_uri: sp.redirect_uri, code_challenge: sp.code_challenge, state: sp.state, scope: sp.scope }} />
    </Shell>
  );
}
