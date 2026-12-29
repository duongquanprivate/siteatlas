// Duyệt một website: bắt đầu từ trang chủ, đi theo các link nội bộ (BFS), chụp từng trang desktop + mobile.
import type { Browser } from "playwright";
import { loadRobots } from "./robots.js";
import {
  autoScroll, captureMobile, desktopContext, dismissCookieBanner, gotoAndSettle, mobileContext, shoot,
  type CapturedPage,
} from "./capture.js";

export { BOT_NAME } from "./capture.js";

export interface CrawlOptions {
  maxPages: number;      // số trang tối đa mỗi website
  maxDepth: number;      // số lần bấm tính từ trang chủ
  maxPerSection: number; // tối đa bao nhiêu trang con cùng thư mục cha (tránh chụp 100 bài blog)
  delayMs: number;       // nghỉ giữa hai trang
  mobile: boolean;       // chụp thêm bản mobile
}

export const defaultOptions: CrawlOptions = {
  maxPages: 100,
  maxDepth: 3,
  maxPerSection: 5,
  delayMs: 1500,
  mobile: true,
};

export type CrawlResult = { status: "done"; pages: number } | { status: "blocked"; reason: string };

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|rar|mp4|webm|mov|mp3|wav|docx?|xlsx?|pptx?|xml|rss|json|txt)$/i;
const SKIP_PATH = /\/(wp-admin|wp-login|cart|checkout|account|login|signin|sign-in|logout|cdn-cgi)(\/|$)/i;

export const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Chuẩn hóa URL để so trùng: bỏ hash, query và dấu / cuối. */
export function normalizeUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    u.search = "";
    u.hostname = u.hostname.toLowerCase();
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
    return u.href;
  } catch {
    return null;
  }
}

/** Link có nên đi theo không (cùng website, không phải file/trang đăng nhập). */
export function isCrawlable(url: string, host: string) {
  const u = new URL(url);
  return bareHost(u.hostname) === host && !SKIP_EXT.test(u.pathname) && !SKIP_PATH.test(u.pathname);
}

const sectionOf = (url: string) => {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  return parts.length <= 1 ? "/" : "/" + parts.slice(0, -1).join("/");
};

export async function crawlWebsite(
  browser: Browser,
  startUrl: string,
  onPage: (p: CapturedPage) => Promise<void>,
  opts: CrawlOptions = defaultOptions,
  log: (msg: string) => void = console.log,
): Promise<CrawlResult> {
  const start = normalizeUrl(startUrl);
  if (!start) return { status: "blocked", reason: "URL không hợp lệ" };

  let robots = await loadRobots(new URL(start).origin);
  if (!robots.isAllowed(start)) return { status: "blocked", reason: "robots.txt không cho phép" };

  const desktop = await desktopContext(browser);
  const mobile = opts.mobile ? await mobileContext(browser) : undefined;

  let host = bareHost(new URL(start).hostname);
  const queue: { url: string; depth: number }[] = [{ url: start, depth: 0 }];
  const seen = new Set([start]);
  const perSection = new Map<string, number>();
  let captured = 0;

  try {
    while (queue.length && captured < opts.maxPages) {
      const { url, depth } = queue.shift()!;
      if (!robots.isAllowed(url)) continue;

      const page = await desktop.newPage();
      try {
        const res = await gotoAndSettle(page, url);
        if (res && res.status() >= 400) { log(`  bỏ qua ${url} (HTTP ${res.status()})`); continue; }

        // Trang chủ có thể chuyển hướng sang domain khác (vd. thêm www): lấy domain mới làm gốc.
        const finalUrl = normalizeUrl(page.url()) ?? url;
        const finalHost = bareHost(new URL(finalUrl).hostname);
        if (depth === 0 && finalHost !== host) {
          host = finalHost;
          robots = await loadRobots(new URL(finalUrl).origin);
        } else if (finalHost !== host) continue;
        if (depth > 0 && finalUrl !== url && seen.has(finalUrl)) continue;
        seen.add(finalUrl);

        await dismissCookieBanner(page);
        await autoScroll(page);
        const desktopShot = await shoot(page);
        const title = (await page.title()).trim();

        // Lấy link trước khi đóng trang
        const hrefs = depth < opts.maxDepth
          ? await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).href))
          : [];

        const mobileShot = mobile ? await captureMobile(mobile, finalUrl) : undefined;
        await onPage({ url: finalUrl, title, depth, desktop: desktopShot, mobile: mobileShot });
        captured++;
        log(`  [${captured}/${opts.maxPages}] ${finalUrl}${mobile && !mobileShot ? " (mobile lỗi)" : ""}`);

        for (const href of hrefs) {
          const n = normalizeUrl(href, finalUrl);
          if (!n || seen.has(n) || !isCrawlable(n, host)) continue;
          // Trang cấp 1 (/about, /work) không giới hạn; trang con (/blog/x) tối đa maxPerSection mỗi thư mục.
          const sec = sectionOf(n);
          if (sec !== "/") {
            if ((perSection.get(sec) ?? 0) >= opts.maxPerSection) continue;
            perSection.set(sec, (perSection.get(sec) ?? 0) + 1);
          }
          seen.add(n);
          queue.push({ url: n, depth: depth + 1 });
        }
      } catch (e) {
        log(`  lỗi ${url}: ${(e as Error).message.split("\n")[0]}`);
      } finally {
        await page.close();
      }
      await sleep(opts.delayMs);
    }
  } finally {
    await desktop.close();
    await mobile?.close();
  }
  return { status: "done", pages: captured };
}
