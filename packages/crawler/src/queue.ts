// Quét hàng đợi: lấy website 'pending' (mới nhất trước) và quét nhiều website cùng lúc.
import type { Browser } from "playwright";
import type { SupabaseClient } from "@supabase/supabase-js";
import { crawlWebsite, defaultOptions, type CrawlOptions } from "./site-crawler.js";
import { must, savePage, setSiteStatus } from "./pool.js";
export interface QueueOptions { sites: number; concurrency: number; crawl: CrawlOptions }
interface Row { id: number; source: string; title: string; url: string }
const STALE_MS = 3 * 3600_000; // website kẹt ở 'crawling' quá 3 giờ coi như bị bỏ dở
export const defaultQueue: QueueOptions = { sites: 10, concurrency: 3, crawl: { ...defaultOptions, maxPages: 30 } };
/** Giữ chỗ website: chỉ một worker giành được (đổi pending -> crawling có điều kiện). */
async function claim(db: SupabaseClient, id: number) {
  const { data } = await db.from("sites").update({ crawl_status: "crawling", crawl_error: null, crawled_at: new Date().toISOString() })
    .eq("id", id).eq("crawl_status", "pending").select("id");
  return (data?.length ?? 0) > 0;
}
export async function pendingCount(db: SupabaseClient) {
  const { count } = await db.from("sites").select("id", { count: "exact", head: true }).eq("crawl_status", "pending");
  return count ?? 0;
}
export async function scanQueue(
  db: SupabaseClient, browser: Browser, opts: QueueOptions = defaultQueue, log: (m: string) => void = console.log,
): Promise<{ done: number; blocked: number; failed: number; pages: number }> {
  await db.from("sites").update({ crawl_status: "pending" }).eq("crawl_status", "crawling").lt("crawled_at", new Date(Date.now() - STALE_MS).toISOString());
  const rows = must(await db.from("sites").select("id, source, title, url").eq("crawl_status", "pending")
    .order("published_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(opts.sites)) as Row[];
  const out = { done: 0, blocked: 0, failed: 0, pages: 0 };
  log(`Hàng đợi: ${rows.length} website, ${Math.min(opts.concurrency, rows.length)} cùng lúc, tối đa ${opts.crawl.maxPages} trang/website`);
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const s = rows[next++];
      if (!(await claim(db, s.id))) continue; // worker khác đã lấy
      const tag = `[#${s.id} ${s.title.slice(0, 24)}]`;
      log(`${tag} bắt đầu ${s.url}`);
      try {
        const r = await crawlWebsite(browser, s.url, async (p) => { await savePage(db, s.source, s.id, p); out.pages++; }, opts.crawl, (m) => log(`${tag}${m}`));
        if (r.status === "blocked") { out.blocked++; await setSiteStatus(db, s.id, "blocked", r.reason); log(`${tag} bị chặn: ${r.reason}`); }
        else { out.done++; await setSiteStatus(db, s.id, "done"); log(`${tag} xong, ${r.pages} trang`); }
      } catch (e) {
        out.failed++;
        await setSiteStatus(db, s.id, "failed", (e as Error).message);
        log(`${tag} thất bại: ${(e as Error).message.split("\n")[0]}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.concurrency, rows.length)) }, worker));
  return out;
}
