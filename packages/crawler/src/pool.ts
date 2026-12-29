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
