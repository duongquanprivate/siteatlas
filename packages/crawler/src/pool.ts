// Lưu trang đã chụp vào unqualified pool (bảng pages + Storage).
import type { SupabaseClient } from "@supabase/supabase-js";
import { SCREENSHOT_BUCKET } from "@siteatlas/core";
import type { CapturedPage } from "./capture.js";
import { DESKTOP } from "./capture.js";
import { dhash, toHex } from "./similar.js";

export function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export interface SiteInput {
  source: "siteinspire" | "awwwards" | "manual";
  externalId?: string;
  sourceUrl: string;
  url: string;
  title: string;
  publishedAt?: string;
  meta?: Record<string, unknown>;
}

export async function upsertSite(db: SupabaseClient, s: SiteInput, status = "crawling"): Promise<number> {
  const row = must(
    await db.from("sites").upsert(
      {
        source: s.source, external_id: s.externalId ?? null, source_url: s.sourceUrl, url: s.url,
        title: s.title, published_at: s.publishedAt ?? null, meta: s.meta ?? {},
        crawl_status: status, crawl_error: null, crawled_at: new Date().toISOString(),
      },
      { onConflict: "source_url" },
    ).select("id").single(),
  ) as { id: number };
  return row.id;
}

export async function setSiteStatus(db: SupabaseClient, siteId: number, status: string, error: string | null = null) {
  must(await db.from("sites").update({ crawl_status: status, crawl_error: error?.slice(0, 500) ?? null }).eq("id", siteId));
}

/**
 * Ghi một trang vào pool. Trang đã có (cùng URL) thì giữ nguyên pool hiện tại và chỉ cập nhật ảnh.
 * File: <pool>/<source>/<siteId>/<pageId>-desktop.jpg và -mobile.jpg
 */
export async function savePage(
  db: SupabaseClient, source: string, siteId: number, p: CapturedPage, foundBy: "crawler" | "simulator" = "crawler",
  phash?: string, // hash màn hình đầu (hex); không truyền thì tự tính
): Promise<number> {
  const existing = must(
    await db.from("pages").select("id, pool").eq("site_id", siteId).eq("url", p.url).maybeSingle(),
  ) as { id: number; pool: string } | null;

  const id = existing?.id ?? (must(
    await db.from("pages").insert({ site_id: siteId, url: p.url, title: p.title, depth: p.depth, found_by: foundBy })
      .select("id").single(),
  ) as { id: number }).id;
  const pool = existing?.pool ?? "unqualified";

  const base = `${pool}/${source}/${siteId}/${id}`;
  const up = (path: string, img: Buffer) =>
    db.storage.from(SCREENSHOT_BUCKET).upload(path, img, { contentType: "image/jpeg", upsert: true });

  must(await up(`${base}-desktop.jpg`, p.desktop.image));
  if (p.mobile) must(await up(`${base}-mobile.jpg`, p.mobile.image));

  must(await db.from("pages").update({
    title: p.title,
    screenshot_path: `${base}-desktop.jpg`,
    width: p.desktop.width,
    height: p.desktop.height,
    mobile_path: p.mobile ? `${base}-mobile.jpg` : null,
    mobile_height: p.mobile?.height ?? null,
    captured_at: new Date().toISOString(),
    phash: phash ?? toHex(await dhash(p.desktop.image, DESKTOP.height)),
  }).eq("id", id));
  return id;
}

/** Ghi tag cấp website (thay toàn bộ tag cũ thuộc các nhóm này). Cần service role. */
export async function setSiteTags(db: SupabaseClient, siteId: number, tags: { category: string; name: string }[]) {
  const cats = [...new Set(tags.map((t) => t.category))];
  if (tags.length) {
    must(await db.from("tags").upsert(tags, { onConflict: "category,name", ignoreDuplicates: true }));
  }
  const rows = tags.length
    ? (must(await db.from("tags").select("id, category, name").in("category", cats).in("name", tags.map((t) => t.name))) as
        { id: number; category: string; name: string }[])
        .filter((r) => tags.some((t) => t.category === r.category && t.name === r.name))
    : [];
  // Xoá tag cũ cùng nhóm rồi gắn lại
  const old = must(await db.from("site_tags").select("tag_id, tags!inner(category)").eq("site_id", siteId)) as unknown as
    { tag_id: number; tags: { category: string } }[];
  const stale = old.filter((o) => ["style", "site_type", "subject"].includes(o.tags.category) && !rows.some((r) => r.id === o.tag_id));
  if (stale.length) must(await db.from("site_tags").delete().eq("site_id", siteId).in("tag_id", stale.map((s) => s.tag_id)));
  if (rows.length) {
    must(await db.from("site_tags").upsert(rows.map((r) => ({ site_id: siteId, tag_id: r.id })), { onConflict: "site_id,tag_id", ignoreDuplicates: true }));
  }
  return rows.length;
}
