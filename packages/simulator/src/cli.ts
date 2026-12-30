// Simulator: mở Chrome thật, AI quyết định bấm vào đâu, chụp các trang và trạng thái UI vào unqualified pool.
//
//   npm run simulator -- --next              # website Siteinspire mới nhất chưa xử lý
//   npm run simulator -- --site 12           # website đã có trong DB
//   npm run simulator -- --url https://...   # website bất kỳ
//   tuỳ chọn: --steps 80  --pages 100  --no-mobile  --headless
import { chromium, type Page } from "playwright";
import { createAdminClient, SCREENSHOT_BUCKET } from "@siteatlas/core";
import {
  autoScroll, bareHost, captureMobile, desktopContext, dismissCookieBanner, gotoAndSettle, isCrawlable,
  loadRobots, mobileContext, must, normalizeUrl, savePage, setSiteStatus, shoot, siteinspire, upsertSite,
  dhash, distance, fromHex, toHex, SAME_THRESHOLD, DESKTOP, fetchSiteinspireTags, setSiteTags,
} from "@siteatlas/crawler";
import { CURSOR_SCRIPT, HumanMouse, clearMarks, markCandidates, scrollInfo, setCursorVisible } from "./overlay.js";
import { decide, MODEL, type Decision } from "./brain.js";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const opt = (n: string) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : undefined; };
const num = (n: string, d: number) => { const v = Number(opt(n) ?? d); if (!Number.isInteger(v) || v < 1) throw new Error(`--${n} không hợp lệ`); return v; };

if (!process.env.GEMINI_API_KEY) {
  console.error("Thiếu GEMINI_API_KEY trong .env (lấy tại https://aistudio.google.com/apikey)");
  process.exit(1);
}
const maxSteps = num("steps", 80);
const maxPages = num("pages", 100);
const withMobile = !flag("no-mobile");
const db = createAdminClient();

// ---- Chọn website ----
async function pickSite(): Promise<{ id: number; url: string; source: string }> {
  if (opt("site")) {
    const s = must(await db.from("sites").select("id, url, source").eq("id", Number(opt("site"))).single()) as any;
    return s;
  }
  if (opt("url")) {
    const url = normalizeUrl(opt("url")!);
    if (!url) throw new Error("--url không hợp lệ");
    const id = await upsertSite(db, { source: "manual", sourceUrl: url, url, title: new URL(url).hostname });
    return { id, url, source: "manual" };
  }
  if (flag("next")) {
    for await (const ref of siteinspire.list()) {
      const ex = must(await db.from("sites").select("crawl_status").eq("source", "siteinspire")
        .eq("external_id", ref.externalId).maybeSingle()) as { crawl_status: string } | null;
      if (ex && ["done", "blocked"].includes(ex.crawl_status)) continue;
      const id = await upsertSite(db, { source: "siteinspire", ...ref });
      await fetchSiteinspireTags(ref.sourceUrl).then((t) => setSiteTags(db, id, t)).catch(() => {});
      return { id, url: ref.url, source: "siteinspire" };
    }
    throw new Error("Không còn website nào chưa xử lý");
  }
  throw new Error("Cần --next, --site <id> hoặc --url <url>");
}

const site = await pickSite();
console.log(`Simulator: site #${site.id} ${site.url} (tối đa ${maxSteps} bước, ${maxPages} trang, AI: ${MODEL})`);
await setSiteStatus(db, site.id, "crawling");

// Cửa sổ hiện cho người xem; ảnh mobile chụp ở trình duyệt ẩn riêng để không nhảy cửa sổ.
const browser = await chromium.launch({ headless: flag("headless"), args: ["--window-size=1460,1000"] });
const mobileBrowser = withMobile ? await chromium.launch() : undefined;
const ctx = await desktopContext(browser);
const mobileCtx = mobileBrowser ? await mobileContext(mobileBrowser) : undefined;
await ctx.addInitScript(CURSOR_SCRIPT);

let page: Page = await ctx.newPage();
const mouse = new HumanMouse(page);
// Link mở tab mới: đóng tab, mở URL đó ở tab chính nếu cùng website.
let popupUrl: string | null = null;
ctx.on("page", async (p) => {
  if (p === page) return;
  await p.waitForLoadState("domcontentloaded").catch(() => {});
  popupUrl = p.url();
  await p.close().catch(() => {});
});

