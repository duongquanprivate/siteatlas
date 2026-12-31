import { createSessionClient } from "../../lib/supabase-server";
import { originFromHeaders } from "../../lib/origin";
import KeyManager, { type KeyRow } from "../../components/account/KeyManager";
import ConnectGuide from "../../components/account/ConnectGuide";
import ConnectionList, { type ConnRow } from "../../components/account/ConnectionList";
import CopyButton from "../../components/account/CopyButton";
export default async function AccountPage() {
  const db = await createSessionClient();
  const [{ data: keys }, { data: conns }, { data: usage }] = await Promise.all([
    db.from("api_keys").select("id, name, prefix, created_at, last_used_at").is("revoked_at", null).order("id", { ascending: false }),
    db.rpc("my_mcp_connections"),
    db.rpc("mcp_usage_today"),
  ]);
  const url = `${await originFromHeaders()}/api/mcp`;
  const used = Number((usage as { calls?: number } | null)?.calls ?? 0);
  const limit = Number((usage as { limit?: number } | null)?.limit ?? 2000);
  const list = (keys ?? []) as KeyRow[];
  return (
    <>
      <h1>Khoá MCP <em>& kết nối</em></h1>
      <p className="ac-lead">Cho trợ lý AI của bạn (ChatGPT, Claude, Cursor, Kiro…) tìm và xem ảnh trong thư viện Siteatlas. Chỉ đọc: AI không sửa được dữ liệu.</p>
      <div className="ac-meter">
        <span>Hôm nay {used.toLocaleString("vi-VN")} / {limit.toLocaleString("vi-VN")} lượt gọi</span>
        <div className="bar"><i style={{ width: `${Math.min(100, Math.round((used / limit) * 100))}%` }} /></div>
      </div>
      <section className="ac-section">
        <div className="ac-section-head">
          <div><h2>Địa chỉ MCP</h2><p>Streamable HTTP. Dùng chung cho OAuth và khoá.</p></div>
        </div>
        <div className="ac-card pad" style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
          <code style={{ fontSize: 13.5 }}>{url}</code>
          <CopyButton text={url} />
        </div>
      </section>
      <section className="ac-section"><KeyManager keys={list} canCreate={list.length < 5} /></section>
      <section className="ac-section">
        <div className="ac-section-head"><div><h2>Cách kết nối</h2><p>Chọn OAuth nếu ứng dụng hỗ trợ, hoặc dùng khoá.</p></div></div>
        <ConnectGuide url={url} />
      </section>
      <section className="ac-section">
        <div className="ac-section-head"><div><h2>Ứng dụng đã kết nối bằng OAuth</h2><p>Ngắt kết nối để thu hồi quyền ngay.</p></div></div>
        <ConnectionList rows={(conns ?? []) as ConnRow[]} />
      </section>
    </>
  );
}
