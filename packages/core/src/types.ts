export type SourceName = "awwwards" | "siteinspire";

/** Một website được thu thập từ một nguồn. */
export interface Site {
  id: number;
  source: SourceName;
  sourceUrl: string;   // trang chi tiết trên Awwwards/Siteinspire
  url: string;         // website thật
  title: string;
  crawledAt: string;   // ISO
}

export type ScreenshotKind = "full" | "viewport" | "section" | "mobile";

export interface Screenshot {
  id: number;
  siteId: number;
  kind: ScreenshotKind;
  path: string;        // đường dẫn trong Supabase Storage bucket "screenshots"
  width: number;
  height: number;
}

/** Nhóm tag để lọc: loại trang, ngành, phong cách, thành phần UI... */
export type TagCategory = "page_type" | "industry" | "style" | "component" | "color" | "layout" | "typography";

export interface Tag { id: number; category: TagCategory; name: string }

export interface TagResult {
  category: TagCategory;
  name: string;
  confidence: number;  // 0..1
}

export interface SearchQuery {
  text?: string;
  tags?: { category?: TagCategory; name: string }[];
  source?: SourceName;
  limit?: number;
}
