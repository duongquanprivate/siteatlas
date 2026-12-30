import { rest, signIn, signOut, getSession } from "./lib/supabase.js";
import { attach, detach, captureFull, captureVisible, dismissCookies, setTiming, desktopOf, MOBILE } from "./lib/capture.js";
import { getSettings, setSettings } from "./lib/settings.js";
import { scanApi } from "./lib/server.js";
import { createJob, patchJob, readCommand, readJob, saveQueue, readQueue } from "./lib/jobs.js";
import { setSink, step, stepOf, labelTab } from "./lib/report.js";
import { startBot, stopBot, beat as botBeat, botState } from "./lib/bot.js";
import { ADMIN_URL } from "./config.js";
import { bareHost, findOrCreateSite, findSite, nextStateUrl, normalizeUrl, savePage } from "./lib/pool.js";
import { robotsFor } from "./lib/robots.js";
import { saveCopy } from "./lib/copy.js";
import { tick as automationTick } from "./lib/automation.js";
import { templateOf, pageFingerprint, similarity, MIN_BLOCKS, SAME_TEMPLATE } from "./lib/template.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_DEPTH = 3;
const MAX_PER_SECTION = 5;
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|rar|mp4|webm|mov|mp3|wav|docx?|xlsx?|pptx?|xml|rss|json|txt)$/i;
const SKIP_PATH = /\/(wp-admin|wp-login|cart|checkout|account|login|signin|sign-in|logout|cdn-cgi)(\/|$)/i;

// ---- Nhật ký hiển thị trong popup ----
async function log(text, ok = true) {
  const { logs = [] } = await chrome.storage.session.get("logs");
  logs.unshift({ text, ok, at: Date.now() });
  await chrome.storage.session.set({ logs: logs.slice(0, 15) });
  pushStep(text, ok ? "info" : "warn");
}

async function pageUrlOf(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const url = normalizeUrl(tab.url ?? "");
  if (!url) throw new Error("Không chụp được trang này (chỉ hỗ trợ http/https).");
  return { tab, url };
}

