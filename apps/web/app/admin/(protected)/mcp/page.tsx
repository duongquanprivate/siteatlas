import PageHeader from "../../../../components/admin/PageHeader";
import CopyText from "../../../../components/admin/CopyText";
import { createSessionClient } from "../../../../lib/supabase-server";
import { TOOLS } from "../../../../lib/mcp/tools";
import { PAGE_TYPE_LABEL } from "../../../../lib/page-types";
import { fmtDate } from "../../../../lib/format";
import { revokeConnection } from "../../mcp-actions";

export const metadata = { title: "MCP · Siteatlas Admin" };

const URL_ = `${process.env.SITE_URL ?? "https://markdao.site"}/api/mcp`;

const CLIENTS: { name: string; where: string; code: string }[] = [
  { name: "Kiro", where: "~/.kiro/settings/mcp.json (Cmd+Shift+P → Kiro: Open user MCP config)", code: JSON.stringify({ mcpServers: { siteatlas: { url: URL_ } } }, null, 2) },
  { name: "Cursor", where: "~/.cursor/mcp.json", code: JSON.stringify({ mcpServers: { siteatlas: { url: URL_ } } }, null, 2) },
  { name: "VS Code (Copilot)", where: ".vscode/mcp.json trong dự án", code: JSON.stringify({ servers: { siteatlas: { type: "http", url: URL_ } } }, null, 2) },
  { name: "Claude Code", where: "Terminal", code: `claude mcp add --transport http siteatlas ${URL_}` },
  { name: "Claude Desktop", where: "Settings → Developer → Edit Config (claude_desktop_config.json)", code: JSON.stringify({ mcpServers: { siteatlas: { command: "npx", args: ["-y", "mcp-remote", URL_] } } }, null, 2) },
];

const PROMPTS = [
  "Tìm trong Siteatlas vài trang chủ phong cách Minimal, Big Type của studio kiến trúc, rồi thiết kế lại hero cho website của tôi theo hướng đó.",
  "Dùng Siteatlas: lấy 3 trang About của portfolio, so sánh bố cục, rồi viết component React cho trang About.",
  "Xem toàn bộ website Ligne trong Siteatlas và tóm tắt hệ thống typography, lưới và cách dùng ảnh.",
];

export default async function McpPage() {
  const db = await createSessionClient();
  const [{ data: counts }, { count: approved }, { count: untyped }, { data: conns }] = await Promise.all([
    db.rpc("filter_counts"),
    db.from("pages").select("*", { count: "exact", head: true }).eq("pool", "qualified"),
    db.from("pages").select("*", { count: "exact", head: true }).eq("pool", "qualified").is("page_type", null),
    db.from("oauth_tokens").select("id, user_email, created_at, last_used_at, refresh_expires_at, oauth_clients(client_name)")
      .is("revoked_at", null).gt("refresh_expires_at", new Date().toISOString()).order("last_used_at", { ascending: false, nullsFirst: false }),
  ]);
  const groups = new Map<string, { name: string; n: number }[]>();
  for (const r of (counts ?? []) as { category: string; name: string; n: number }[]) {
    if (!groups.has(r.category)) groups.set(r.category, []);
    groups.get(r.category)!.push({ name: r.name, n: Number(r.n) });
  }
  const LABEL: Record<string, string> = { page_type: "Loại trang", style: "Phong cách", site_type: "Loại website", subject: "Lĩnh vực" };

  return (
    <>
      <PageHeader kicker="Cài đặt" title="MCP cho AI" subtitle="Cho trợ lý AI (Kiro, Claude, Cursor…) tra cứu thư viện: lọc theo tag, xem ảnh, tải về để thiết kế theo." />

      <section className="adm-panel adm-mcp-url">
        <div>
          <div className="adm-label">Địa chỉ MCP server (Streamable HTTP)</div>
          <CopyText text={URL_} />
        </div>
        <p className="muted small">
          Lần đầu kết nối, ứng dụng AI sẽ <b>mở trình duyệt</b> để bạn đăng nhập tài khoản admin và bấm <b>Cho phép</b>.
          Quyền chỉ đọc: AI thấy <b>{approved ?? 0} ảnh đã duyệt</b>, không sửa được gì.
        </p>
      </section>
      {(untyped ?? 0) > 0 && (
        <p className="adm-alert warn">{untyped} ảnh đã duyệt chưa có loại trang, nên AI chưa lọc được chúng theo loại trang. Gắn loại trong Duyệt ảnh → Đã duyệt.</p>
      )}

      <h2 className="adm-h2">Kết nối đang hoạt động</h2>
      <section className="adm-panel flush">
        <table className="adm-table">
          <thead><tr><th>Ứng dụng</th><th>Tài khoản</th><th>Kết nối lúc</th><th>Dùng gần nhất</th><th></th></tr></thead>
          <tbody>
            {(conns ?? []).map((c: any) => (
              <tr key={c.id}>
                <td><b>{c.oauth_clients?.client_name ?? "MCP client"}</b></td>
                <td className="muted">{c.user_email}</td>
                <td className="muted">{fmtDate(c.created_at)}</td>
                <td className="muted">{fmtDate(c.last_used_at)}</td>
                <td className="num"><form action={revokeConnection}><input type="hidden" name="id" value={c.id} /><button className="adm-btn sm">Ngắt</button></form></td>
              </tr>
            ))}
            {!conns?.length && <tr><td colSpan={5} className="adm-empty">Chưa có ứng dụng nào kết nối.</td></tr>}
          </tbody>
        </table>
      </section>

      <h2 className="adm-h2">Cách kết nối</h2>
      <div className="adm-clients">
        {CLIENTS.map((c) => (
          <section key={c.name} className="adm-panel">
            <div className="adm-panel-head"><h2>{c.name}</h2></div>
            <p className="muted small">{c.where}</p>
            <pre className="adm-pre">{c.code}</pre>
          </section>
        ))}
      </div>

      <div className="adm-cols eq">
        <section className="adm-panel flush">
          <div className="adm-panel-head"><h2>Tool cho AI</h2><span className="muted">{TOOLS.length}</span></div>
          <ul className="adm-list">
            {TOOLS.map((t) => (
              <li key={t.name} className="adm-tool">
                <code>{t.name}</code>
                <span className="muted small">{t.description.split(". ")[0]}.</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="adm-panel">
          <div className="adm-panel-head"><h2>Bộ lọc AI đang thấy</h2></div>
          {[...groups.entries()].map(([cat, items]) => (
            <div key={cat} className="adm-filtergroup">
              <div className="adm-label">{LABEL[cat] ?? cat}</div>
              <div className="adm-chips">
                {items.map((i) => <span key={i.name} className="adm-chip">{cat === "page_type" ? PAGE_TYPE_LABEL[i.name] ?? i.name : i.name} <b>{i.n}</b></span>)}
              </div>
            </div>
          ))}
          {groups.size === 0 && <p className="muted">Chưa có ảnh đã duyệt nào có tag.</p>}
        </section>
      </div>

      <h2 className="adm-h2">Câu lệnh mẫu cho AI</h2>
      <section className="adm-panel flush">
        <ul className="adm-list">
          {PROMPTS.map((p) => <li key={p} className="adm-prompt"><CopyText text={p} /></li>)}
        </ul>
      </section>
    </>
  );
}
