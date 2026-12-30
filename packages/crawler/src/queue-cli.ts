// Usage:
//   npm run discover -- [siteinspire] [--max 300] [--stop-after 20] [--no-tags]   lấy website mới vào hàng đợi
//   npm run queue    -- [--sites 10] [--concurrency 3] [--pages 30] [--no-mobile]   quét nhiều website trong hàng đợi cùng lúc
//   npm run scheduler -- [--at 08:00,20:00] [--scan 10] [--now] [--once]           discover đúng giờ (và quét sau đó)
import { chromium } from "playwright";
import { createAdminClient } from "@siteatlas/core";
import type { Source } from "./types.js";
import { siteinspire } from "./sources/siteinspire.js";
import { defaultDiscover, discover } from "./discover.js";
import { defaultQueue, pendingCount, scanQueue } from "./queue.js";
import { nextRun, parseTimes, schedule } from "./scheduler.js";
const sources: Record<string, Source> = { siteinspire };
const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (n: string) => argv.includes(`--${n}`);
function num(name: string, fallback: number) {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = Number(argv[i + 1]);
  if (!Number.isInteger(v) || v < 0) throw new Error(`--${name} phải là số nguyên không âm`);
  return v;
}
const str = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1] ?? fallback; };
const src = () => {
  const name = argv.find((a, i) => i > 0 && !a.startsWith("--") && sources[a]) ?? "siteinspire";
  return sources[name];
};
const discoverOpts = () => ({ max: num("max", defaultDiscover.max), stopAfterKnown: Math.max(1, num("stop-after", defaultDiscover.stopAfterKnown)), tags: !has("no-tags") });
const queueOpts = (sitesDefault = defaultQueue.sites) => ({
  sites: Math.max(1, num("sites", sitesDefault)),
  concurrency: Math.min(8, Math.max(1, num("concurrency", defaultQueue.concurrency))),
  crawl: { ...defaultQueue.crawl, maxPages: Math.max(1, num("pages", defaultQueue.crawl.maxPages)), mobile: !has("no-mobile") },
});
async function scan(n: number) {
  const db = createAdminClient();
  const browser = await chromium.launch();
  try {
    const r = await scanQueue(db, browser, { ...queueOpts(n), sites: n });
    console.log(`Quét xong: ${r.done} xong, ${r.blocked} bị chặn, ${r.failed} lỗi, ${r.pages} trang. Còn chờ: ${await pendingCount(db)}`);
  } finally { await browser.close(); }
}
if (cmd === "discover") {
  const db = createAdminClient();
  const s = src();
  console.log(`Tìm website mới từ ${s.name}…`);
  const r = await discover(db, s, discoverOpts());
  console.log(`Xong: duyệt ${r.seen}, thêm ${r.added} vào hàng đợi, bỏ qua ${r.skipped} trùng tên miền. Đang chờ quét: ${await pendingCount(db)}`);
} else if (cmd === "queue") {
  await scan(queueOpts().sites);
} else if (cmd === "scheduler") {
  const times = parseTimes(str("at", process.env.DISCOVER_AT ?? "08:00"));
  const scanN = num("scan", Number(process.env.SCAN_AFTER_DISCOVER ?? 0));
  const job = async () => {
    const db = createAdminClient();
    const r = await discover(db, src(), discoverOpts());
    console.log(`Discover: duyệt ${r.seen}, thêm ${r.added}, bỏ qua ${r.skipped}. Đang chờ quét: ${await pendingCount(db)}`);
    if (scanN > 0) await scan(scanN);
  };
  console.log(`Lịch: ${times.map((t) => `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`).join(", ")} mỗi ngày${scanN ? `, sau đó quét ${scanN} website` : ""}`);
  if (has("now") || has("once")) { try { await job(); } catch (e) { console.log(`Lỗi: ${(e as Error).message}`); if (has("once")) process.exit(1); } }
  if (has("once")) { console.log(`Lần chạy kế tiếp (nếu bật scheduler): ${nextRun(times).toLocaleString("vi-VN")}`); process.exit(0); }
  await schedule(times, job);
} else {
  console.log("Usage: queue-cli <discover|queue|scheduler>");
  process.exit(1);
}
