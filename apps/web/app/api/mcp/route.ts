// MCP server của Siteatlas (Streamable HTTP, không giữ phiên, chỉ đọc ảnh đã duyệt).
// Kết nối: https://markdao.site/api/mcp
import { NextResponse, type NextRequest } from "next/server";
import { INSTRUCTIONS, TOOLS, ToolError, callTool } from "../../../lib/mcp/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: any };

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });
const ok = (id: Msg["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handle(m: Msg) {
  switch (m.method) {
    case "initialize": {
      const asked = m.params?.protocolVersion;
      return ok(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "siteatlas", title: "Siteatlas", version: "1.0.0" },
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
        return ok(m.id, await callTool(name, m.params?.arguments ?? {}));
      } catch (e) {
        // Lỗi nghiệp vụ trả về trong kết quả để AI đọc được và tự sửa
        const msg = e instanceof ToolError ? e.message : `Lỗi máy chủ: ${(e as Error).message}`;
        return ok(m.id, { content: [{ type: "text", text: msg }], isError: true });
      }
    }
    default:
      return err(m.id, -32601, `Method not found: ${m.method}`);
  }
}

export async function POST(req: NextRequest) {
  let body: Msg | Msg[];
  try { body = await req.json(); } catch { return reply(err(null, -32700, "Parse error"), 400); }

  const msgs = Array.isArray(body) ? body : [body];
  if (msgs.some((m) => m?.jsonrpc !== "2.0")) return reply(err(null, -32600, "Invalid Request"), 400);
  const requests = msgs.filter((m) => m.id !== undefined && m.id !== null && m.method);
  // Chỉ có thông báo / phản hồi: 202 không nội dung
  if (requests.length === 0) return new NextResponse(null, { status: 202, headers: CORS });

  const results = await Promise.all(requests.map(handle));
  return reply(Array.isArray(body) ? results : results[0]);
}

// Không hỗ trợ luồng SSE từ server và không có phiên để xoá
export const GET = () => new NextResponse("Siteatlas MCP: dùng POST (Streamable HTTP).", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
export const DELETE = () => new NextResponse(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
