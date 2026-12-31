import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "../../../lib/supabase-server";
import { originFromHeaders } from "../../../lib/origin";
import { safeNext } from "../../../lib/next-path";
export const dynamic = "force-dynamic";
/** Link trong email xác nhận / đặt lại mật khẩu trỏ về đây (PKCE): đổi mã lấy phiên đăng nhập rồi chuyển tới trang đích. */
export async function GET(req: NextRequest) {
  const origin = await originFromHeaders();
  const next = safeNext(req.nextUrl.searchParams.get("next"), "/account");
  const code = req.nextUrl.searchParams.get("code");
  if (code) {
    const db = await createSessionClient();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  // Mở link ở trình duyệt khác với nơi đăng ký thì không đổi được mã, nhưng email thường đã được xác nhận
  return NextResponse.redirect(`${origin}/login?notice=${encodeURIComponent("Link đã hết hạn hoặc mở ở trình duyệt khác. Nếu bạn đã xác nhận email, hãy đăng nhập.")}`);
}
