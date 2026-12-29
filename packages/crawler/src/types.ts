import type { SourceName } from "@siteatlas/core";

/** Một website lấy từ nguồn (Siteinspire, Awwwards...). */
export interface SiteRef {
  externalId: string;   // id trên nguồn
  sourceUrl: string;    // trang chi tiết trên nguồn
  url: string;          // website thật
  title: string;
  publishedAt?: string; // ISO
  meta?: Record<string, unknown>;
}

/** Mỗi nguồn cài đặt interface này. list() trả website từ mới nhất đến cũ nhất. */
export interface Source {
  name: SourceName;
  list(): AsyncIterable<SiteRef>;
}
