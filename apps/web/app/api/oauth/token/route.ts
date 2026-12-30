import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { CORS } from "../../../../lib/oauth";

const out = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store", Pragma: "no-cache" } });

async function params(req: NextRequest): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return (await req.json().catch(() => ({}))) as Record<string, string>;
  return Object.fromEntries(new URLSearchParams(await req.text()));
}

export async function POST(req: NextRequest) {
  const p = await params(req);
  const db = getSupabase();
  let res;
  if (p.grant_type === "authorization_code") {
    if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) return out({ error: "invalid_request", error_description: "Thiếu code, client_id, redirect_uri hoặc code_verifier" }, 400);
    res = await db.rpc("oauth_exchange_code", { p_code: p.code, p_client_id: p.client_id, p_redirect_uri: p.redirect_uri, p_verifier: p.code_verifier });
  } else if (p.grant_type === "refresh_token") {
    if (!p.refresh_token || !p.client_id) return out({ error: "invalid_request", error_description: "Thiếu refresh_token hoặc client_id" }, 400);
    res = await db.rpc("oauth_refresh", { p_refresh: p.refresh_token, p_client_id: p.client_id });
  } else {
    return out({ error: "unsupported_grant_type" }, 400);
  }
  if (res.error) return out({ error: "server_error", error_description: res.error.message }, 500);
  const data = res.data as Record<string, unknown>;
  return data?.error ? out(data, 400) : out(data);
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
