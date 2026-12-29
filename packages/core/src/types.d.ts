export type SourceName = "awwwards" | "siteinspire";
/** Một website được thu thập từ một nguồn. */
export interface Site {
    id: number;
    source: SourceName;
    sourceUrl: string;
    url: string;
    title: string;
    crawledAt: string;
}
export type ScreenshotKind = "full" | "viewport" | "section" | "mobile";
export interface Screenshot {
    id: number;
    siteId: number;
    kind: ScreenshotKind;
    path: string;
    width: number;
    height: number;
}
/** Nhóm tag để lọc: loại trang, ngành, phong cách, thành phần UI... */
export type TagCategory = "page_type" | "industry" | "style" | "component" | "color" | "layout" | "typography";
export interface Tag {
    id: number;
    category: TagCategory;
    name: string;
}
export interface TagResult {
    category: TagCategory;
    name: string;
    confidence: number;
}
export interface SearchQuery {
    text?: string;
    tags?: {
        category?: TagCategory;
        name: string;
    }[];
    source?: SourceName;
    limit?: number;
}
