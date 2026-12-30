import { rest, signIn, signOut, getSession } from "./lib/supabase.js";
import { attach, detach, captureFull, captureVisible, dismissCookies, DESKTOP, MOBILE } from "./lib/capture.js";
import { bareHost, findOrCreateSite, findSite, nextStateUrl, normalizeUrl, savePage } from "./lib/pool.js";
import { robotsFor } from "./lib/robots.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_DEPTH = 3;
const MAX_PER_SECTION = 5;
const DELAY_MS = 4000;
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|rar|mp4|webm|mov|mp3|wav|docx?|xlsx?|pptx?|xml|rss|json|txt)$/i;
const SKIP_PATH = /\/(wp-admin|wp-login|cart|checkout|account|login|signin|sign-in|logout|cdn-cgi)(\/|$)/i;

// ---- Nhật ký hiển thị trong popup ----
async function log(text, ok = true) {
  const { logs = [] } = await chrome.storage.session.get("logs");
  logs.unshift({ text, ok, at: Date.now() });
  await chrome.storage.session.set({ logs: logs.slice(0, 15) });
}

async function pageUrlOf(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const url = normalizeUrl(tab.url ?? "");
  if (!url) throw new Error("Không chụp được trang này (chỉ hỗ trợ http/https).");
  return { tab, url };
}

// ---- Chụp section của trang hiện tại: desktop + mobile ----
async function capturePage(tabId) {
  const { tab, url } = await pageUrlOf(tabId);
  await attach(tabId);
  try {
    const desktop = await captureFull(tabId, DESKTOP);
    const mobile = await captureFull(tabId, MOBILE).catch(() => undefined);
    const site = await findOrCreateSite(url, tab.title);
    const r = await savePage(site, { url, title: tab.title ?? "", desktop, mobile });
    await log(`Đã chụp ${r.sections} section ${new URL(url).pathname}${mobile ? "" : " (không có mobile)"}`);
    return { ...r, siteId: site.id };
  } finally {
    await detach(tabId);
  }
}

// ---- Chụp lại một trang từ admin: tab mở với #siteatlas-recapture=<pageId> ----
const RECAPTURE = /#siteatlas-recapture=(\d+)$/;
const recapturing = new Set();
async function recapture(tabId, pageId) {
  const rows = await rest(`pages?select=id,url,site_id,sites(id,source,title,url)&id=eq.${pageId}`);
  const row = rows?.[0];
  if (!row) throw new Error("Trang cần chụp lại không còn trong Siteatlas.");
  const site = row.sites;
  // Bỏ hash để trang chụp đúng như người dùng thấy.
  await chrome.scripting.executeScript({
    target: { tabId }, func: () => history.replaceState(null, "", location.pathname + location.search),
  }).catch(() => {});
  await dismissCookies(tabId);
  await sleep(3000);
  await attach(tabId);
  try {
    const t = await chrome.tabs.get(tabId);
    const desktop = await captureFull(tabId, DESKTOP);
    const mobile = await captureFull(tabId, MOBILE).catch(() => undefined);
    const r = await savePage(site, { url: row.url, title: t.title ?? "", desktop, mobile, pageId: row.id });
    await log(`Đã chụp lại ${r.sections} section ${new URL(row.url).pathname}${mobile ? "" : " (không có mobile)"}`);
  } finally {
    await detach(tabId);
  }
}
// ---- Thêm URL thủ công từ admin: #siteatlas-capture (một trang) hoặc #siteatlas-crawl=<số trang> ----
async function prepareTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId }, func: () => history.replaceState(null, "", location.pathname + location.search),
  }).catch(() => {});
}
async function addByUrl(tabId, crawlMax) {
  await prepareTab(tabId);
  if (crawlMax) {
    if (crawl) throw new Error("Đang có một lượt crawl chạy.");
    await runCrawl(tabId, Math.min(100, Math.max(1, crawlMax)));
    return;
  }
  await dismissCookies(tabId);
  await sleep(3000);
  await capturePage(tabId);
}
const AUTO = /#siteatlas-(?:(recapture)=(\d+)|(capture)|(crawl)=(\d+))$/;
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  const m = info.status === "complete" && tab.url?.match(AUTO);
  if (!m || recapturing.has(tabId)) return;
  recapturing.add(tabId);
  const job = m[1] ? recapture(tabId, Number(m[2])) : addByUrl(tabId, m[4] ? Number(m[5]) : 0);
  job
    .then(() => chrome.tabs.remove(tabId).catch(() => {}))
    .catch(async (e) => {
      await log(`${m[1] ? "Chụp lại section" : "Thêm URL"} lỗi: ${e.message}`, false);
      chrome.action.setBadgeText({ text: "!" });
      chrome.action.setBadgeBackgroundColor({ color: "#d92d3a" });
    })
    .finally(() => recapturing.delete(tabId));
});
// ---- Chụp trạng thái UI đang hiện (menu/modal...) ----
async function captureState(tabId) {
  const { tab, url } = await pageUrlOf(tabId);
  const shot = await captureVisible(tab);
  const site = await findOrCreateSite(url, tab.title);
  const stateUrl = await nextStateUrl(site, url);
  const r = await savePage(site, { url: stateUrl, title: `${tab.title ?? ""} — trạng thái`.slice(0, 200), desktop: shot });
  await log(`Đã chụp trạng thái ${new URL(url).pathname}`);
  return { ...r, siteId: site.id };
}

