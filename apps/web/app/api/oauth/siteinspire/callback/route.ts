import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient, isAdmin } from "../../../../../lib/supabase-server";
import { exchangeCode } from "../../../../../lib/siteinspire";
import { publicOrigin } from "../../../../../lib/origin";

export const dynamic = "force-dynamic";

// Siteinspire chuyển về đây sau khi người dùng đồng ý.
export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${origin}/admin/integrations?${q}`);
    res.cookies.delete({ name: "siteinspire_oauth", path: "/api/oauth/siteinspire" });
    return res;
  };

  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) return NextResponse.redirect(`${origin}/admin/login`);

  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back(`error=${encodeURIComponent(p.get("error_description") ?? p.get("error")!)}`);

  let saved: { state: string; verifier: string; redirectUri: string; clientId: string };
  try { saved = JSON.parse(req.cookies.get("siteinspire_oauth")?.value ?? ""); }
  catch { return back("error=" + encodeURIComponent("Phiên kết nối hết hạn, hãy bấm Kết nối lại")); }
  if (!p.get("code") || p.get("state") !== saved.state) return back("error=" + encodeURIComponent("State không khớp, hãy thử lại"));

  try {
    await exchangeCode(db, saved.clientId, p.get("code")!, saved.verifier, saved.redirectUri);
    return back("connected=siteinspire");
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message)}`);
  }
}
