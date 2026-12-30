// Mỗi Chrome cài extension là một "bot": tự báo đang mở (bảng bots), nhận lệnh từ trang admin (bảng bot_commands) và chạy.
// Nhờ vậy admin thấy máy nào đang trực tuyến và chọn máy chạy, điều khiển từ xa bằng một máy khác.
import { rest, getSession } from "./supabase.js";
import { connectRealtime } from "./realtime.js";
const BEAT_MS = 25000;
const STALE_CMD_MS = 10 * 60 * 1000;   // lệnh để quá lâu thì bỏ: tránh bot vừa bật lại bỗng chạy lệnh cũ
let started = false, botId = null, link = null, state = () => ({ busy: false }), exec = async () => "", live = "offline";
export async function getBotId() {
  if (botId) return botId;
  const got = (await chrome.storage.local.get("botId")).botId;
  botId = got ?? crypto.randomUUID();
  if (!got) await chrome.storage.local.set({ botId });
  return botId;
}
function describe() {
  const ua = navigator.userAgent, uad = navigator.userAgentData;
  const os = uad?.platform || (/Mac/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Máy tính");
  const brand = uad?.brands?.find((b) => /Edge|Chrome|Chromium|Brave|Opera|Vivaldi/i.test(b.brand) && !/Not.?A.?Brand/i.test(b.brand));
  const major = brand?.version ?? ua.match(/Chrom(?:e|ium)\/(\d+)/)?.[1] ?? "";
  const name = brand?.brand === "Chromium" && /Edg\//.test(ua) ? "Edge" : (brand?.brand ?? "Chrome").replace(/^Google /, "");
  return { platform: os, browser: `${name} ${major}`.trim(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null };
}
async function register(id, email) {
  const d = describe();
  // Tên mặc định (đổi được trên trang admin). ignore-duplicates: bot đã có thì không ghi đè tên người dùng đã đặt.
  await rest("bots?on_conflict=id", {
    method: "POST", prefer: "resolution=ignore-duplicates,return=minimal",
    body: { id, name: `${d.platform} · ${d.browser} #${id.slice(0, 4)}`, ...d, version: chrome.runtime.getManifest().version, email, status: "idle", last_seen: new Date().toISOString() },
  });
}
/** Báo "tôi đang mở" và trạng thái hiện tại (rảnh/bận, đang làm gì). Gọi định kỳ và mỗi khi trạng thái đổi. */
export async function beat() {
  if (!started) return;
  try {
    const s = state();
    const id = await getBotId();
    const email = (await getSession())?.email ?? null;
    const body = { last_seen: new Date().toISOString(), status: s.busy ? "busy" : "idle", task: s.busy ? (s.task ?? "Đang quét") : null, job_id: s.jobId ?? null, version: chrome.runtime.getManifest().version, email, ...describe() };
    const rows = await rest(`bots?id=eq.${id}`, { method: "PATCH", prefer: "return=representation", body });
    if (!rows?.length) await register(id, email);   // admin đã "quên" bot này: đăng ký lại
  } catch { /* mất mạng hoặc chưa đăng nhập: lần sau thử lại */ }
}
async function patchCmd(id, patch, onlyPending = false) {
  return rest(`bot_commands?id=eq.${id}${onlyPending ? "&status=eq.pending" : ""}`, { method: "PATCH", prefer: "return=representation", body: patch });
}
async function handle(cmd) {
  try {
    if (Date.now() - new Date(cmd.created_at).getTime() > STALE_CMD_MS) {
      await patchCmd(cmd.id, { status: "failed", result: "Lệnh quá hạn (trình duyệt này đã tắt lúc gửi)", finished_at: new Date().toISOString() }, true);
      return;
    }
    // Nhận lệnh có điều kiện: nếu nhiều nơi cùng thấy lệnh, chỉ một nơi giành được
    const won = await patchCmd(cmd.id, { status: "claimed", claimed_at: new Date().toISOString() }, true);
    if (!won?.length) return;
    try {
      const result = await exec(cmd);
      await patchCmd(cmd.id, { status: "done", result: String(result ?? "").slice(0, 300), finished_at: new Date().toISOString() });
    } catch (e) {
      await patchCmd(cmd.id, { status: "failed", result: String(e.message ?? e).slice(0, 300), finished_at: new Date().toISOString() });
    }
    beat();
  } catch { /* mất mạng giữa chừng: poll lần sau sẽ nhặt lại lệnh còn pending */ }
}
/** Lấy các lệnh còn pending (phòng khi realtime bị ngắt hoặc service worker vừa dậy). */
export async function poll() {
  if (!started) return;
  try {
    const id = await getBotId();
    const rows = (await rest(`bot_commands?select=*&bot_id=eq.${id}&status=eq.pending&order=id`)) ?? [];
    for (const c of rows) await handle(c);
  } catch { /* thử lại ở nhịp sau */ }
}
export const botState = () => ({ id: botId, live, started });
/** Bắt đầu báo mặt và nhận lệnh. Gọi lúc service worker dậy, khi đăng nhập và mỗi nhịp hẹn giờ; gọi nhiều lần không sao. */
export async function startBot({ getState, execute }) {
  state = getState; exec = execute;
  const session = await getSession();
  if (!session) return false;                  // chưa đăng nhập admin thì chưa báo mặt
  const id = await getBotId();
  if (!started) {
    started = true;
    await register(id, session.email).catch(() => {});
    link = connectRealtime({ topic: `bot-${id}`, table: "bot_commands", filter: `bot_id=eq.${id}`, onInsert: handle, onState: (s) => { live = s; if (s === "live") poll(); } });
    setInterval(beat, BEAT_MS);
  }
  await beat();
  await poll();
  return true;
}
export function stopBot() { started = false; link?.close(); link = null; }
