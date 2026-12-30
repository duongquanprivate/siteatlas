// Lấy website mới từ Siteinspire (qua MCP) vào hàng đợi quét (sites.crawl_status = 'pending').
// Siteinspire trả từ mới đến cũ nên dừng khi gặp liên tiếp `stopAfterKnown` website đã có.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SiteinspireMcp, getAccessToken } from "./siteinspire";
const PAGE_SIZE = 50;
const CONTEXT_TO_CATEGORY: Record<string, string> = { style: "style", type: "site_type", subject: "subject" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface DiscoverResult { seen: number; added: number; skipped: number; titles: string[] }
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./i, "").toLowerCase(); } catch { return null; } };
async function setTags(db: SupabaseClient, siteId: number, tags: { category: string; name: string }[]) {
  if (!tags.length) return;
  await db.from("tags").upsert(tags, { onConflict: "category,name", ignoreDuplicates: true });
  for (const t of tags) {
    const { data } = await db.from("tags").select("id").eq("category", t.category).eq("name", t.name).maybeSingle();
    if (data) await db.from("site_tags").upsert({ site_id: siteId, tag_id: data.id }, { onConflict: "site_id,tag_id", ignoreDuplicates: true });
  }
}
/** `db` phải là client của admin. */
export async function discoverSiteinspire(db: SupabaseClient, opts: { max?: number; stopAfterKnown?: number; tags?: boolean } = {}): Promise<DiscoverResult> {
  const max = Math.min(300, Math.max(1, opts.max ?? 60));
  const stopAfter = Math.max(1, opts.stopAfterKnown ?? 10);
  const mcp = new SiteinspireMcp(await getAccessToken(db));
  await mcp.init();
  const r: DiscoverResult = { seen: 0, added: 0, skipped: 0, titles: [] };
  let known = 0;
  outer: for (let page = 1; r.seen < max; page++) {
    const data = await mcp.callTool("list_websites", { page, pageSize: PAGE_SIZE, sortBy: "publishedAt", sortDirection: "desc" });
    const list = (data.websites ?? []) as { id: number; title: string; url: string; websiteUrl?: string; publishedAt?: string; screenshotUrl?: string; credits?: unknown[] }[];
    if (!list.length) break;
    for (const w of list) {
      if (r.seen >= max) break outer;
      if (!w.websiteUrl) continue;
      r.seen++;
      const { data: ex } = await db.from("sites").select("id").eq("source", "siteinspire").eq("external_id", String(w.id)).maybeSingle();
      if (ex) { if (++known >= stopAfter) break outer; continue; }
      known = 0;
      const host = hostOf(w.websiteUrl);
      if (!host || !/^[a-z0-9.-]+$/.test(host)) { r.skipped++; continue; }
      const { data: dup } = await db.from("sites").select("id").ilike("url", `%${host}%`).limit(1);
      if (dup?.length) { r.skipped++; continue; }
      const { data: row, error } = await db.from("sites").upsert({
        source: "siteinspire", external_id: String(w.id), source_url: w.url, url: w.websiteUrl, title: w.title,
        published_at: w.publishedAt ?? null, meta: { siteinspireScreenshot: w.screenshotUrl, credits: w.credits ?? [] },
        crawl_status: "pending", crawl_error: null, crawled_at: new Date().toISOString(),
      }, { onConflict: "source_url" }).select("id").single();
      if (error) throw new Error(error.message);
      r.added++;
      if (r.titles.length < 10) r.titles.push(w.title);
      if (opts.tags !== false) {
        try {
          const d = await mcp.callTool("get_website", { url: w.url });
          await setTags(db, row.id, ((d.categories ?? []) as { context: string; name: string }[])
            .filter((c) => CONTEXT_TO_CATEGORY[c.context]).map((c) => ({ category: CONTEXT_TO_CATEGORY[c.context], name: c.name })));
        } catch { /* tag là phần phụ, không chặn việc thêm website */ }
        await sleep(400);
      }
    }
    await sleep(800);
  }
  return r;
}
