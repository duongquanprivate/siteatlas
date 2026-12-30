import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { CORS } from "../../../../lib/oauth";

// RFC 7009: luôn trả 200
export async function POST(req: NextRequest) {
  const p = Object.fromEntries(new URLSearchParams(await req.text()));
  if (p.token) await getSupabase().rpc("oauth_revoke", { p_token: p.token });
  return new NextResponse(null, { status: 200, headers: CORS });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
