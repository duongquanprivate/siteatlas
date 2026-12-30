import "server-only";
import { GEMINI_MODEL as MODEL, gemini, withRetry } from "./gemini";

/** Hồ sơ giọng văn của một website, AI tổng hợp từ chữ thật trên nhiều trang. */
export interface BrandVoice {
  language: string;                 // ngôn ngữ của copy: "en", "vi"...
  summary: string;                  // 2-3 câu: thương hiệu này nói chuyện thế nào
  tone: string[];                   // sắc thái giọng nói (confident, dry, warm...)
  mood: string[];                   // cảm xúc để lại cho người đọc
  personality: string;              // nếu thương hiệu là một người, đó là ai
  point_of_view: string;            // xưng hô: we / you / we+you / I / third person / impersonal
  formality: number;                // 1 (suồng sã) .. 5 (trang trọng)
  sentence_style: string;           // độ dài câu, nhịp, cấu trúc
  avg_sentence_words: number;
  vocabulary: { favored: string[]; avoided: string[]; jargon_level: string };
  devices: string[];                // thủ pháp: câu hỏi tu từ, câu cụt, chơi chữ, liệt kê ba...
  mechanics: string;                // viết hoa, dấu câu, emoji, số, gạch nối
  headline_patterns: { pattern: string; example: string }[];
  cta_patterns: { pattern: string; example: string }[];
  do: string[];
  dont: string[];
  sample_phrases: string[];         // câu trích NGUYÊN VĂN từ website (đã kiểm chứng)
  edited?: boolean;
  pages_used?: number;
  model?: string;
  at?: string;
}

const SYSTEM = `Bạn là copy chief kiêm chuyên gia ngôn ngữ thương hiệu. Bạn được đọc chữ thật thu thập từ nhiều trang của MỘT website (tiêu đề, heading, nút CTA, đoạn văn, menu, microcopy). Nhiệm vụ: đúc kết GIỌNG VĂN của thương hiệu để một copywriter khác viết được nội dung mới nghe y như thương hiệu này.
Quy tắc:
- Chỉ dựa vào chữ được cung cấp. Không bịa. Mô tả cụ thể, có thể áp dụng được (vd. "câu 6-10 từ, hay mở đầu bằng động từ mệnh lệnh"), tránh chung chung ("thân thiện, chuyên nghiệp").
- Các trường mô tả (summary, personality, sentence_style, mechanics, do, dont, devices, jargon_level) viết bằng tiếng Việt. tone và mood là từ khoá tiếng Anh 1-2 từ. vocabulary.favored/avoided viết đúng ngôn ngữ của website.
- sample_phrases, headline_patterns[].example, cta_patterns[].example phải CHÉP NGUYÊN VĂN từ chữ được cung cấp, từng ký tự, không sửa, không dịch.
- headline_patterns / cta_patterns: pattern là khuôn tổng quát hoá (vd. "[Động từ] + [lợi ích cụ thể], không [điều khó chịu]"), example là câu thật khớp khuôn đó.
- do/dont: quy tắc ngắn, hành động được ngay khi viết (4-8 mỗi bên).
- language: mã ISO 639-1 của ngôn ngữ chữ trên website (vd. "en", "vi"), không phải tên ngôn ngữ.
- avg_sentence_words: ước lượng số từ trung bình mỗi câu trong đoạn văn. formality: 1 rất suồng sã đến 5 rất trang trọng.`;
const STR = { type: "string" };
const STRS = (min: number, max: number) => ({ type: "array", items: STR, minItems: min, maxItems: max });
const PATTERNS = { type: "array", maxItems: 6, items: { type: "object", properties: { pattern: STR, example: STR }, required: ["pattern", "example"] } };
const SCHEMA = {
  type: "object",
  properties: {
    language: STR, summary: STR, tone: STRS(3, 6), mood: STRS(2, 4), personality: STR, point_of_view: STR,
    formality: { type: "integer", minimum: 1, maximum: 5 }, sentence_style: STR, avg_sentence_words: { type: "integer", minimum: 1, maximum: 60 },
    vocabulary: { type: "object", properties: { favored: STRS(0, 15), avoided: STRS(0, 10), jargon_level: STR }, required: ["favored", "avoided", "jargon_level"] },
    devices: STRS(1, 8), mechanics: STR, headline_patterns: PATTERNS, cta_patterns: PATTERNS,
    do: STRS(3, 8), dont: STRS(3, 8), sample_phrases: STRS(4, 14),
  },
  required: ["language", "summary", "tone", "mood", "personality", "point_of_view", "formality", "sentence_style", "avg_sentence_words",
    "vocabulary", "devices", "mechanics", "headline_patterns", "cta_patterns", "do", "dont", "sample_phrases"],
};

const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const strs = (v: unknown, max: number, len = 200) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, len)).slice(0, max);
const text = (v: unknown, len: number) => String(v ?? "").trim().slice(0, len);

/** corpus: toàn bộ chữ thật đưa cho AI. Câu trích AI trả về không có trong corpus sẽ bị loại. */
export async function analyzeBrandVoice(corpus: string, context: string, pagesUsed: number): Promise<BrandVoice> {
  const res = await withRetry(() => gemini().models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: `${context}\n\n===== CHỮ THẬT TRÊN WEBSITE =====\n${corpus}\n\nĐúc kết giọng văn.` }] }],
    config: { systemInstruction: SYSTEM, responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0.2 },
  }));
  const d = JSON.parse(res.text ?? "null") as Partial<BrandVoice> | null;
  if (!d || typeof d.summary !== "string" || !Array.isArray(d.tone)) throw new Error("AI không trả về kết quả hợp lệ");
  const haystack = norm(corpus);
  const real = (s: string) => norm(s).length >= 3 && haystack.includes(norm(s));
  const patterns = (v: unknown) => (Array.isArray(v) ? v : [])
    .filter((p): p is { pattern: string; example: string } => typeof p?.pattern === "string" && typeof p?.example === "string" && real(p.example))
    .map((p) => ({ pattern: p.pattern.trim().slice(0, 160), example: p.example.trim().slice(0, 200) })).slice(0, 6);
  return {
    language: text(d.language, 20),
    summary: text(d.summary, 700),
    tone: strs(d.tone, 6, 40),
    mood: strs(d.mood, 4, 40),
    personality: text(d.personality, 400),
    point_of_view: text(d.point_of_view, 100),
    formality: Math.min(5, Math.max(1, Math.round(Number(d.formality) || 3))),
    sentence_style: text(d.sentence_style, 500),
    avg_sentence_words: Math.min(60, Math.max(1, Math.round(Number(d.avg_sentence_words) || 12))),
    vocabulary: {
      favored: strs(d.vocabulary?.favored, 15, 40),
      avoided: strs(d.vocabulary?.avoided, 10, 40),
      jargon_level: text(d.vocabulary?.jargon_level, 200),
    },
    devices: strs(d.devices, 8, 200),
    mechanics: text(d.mechanics, 500),
    headline_patterns: patterns(d.headline_patterns),
    cta_patterns: patterns(d.cta_patterns),
    do: strs(d.do, 8, 200),
    dont: strs(d.dont, 8, 200),
    sample_phrases: strs(d.sample_phrases, 14, 300).filter(real),
    pages_used: pagesUsed,
    model: MODEL,
    at: new Date().toISOString(),
  };
}
