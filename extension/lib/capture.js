// Chụp ảnh qua Chrome DevTools Protocol (chrome.debugger): desktop (rộng chỉnh được, mặc định 1920px) và mobile 390px @2x.
import { analyzeTab } from "./profile.js";
import { collectAnimations } from "./animations.js";
import { stepOf } from "./report.js";
/** Màn hình desktop giả lập theo chiều rộng (tỉ lệ 16:9, ví dụ 1920×1080). */
export const desktopOf = (width = 1920) => ({ width, height: Math.round((width * 9) / 16), dsf: 1, mobile: false });
export const DESKTOP = desktopOf();
export const MOBILE = { width: 390, height: 844, dsf: 2, mobile: true };
export const MAX_HEIGHT = 12000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Hệ số thời gian chờ (cài đặt "Tốc độ chụp" × hệ số tăng khi chụp lại) và chế độ ép hiện nội dung.
// Mỗi tab có hệ số riêng vì nhiều tab được chụp song song. setTiming(tabId, null) để xoá.
const TIMINGS = new Map();
export function setTiming(tabId, t) { if (t) TIMINGS.set(tabId, { scale: 1, force: false, ...t }); else TIMINGS.delete(tabId); }
const timing = (tabId) => TIMINGS.get(tabId) ?? { scale: 1, force: false };
const wait = (tabId, ms) => sleep(Math.round(ms * timing(tabId).scale));
const send = (tabId, method, params = {}) => chrome.debugger.sendCommand({ tabId }, method, params);

export async function attach(tabId) {
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (!/already attached/i.test(e.message)) throw new Error(`Không gắn được trình chụp vào tab: ${e.message}`);
  }
  // Tab/cửa sổ không được chọn vẫn phải vẽ và cuộn bình thường, nếu không ảnh chụp song song sẽ trống hoặc treo
  await chrome.debugger.sendCommand({ tabId }, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
}
export async function detach(tabId) {
  try { await chrome.debugger.detach({ tabId }); } catch { /* đã gỡ */ }
}

// Cuộn hết trang để ảnh lazy-load hiện ra, rồi về đầu trang.
const scrollScript = (tabId) => `(async () => {
  const step = innerHeight * 0.8, d = ${Math.round(400 * timing(tabId).scale)};
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, ${MAX_HEIGHT}); y += step) {
    scrollTo(0, y); await new Promise(r => setTimeout(r, d));
  }
  scrollTo(0, 0); await new Promise(r => setTimeout(r, ${Math.round(1000 * timing(tabId).scale)})); return true;
})()`;
// Ép ảnh lazy-load tải ngay, rồi chờ ảnh và font tải xong (tối đa maxMs).
const prepareScript = (maxMs) => `(async () => {
  for (const img of document.querySelectorAll("img")) {
    img.loading = "eager";
    const d = img.dataset, src = d.src || d.lazySrc || d.original || d.lazy;
    if (src && (!img.currentSrc || img.naturalWidth === 0)) img.src = src;
    if (d.srcset) img.srcset = d.srcset;
  }
  for (const s of document.querySelectorAll("source[data-srcset]")) s.srcset = s.dataset.srcset;
  for (const v of document.querySelectorAll("video[preload=none]")) v.preload = "auto";
  await Promise.race([
    Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.addEventListener("load", r, { once: true }); i.addEventListener("error", r, { once: true }); }))),
    new Promise((r) => setTimeout(r, ${Math.round(maxMs)})),
  ]);
  try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2000))]); } catch {}
  return true;
})()`;
// Chế độ ép hiện nội dung (dùng khi chụp lại vì section trống): phần tử đang ẩn bởi animation chờ cuộn (opacity 0) được hiện lên.
const FORCE_ON = `(() => {
  const st = document.createElement("style");
  st.id = "__sa_force";
  st.textContent = '[data-aos],[data-sal],[data-scroll],.wow,.aos-init,[class*="reveal"],[class*="fade-in"],[class*="fadeIn"]{opacity:1!important;transform:none!important;visibility:visible!important}';
  document.head.appendChild(st);
  const SKIP = /modal|popup|dropdown|menu|tooltip|cookie|consent|overlay|drawer|lightbox|toast|dialog|search|popover|banner/i;
  const saved = [];
  for (const el of document.body.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    if (parseFloat(s.opacity) > 0.05 || s.display === "none" || s.position === "fixed") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 30) continue;
    if (SKIP.test((typeof el.className === "string" ? el.className : "") + " " + el.id + " " + (el.getAttribute("role") || ""))) continue;
    if (el.closest('[aria-hidden="true"],dialog,[role=dialog],[role=menu]')) continue;
    if (!el.textContent.trim() && !el.querySelector("img,svg,video,picture,canvas")) continue;
    saved.push([el, el.getAttribute("style")]);
    el.style.setProperty("opacity", "1", "important");
    el.style.setProperty("visibility", "visible", "important");
    if (s.transform !== "none") el.style.setProperty("transform", "none", "important");
  }
  window.__saForced = saved;
})()`;
const FORCE_OFF = `(() => {
  document.getElementById("__sa_force")?.remove();
  for (const [el, css] of window.__saForced || []) css === null ? el.removeAttribute("style") : el.setAttribute("style", css);
  window.__saForced = null;
})()`;

