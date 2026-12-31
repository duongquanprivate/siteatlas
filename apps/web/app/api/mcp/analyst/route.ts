// MCP "analyst" của Siteatlas (Streamable HTTP, không giữ phiên): giao việc phân tích website cho AI bên ngoài
// (ChatGPT, Claude...) rồi nhận kết quả về. Khác /api/mcp (chỉ đọc ảnh đã duyệt), endpoint này ghi được dữ liệu phân tích.
// Kết nối: https://markdao.site/api/mcp/analyst
import { NextResponse, type NextRequest } from "next/server";
import { INSTRUCTIONS, TOOLS, ToolError, callAnalystTool } from "../../../../lib/mcp/analyst";
import { getSupabase } from "../../../../lib/supabase";
import { publicOrigin } from "../../../../lib/origin";
import { analystMetadataUrl } from "../../../../lib/oauth";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};
type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: any };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });
const ok = (id: Msg["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
async function handle(m: Msg, token: string, client: string) {
  switch (m.method) {
    case "initialize": {
      const asked = m.params?.protocolVersion;
      return ok(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "siteatlas-analyst", title: "Siteatlas Analyst", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: TOOLS });
    case "tools/call": {
      const name = m.params?.name;
      if (!TOOLS.some((t) => t.name === name)) return err(m.id, -32602, `Unknown tool: ${name}`);
      try {
        return ok(m.id, await callAnalystTool(name, m.params?.arguments ?? {}, { token, client }));
      } catch (e) {
        // Lỗi nghiệp vụ trả về trong kết quả để AI đọc được và tự sửa
        const msg = e instanceof ToolError ? e.message : `Server error: ${(e as Error).message}`;
        return ok(m.id, { content: [{ type: "text", text: msg }], isError: true });
      }
    }
    default:
      return err(m.id, -32601, `Method not found: ${m.method}`);
  }
}
/** Bắt buộc Bearer token do Siteatlas cấp qua OAuth (chỉ admin cấp được). Sai hoặc thiếu → 401 để client mở trình duyệt đăng nhập. */
async function authorize(req: NextRequest): Promise<{ token: string; client: string } | NextResponse> {
  const meta = analystMetadataUrl(publicOrigin(req));
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const deny = (error: string, description: string) =>
    NextResponse.json({ error, error_description: description }, {
      status: 401,
      headers: { ...CORS, "WWW-Authenticate": `Bearer resource_metadata="${meta}", error="${error}", error_description="${description}"` },
    });
  if (!token) return deny("invalid_request", "Authorization needed");
  const { data, error } = await getSupabase().rpc("oauth_validate_admin", { p_access: token });
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500, headers: CORS });
  if (!data?.length) return deny("invalid_token", "Token expired, revoked or not an admin token");
  return { token, client: data[0].client_name ?? "MCP client" };
}
export async function POST(req: NextRequest) {
  const auth = await authorize(req);
  if (auth instanceof NextResponse) return auth;
  let body: Msg | Msg[];
  try { body = await req.json(); } catch { return reply(err(null, -32700, "Parse error"), 400); }
  const msgs = Array.isArray(body) ? body : [body];
  if (msgs.some((m) => m?.jsonrpc !== "2.0")) return reply(err(null, -32600, "Invalid Request"), 400);
  const requests = msgs.filter((m) => m.id !== undefined && m.id !== null && m.method);
  // Chỉ có thông báo / phản hồi: 202 không nội dung
  if (requests.length === 0) return new NextResponse(null, { status: 202, headers: CORS });
  const results = await Promise.all(requests.map((m) => handle(m, auth.token, auth.client)));
  return reply(Array.isArray(body) ? results : results[0]);
}
// Không hỗ trợ luồng SSE từ server và không có phiên để xoá
export const GET = () => new NextResponse("Siteatlas Analyst MCP: dùng POST (Streamable HTTP).", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
export const DELETE = () => new NextResponse(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
