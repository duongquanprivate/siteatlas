import "server-only";
import { GEMINI_MODEL as MODEL, gemini, withRetry } from "./gemini";
/** Kết quả AI phân tích một website. */
export interface SiteAnalysis {
  summary: string;          // website này là gì, nội dung chính
  industry: string;         // ngành nghề chính
  industry_tags: string[];  // lĩnh vực chi tiết
  site_type: string;        // loại website (portfolio, SaaS, thương mại điện tử…)
  style: string;            // mô tả phong cách thiết kế
  style_tags: string[];     // nhãn style ngắn (Minimal, Editorial…)
  edited?: boolean;         // người dùng đã nhập/sửa tay
  pages_used?: number;
  model?: string;
  at?: string;
}
const SYSTEM = `Bạn là chuyên gia thiết kế web và phân tích thương hiệu. Bạn được xem ảnh chụp vài trang của MỘT website cùng dữ liệu đi kèm. Hãy phân tích và trả về JSON theo schema:
- summary: 2-3 câu tiếng Việt cho biết website này là gì, của ai/làm gì, phục vụ ai, nội dung chính ra sao. Dựa vào chữ thấy trong ảnh, không bịa thông tin không có.
- industry: ngành nghề chính, tiếng Việt, ngắn gọn (vd. "Kiến trúc & nội thất", "Phần mềm B2B (SaaS)", "Thời trang", "Giáo dục trực tuyến").
- industry_tags: 2-4 từ khoá lĩnh vực chi tiết hơn, tiếng Việt, mỗi từ khoá 1-3 từ.
- site_type: loại website, tiếng Việt, ngắn (vd. "Portfolio studio", "Landing page sản phẩm", "Thương mại điện tử", "Tạp chí / blog", "Agency", "Tài liệu").
- style: 2-3 câu tiếng Việt mô tả phong cách thiết kế: bố cục, typography, màu sắc, hình ảnh, cảm xúc tổng thể.
- style_tags: 3-6 nhãn style ngắn bằng tiếng Anh, mỗi nhãn 1-2 từ (vd. Minimal, Editorial, Big Type, Brutalist, Dark Mode, Playful, Corporate, Luxury, Retro, Grid, Illustrative).`;
const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    industry: { type: "string" },
    industry_tags: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 4 },
    site_type: { type: "string" },
    style: { type: "string" },
    style_tags: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 6 },
  },
  required: ["summary", "industry", "industry_tags", "site_type", "style", "style_tags"],
};
const list = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 40)).slice(0, max);
/** images: ảnh JPEG base64 của vài trang (trang chủ trước). context: văn bản gợi ý (tên, URL, tag, tiêu đề trang…). */
export async function analyzeSiteImages(images: string[], context: string): Promise<SiteAnalysis> {
  const res = await withRetry(() => gemini().models.generateContent({
    model: MODEL,
    contents: [{
      role: "user",
      parts: [
        ...images.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } })),
        { text: `${context}\n\nPhân tích website này.` },
      ],
    }],
    config: { systemInstruction: SYSTEM, responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0.2 },
  }));
  const d = JSON.parse(res.text ?? "null") as Partial<SiteAnalysis> | null;
  if (!d || typeof d.summary !== "string" || typeof d.industry !== "string") throw new Error("AI không trả về kết quả hợp lệ");
  return {
    summary: d.summary.trim().slice(0, 600),
    industry: d.industry.trim().slice(0, 80),
    industry_tags: list(d.industry_tags, 4),
    site_type: String(d.site_type ?? "").trim().slice(0, 60),
    style: String(d.style ?? "").trim().slice(0, 600),
    style_tags: list(d.style_tags, 6),
    pages_used: images.length,
    model: MODEL,
    at: new Date().toISOString(),
  };
}
