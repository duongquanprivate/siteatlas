// Quét danh sách website của một nguồn (Siteinspire MCP) và đưa website MỚI vào hàng đợi (sites.crawl_status = 'pending').
// Nguồn trả website từ mới đến cũ, nên dừng khi gặp liên tiếp `stopAfterKnown` website đã có.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Source } from "./types.js";
import { fetchSiteinspireTags } from "./sources/siteinspire.js";
import { must, setSiteTags, upsertSite } from "./pool.js";
export interface DiscoverOptions {
  max: number;            // tối đa bao nhiêu website duyệt qua mỗi lần
  stopAfterKnown: number; // gặp liên tiếp ngần này website đã có thì dừng
  tags: boolean;          // lấy tag Siteinspire cho website mới
}
export const defaultDiscover: DiscoverOptions = { max: 300, stopAfterKnown: 20, tags: true };
export interface DiscoverResult { seen: number; added: number; skipped: number }
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./i, "").toLowerCase(); } catch { return null; } };
export async function discover(
  db: SupabaseClient, source: Source, opts: DiscoverOptions = defaultDiscover, log: (m: string) => void = console.log,
): Promise<DiscoverResult> {
  const run = must(await db.from("crawl_runs").insert({ source: `${source.name}:discover` }).select("id").single()) as { id: number };
  const r: DiscoverResult = { seen: 0, added: 0, skipped: 0 };
  let known = 0;
  try {
    for await (const ref of source.list()) {
      if (r.seen >= opts.max) break;
      r.seen++;
      const existing = must(await db.from("sites").select("id").eq("source", source.name).eq("external_id", ref.externalId).maybeSingle());
      if (existing) {
        if (++known >= opts.stopAfterKnown) { log(`  gặp ${known} website đã có liên tiếp, dừng.`); break; }
        continue;
      }
      known = 0;
      // Cùng tên miền với website đã có (nguồn khác, nhập tay) thì không thêm lần nữa.
      const host = hostOf(ref.url);
      if (!host || !/^[a-z0-9.-]+$/.test(host)) { r.skipped++; continue; }
      const dup = must(await db.from("sites").select("id").ilike("url", `%${host}%`).limit(1)) as { id: number }[];
      if (dup.length) { r.skipped++; log(`  bỏ qua ${ref.title}: ${host} đã có (#${dup[0].id})`); continue; }
      const siteId = await upsertSite(db, { source: source.name as "siteinspire", ...ref }, "pending");
      r.added++;
      log(`  + #${siteId} ${ref.title} — ${ref.url}`);
      if (opts.tags && source.name === "siteinspire") {
        try { await setSiteTags(db, siteId, await fetchSiteinspireTags(ref.sourceUrl)); }
        catch (e) { log(`    không lấy được tag: ${(e as Error).message}`); }
      }
    }
    must(await db.from("crawl_runs").update({ status: "done", sites_done: r.added, finished_at: new Date().toISOString() }).eq("id", run.id));
    return r;
  } catch (e) {
    await db.from("crawl_runs").update({ status: "failed", sites_done: r.added, error: (e as Error).message.slice(0, 500), finished_at: new Date().toISOString() }).eq("id", run.id);
    throw e;
  }
}