// ---- Điều khiển lượt quét: tiến độ ghi vào scan_jobs, lệnh Tạm dừng / Dừng hẳn đến từ popup hoặc trang admin ----
// Tạm dừng có hiệu lực sau trang đang chụp. Dừng hẳn kết thúc lượt quét; hàng đợi còn lại được lưu nên có thể "Quét tiếp" sau đó.
let ctrl = null;
// Nhật ký trực tiếp: mỗi bước bot làm được thêm vào vòng 80 bước gần nhất và đẩy lên scan_jobs (gom tối đa ~2 lần/giây).
function pushStep(text, level = "info") {
  if (!ctrl) return;
  const row = [Date.now(), level, String(text).slice(0, 220)];
  ctrl.steps.push(row);
  if (ctrl.steps.length > 80) ctrl.steps.splice(0, ctrl.steps.length - 80);
  ctrl.activity = row[2];
  ctrl.dirty = true;
  if (!ctrl.flushing && !ctrl.timer) ctrl.timer = setTimeout(flushSteps, 500);
}
async function flushSteps() {
  const c = ctrl;
  if (!c) return;
  c.timer = null;
  if (!c.dirty) return;
  c.dirty = false;
  c.flushing = true;
  await patchJob(c.id, { activity: c.activity, steps: c.steps });
  c.flushing = false;
  if (c.dirty && ctrl === c) c.timer = setTimeout(flushSteps, 500);
}
setSink(pushStep);
async function beginCtrl(site, max, existingId = null) {
  if (ctrl) return false;                      // đã có một lượt quét khác đang điều khiển
  let id = existingId;
  if (id) await patchJob(id, { status: "running", command: null, finished_at: null, error: null });   // quét tiếp: dùng lại đúng lượt cũ
  else id = await createJob({ siteId: site.id, host: bareHost(new URL(site.url).hostname), title: site.title, max });
  ctrl = { id, stop: false, paused: false, state: "running", failed: null, steps: [], activity: null, dirty: false, reviewed: 0, title: site.title };
  botBeat();   // báo cho admin: bot này đang bận
  ctrl.beat = setInterval(() => patchJob(ctrl?.id, {}), 10000);   // báo còn sống để trang admin biết extension chưa bị tắt
  return true;
}
async function endCtrl(patch = {}) {
  if (!ctrl) return;
  clearInterval(ctrl.beat);
  clearTimeout(ctrl.timer);
  const status = ctrl.stop ? "stopped" : ctrl.failed ? "error" : "done";
  pushStep(status === "done" ? "Hoàn tất lượt quét" : status === "stopped" ? "Đã dừng lượt quét" : `Lượt quét lỗi: ${ctrl.failed}`, status === "done" ? "ok" : "warn");
  await patchJob(ctrl.id, { activity: ctrl.activity, steps: ctrl.steps, reviewed: ctrl.reviewed, status, command: null, finished_at: new Date().toISOString(), current: null, queued: 0, ...(ctrl.failed ? { error: String(ctrl.failed).slice(0, 300) } : {}), ...patch });
  ctrl = null;
  botBeat();   // quét xong: bot rảnh trở lại
}
async function syncCommand() {
  if (!ctrl?.id) return;
  if (Date.now() - (ctrl.syncAt ?? 0) < 1200) return;   // nhiều crawler cùng gọi gate(): chỉ hỏi máy chủ khoảng 1 lần/1,2 giây
  ctrl.syncAt = Date.now();
  const r = await readCommand(ctrl.id);
  if (!r) return;
  if (r.command === "stop") ctrl.stop = true;
  else if (r.command === "pause") ctrl.paused = true;
  else if (r.command === "run") ctrl.paused = false;
}
/** Gọi giữa các bước. Đứng chờ khi đang tạm dừng; trả về true nếu phải dừng hẳn. */
async function gate() {
  if (!ctrl) return false;
  for (;;) {
    await syncCommand();
    if (ctrl.stop || crawl?.stop) { ctrl.stop = true; return true; }
    if (!ctrl.paused) {
      if (ctrl.state === "paused") { ctrl.state = "running"; await patchJob(ctrl.id, { status: "running" }); await setCrawlFlag({ paused: false }); await log("Tiếp tục quét"); }
      return false;
    }
    if (ctrl.state !== "paused") { ctrl.state = "paused"; await patchJob(ctrl.id, { status: "paused" }); await setCrawlFlag({ paused: true }); await log("Đã tạm dừng quét"); }
    await sleep(1500);
  }
}
/** Bọc một lượt chụp một trang: hiện tiến độ 0/1 → 1/1 trên admin và nhận lệnh Dừng. Đang có lượt khác thì chạy không điều khiển. */
async function withCtrl(site, current, fn) {
  const owns = await beginCtrl(site, 1);
  if (owns) await patchJob(ctrl.id, { current });
  try {
    const r = await fn();
    if (owns) ctrl.ok = true;
    return r;
  } catch (e) {
    if (owns) ctrl.failed = e.message;
    throw e;
  } finally {
    if (owns) await endCtrl(ctrl.ok && !ctrl.stop ? { done: 1 } : {});
  }
}
async function setCrawlFlag(extra) {
  const { crawl: c } = await chrome.storage.session.get("crawl");
  if (c) await chrome.storage.session.set({ crawl: { ...c, ...extra } });
}
// ---- Chụp section của trang hiện tại: desktop + mobile ----
const MAX_SCALE = 6;
async function reloadWait(tabId) {
  await new Promise((resolve) => {
    const timer = setTimeout(done, 45000);
    function onUpdated(id, info) { if (id === tabId && info.status === "complete") done(); }
    function done() { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpdated); resolve(); }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.reload(tabId).catch(done);
  });
}
/**
 * Chụp một trang rồi (nếu bật "AI kiểm tra") nhờ AI xem từng section: section trống/lỗi thì tải lại trang và chụp lại
 * với thời gian chờ lâu hơn, từ lần thứ 2 còn ép hiện nội dung bị ẩn bởi animation. Khi ảnh đạt: AI phân tích section,
 * chọn loại trang và tự duyệt. Tab phải đã attach debugger.
 */
