import type { SourceName } from "@siteatlas/core";
export interface SiteRef {
    sourceUrl: string;
    url: string;
    title: string;
}
/** Mỗi nguồn (Awwwards, Siteinspire) cài đặt interface này. */
export interface Source {
    name: SourceName;
    /** Liệt kê các site, phân trang đến khi đủ `limit`. */
    list(opts: {
        limit: number;
    }): AsyncIterable<SiteRef>;
}
