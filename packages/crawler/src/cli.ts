// Usage: npm run crawl -- siteinspire [--sites 5] [--pages 100] [--depth 3] [--no-mobile]
// Lấy website từ mới nhất đến cũ nhất, bỏ qua website đã crawl xong,
// chụp các trang (desktop + mobile) trong từng website và lưu vào unqualified pool.
import { chromium } from "playwright";
import { createAdminClient } from "@siteatlas/core";
import type { Source } from "./types.js";
import { siteinspire, fetchSiteinspireTags } from "./sources/siteinspire.js";
import { crawlWebsite, defaultOptions } from "./site-crawler.js";
import { must, savePage, setSiteStatus, setSiteTags, upsertSite } from "./pool.js";

const sources: Record<string, Source> = { siteinspire };

function arg(name: string, fallback: number) {
  const i = process.argv.indexOf(`--${name}`);
  const v = i > -1 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isInteger(v) || v < 1) throw new Error(`--${name} phải là số nguyên dương`);
  return v;
}

const sourceName = process.argv[2];
const source = sources[sourceName];
if (!source) {
  console.error(`Nguồn không hợp lệ: ${sourceName}. Có: ${Object.keys(sources).join(", ")}`);
  process.exit(1);
}
const maxSites = arg("sites", 5);
const opts = {
  ...defaultOptions,
  maxPages: arg("pages", defaultOptions.maxPages),
  maxDepth: arg("depth", defaultOptions.maxDepth),
  mobile: !process.argv.includes("--no-mobile"),
};

const db = createAdminClient();
const run = must(await db.from("crawl_runs").insert({ source: source.name }).select("id").single()) as { id: number };
console.log(`Run #${run.id}: ${source.name}, ${maxSites} website mới, tối đa ${opts.maxPages} trang/website, mobile: ${opts.mobile}`);

const browser = await chromium.launch();
let sitesDone = 0;
let pagesDone = 0;

try {
  for await (const ref of source.list()) {
    if (sitesDone >= maxSites) break;

    const existing = must(
      await db.from("sites").select("crawl_status").eq("source", source.name).eq("external_id", ref.externalId).maybeSingle(),
    ) as { crawl_status: string } | null;
    if (existing && ["done", "blocked"].includes(existing.crawl_status)) continue; // đã xử lý

    const siteId = await upsertSite(db, { source: source.name as "siteinspire", ...ref });
    console.log(`\n#${siteId} ${ref.title} — ${ref.url}`);
    if (source.name === "siteinspire") {
      try { console.log(`  ${await setSiteTags(db, siteId, await fetchSiteinspireTags(ref.sourceUrl))} tag Siteinspire`); }
      catch (e) { console.log(`  không lấy được tag: ${(e as Error).message}`); }
    }
    try {
      const result = await crawlWebsite(browser, ref.url, async (p) => {
        await savePage(db, source.name, siteId, p);
        pagesDone++;
      }, opts);
      if (result.status === "blocked") {
        console.log(`  bỏ qua: ${result.reason}`);
        await setSiteStatus(db, siteId, "blocked", result.reason);
      } else {
        await setSiteStatus(db, siteId, "done");
      }
    } catch (e) {
      console.log(`  thất bại: ${(e as Error).message}`);
      await setSiteStatus(db, siteId, "failed", (e as Error).message);
    }
    sitesDone++;
    must(await db.from("crawl_runs").update({ sites_done: sitesDone, pages_done: pagesDone }).eq("id", run.id));
  }
  must(await db.from("crawl_runs").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", run.id));
  console.log(`\nXong: ${sitesDone} website, ${pagesDone} trang vào unqualified pool.`);
} catch (e) {
  await db.from("crawl_runs").update({ status: "failed", error: (e as Error).message, finished_at: new Date().toISOString() }).eq("id", run.id);
  throw e;
} finally {
  await browser.close();
}
