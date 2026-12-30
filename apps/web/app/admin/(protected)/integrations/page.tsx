import { createSessionClient } from "../../../../lib/supabase-server";
import { getIntegration } from "../../../../lib/mobbin";
import { fmtDate } from "../../../../lib/format";
import { disconnectMobbin } from "../../integrations-actions";
import MobbinTest from "../../../../components/MobbinTest";

export const metadata = { title: "Kết nối · Siteatlas Admin" };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const sp = await searchParams;
  const db = await createSessionClient();
  const m = await getIntegration(db);
  const connected = Boolean(m?.access_token);

  return (
    <>
      <h1>Kết nối</h1>
      {sp.connected && <p className="msg ok">Đã kết nối Mobbin.</p>}
      {sp.error && <p className="msg err">Kết nối thất bại: {sp.error}</p>}

      <div className="card integ">
        <div className="integ-head">
          <div>
            <h3>Mobbin MCP</h3>
            <p className="muted small">api.mobbin.com/mcp · OAuth bằng tài khoản Mobbin của bạn</p>
          </div>
          <span className={`badge ${connected ? "done" : ""}`}>{connected ? "Đã kết nối" : "Chưa kết nối"}</span>
        </div>
        {connected && (
          <p className="small">
            Tài khoản: <b>{m!.account?.email ?? m!.account?.name ?? "—"}</b> · Kết nối lúc {fmtDate(m!.connected_at)} · Token hết hạn {fmtDate(m!.expires_at)}
            {m!.refresh_token ? " (tự làm mới)" : " (không có refresh token)"}
          </p>
        )}
        <div className="btns">
          {/* Route handler chuyển hướng sang Mobbin: dùng <a> để trình duyệt đi theo redirect */}
          <a className="btn sm" href="/api/oauth/mobbin/start">{connected ? "Kết nối lại" : "Kết nối Mobbin"}</a>
          {connected && <form action={disconnectMobbin}><button className="btn sm ghost">Ngắt kết nối</button></form>}
        </div>
        {connected && <MobbinTest />}
      </div>
    </>
  );
}
