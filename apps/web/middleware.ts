import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./lib/env";
import { safeNext } from "./lib/next-path";

// Làm mới phiên, chặn /admin nếu chưa đăng nhập bằng tài khoản admin và chặn /account nếu chưa đăng nhập.
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();

  const path = req.nextUrl.pathname;
  const admin = user?.app_metadata?.role === "admin";
  if (path.startsWith("/admin") && path !== "/admin/login" && !admin) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }
  // Khu vực tài khoản người dùng cuối: cần đăng nhập (không cần quyền admin)
  if (path.startsWith("/account") && !user) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, req.url));
  }
  if (path === "/admin/login" && admin) {
    return NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url));
  }
  return res;
}

export const config = { matcher: ["/admin/:path*", "/account/:path*"] };
