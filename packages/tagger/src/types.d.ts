import type { TagResult } from "@siteatlas/core";
/** Provider AI (Claude vision, ...) nhận ảnh và trả về tag có cấu trúc. */
export interface TagProvider {
    tag(image: {
        path: string;
    }, ctx: {
        title: string;
        url: string;
    }): Promise<TagResult[]>;
}
