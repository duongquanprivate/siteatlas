import "server-only";
import { GoogleGenAI } from "@google/genai";

/** Kết quả AI phân loại một ảnh section. */
import { SECTION_KINDS, isSectionKind, type SectionKind } from "./section-analysis-kinds";
export { SECTION_KINDS, isSectionKind };
export type { SectionKind };
export interface SectionAnalysis {
  kind?: SectionKind;     // loại section (hero, pricing, footer…), không phụ thuộc ngôn ngữ nên lọc được ổn định
  content: string;        // mô tả nội dung section
  has_image: boolean;     // có hình ảnh (ảnh, minh hoạ, video thumbnail; không tính icon nhỏ)
  has_text: boolean;      // có chữ
  has_heading: boolean;   // có heading
  columns: number;        // số cột layout (1..6)
  asymmetric: boolean;    // layout bất đối xứng
  model?: string;
  edited?: boolean;       // người duyệt đã sửa tay
  at?: string;
}

const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
const SYSTEM = `Bạn là UI designer phân loại ảnh MỘT section của một trang web. Trả về JSON theo schema.
- kind: loại section, chọn đúng MỘT giá trị trong enum (hero = khối đầu trang giới thiệu chính; logos = hàng logo khách hàng/đối tác; features/benefits = tính năng/lợi ích; how-it-works = các bước; gallery/work = lưới ảnh/dự án; text = khối chữ dài; other nếu không khớp).
- content: 1 câu tiếng Việt ngắn nói section này là gì (vd. "Hero giới thiệu sản phẩm kèm CTA", "Lưới 3 thẻ tính năng", "Footer").
- has_image: true nếu có ảnh chụp, minh hoạ, mockup hoặc video. Icon nhỏ và logo thì không tính.
- has_text: true nếu có bất kỳ chữ nào đọc được.
- has_heading: true nếu có tiêu đề nổi bật (chữ lớn/đậm đóng vai trò tiêu đề).
- columns: số cột nội dung chính theo chiều ngang (1 nếu xếp một cột hoặc căn giữa; hàng thẻ 3 cái là 3).
- asymmetric: true khi các cột/khối có độ rộng hoặc trọng lượng thị giác không đều (vd. 2/3 + 1/3, ảnh lớn lệch một bên, bố cục so le). Layout 1 cột căn giữa hoặc các cột bằng nhau là false.`;
const SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: [...SECTION_KINDS] },
    content: { type: "string" },
    has_image: { type: "boolean" },
    has_text: { type: "boolean" },
    has_heading: { type: "boolean" },
    columns: { type: "integer", minimum: 1, maximum: 6 },
    asymmetric: { type: "boolean" },
  },
  required: ["kind", "content", "has_image", "has_text", "has_heading", "columns", "asymmetric"],
};

let ai: GoogleGenAI | undefined;
const client = () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Thiếu biến môi trường GEMINI_API_KEY");
  return (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));
};

/** Thử lại khi Gemini quá tải (503) hoặc chạm giới hạn (429). */
async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries || !/"code":\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** (i - 1)));
    }
  }
}

export async function analyzeSectionImage(image: Buffer, mimeType: string, hint: { tag?: string; heading?: string }): Promise<SectionAnalysis> {
  const res = await withRetry(() => client().models.generateContent({
    model: MODEL,
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType, data: image.toString("base64") } },
        { text: `Gợi ý từ HTML: tag=${hint.tag ?? "?"}, heading="${hint.heading ?? ""}". Phân loại ảnh section này.` },
      ],
    }],
    config: { systemInstruction: SYSTEM, responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0.1 },
  }));
  const d = JSON.parse(res.text ?? "null") as Partial<SectionAnalysis> | null;
  if (!d || typeof d.content !== "string") throw new Error("AI không trả về kết quả hợp lệ");
  return {
    kind: isSectionKind(d.kind) ? d.kind : "other",
    content: d.content.slice(0, 300),
    has_image: !!d.has_image,
    has_text: !!d.has_text,
    has_heading: !!d.has_heading,
    columns: Math.min(6, Math.max(1, Math.round(Number(d.columns) || 1))),
    asymmetric: !!d.asymmetric,
    model: MODEL,
    at: new Date().toISOString(),
  };
}
