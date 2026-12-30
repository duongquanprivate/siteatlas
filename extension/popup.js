import { ADMIN_URL } from "./config.js";

const $ = (id) => document.getElementById(id);
const call = async (type, payload = {}) => {
  const r = await chrome.runtime.sendMessage({ type, ...payload });
  if (!r?.ok) throw new Error(r?.error ?? "Không có phản hồi");
  return r.data;
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Tab mục tiêu: tab đang mở (hoặc ?tab=<id> khi kiểm thử)
const forced = Number(new URLSearchParams(location.search).get("tab"));
const tabId = forced || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;

$("adminLink").href = `${ADMIN_URL}/pool`;

function message(text, ok = true) {
  const el = $("msg");
  el.hidden = false;
  el.textContent = text;
  el.className = ok ? "msg" : "msg err";
}

async function busy(btn, fn) {
  const label = btn.innerHTML;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  btn.innerHTML = "Đang chụp…<span>giữ nguyên tab trong lúc chụp</span>";
  try { await fn(); } catch (e) { message(e.message, false); }
  finally {
    btn.innerHTML = label;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    await refreshSite();
    await renderCrawl();
  }
}

async function refreshSite() {
  const info = await call("info", { tabId }).catch((e) => ({ supported: false, error: e.message }));
  const box = $("site");
  if (!info.supported) {
    box.innerHTML = `<b>Không hỗ trợ trang này</b><p class="muted">${esc(info.error ?? "Mở một website http/https để chụp.")}</p>`;
    $("actions").hidden = $("crawlBox").hidden = true;
    return;
  }
  $("actions").hidden = $("crawlBox").hidden = false;
  box.innerHTML = info.site
    ? `<b>${esc(info.host)}</b><p class="muted">Đã có trong Siteatlas · ${info.site.pages} trang · <a href="${ADMIN_URL}/sites/${info.site.id}" target="_blank">xem</a></p>`
    : `<b>${esc(info.host)}</b><p class="muted">Website mới · sẽ được thêm khi chụp</p>`;
}

async function renderCrawl() {
  const { crawl } = await chrome.storage.session.get("crawl");
  const running = Boolean(crawl?.running);
  $("crawlBtn").hidden = running;
  $("crawlStatus").hidden = !running && !crawl;
  $("stopBtn").hidden = !running;
  $("pauseBtn").hidden = !running;
  $("resumeBtn").hidden = running || !(crawl?.jobId && crawl.stopped);
  $("pauseBtn").textContent = crawl?.paused ? "Tiếp tục" : "Tạm dừng";
  if (!crawl) return;
  $("crawlBar").style.width = `${Math.round(((crawl.done ?? 0) / (crawl.max || 1)) * 100)}%`;
  $("crawlText").textContent = running
    ? `${crawl.paused ? "Tạm dừng · " : ""}${crawl.done}/${crawl.max} trang · ${crawl.site} · đang mở ${crawl.current ? new URL(crawl.current).pathname : ""}`
    : crawl.error ? `Không crawl được: ${crawl.error}`
    : `${crawl.stopped ? "Đã dừng" : "Xong"}: ${crawl.done} trang của ${crawl.site}${crawl.errors ? ` · ${crawl.errors} lỗi` : ""}`;
}

async function renderLogs() {
  const { logs = [] } = await chrome.storage.session.get("logs");
  $("logs").innerHTML = logs.slice(0, 6).map((l) => `<li class="${l.ok ? "" : "err"}">${esc(l.text)}</li>`).join("");
}

async function render() {
  const s = await call("session").catch(() => null);
  $("login").hidden = Boolean(s);
  $("app").hidden = !s;
  $("logout").hidden = !s;
  $("who").textContent = s ? s.email : "Capture";
  if (s) await Promise.all([refreshSite(), renderCrawl(), renderLogs()]);
}

$("login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const btn = e.currentTarget.querySelector("button");
  btn.disabled = true;
  btn.textContent = "Đang đăng nhập…";
  try {
    await call("login", { email: f.get("email"), password: f.get("password") });
    await render();
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Đăng nhập";
  }
});
$("logout").addEventListener("click", async () => { await call("logout"); await render(); });

$("capPage").addEventListener("click", (e) => busy(e.currentTarget, async () => {
  const r = await call("capturePage", { tabId });
  message(r.final?.approved ? "Đã chụp, AI phân tích và tự duyệt." : r.final ? "Đã chụp. Còn section chưa đạt, cần duyệt tay." : r.pool === "unqualified" ? "Đã lưu vào unqualified pool." : `Đã cập nhật ảnh (trang đang ở mục ${r.pool}).`);
}));
$("capState").addEventListener("click", (e) => busy(e.currentTarget, async () => {
  await call("captureState", { tabId });
  message("Đã lưu trạng thái UI vào pool.");
}));
$("crawlBtn").addEventListener("click", async () => {
  try {
    await call("startCrawl", { tabId, maxPages: $("maxPages").value });
    message("Đang crawl trong tab mới. Có thể đóng popup, bot vẫn chạy.");
  } catch (e) { message(e.message, false); }
  await renderCrawl();
});
$("stopBtn").addEventListener("click", async () => {
  if (!confirm("Dừng hẳn lượt quét này? Bạn vẫn có thể bấm Quét tiếp sau đó.")) return;
  await call("stopCrawl");
});
$("resumeBtn").addEventListener("click", async () => {
  const { crawl } = await chrome.storage.session.get("crawl");
  try {
    await call("resumeScan", { jobId: crawl.jobId });
    message("Đang quét tiếp trong tab mới. Có thể đóng popup, bot vẫn chạy.");
  } catch (e) { message(e.message, false); }
  await renderCrawl();
});
$("pauseBtn").addEventListener("click", async () => {
  const { crawl } = await chrome.storage.session.get("crawl");
  await call(crawl?.paused ? "resumeCrawl" : "pauseCrawl");
  await renderCrawl();
});

// Cài đặt tốc độ chụp
async function loadSettings() {
  const s = await call("settings");
  const sel = $("delayScale");
  if (![...sel.options].some((o) => Number(o.value) === s.delayScale)) sel.add(new Option(`×${s.delayScale}`, String(s.delayScale)));
  sel.value = String(s.delayScale);
  const dw = $("desktopWidth");
  if (![...dw.options].some((o) => Number(o.value) === s.desktopWidth)) dw.add(new Option(`${s.desktopWidth} × ${Math.round((s.desktopWidth * 9) / 16)}`, String(s.desktopWidth)));
  dw.value = String(s.desktopWidth);
  $("crawlers").value = String(s.crawlers);
  $("pageDelay").value = Math.round(s.pageDelayMs / 1000);
  $("autoReview").checked = s.autoReview;
  $("maxRetries").value = s.maxRetries;
}
const saveSettings = () => call("saveSettings", {
  desktopWidth: Number($("desktopWidth").value), delayScale: Number($("delayScale").value), pageDelayMs: Number($("pageDelay").value) * 1000,
  autoReview: $("autoReview").checked, maxRetries: Number($("maxRetries").value), crawlers: Number($("crawlers").value),
}).catch((e) => message(e.message, false));
for (const id of ["desktopWidth", "delayScale", "pageDelay", "autoReview", "maxRetries", "crawlers"]) $(id).addEventListener("change", saveSettings);
chrome.storage.onChanged.addListener((_c, area) => { if (area === "session") { renderCrawl(); renderLogs(); } });
await render();
await loadSettings().catch(() => {});
