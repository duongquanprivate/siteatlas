// Ghi website/trang vào Supabase, cùng cấu trúc với crawler (<pool>/<source>/<siteId>/<pageId>-desktop.jpg).
import { rest, upload, removeFiles } from "./supabase.js";
import { step } from "./report.js";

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
  const nImgs = 1 + (mobile ? 1 : 0) + (desktop.sections?.length ?? 0) + (mobile?.sections?.length ?? 0);
  step(`Đang tải ${nImgs} ảnh lên Supabase (${new URL(url).pathname})`);
  await upload(`${base}-desktop.jpg`, desktop.blob);
  if (mobile) await upload(`${base}-mobile.jpg`, mobile.blob);
  const sections = await saveSections(site, row.id, { desktop, mobile });
  if (desktop.profile) await saveProfile(site, url, desktop.profile);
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
  step(`Đã lưu ${new URL(url).pathname} (${sections.desktop.length + sections.mobile.length} section)`, "ok");
  return { id: row.id, pool: row.pool, sections: sections.desktop.length + sections.mobile.length };
}

/** Tải ảnh từng section lên <sections>/<siteId>/<pageId>/{d|m}-NN.jpg (không phụ thuộc pool), xoá file section cũ không còn dùng. */
async function saveSections(site, pageId, { desktop, mobile }) {
  const prefix = `sections/${site.id}/${pageId}`;
  const result = { desktop: [], mobile: [] };
  for (const [key, letter, shot] of [["desktop", "d", desktop], ["mobile", "m", mobile]]) {
    for (const [i, s] of (shot?.sections ?? []).entries()) {
      const path = `${prefix}/${letter}-${String(i + 1).padStart(2, "0")}.jpg`;
      step(`Tải ảnh section ${i + 1}/${(shot?.sections ?? []).length} (${key})`);
      await upload(path, s.blob);
      result[key].push({ i: i + 1, path, y: s.y, height: s.height, tag: s.tag, id: s.id, cls: s.cls, heading: s.heading, part: s.part, animations: s.animations ?? [] });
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

const union = (a = [], b = []) => [...new Set([...a, ...b])];
/** Gộp hồ sơ kỹ thuật của một trang vào hồ sơ của website: font và công nghệ cộng dồn; grid/cỡ chữ lấy từ trang chủ (hoặc trang đầu tiên). */
export function mergeProfile(old, p, url) {
  const isRoot = new URL(url).pathname === "/";
  const fonts = new Map((old?.fonts ?? []).map((f) => [f.family.toLowerCase(), f]));
  for (const f of p.fonts ?? []) {
    const e = fonts.get(f.family.toLowerCase());
    fonts.set(f.family.toLowerCase(), e ? { ...e, ...f, share: Math.max(e.share, f.share), weights: union(e.weights, f.weights).sort((a, b) => a - b), roles: union(e.roles, f.roles) } : f);
  }
  const tech = new Map((old?.tech ?? []).map((t) => [t.name, t]));
  for (const t of p.tech ?? []) tech.set(t.name, t);
  const useNew = isRoot || !old?.grid || !old.grid_from_root;
  return {
    fonts: [...fonts.values()].sort((a, b) => b.share - a.share).slice(0, 8),
    tech: [...tech.values()],
    ...(useNew ? { type: p.type, grid: p.grid, grid_from_root: isRoot, grid_url: url } : { type: old.type, grid: old.grid, grid_from_root: old.grid_from_root, grid_url: old.grid_url }),
    generator: p.generator ?? old?.generator ?? null,
    pages_analyzed: (old?.pages_analyzed ?? 0) + 1,
    updated_at: new Date().toISOString(),
  };
}
async function saveProfile(site, url, profile) {
  try {
    const [row] = await rest(`sites?select=profile&id=eq.${site.id}`);
    await rest(`sites?id=eq.${site.id}`, { method: "PATCH", body: { profile: mergeProfile(row?.profile, profile, url) } });
  } catch { /* chưa chạy migration 0011: bỏ qua, không ảnh hưởng ảnh chụp */ }
}