const captured = new Set<string>();
const history: string[] = [];
let robots = await loadRobots(new URL(site.url).origin);
let host = bareHost(new URL(site.url).hostname);
let lastGood = site.url;
// Đếm tiếp từ số trạng thái đã có để lần chạy sau không ghi đè ảnh lần trước
const { count: prevStates } = await db.from("pages").select("*", { count: "exact", head: true })
  .eq("site_id", site.id).like("url", "%#state-%");
let stateCount = prevStates ?? 0;
const statesAtStart = stateCount;
let aiErrors = 0;

// ---- Lọc ảnh trùng ----
const MAX_STATES_PER_PAGE = 5;
const statesPerPage = new Map<string, number>();
/** Hash các màn hình đã lưu của website này (cả lần chạy trước). */
const known: Uint8Array[] = [];
{
  const rows = must(await db.from("pages").select("id, url, phash, screenshot_path").eq("site_id", site.id)) as
    { id: number; url: string; phash: string | null; screenshot_path: string | null }[];
  for (const r of rows) {
    let hex = r.phash;
    if (!hex && r.screenshot_path) {
      // Ảnh cũ chưa có hash: tải về tính một lần rồi lưu lại
      const { data } = await db.storage.from(SCREENSHOT_BUCKET).download(r.screenshot_path);
      if (data) {
        hex = toHex(await dhash(Buffer.from(await data.arrayBuffer()), DESKTOP.height));
        await db.from("pages").update({ phash: hex }).eq("id", r.id);
      }
    }
    if (hex) known.push(fromHex(hex));
    const m = r.url.match(/^(.*)#state-\d+$/);
    if (m) statesPerPage.set(m[1], (statesPerPage.get(m[1]) ?? 0) + 1);
  }
  console.log(`  ${known.length} ảnh đã có của website này dùng để lọc trùng`);
}
const isKnown = (h: Uint8Array) => known.some((k) => distance(k, h) < SAME_THRESHOLD);

async function settle() {
  await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  await page.waitForTimeout(700);
}

async function captureCurrentPage(url: string) {
  await clearMarks(page);
  await setCursorVisible(page, false);
  await dismissCookieBanner(page);
  const savedY = await page.evaluate(() => window.scrollY);
  await autoScroll(page);
  const desktop = await shoot(page);
  await page.evaluate((y) => window.scrollTo(0, y), savedY);
  await setCursorVisible(page, true);
  const mobile = mobileCtx ? await captureMobile(mobileCtx, url) : undefined;
  const h = await dhash(desktop.image, DESKTOP.height);
  await savePage(db, site.source, site.id, { url, title: (await page.title()).trim(), depth: 0, desktop, mobile }, "simulator", toHex(h));
  known.push(h);
  captured.add(url);
  console.log(`  📸 [${captured.size}] ${url}`);
}

async function cleanShot() {
  await setCursorVisible(page, false);
  const image = await page.screenshot({ type: "jpeg", quality: 80 });
  await setCursorVisible(page, true);
  return image;
}

/** Lưu trạng thái UI nếu màn hình thật sự đổi và chưa có ảnh giống. Trả lý do nếu bỏ qua. */
async function captureState(url: string, reason: string, before: Uint8Array): Promise<string | null> {
  await clearMarks(page);
  if ((statesPerPage.get(url) ?? 0) >= MAX_STATES_PER_PAGE) return `đã đủ ${MAX_STATES_PER_PAGE} trạng thái cho trang này`;
  const image = await cleanShot();
  const h = await dhash(image);
  if (distance(h, before) < SAME_THRESHOLD) return "màn hình gần như không đổi sau khi bấm";
  if (isKnown(h)) return "trùng với ảnh đã lưu";

  const vp = page.viewportSize()!;
  const stateUrl = `${url}#state-${++stateCount}`;
  await savePage(db, site.source, site.id, {
    url: stateUrl, title: `${(await page.title()).trim()} — ${reason}`.slice(0, 200), depth: 0,
    desktop: { image, width: vp.width, height: vp.height },
  }, "simulator", toHex(h));
  known.push(h);
  statesPerPage.set(url, (statesPerPage.get(url) ?? 0) + 1);
  console.log(`  📸 trạng thái: ${stateUrl}`);
  return null;
}

try {
  await gotoAndSettle(page, site.url);
  const first = normalizeUrl(page.url())!;
  host = bareHost(new URL(first).hostname); // theo chuyển hướng (vd. thêm www)
  robots = await loadRobots(new URL(first).origin);
  if (!robots.isAllowed(first)) {
    console.log("robots.txt không cho phép. Dừng.");
    await setSiteStatus(db, site.id, "blocked", "robots.txt không cho phép");
  } else {
    await dismissCookieBanner(page);

    for (let step = 1; step <= maxSteps && captured.size < maxPages; step++) {
      // Lạc ra ngoài website: quay lại trang hợp lệ gần nhất
      let url = normalizeUrl(page.url()) ?? lastGood;
      if (!isCrawlable(url, host) || !robots.isAllowed(url)) {
        console.log(`  ↩ ra ngoài phạm vi (${url}), quay lại`);
        await gotoAndSettle(page, lastGood);
        url = lastGood;
      }
      lastGood = url;
      if (!captured.has(url)) await captureCurrentPage(url);

      const before = await dhash(await cleanShot()); // màn hình trước khi bấm, chưa có nhãn số
      const candidates = await markCandidates(page);
      const screenshot = await page.screenshot({ type: "jpeg", quality: 70 });
      const scroll = await scrollInfo(page);
      let d: Decision;
      try {
        d = await decide({ screenshot, url, candidates, visited: [...captured], history, scroll });
        aiErrors = 0;
      } catch (e) {
        await clearMarks(page);
        console.log(`[${step}/${maxSteps}] lỗi Gemini: ${(e as Error).message.slice(0, 200)}`);
        if (++aiErrors >= 3) throw new Error("Gemini lỗi 3 lần liên tiếp, dừng simulator");
        await page.waitForTimeout(3000);
        continue;
      }
      await clearMarks(page);

      const target = d.action === "click" ? candidates.find((c) => c.index === d.index) : undefined;
      const label = target ? `click #${target.index} "${target.text}"${target.href ? ` → ${target.href}` : ""}` : d.action;
      console.log(`[${step}/${maxSteps}] ${label} — ${d.reason}`);
      history.push(`${url}: ${label}`);

      if (d.action === "done") break;

      if (d.action === "click" && target) {
        // Chặn link ra ngoài hoặc bị robots cấm trước khi bấm
        const href = target.href ? normalizeUrl(target.href) : null;
        if (href && (!isCrawlable(href, host) || !robots.isAllowed(href))) {
          history.push(`  (bị chặn: link ngoài phạm vi ${href})`);
          continue;
        }
        await mouse.click(target.x, target.y);
        await settle();
        const after = normalizeUrl(page.url());
        if (d.capture_after && after === url && !popupUrl) {
          const skipped = await captureState(url, `${target.text || "trạng thái"}: ${d.reason}`, before);
          if (skipped) {
            console.log(`  ⏭  không lưu: ${skipped}`);
            history.push(`  (không lưu: ${skipped}. Đừng bấm lại nút này)`);
          }
        }
        if (popupUrl) {
          const p = normalizeUrl(popupUrl);
          popupUrl = null;
          if (p && isCrawlable(p, host) && robots.isAllowed(p)) { await gotoAndSettle(page, p); }
        }
      } else if (d.action === "scroll_down" || d.action === "scroll_up") {
        const r = await mouse.scroll(d.action === "scroll_down" ? 1 : -1);
        const note = r.moved
          ? `  → đã cuộn tới ${Math.round(r.y)}/${Math.round(r.max)}px`
          : `  → KHÔNG cuộn được (${r.target === "none" ? "trang không cuộn" : d.action === "scroll_down" ? "đã ở cuối" : "đã ở đầu"})`;
        console.log(note);
        history.push(note);
      } else if (d.action === "back") {
        await page.goBack({ timeout: 15_000 }).catch(() => {});
        await settle();
      }
      await page.waitForTimeout(800);
    }
    await setSiteStatus(db, site.id, "done");
  }
  console.log(`\nXong: ${captured.size} trang, ${stateCount - statesAtStart} trạng thái UI vào unqualified pool.`);
} catch (e) {
  console.error("Lỗi:", (e as Error).message);
  await setSiteStatus(db, site.id, "failed", (e as Error).message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await mobileBrowser?.close();
}