async function captureVerified(tabId, site, { url, title, pageId, escalate = false, onSaved = null }) {
  const isNew = !pageId;       // trang mới (không phải chụp lại bản ghi cũ)
  let savedOnce = false;
  const cfg = await getSettings();
  const name = new URL(url).pathname;
  // escalate: trang này đã từng chụp lỗi, nên ngay lần đầu chờ lâu hơn và ép hiện nội dung bị ẩn
  let scale = cfg.delayScale * (escalate ? 1.8 : 1), force = escalate, attempt = 0, res;
  try {
    for (;;) {
      setTiming(tabId, { scale, force });
      stepOf(tabId, attempt ? `Chụp lại ${name} (lần ${attempt}, chậm ×${scale.toFixed(1)}${force ? ", ép hiện nội dung" : ""})` : `Bắt đầu chụp ${name}`);
      const desktop = await captureFull(tabId, desktopOf(cfg.desktopWidth));
      const mobile = await captureFull(tabId, MOBILE).catch(() => undefined);
      const t = await chrome.tabs.get(tabId);
      res = await savePage(site, { url, title: title || t.title || "", desktop, mobile, pageId });
      pageId = res.id;
      if (!savedOnce) { savedOnce = true; onSaved?.(res); }   // trang đã nằm trong cơ sở dữ liệu: tính vào số trang ngay, không chờ AI
      if (!cfg.autoReview) return res;
      if (await gate()) return res;
      let v;
      stepOf(tabId, `AI đang xem ảnh từng section của ${name}…`);
      try { v = await scanApi("review", res.id); }
      catch (e) { await log(`AI chưa kiểm tra được ${name}: ${e.message}`, false); return res; }
      stepOf(tabId, v.bad?.length ? `AI: ${v.bad.length}/${v.checked} section trống hoặc lỗi` : `AI: ${v.checked} section đều đạt`, v.bad?.length ? "warn" : "ok");
      if (!v.bad?.length) break;
      const why = [...new Set(v.bad.map((b) => b.reason).filter(Boolean))].slice(0, 2).join("; ");
      if (attempt >= cfg.maxRetries) { await log(`${name}: còn ${v.bad.length}/${v.checked} section trống/lỗi sau ${attempt} lần chụp lại (${why})`, false); break; }
      if (await gate()) return res;
      attempt++;
      scale = Math.min(MAX_SCALE, Math.max(scale, 1) * 1.8);
      force = attempt >= 2;
      await log(`${name}: ${v.bad.length}/${v.checked} section trống/lỗi (${why}). Chụp lại chậm hơn ×${scale.toFixed(1)}${force ? ", ép hiện nội dung" : ""} (lần ${attempt})`, false);
      await reloadWait(tabId);
      await dismissCookies(tabId);
      await sleep(Math.round(3000 * scale));
    }
  } finally {
    setTiming(tabId, null);
  }
  stepOf(tabId, `Đang lấy chữ thật trên ${name} để AI học giọng văn`);
  await saveCopy(tabId, res.id); // chữ thật trên trang, để AI học giọng văn
  try {
    stepOf(tabId, `AI đang phân tích section, chọn loại trang và quyết định duyệt ${name}…`);
    const f = await scanApi("finalize-page", res.id);
    res.final = f;
    if (isNew && ctrl) { ctrl.reviewed++; patchJob(ctrl.id, { reviewed: ctrl.reviewed }); }
    await log(f.approved ? `${name}: AI đã phân tích ${f.analyzed} section, loại trang "${f.page_type}", tự duyệt` : `${name}: cần duyệt tay (${Math.round(f.ok_ratio * 100)}% section đạt)`, f.approved);
  } catch (e) {
    await log(`AI chưa phân tích được ${name}: ${e.message}`, false);
  }
  return res;
}
/** Cuối lượt quét: AI phân tích website (nội dung, ngành nghề, style) và gắn tag. */
async function finishSite(site, force) {
  if (!(await getSettings()).autoReview) return;
  try {
    const r = await scanApi("finalize-site", site.id, { force });
    if (r.analysis) await log(`${site.title}: ${r.analysis.industry} · ${r.analysis.style_tags.slice(0, 3).join(", ")}`);
  } catch (e) {
    await log(`AI chưa phân tích được website ${site.title}: ${e.message}`, false);
  }
  try {
    const v = await scanApi("finalize-voice", site.id, { force });
    if (v.voice) await log(`${site.title}: giọng văn ${v.voice.tone.slice(0, 3).join(", ")}`);
  } catch (e) {
    await log(`AI chưa phân tích được giọng văn ${site.title}: ${e.message}`, false);
  }
}
async function capturePage(tabId) {
  const { tab, url } = await pageUrlOf(tabId);
  const site = await findOrCreateSite(url, tab.title);
  const r = await withCtrl(site, new URL(url).pathname, async () => {
    await attach(tabId);
    try {
      const res = await captureVerified(tabId, site, { url, title: tab.title ?? "", onSaved: () => patchJob(ctrl?.id, { done: 1 }) });
      await log(`Đã chụp ${res.sections} section ${new URL(url).pathname}`);
      return res;
    } finally {
      await detach(tabId);
    }
  });
  await finishSite(site, false);
  return { ...r, siteId: site.id };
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
  await withCtrl(site, new URL(row.url).pathname, async () => {
    await attach(tabId);
    try {
      const t = await chrome.tabs.get(tabId);
      const r = await captureVerified(tabId, site, { url: row.url, title: t.title ?? "", pageId: row.id });
      await log(`Đã chụp lại ${r.sections} section ${new URL(row.url).pathname}`);
    } finally {
      await detach(tabId);
    }
  });
  await finishSite(site, false);
}
// ---- Quét từ admin: #siteatlas-scan=<số trang> (1 = chỉ trang này); cũ: #siteatlas-capture, #siteatlas-crawl=<số trang> ----
async function prepareTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId }, func: () => history.replaceState(null, "", location.pathname + location.search),
  }).catch(() => {});
}
async function addByUrl(tabId, crawlMax) {
  await prepareTab(tabId);
  if (crawlMax) {
    if (crawl || ctrl) throw new Error("Đang có một lượt quét khác chạy.");
    await runCrawl(tabId, Math.min(100, Math.max(1, crawlMax)));
    return;
  }
  await dismissCookies(tabId);
  await sleep(Math.round(3000 * (await getSettings()).delayScale));
  await capturePage(tabId);
}
// ---- Quét hàng đợi: lấy các website 'pending' (Siteinspire discover hoặc thêm tay) và quét lần lượt ----
let queueStop = false;
async function runQueue(tabId, count, pages) {
  if (crawl) throw new Error("Đang có một lượt crawl chạy.");
  queueStop = false;
  const sites = await rest(`sites?select=id,title,url&crawl_status=eq.pending&order=published_at.desc.nullslast,id.desc&limit=${count}`);
  if (!sites.length) { await log("Hàng đợi trống: không có website nào đang chờ quét."); return { ok: 0, total: 0 }; }
  await log(`Quét hàng đợi: ${sites.length} website, tối đa ${pages} trang mỗi website`);
  let ok = 0;
  for (const s of sites) {
    if (queueStop) break;
    // Giữ chỗ để lượt quét khác (CLI, tab khác) không lấy trùng
    const claimed = await rest(`sites?id=eq.${s.id}&crawl_status=eq.pending`, { method: "PATCH", prefer: "return=representation", body: { crawl_status: "crawling", crawl_error: null } });
    if (!claimed?.length) continue;
    let status = "done", error = null;
    try {
      await waitForLoad(tabId, s.url);
      await runCrawl(tabId, pages, { closeTab: true });
      if (queueStop) status = "pending"; // bị dừng giữa chừng: trả lại hàng đợi
      else ok++;
    } catch (e) {
      status = /robots\.txt/.test(e.message) ? "blocked" : "failed";
      error = e.message.slice(0, 500);
      await log(`${s.title}: ${e.message}`, false);
    }
    await rest(`sites?id=eq.${s.id}`, { method: "PATCH", body: { crawl_status: status, crawl_error: error } }).catch(() => {});
  }
  await log(`${queueStop ? "Đã dừng" : "Xong"} hàng đợi: ${ok}/${sites.length} website`);
  return { ok, total: sites.length };
}
/** Quét tiếp một lượt đã dừng/lỗi/bị ngắt: kiểm tra trang đã quét, chụp lại trang lỗi rồi quét phần còn lại. */
async function resumeJob(tabId, jobId) {
  if (crawl || ctrl) throw new Error("Đang có một lượt quét khác chạy.");
  const job = await readJob(jobId);
  if (!job) throw new Error("Không tìm thấy lượt quét cần tiếp tục.");
  job.queue = (await readQueue(jobId)) ?? job.queue;   // hàng đợi lưu ở bảng riêng (lượt cũ thì còn ở cột queue)
  await prepareTab(tabId);
  await runCrawl(tabId, job.max, { closeTab: true, resume: { job } });
}
const AUTO = /#siteatlas-(?:(recapture)=(\d+)|(capture)|(crawl)=(\d+)|(scan)=(\d+)|(queue)=(\d+)x(\d+)|(resume)=(\d+))$/;
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  const m = info.status === "complete" && tab.url?.match(AUTO);
  if (!m || recapturing.has(tabId)) return;
  recapturing.add(tabId);
  const pages = m[4] ? Number(m[5]) : m[6] ? Number(m[7]) : 0;
  const job = m[1] ? recapture(tabId, Number(m[2])) : m[11] ? resumeJob(tabId, Number(m[12])) : m[8] ? runQueue(tabId, Math.min(50, Math.max(1, Number(m[9]))), Math.min(100, Math.max(1, Number(m[10])))) : addByUrl(tabId, pages > 1 ? pages : 0);
  job
    .then(() => chrome.tabs.remove(tabId).catch(() => {}))
    .catch(async (e) => {
      await log(`${m[1] ? "Chụp lại section" : "Quét"} lỗi: ${e.message}`, false);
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

/** Kiểm tra các trang đã quét ở lượt trước: trang nào thiếu ảnh hoặc có section trống/lỗi thì cần chụp lại. */
async function auditPages(rows, cfg) {
  const bad = [];
  for (const row of rows) {
    if (await gate()) break;
    const path = new URL(row.url).pathname;
    const secs = [...(row.sections?.desktop ?? []), ...(row.sections?.mobile ?? [])];
    let why = null;
    if (!row.screenshot_path) why = "chưa có ảnh";
    else if (secs.some((s) => s.quality && s.quality.status !== "ok")) why = secs.find((s) => s.quality && s.quality.status !== "ok").quality.reason || "section trống/lỗi";
    else if (cfg.autoReview && secs.length && !secs.some((s) => s.quality)) {
      // chưa được AI xem lần nào (lượt trước dừng giữa chừng hoặc tắt AI): nhờ AI kiểm tra ngay
      try { const v = await scanApi("review", row.id); if (v.bad?.length) why = v.bad[0].reason || "section trống/lỗi"; }
      catch (e) { await log(`AI chưa kiểm tra được ${path}: ${e.message}`, false); }
    }
    if (why) { bad.push(row); await log(`${path}: ${why}. Sẽ chụp lại`, false); }
  }
  return bad;
}
async function runCrawl(fromTabId, maxPages, { closeTab = false, resume = null } = {}) {
  const { tab: from, url: start } = await pageUrlOf(fromTabId);
  const cfg = await getSettings();
  const robots = await robotsFor(new URL(start).origin);
  if (!robots(start)) throw new Error("robots.txt của website này không cho phép crawl tự động.");
  const site = await findOrCreateSite(start, from.title);
  const host = bareHost(new URL(start).hostname);

  const tab = await chrome.tabs.create({ url: "about:blank", windowId: from.windowId, index: from.index + 1, active: true });
  crawl = { stop: false, tabId: tab.id, tabs: new Set([tab.id]) };
  await beginCtrl(site, maxPages, resume?.job.id ?? null);
  const queue = [{ url: start, depth: 0 }];
  const seen = new Set([start]);
  const perSection = new Map();
  const templates = new Map();      // chữ ký template URL -> số trang đã xếp hàng
  const fingerprints = new Map();   // thư mục cha -> các dấu vân tay cấu trúc của trang đã chụp
  const claimed = new Map();        // url -> chữ ký template đã giữ chỗ (để trả lại khi lỗi)
  let done = 0, errors = 0, skipped = 0;
  const captured = new Map();   // quét tiếp: url đã có ảnh -> dòng pages
  let harvest = false;          // lượt cũ không lưu hàng đợi: duyệt lại các trang đã chụp chỉ để lấy link
  if (resume) {
    const rows = (await rest(`pages?select=id,url,title,screenshot_path,sections&site_id=eq.${site.id}`).catch(() => [])) ?? [];
    for (const r of rows) { const n = normalizeUrl(r.url); if (n && !new URL(r.url).hash.startsWith("#state-")) captured.set(n, r); }
    const saved = (resume.job.queue ?? []).map(([u, d]) => ({ url: u, depth: d })).filter((q) => !captured.has(normalizeUrl(q.url) ?? q.url));
    queue.length = 0;
    if (saved.length) { queue.push(...saved); seen.clear(); for (const n of captured.keys()) seen.add(n); for (const q of saved) seen.add(q.url); }
    else { queue.push({ url: start, depth: 0 }); harvest = true; }
    done = Math.min(captured.size, maxPages);
    errors = resume.job.errors ?? 0;
    skipped = resume.job.skipped ?? 0;
  }
  const status = (extra = {}) => {
    saveQueue(ctrl?.id, queue.slice(0, 300).map((q) => [q.url, q.depth]));
    patchJob(ctrl?.id, { done, errors, skipped, queued: queue.length, ...(extra.current ? { current: new URL(extra.current).pathname } : {}) });
    return setCrawl({
      running: true, paused: Boolean(ctrl?.paused), siteId: site.id, site: site.title, done, max: maxPages, queued: queue.length, errors, skipped, ...extra,
    });
  };

  await status({ current: start });
  await log(resume ? `Quét tiếp ${host}: ${captured.size} trang đã có, ${queue.length} trang trong hàng đợi${harvest ? " (duyệt lại để lấy link)" : ""}` : `Bắt đầu crawl ${host} (tối đa ${maxPages} trang)`);
  try {
    await attach(tab.id);
    if (resume) {
      // Bước 1: kiểm tra các trang đã quét, chụp lại trang lỗi. Bước 2 (vòng lặp bên dưới): quét phần còn lại.
      const toFix = await auditPages([...captured.values()], cfg);
      await log(`Đã kiểm tra ${captured.size} trang: ${toFix.length} trang lỗi`, toFix.length === 0);
      let fixed = 0;
      for (const row of toFix) {
        if (await gate()) break;
        try {
          await status({ current: row.url });
          await waitForLoad(tab.id, row.url);
          await sleep(Math.round(3000 * cfg.delayScale));
          await dismissCookies(tab.id);
          await captureVerified(tab.id, site, { url: row.url, title: row.title ?? "", pageId: row.id, escalate: true });
          fixed++;
        } catch (e) {
          errors++;
          await log(`Lỗi chụp lại ${new URL(row.url).pathname}: ${e.message}`, false);
        }
        await sleep(cfg.pageDelayMs);
      }
      if (toFix.length) await log(`Đã chụp lại ${fixed}/${toFix.length} trang lỗi. Quét tiếp phần còn lại`);
    }
    // Nhiều crawler chạy song song: mỗi crawler một tab riêng. Crawler nào rảnh thì lấy link kế tiếp trong hàng đợi chung.
    const workers = resume ? 1 : Math.max(1, Math.min(cfg.crawlers, maxPages));
    const slots = Array.from({ length: workers }, (_, i) => ({ n: i + 1, tabId: i ? null : tab.id, windowId: null }));
    let active = 0;      // số crawler đang xử lý một link
    let capturing = 0;   // số trang đã giữ chỗ để chụp (chưa lưu xong): không để vượt maxPages khi chạy song song
    const processItem = async (slot, { url, depth }) => {
      const tabId = slot.tabId;
      if (!robots(url)) return;
      await status({ current: url });
      try {
        step(`${slot.label}Mở ${new URL(url).pathname} (đã lưu ${done}/${maxPages}, còn ${queue.length} trong hàng đợi)`);
        await waitForLoad(tabId, url);
        step(`${slot.label}Đã tải ${new URL(url).pathname}, chờ ${Math.round(3 * cfg.delayScale * 10) / 10}s cho nội dung hiện`);
        await sleep(Math.round(3000 * cfg.delayScale));
        if (crawl.stop || ctrl?.stop) return;
        const t = await chrome.tabs.get(tabId);
        const finalUrl = normalizeUrl(t.url ?? "") ?? url;
        if (bareHost(new URL(finalUrl).hostname) !== host) return;
        if (depth > 0 && finalUrl !== url && seen.has(finalUrl)) return;
        seen.add(finalUrl);

        await dismissCookies(tabId);
        const [{ result: hrefs }] = depth < MAX_DEPTH
          ? await chrome.scripting.executeScript({ target: { tabId }, func: () => [...document.querySelectorAll("a[href]")].map((a) => a.href) })
          : [{ result: [] }];
        // Lớp 2: trang con có cấu trúc giống hệt một trang đã chụp cùng thư mục thì chỉ lấy link, không chụp lại.
        const dir = sectionOf(finalUrl);
        let fp = [];
        if (dir !== "/") {
          [{ result: fp = [] }] = await chrome.scripting.executeScript({ target: { tabId }, func: pageFingerprint }).catch(() => [{ result: [] }]);
        }
        const known = fingerprints.get(dir) ?? [];
        const twin = fp.length >= MIN_BLOCKS && known.some((k) => similarity(k, fp) >= SAME_TEMPLATE);
        if (resume && captured.has(finalUrl)) {
          // đã chụp tốt ở lượt trước: chỉ lấy link để đi tiếp
        } else if (twin) {
          skipped++;
          await log(`Bỏ qua ${new URL(finalUrl).pathname}: cùng template với trang đã chụp trong ${dir}`);
        } else if (done + capturing >= maxPages) {
          // đã đủ số trang (kể cả các trang đang chụp dở ở crawler khác): không chụp thêm
        } else {
          capturing++;
          let counted = false;
          if (fp.length >= MIN_BLOCKS) fingerprints.set(dir, [...known, fp]);   // giữ chỗ ngay để crawler khác gặp trang cùng template thì bỏ qua
          try {
            await captureVerified(tabId, site, { url: finalUrl, title: t.title ?? "", onSaved: () => { counted = true; capturing--; done++; status({}); } });
          } finally {
            if (!counted) capturing--;
          }
        }

        const queued0 = queue.length;
        for (const href of hrefs ?? []) {
          const n = normalizeUrl(href, finalUrl);
          if (!n || seen.has(n)) continue;
          const u = new URL(n);
          if (bareHost(u.hostname) !== host || SKIP_EXT.test(u.pathname) || SKIP_PATH.test(u.pathname)) continue;
          // Lớp 1: mỗi template URL (/products/:slug, /blog/:slug...) chỉ lấy vài trang đại diện.
          const tpl = templateOf(n);
          if (tpl.limit !== null && (templates.get(tpl.sig) ?? 0) >= tpl.limit) continue;
          const sec = sectionOf(n);
          if (sec !== "/") {
            if ((perSection.get(sec) ?? 0) >= MAX_PER_SECTION) continue;
            perSection.set(sec, (perSection.get(sec) ?? 0) + 1);
          }
          if (tpl.limit !== null) { templates.set(tpl.sig, (templates.get(tpl.sig) ?? 0) + 1); claimed.set(n, tpl.sig); }
          seen.add(n);
          queue.push({ url: n, depth: depth + 1 });
        }
        step(`${slot.label}Tìm thấy ${(hrefs ?? []).length} link, thêm ${queue.length - queued0} trang mới vào hàng đợi`);
      } catch (e) {
        errors++;
        // Trang đại diện bị lỗi: trả chỗ để một trang khác cùng template được thử.
        const sig = claimed.get(url);
        if (sig) templates.set(sig, Math.max(0, (templates.get(sig) ?? 1) - 1));
        await log(`${slot.label}Lỗi ${new URL(url).pathname}: ${e.message}`, false);
        if (/No tab with id|tab was closed/i.test(e.message)) slot.dead = true;   // crawler này mất tab: nghỉ, các crawler khác làm tiếp
      }
      await status({});
    };
    const runSlot = async (slot) => {
      slot.label = workers > 1 ? `[#${slot.n}] ` : "";
      try {
        if (slot.n > 1) {
          await sleep((slot.n - 1) * 1500);   // vào lần lượt để không dồn request vào website cùng lúc
          // Cửa sổ riêng cho từng crawler: tab nền không được vẽ nên ảnh chụp song song dễ trống hoặc treo
          const w = await chrome.windows.create({ url: "about:blank", focused: false, width: 1280, height: 860, left: 30 + slot.n * 34, top: 30 + slot.n * 26 });
          slot.windowId = w.id;
          slot.tabId = w.tabs[0].id;
          crawl.tabs.add(slot.tabId);
          await attach(slot.tabId);
        }
        labelTab(slot.tabId, slot.label);
        for (;;) {
          if (slot.dead || (await gate())) return;       // tạm dừng thì đứng chờ ở đây; dừng hẳn thì thoát
          if (done + capturing >= maxPages) { if (!capturing) return; await sleep(500); continue; }
          const item = queue.shift();                     // slot trống: giao link kế tiếp
          if (!item) { if (!active) return; await sleep(500); continue; }
          active++;                                       // không có await giữa shift và active++ nên không có crawler nào thoát nhầm
          try { await processItem(slot, item); } finally { active--; }
          if (queue.length && done + capturing < maxPages) step(`${slot.label}Nghỉ ${Math.round(cfg.pageDelayMs / 100) / 10}s trước khi nhận link kế`);
          await sleep(cfg.pageDelayMs);
        }
      } catch (e) {
        errors++;
        await log(`${slot.label}Crawler dừng: ${e.message}`, false);
      } finally {
        labelTab(slot.tabId, null);
        if (slot.n > 1) {
          if (slot.tabId) { crawl?.tabs.delete(slot.tabId); await detach(slot.tabId); }
          if (slot.windowId) await chrome.windows.remove(slot.windowId).catch(() => {});
        }
      }
    };
    if (workers > 1) await log(`Chạy ${workers} crawler song song`);
    await Promise.all(slots.map(runSlot));
  } catch (e) {
    if (ctrl) ctrl.failed = e.message;
    throw e;
  } finally {
    if (crawl?.stop && ctrl) ctrl.stop = true;
    const jobId = ctrl?.id ?? null;
    const stopped = crawl?.stop || ctrl?.stop || false;
    await detach(tab.id);
    crawl = null;
    if (closeTab) await chrome.tabs.remove(tab.id).catch(() => {});
    await setCrawl({ running: false, siteId: site.id, site: site.title, done, max: maxPages, errors, skipped, stopped, jobId, finishedAt: Date.now() });
    await log(`${stopped ? "Đã dừng" : "Xong"} crawl ${host}: ${done} trang${skipped ? `, bỏ qua ${skipped} trang trùng template` : ""}${errors ? `, ${errors} lỗi` : ""}`);
    await saveQueue(jobId, queue.slice(0, 300).map((q) => [q.url, q.depth]));
    await endCtrl({ done, errors, skipped, queued: queue.length });
    if (done && !stopped) await finishSite(site, true);
  }
}

// Người dùng đóng tab crawl hoặc bấm "Hủy" trên thanh gỡ lỗi → dừng.
// Đóng một tab crawler thì chỉ crawler đó dừng (các crawler khác làm tiếp). Hết tab thì dừng cả lượt.
chrome.tabs.onRemoved.addListener((id) => {
  if (!crawl?.tabs.delete(id)) return;
  if (!crawl.tabs.size) crawl.stop = true;
});
chrome.debugger.onDetach.addListener((src) => { if (crawl?.tabs.has(src.tabId)) crawl.stop = true; });

// ---- Bot: báo mặt cho admin và nhận lệnh chạy từ máy khác ----
const clampInt = (v, lo, hi, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
function withHash(rawUrl, hash) {
  const u = new URL(rawUrl);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Chỉ chạy được URL http/https");
  u.hash = hash;
  return u.href;
}
/** Chạy một lệnh gửi từ trang admin: mở tab với đúng dấu hiệu mà extension đã nhận diện sẵn (scan / resume / recapture / queue). */
async function runBotCommand(cmd) {
  if (crawl || ctrl) throw new Error("Trình duyệt này đang bận một lượt quét khác");
  const p = cmd.payload ?? {};
  let url;
  if (cmd.kind === "scan") url = withHash(p.url, `siteatlas-scan=${clampInt(p.pages, 1, 100, 1)}`);
  else if (cmd.kind === "resume") url = withHash(p.url, `siteatlas-resume=${clampInt(p.jobId, 1, 2 ** 31, 0)}`);
  else if (cmd.kind === "recapture") url = withHash(p.url, `siteatlas-recapture=${clampInt(p.pageId, 1, 2 ** 31, 0)}`);
  else if (cmd.kind === "queue") url = withHash(`${new URL(ADMIN_URL).origin}/admin/sites`, `siteatlas-queue=${clampInt(p.count, 1, 50, 5)}x${clampInt(p.pages, 1, 100, 20)}`);
  else throw new Error(`Lệnh không hỗ trợ: ${cmd.kind}`);
  await chrome.tabs.create({ url, active: true });
  await log(`Nhận lệnh từ admin: ${cmd.kind} ${p.url ?? ""}`);
  return "Đã mở tab quét trên trình duyệt này";
}
const bootBot = () => startBot({
  getState: () => ({ busy: Boolean(ctrl || crawl), task: ctrl?.title ? `Quét ${ctrl.title}` : "Đang quét", jobId: ctrl?.id ?? null }),
  execute: runBotCommand,
}).catch(() => false);
bootBot();
chrome.alarms.get("bot-beat", (a) => { if (!a) chrome.alarms.create("bot-beat", { periodInMinutes: 0.5 }); });   // service worker bị Chrome tắt khi rảnh: hẹn giờ để dậy báo mặt
// ---- Tin nhắn từ popup ----
const handlers = {
  session: () => getSession(),
  settings: () => getSettings(),
  saveSettings: (p) => setSettings(p),
  login: async ({ email, password }) => { const r = { email: (await signIn(email, password)).email }; bootBot(); return r; },
  logout: async () => { stopBot(); await signOut(); return true; },
  botInfo: async () => botState(),
  info: async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId);
    const url = normalizeUrl(tab.url ?? "");
    if (!url) return { supported: false };
    return { supported: true, url, host: new URL(url).hostname, site: await findSite(url) };
  },
  capturePage: ({ tabId }) => capturePage(tabId),
  captureState: ({ tabId }) => captureState(tabId),
  startCrawl: async ({ tabId, maxPages }) => {
    if (crawl || ctrl) throw new Error("Đang có một lượt quét khác chạy.");
    const n = Math.min(100, Math.max(1, Number(maxPages) || 20));
    runCrawl(tabId, n).catch(async (e) => {
      crawl = null;
      await setCrawl({ running: false, error: e.message, finishedAt: Date.now() });
      await log(e.message, false);
    });
    return true;
  },
  resumeScan: async ({ jobId }) => {
    const job = await readJob(jobId);
    if (!job) throw new Error("Không tìm thấy lượt quét cần tiếp tục.");
    const [site] = (await rest(`sites?select=url&id=eq.${job.site_id}`)) ?? [];
    if (!site) throw new Error("Website của lượt quét này không còn.");
    await chrome.tabs.create({ url: `${site.url.split("#")[0]}#siteatlas-resume=${jobId}`, active: false });
    return true;
  },
  stopCrawl: async () => {
    if (crawl) crawl.stop = true;
    if (ctrl) { ctrl.stop = true; await patchJob(ctrl.id, { command: "stop", status: "stopping" }); }
    return true;
  },
  pauseCrawl: async () => { if (ctrl) { ctrl.paused = true; await setCrawlFlag({ paused: true }); await patchJob(ctrl.id, { command: "pause" }); } return true; },
  resumeCrawl: async () => { if (ctrl) { ctrl.paused = false; await setCrawlFlag({ paused: false }); await patchJob(ctrl.id, { command: "run" }); } return true; },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const h = handlers[msg?.type];
  if (!h) return false;
  Promise.resolve(h(msg)).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true;
});

// ---- Lịch tự động (cài đặt ở admin → Website → Tự động hoá) ----
chrome.alarms.get("automation", (a) => { if (!a) chrome.alarms.create("automation", { periodInMinutes: 1 }); });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "automation") automationTick({ log, runQueue }).catch(() => {});
  if (a.name === "bot-beat") bootBot();
});
chrome.runtime.onStartup.addListener(() => { automationTick({ log, runQueue }).catch(() => {}); bootBot(); });
