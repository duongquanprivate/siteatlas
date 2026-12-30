// Chụp ảnh một trang ở desktop và mobile. Dùng chung cho crawler và simulator.
import type { Browser, BrowserContext, Page } from "playwright";

export const BOT_NAME = "SiteatlasBot";
const BOT_TAG = `${BOT_NAME}/0.1 (+https://markdao.site)`;
export const DESKTOP_UA =
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 ${BOT_TAG}`;
const MOBILE_UA =
  `Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1 ${BOT_TAG}`;

// Màn hình desktop khi chụp: 1920×1080 (đổi bằng biến môi trường CAPTURE_WIDTH, cao = rộng × 9/16). Khớp với extension.
const DESKTOP_WIDTH = Math.min(3840, Math.max(1024, Math.round(Number(process.env.CAPTURE_WIDTH)) || 1920));
export const DESKTOP = { width: DESKTOP_WIDTH, height: Math.round((DESKTOP_WIDTH * 9) / 16) };
export const MOBILE = { width: 390, height: 844 };
export const MAX_HEIGHT = 12000;

export interface Shot { image: Buffer; width: number; height: number }
export interface CapturedPage {
  url: string;
  title: string;
  depth: number;
  desktop: Shot;
  mobile?: Shot;
}

const COOKIE_BUTTON = /^(accept|accept all|accept cookies|allow all|allow|agree|i agree|ok|okay|got it|tout accepter|accepter|akzeptieren|alle akzeptieren|aceptar)$/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const desktopContext = (browser: Browser) =>
  browser.newContext({ userAgent: DESKTOP_UA, viewport: DESKTOP, locale: "en-US" });
export const mobileContext = (browser: Browser) =>
  browser.newContext({ userAgent: MOBILE_UA, viewport: MOBILE, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "en-US" });

export async function dismissCookieBanner(page: Page) {
  try {
    await page.getByRole("button", { name: COOKIE_BUTTON }).first().click({ timeout: 1500 });
    await sleep(400);
  } catch { /* không có banner */ }
}

/** Cuộn hết trang để kích hoạt lazy-load và animation khi cuộn, rồi về đầu trang. */
export async function autoScroll(page: Page) {
  await page.evaluate(async (limit) => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < Math.min(document.body.scrollHeight, limit); y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  }, MAX_HEIGHT);
  await sleep(600);
}

/** Chụp full-page trang đang mở (cắt ở MAX_HEIGHT). */
export async function shoot(page: Page): Promise<Shot> {
  const width = page.viewportSize()!.width;
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const height = Math.min(docHeight, MAX_HEIGHT);
  const image = await page.screenshot({
    type: "jpeg",
    quality: 80,
    fullPage: true,
    ...(docHeight > MAX_HEIGHT ? { clip: { x: 0, y: 0, width, height } } : {}),
  });
  return { image, width, height };
}

export async function gotoAndSettle(page: Page, url: string) {
  const res = await page.goto(url, { waitUntil: "load", timeout: 45_000 });
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  return res;
}

/** Mở URL trong context mobile và chụp. Lỗi thì trả undefined (vẫn giữ ảnh desktop). */
export async function captureMobile(ctx: BrowserContext, url: string): Promise<Shot | undefined> {
  const page = await ctx.newPage();
  try {
    await gotoAndSettle(page, url);
    await dismissCookieBanner(page);
    await autoScroll(page);
    return await shoot(page);
  } catch {
    return undefined;
  } finally {
    await page.close();
  }
}
