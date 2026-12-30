import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient, isAdmin } from "../../../../../lib/supabase-server";
import { CALLBACK_PATH, authorizeUrl, ensureClient, newPkce } from "../../../../../lib/siteinspire";
import { publicOrigin } from "../../../../../lib/origin";

export const dynamic = "force-dynamic";

// Bắt đầu OAuth: tạo PKCE + state, lưu vào cookie httpOnly, chuyển sang trang đồng ý của Siteinspire.
export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) return NextResponse.redirect(`${origin}/admin/login`);

  const redirectUri = origin + CALLBACK_PATH;
  try {
    const clientId = await ensureClient(db, redirectUri);
    const { verifier, challenge, state } = newPkce();
    const res = NextResponse.redirect(authorizeUrl(clientId, redirectUri, challenge, state));
    res.cookies.set("siteinspire_oauth", JSON.stringify({ state, verifier, redirectUri, clientId }), {
      httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", path: "/api/oauth/siteinspire", maxAge: 600,
    });
    return res;
  } catch (e) {
    return NextResponse.redirect(`${origin}/admin/integrations?error=${encodeURIComponent((e as Error).message)}`);
  }
}
