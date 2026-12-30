import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../../../lib/env";
import { isAdmin } from "../../../../lib/supabase-server";
import { finalizePage, reviewSections } from "../../../../lib/scan-review";
import { runSiteAnalysis, syncSiteTags } from "../../../../lib/site-analysis-run";
import { runBrandVoice } from "../../../../lib/brand-voice-run";
import { discoverSiteinspire } from "../../../../lib/discover";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
/**
 * API cho extension khi quét tự động. Xác thực bằng access token Supabase của admin (Authorization: Bearer ...).
 *  review        {id: pageId}  AI kiểm tra từng section: trống hoặc lỗi thì báo để extension chụp lại chậm hơn
 *  finalize-page {id: pageId}  AI phân tích section, chọn loại trang, tự duyệt
 *  finalize-site {id: siteId, force?}  AI phân tích website (nội dung, ngành nghề, style) và gắn tag
 *  finalize-voice {id: siteId, force?}  AI đọc chữ trên các trang và đúc kết giọng văn thương hiệu
 *  discover {id: 0, max?, stop_after?}  lấy website mới từ Siteinspire (MCP) vào hàng đợi quét
 */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Thiếu token đăng nhập" }, { status: 401 });
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user } } = await db.auth.getUser(token);
  if (!isAdmin(user)) return NextResponse.json({ error: "Không có quyền admin" }, { status: 403 });
  try {
    const { action, id, force, max, stop_after } = (await req.json()) as { action?: string; id?: number; force?: boolean; max?: number; stop_after?: number };
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Thiếu id" }, { status: 400 });
    switch (action) {
      case "review":
        return NextResponse.json(await reviewSections(db, id!));
      case "finalize-page":
        return NextResponse.json(await finalizePage(db, id!));
      case "finalize-site": {
        const { data: site } = await db.from("sites").select("*").eq("id", id!).maybeSingle();
        if (!site) return NextResponse.json({ error: "Không tìm thấy website" }, { status: 404 });
        if (site.ai_analysis && !force) return NextResponse.json({ skipped: true });
        const analysis = await runSiteAnalysis(db, id!);
        await syncSiteTags(db, id!, analysis).catch(() => {}); // chưa chạy migration 0014 thì bỏ qua tag
        return NextResponse.json({ analysis });
      }
      case "discover":
        return NextResponse.json(await discoverSiteinspire(db, { max, stopAfterKnown: stop_after }));
      case "finalize-voice": {
        const { data: site } = await db.from("sites").select("*").eq("id", id!).maybeSingle();
        if (!site) return NextResponse.json({ error: "Không tìm thấy website" }, { status: 404 });
        if (site.voice && !force) return NextResponse.json({ skipped: true });
        return NextResponse.json({ voice: await runBrandVoice(db, id!) });
      }
      default:
        return NextResponse.json({ error: "action không hợp lệ" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
