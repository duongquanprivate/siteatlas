import type { Source } from "../types.js";

// TODO: parse danh sách Sites of the Day / Honorable Mentions. Kiểm tra robots.txt và ToS trước.
export const awwwards: Source = {
  name: "awwwards",
  async *list(_opts) { /* TODO */ },
};