// ---- Crawl cả website trong một tab mới ----
let crawl = null;

async function setCrawl(s) { await chrome.storage.session.set({ crawl: s }); }

function waitForLoad(tabId, url) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, 45000);
    function onUpdated(id, info) { if (id === tabId && info.status === "complete") done(); }
    function done() { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpdated); resolve(); }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.update(tabId, { url }).catch((e) => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpdated); reject(e); });
  });
}

const sectionOf = (url) => {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  return parts.length <= 1 ? "/" : "/" + parts.slice(0, -1).join("/");
};

async function runCrawl(fromTabId, maxPages) {
  const { tab: from, url: start } = await pageUrlOf(fromTabId);
  const robots = await robotsFor(new URL(start).origin);
  if (!robots(start)) throw new Error("robots.txt của website này không cho phép crawl tự động.");
  const site = await findOrCreateSite(start, from.title);
  const host = bareHost(new URL(start).hostname);

  const tab = await chrome.tabs.create({ url: "about:blank", windowId: from.windowId, index: from.index + 1, active: true });
  crawl = { stop: false, tabId: tab.id };
  const queue = [{ url: start, depth: 0 }];
  const seen = new Set([start]);
  const perSection = new Map();
  let done = 0, errors = 0;
  const status = (extra = {}) => setCrawl({
    running: true, siteId: site.id, site: site.title, done, max: maxPages, queued: queue.length, errors, ...extra,
  });

  await status({ current: start });
  await log(`Bắt đầu crawl ${host} (tối đa ${maxPages} trang)`);
  try {
    await attach(tab.id);
    while (queue.length && done < maxPages && !crawl.stop) {
      const { url, depth } = queue.shift();
      if (!robots(url)) continue;
      await status({ current: url });
      try {
        await waitForLoad(tab.id, url);
        await sleep(3000);
        if (crawl.stop) break;
        const t = await chrome.tabs.get(tab.id);
        const finalUrl = normalizeUrl(t.url ?? "") ?? url;
        if (bareHost(new URL(finalUrl).hostname) !== host) continue;
        if (depth > 0 && finalUrl !== url && seen.has(finalUrl)) continue;
        seen.add(finalUrl);

        await dismissCookies(tab.id);
        const desktop = await captureFull(tab.id, DESKTOP);
        const mobile = await captureFull(tab.id, MOBILE).catch(() => undefined);
        const [{ result: hrefs }] = depth < MAX_DEPTH
          ? await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => [...document.querySelectorAll("a[href]")].map((a) => a.href) })
          : [{ result: [] }];
        await savePage(site, { url: finalUrl, title: t.title ?? "", desktop, mobile });
        done++;

        for (const href of hrefs ?? []) {
          const n = normalizeUrl(href, finalUrl);
          if (!n || seen.has(n)) continue;
          const u = new URL(n);
          if (bareHost(u.hostname) !== host || SKIP_EXT.test(u.pathname) || SKIP_PATH.test(u.pathname)) continue;
          const sec = sectionOf(n);
          if (sec !== "/") {
            if ((perSection.get(sec) ?? 0) >= MAX_PER_SECTION) continue;
            perSection.set(sec, (perSection.get(sec) ?? 0) + 1);
          }
          seen.add(n);
          queue.push({ url: n, depth: depth + 1 });
        }
      } catch (e) {
        errors++;
        await log(`Lỗi ${new URL(url).pathname}: ${e.message}`, false);
        if (/No tab with id|tab was closed/i.test(e.message)) break;
      }
      await sleep(DELAY_MS);
    }
  } finally {
    const stopped = crawl?.stop ?? false;
    await detach(tab.id);
    crawl = null;
    await setCrawl({ running: false, siteId: site.id, site: site.title, done, max: maxPages, errors, stopped, finishedAt: Date.now() });
    await log(`${stopped ? "Đã dừng" : "Xong"} crawl ${host}: ${done} trang${errors ? `, ${errors} lỗi` : ""}`);
  }
}

// Người dùng đóng tab crawl hoặc bấm "Hủy" trên thanh gỡ lỗi → dừng.
chrome.tabs.onRemoved.addListener((id) => { if (crawl?.tabId === id) crawl.stop = true; });
chrome.debugger.onDetach.addListener((src) => { if (crawl?.tabId === src.tabId) crawl.stop = true; });

// ---- Tin nhắn từ popup ----
const handlers = {
  session: () => getSession(),
  login: async ({ email, password }) => ({ email: (await signIn(email, password)).email }),
  logout: async () => { await signOut(); return true; },
  info: async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId);
    const url = normalizeUrl(tab.url ?? "");
    if (!url) return { supported: false };
    return { supported: true, url, host: new URL(url).hostname, site: await findSite(url) };
  },
  capturePage: ({ tabId }) => capturePage(tabId),
  captureState: ({ tabId }) => captureState(tabId),
  startCrawl: async ({ tabId, maxPages }) => {
    if (crawl) throw new Error("Đang có một lượt crawl chạy.");
    const n = Math.min(100, Math.max(1, Number(maxPages) || 20));
    runCrawl(tabId, n).catch(async (e) => {
      crawl = null;
      await setCrawl({ running: false, error: e.message, finishedAt: Date.now() });
      await log(e.message, false);
    });
    return true;
  },
  stopCrawl: async () => { if (crawl) crawl.stop = true; return true; },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const h = handlers[msg?.type];
  if (!h) return false;
  Promise.resolve(h(msg)).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true;
});
