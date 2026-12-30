import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "../../../../lib/origin";
import { CORS, analystResource, mcpResource } from "../../../../lib/oauth";

// RFC 9728: MCP server cho biết máy chủ xác thực nào cấp token
export function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const analyst = req.nextUrl.pathname.replace(/\/$/, "").endsWith("/api/mcp/analyst");
  return NextResponse.json({
    resource: analyst ? analystResource(origin) : mcpResource(origin),
    authorization_servers: [origin],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
    resource_name: "Siteatlas",
    resource_documentation: `${origin}/admin/mcp`,
  }, { headers: CORS });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