// ---- Chụp theo section ----
// Tìm các khối nội dung chính (header, từng section, footer) rồi trả về dải dọc liền nhau phủ kín trang.
const DETECT = `(() => {
  const vh = innerHeight, docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const SKIP = /^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE|IFRAME|META)$/i;
  const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, w: r.width }; };
  const flow = (el) => [...el.children].filter((k) => {
    if (SKIP.test(k.tagName)) return false;
    const s = getComputedStyle(k);
    if (s.display === "none" || s.visibility === "hidden" || s.position === "fixed" || s.position === "absolute") return false;
    const r = rect(k);
    return r.h >= 1 && r.w >= innerWidth * 0.5;
  });
  const leaves = [];
  (function split(el, depth) {
    const kids = flow(el);
    const big = kids.filter((k) => rect(k).h >= 60);
    const h = rect(el).h;
    if (depth < 5 && big.length >= 2 && (el === document.body || h > vh * 2.2)) { kids.forEach((k) => split(k, depth + 1)); return; }
    if (depth < 5 && big.length === 1 && h > vh * 1.2 && rect(big[0]).h > h * 0.6) { split(big[0], depth + 1); return; }
    if (el !== document.body) leaves.push(el);
  })(document.body, 0);
  const label = (el) => {
    const h = el.querySelector("h1, h2, h3");
    const cls = (typeof el.className === "string" ? el.className : "").trim().split(/\s+/)[0] || "";
    return { tag: el.tagName.toLowerCase(), id: el.id || "", cls: cls.slice(0, 40), heading: (h?.innerText || "").trim().replace(/\s+/g, " ").slice(0, 80) };
  };
  return { docH, items: leaves.map((el) => ({ top: Math.max(0, Math.round(rect(el).top)), ...label(el) })).sort((a, b) => a.top - b.top) };
})()`;
// Cố định/sticky làm menu lặp lại ở mỗi ảnh: menu ở đầu trang giữ lại ở vị trí gốc, phần nổi khác (banner, chat) ẩn đi.
const FREEZE = `(() => {
  const saved = [];
  for (const el of document.querySelectorAll("body *")) {
    const s = getComputedStyle(el);
    if (s.position !== "fixed" && s.position !== "sticky") continue;
    const r = el.getBoundingClientRect();
    saved.push([el, el.style.cssText]);
    if (s.position === "sticky") el.style.position = "relative";
    else if (r.top <= 20 && r.width >= innerWidth * 0.7) { el.style.position = "absolute"; el.style.top = scrollY + r.top + "px"; }
    else el.style.visibility = "hidden";
  }
  window.__saFrozen = saved;
})()`;
const THAW = `(() => { for (const [el, css] of window.__saFrozen || []) el.style.cssText = css; window.__saFrozen = null; })()`;
const MIN_SECTION = 120, MAX_SECTION = 2000, MAX_SECTIONS = 30;
/** Biến danh sách khối thành các dải liền nhau [y, y+height), gộp dải quá mỏng, chia dải quá cao. */
export function planSections(items, pageHeight) {
  const starts = [];
  for (const it of items) if (it.top < pageHeight && (!starts.length || it.top - starts[starts.length - 1].top >= 1)) starts.push(it);
  if (!starts.length || starts[0].top > 0) starts.unshift({ top: 0, tag: "top", id: "", cls: "", heading: "" });
  let bands = starts.map((s, i) => ({ ...s, y: s.top, end: i + 1 < starts.length ? starts[i + 1].top : pageHeight }));
  const merged = [];
  for (const b of bands) {
    const prev = merged[merged.length - 1];
    if (prev && b.end - b.y < MIN_SECTION) prev.end = b.end; // dải mỏng gộp vào phần trước
    else merged.push({ ...b });
  }
  if (merged.length > 1 && merged[0].end - merged[0].y < MIN_SECTION) { merged[1].y = merged[0].y; merged.shift(); }
  const out = [];
  for (const b of merged) {
    const h = b.end - b.y, parts = Math.max(1, Math.ceil(h / MAX_SECTION)), ph = Math.ceil(h / parts);
    for (let i = 0; i < parts; i++) {
      const y = b.y + i * ph;
      out.push({ y, height: Math.min(ph, b.end - y), tag: b.tag, id: b.id, cls: b.cls, heading: b.heading, part: parts > 1 ? i + 1 : 0 });
    }
  }
  return out.slice(0, MAX_SECTIONS);
}
/** Cuộn chậm tới từng section (để ảnh lazy-load và animation kịp hiện) rồi chụp riêng từng ảnh. */
async function captureSections(tabId, dev, pageHeight) {
  const { result } = await send(tabId, "Runtime.evaluate", { expression: DETECT, returnByValue: true });
  const plan = planSections(result?.value?.items ?? [], pageHeight);
  const tag = dev.mobile ? "Mobile" : "Desktop";
  if (plan.length < 2) { stepOf(tabId, `${tag}: trang chỉ có một khối, không chia section`); return []; } // ảnh toàn trang đã đủ
  stepOf(tabId, `${tag}: chia trang thành ${plan.length} section`);
  await send(tabId, "Runtime.evaluate", { expression: FREEZE });
  const out = [];
  try {
    for (const [idx, s] of plan.entries()) {
      stepOf(tabId, `${tag}: section ${idx + 1}/${plan.length} (${s.heading || s.tag}): cuộn tới, chờ nội dung hiện`);
      // đi qua section theo từng màn hình để nội dung tải chậm kịp hiện
      for (let y = s.y; y < s.y + s.height; y += dev.height * 0.8) {
        await send(tabId, "Runtime.evaluate", { expression: `scrollTo(0, ${Math.round(y)})` });
        await wait(tabId, 600);
      }
      await wait(tabId, 500);
      await send(tabId, "Runtime.evaluate", { expression: prepareScript(3000 * timing(tabId).scale), awaitPromise: true }).catch(() => {}); // ảnh trong vùng này phải tải xong rồi mới chụp
      // quét animation của phần tử trong vùng này khi hiệu ứng đang chạy, gắn với ảnh section
      stepOf(tabId, `${tag}: section ${idx + 1}/${plan.length}: quét animation và chụp ảnh`);
      const animations = await collectAnimations(send, tabId, s.y, s.y + s.height);
      const { data } = await send(tabId, "Page.captureScreenshot", {
        format: "jpeg", quality: 80, captureBeyondViewport: true,
        clip: { x: 0, y: s.y, width: dev.width, height: s.height, scale: 1 },
      });
      out.push({ blob: b64ToBlob(data), y: s.y, height: s.height, tag: s.tag, id: s.id, cls: s.cls, heading: s.heading, part: s.part, animations });
      await wait(tabId, 400);
    }
  } finally {
    await send(tabId, "Runtime.evaluate", { expression: THAW }).catch(() => {});
  }
  return out;
}
function b64ToBlob(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

/** Chụp toàn trang ở kích thước thiết bị cho trước. Tab phải đã attach debugger. */
export async function captureFull(tabId, dev) {
  const tag = dev.mobile ? "Mobile" : "Desktop";
  stepOf(tabId, `${tag}: giả lập màn hình ${dev.width}×${dev.height}`);
  const { result } = await send(tabId, "Runtime.evaluate", { expression: "scrollY", returnByValue: true });
  await send(tabId, "Emulation.setDeviceMetricsOverride", {
    width: dev.width, height: dev.height, deviceScaleFactor: dev.dsf, mobile: dev.mobile,
  });
  if (dev.mobile) await send(tabId, "Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  try {
    await wait(tabId, 1500);
    stepOf(tabId, `${tag}: cuộn hết trang để tải ảnh và nội dung lazy-load`);
    await send(tabId, "Runtime.evaluate", { expression: scrollScript(tabId), awaitPromise: true });
    stepOf(tabId, `${tag}: chờ ảnh và font tải xong`);
    await send(tabId, "Runtime.evaluate", { expression: prepareScript(6000 * timing(tabId).scale), awaitPromise: true }).catch(() => {});
    if (timing(tabId).force) { stepOf(tabId, `${tag}: ép hiện nội dung đang bị ẩn bởi animation`, "warn"); await send(tabId, "Runtime.evaluate", { expression: FORCE_ON }).catch(() => {}); }
    const m = await send(tabId, "Page.getLayoutMetrics");
    const size = m.cssContentSize ?? m.contentSize;
    const height = Math.max(dev.height, Math.min(Math.ceil(size.height), MAX_HEIGHT));
    if (!dev.mobile) stepOf(tabId, "Desktop: phân tích font chữ, grid và công nghệ của website");
    const profile = dev.mobile ? null : await analyzeTab(send, tabId); // font, grid, công nghệ (chỉ cần một lần, ở desktop)
    stepOf(tabId, `${tag}: chụp toàn trang (cao ${height}px)`);
    const { data } = await send(tabId, "Page.captureScreenshot", {
      format: "jpeg", quality: 80, captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: dev.width, height, scale: 1 },
    });
    const sections = await captureSections(tabId, dev, height).catch(() => []); // lỗi section không làm hỏng ảnh toàn trang
    return { blob: b64ToBlob(data), width: dev.width, height, sections, profile };
  } finally {
    if (timing(tabId).force) await send(tabId, "Runtime.evaluate", { expression: FORCE_OFF }).catch(() => {});
    await send(tabId, "Emulation.clearDeviceMetricsOverride").catch(() => {});
    if (dev.mobile) await send(tabId, "Emulation.setTouchEmulationEnabled", { enabled: false }).catch(() => {});
    await send(tabId, "Runtime.evaluate", { expression: `scrollTo(0, ${Number(result?.value) || 0})` }).catch(() => {});
  }
}

/** Chụp đúng phần đang thấy trên màn hình (giữ nguyên menu/modal đang mở). */
export async function captureVisible(tab) {
  const [{ result: vp }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id }, func: () => ({ w: innerWidth, h: innerHeight }),
  });
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 85 });
  const blob = await (await fetch(dataUrl)).blob();
  return { blob, width: vp.w, height: vp.h };
}

/** Bấm nút đồng ý cookie nếu có (dùng khi crawl tự động). */
export async function dismissCookies(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const re = /^(accept|accept all|accept cookies|allow all|allow|agree|i agree|ok|okay|got it|tout accepter|accepter|akzeptieren|alle akzeptieren|aceptar)$/i;
      const b = [...document.querySelectorAll("button, [role=button], a")].find((el) => re.test((el.innerText || "").trim()));
      b?.click();
    },
  }).catch(() => {});
  await sleep(400);
}
