// Ghi website/trang vào Supabase, cùng cấu trúc với crawler (<pool>/<source>/<siteId>/<pageId>-desktop.jpg).
import { rest, upload, removeFiles } from "./supabase.js";

export const bareHost = (h) => h.toLowerCase().replace(/^www\./, "");

/** Bỏ hash, query và dấu / cuối để so trùng (giống crawler). */
export function normalizeUrl(raw, base) {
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

const hostFilter = (url) => {
  const h = bareHost(new URL(url).hostname);
  const pats = [`*://${h}`, `*://${h}/*`, `*://www.${h}`, `*://www.${h}/*`].map((p) => `url.ilike.${p}`).join(",");
  return `or=(${encodeURIComponent(pats)})`;
};

/** Website đã có trong Siteatlas (theo tên miền), kèm số trang. */
export async function findSite(url) {
  const rows = await rest(`sites?select=id,source,title,url,pages(count)&${hostFilter(url)}&order=id&limit=1`);
  if (!rows?.length) return null;
  const s = rows[0];
  return { id: s.id, source: s.source, title: s.title, url: s.url, pages: s.pages?.[0]?.count ?? 0 };
}

export async function findOrCreateSite(url, title) {
  const found = await findSite(url);
  if (found) return found;
  const u = new URL(url);
  const origin = `${u.protocol}//${u.host}/`;
  const [s] = await rest("sites?on_conflict=source_url", {
    method: "POST",
    prefer: "return=representation,resolution=merge-duplicates",
    body: { source: "manual", source_url: origin, url: origin, title: title?.trim() || u.hostname, crawl_status: "done", crawled_at: new Date().toISOString() },
  });
  return { id: s.id, source: s.source, title: s.title, url: s.url, pages: 0 };
}

/** URL tiếp theo cho một trạng thái UI: <url>#state-N, N đánh số chung cả website (giống simulator). */
export async function nextStateUrl(site, url) {
  const rows = await rest(`pages?select=url&site_id=eq.${site.id}&url=like.${encodeURIComponent("*#state-*")}`);
  const max = Math.max(0, ...rows.map((r) => Number(r.url.match(/#state-(\d+)$/)?.[1] ?? 0)));
  return `${url}#state-${max + 1}`;
}

/** Lưu một trang (desktop + mobile tuỳ chọn). Trang đã có thì giữ pool hiện tại, chỉ thay ảnh. */
export async function savePage(site, { url, title, desktop, mobile, pageId }) {
  // pageId: chụp lại đúng bản ghi này (kể cả khi trang đã chuyển hướng sang URL khác).
  const existing = await rest(pageId
    ? `pages?select=id,pool&id=eq.${Number(pageId)}&site_id=eq.${site.id}`
    : `pages?select=id,pool&site_id=eq.${site.id}&url=eq.${encodeURIComponent(url)}`);
  if (pageId && !existing.length) throw new Error("Trang cần chụp lại không còn trong Siteatlas.");
  let row = existing[0];
  if (!row) {
    [row] = await rest("pages", {
      method: "POST", prefer: "return=representation",
      body: { site_id: site.id, url, title, depth: 0, found_by: "extension" },
    });
  }
  const base = `${row.pool}/${site.source}/${site.id}/${row.id}`;
  await upload(`${base}-desktop.jpg`, desktop.blob);
  if (mobile) await upload(`${base}-mobile.jpg`, mobile.blob);
  const sections = await saveSections(site, row.id, { desktop, mobile });
  const body = {
    ...(title ? { title } : {}),
    screenshot_path: `${base}-desktop.jpg`, width: desktop.width, height: desktop.height,
    mobile_path: mobile ? `${base}-mobile.jpg` : null, mobile_height: mobile?.height ?? null,
    captured_at: new Date().toISOString(),
    phash: null, // ảnh mới: simulator sẽ tự tính lại khi cần lọc trùng
  };
  try {
    await rest(`pages?id=eq.${row.id}`, { method: "PATCH", body: { ...body, sections } });
  } catch (e) {
    // Cột sections chưa được tạo (chưa chạy migration 0010): vẫn lưu ảnh toàn trang như cũ.
    if (!/sections/i.test(e.message)) throw e;
    await rest(`pages?id=eq.${row.id}`, { method: "PATCH", body });
  }
  return { id: row.id, pool: row.pool, sections: sections.desktop.length + sections.mobile.length };
}

/** Tải ảnh từng section lên <sections>/<siteId>/<pageId>/{d|m}-NN.jpg (không phụ thuộc pool), xoá file section cũ không còn dùng. */
async function saveSections(site, pageId, { desktop, mobile }) {
  const prefix = `sections/${site.id}/${pageId}`;
  const result = { desktop: [], mobile: [] };
  for (const [key, letter, shot] of [["desktop", "d", desktop], ["mobile", "m", mobile]]) {
    for (const [i, s] of (shot?.sections ?? []).entries()) {
      const path = `${prefix}/${letter}-${String(i + 1).padStart(2, "0")}.jpg`;
      await upload(path, s.blob);
      result[key].push({ i: i + 1, path, y: s.y, height: s.height, tag: s.tag, id: s.id, cls: s.cls, heading: s.heading, part: s.part });
    }
  }
  try {
    const [old] = await rest(`pages?select=sections&id=eq.${pageId}`);
    const keep = new Set([...result.desktop, ...result.mobile].map((s) => s.path));
    const prev = [...(old?.sections?.desktop ?? []), ...(old?.sections?.mobile ?? [])].map((s) => s.path);
    await removeFiles(prev.filter((p) => !keep.has(p)));
  } catch { /* chưa có cột sections hoặc chưa có dữ liệu cũ */ }
  return result;
}
