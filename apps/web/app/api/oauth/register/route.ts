import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { CORS, isAllowedRedirect } from "../../../../lib/oauth";

const fail = (error: string, description: string) =>
  NextResponse.json({ error, error_description: description }, { status: 400, headers: CORS });

// RFC 7591: client tự đăng ký (public client, PKCE, không client secret)
export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return fail("invalid_client_metadata", "Body phải là JSON"); }
  const uris: unknown = body?.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === "string" && u.length < 500 && isAllowedRedirect(u))) {
    return fail("invalid_redirect_uri", "redirect_uris phải là https, http://localhost hoặc scheme của ứng dụng");
  }
  const { data, error } = await getSupabase().rpc("oauth_register_client", {
    p_name: typeof body.client_name === "string" ? body.client_name : "MCP client",
    p_redirect_uris: uris,
  }).single<{ client_id: string; client_name: string; redirect_uris: string[] }>();
  if (error || !data) return fail("server_error", error?.message ?? "Không đăng ký được");
  return NextResponse.json({
    client_id: data.client_id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: data.client_name,
    redirect_uris: data.redirect_uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: "mcp",
  }, { status: 201, headers: CORS });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
