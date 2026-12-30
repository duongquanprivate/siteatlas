// Chụp ảnh qua Chrome DevTools Protocol (chrome.debugger): full-page, desktop 1440px và mobile 390px @2x.
export const DESKTOP = { width: 1440, height: 900, dsf: 1, mobile: false };
export const MOBILE = { width: 390, height: 844, dsf: 2, mobile: true };
export const MAX_HEIGHT = 12000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (tabId, method, params = {}) => chrome.debugger.sendCommand({ tabId }, method, params);

export async function attach(tabId) {
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (!/already attached/i.test(e.message)) throw new Error(`Không gắn được trình chụp vào tab: ${e.message}`);
  }
}
export async function detach(tabId) {
  try { await chrome.debugger.detach({ tabId }); } catch { /* đã gỡ */ }
}

// Cuộn hết trang để ảnh lazy-load hiện ra, rồi về đầu trang.
const SCROLL = `(async () => {
  const step = innerHeight * 0.8;
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, ${MAX_HEIGHT}); y += step) {
    scrollTo(0, y); await new Promise(r => setTimeout(r, 400));
  }
  scrollTo(0, 0); await new Promise(r => setTimeout(r, 500)); return true;
})()`;

function b64ToBlob(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

/** Chụp toàn trang ở kích thước thiết bị cho trước. Tab phải đã attach debugger. */
export async function captureFull(tabId, dev) {
  const { result } = await send(tabId, "Runtime.evaluate", { expression: "scrollY", returnByValue: true });
  await send(tabId, "Emulation.setDeviceMetricsOverride", {
    width: dev.width, height: dev.height, deviceScaleFactor: dev.dsf, mobile: dev.mobile,
  });
  if (dev.mobile) await send(tabId, "Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  try {
    await sleep(1500);
    await send(tabId, "Runtime.evaluate", { expression: SCROLL, awaitPromise: true });
    const m = await send(tabId, "Page.getLayoutMetrics");
    const size = m.cssContentSize ?? m.contentSize;
    const height = Math.max(dev.height, Math.min(Math.ceil(size.height), MAX_HEIGHT));
    const { data } = await send(tabId, "Page.captureScreenshot", {
      format: "jpeg", quality: 80, captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: dev.width, height, scale: 1 },
    });
    return { blob: b64ToBlob(data), width: dev.width, height };
  } finally {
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
