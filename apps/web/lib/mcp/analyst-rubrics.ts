import "server-only";
import { SECTION_KINDS } from "../section-analysis-kinds";
// Đề bài, schema đầu ra và bộ kiểm tra kết quả cho MCP "analyst" (AI bên ngoài làm việc, Siteatlas nạp kết quả).
// Dạng kết quả giữ y hệt những gì nút phân tích trong admin ghi (sites.ai_analysis, sites.voice, pages.sections[].analysis),
// nên giao diện, bộ lọc và MCP tra cứu dùng chung được dữ liệu.
export class RubricError extends Error {}
export type TaskKind = "site_analysis" | "brand_voice" | "section_analysis";
export const TASK_KINDS: TaskKind[] = ["site_analysis", "brand_voice", "section_analysis"];
export const isTaskKind = (v: unknown): v is TaskKind => TASK_KINDS.includes(v as TaskKind);
const STR = { type: "string" };
const STRS = (min: number, max: number) => ({ type: "array", items: STR, minItems: min, maxItems: max });
// ---------- 1. Phân tích website ----------
export const SITE_ANALYSIS = {
  role: "You are a web design expert and brand analyst. You are given screenshots of a few pages of ONE website plus supporting data. Analyse the website.",
  rules: [
    "Base every statement on what is visible in the screenshots or written in the supplied data. If you can browse, you may open the live URL to confirm facts. Never invent information.",
    "summary: 2-3 sentences in VIETNAMESE: what this website is, whose it is / what they do, who it serves, what the main content is.",
    "industry: main industry in VIETNAMESE, short (e.g. \"Kiến trúc & nội thất\", \"Phần mềm B2B (SaaS)\", \"Thời trang\", \"Giáo dục trực tuyến\").",
    "industry_tags: 1-4 more specific subject keywords in VIETNAMESE, 1-3 words each.",
    "site_type: type of website in VIETNAMESE, short (e.g. \"Portfolio studio\", \"Landing page sản phẩm\", \"Thương mại điện tử\", \"Tạp chí / blog\", \"Agency\", \"Tài liệu\").",
    "style: 2-3 sentences in VIETNAMESE describing the design: layout, typography, colour, imagery, overall feeling.",
    "style_tags: 2-6 short style labels in ENGLISH, 1-2 words each (e.g. Minimal, Editorial, Big Type, Brutalist, Dark Mode, Playful, Corporate, Luxury, Retro, Grid, Illustrative).",
  ],
  schema: {
    type: "object",
    properties: {
      summary: STR, industry: STR, industry_tags: STRS(1, 4), site_type: STR, style: STR, style_tags: STRS(2, 6),
    },
    required: ["summary", "industry", "industry_tags", "site_type", "style", "style_tags"],
    additionalProperties: false,
  },
};
// ---------- 2. Giọng văn thương hiệu ----------
const PATTERNS = { type: "array", maxItems: 6, items: { type: "object", properties: { pattern: STR, example: STR }, required: ["pattern", "example"] } };
export const BRAND_VOICE = {
  role: "You are a copy chief and brand-language expert. You are given the real text collected from several pages of ONE website (titles, headings, CTA buttons, paragraphs, menus, microcopy). Distil the brand's VOICE so another copywriter can write new content that sounds exactly like this brand.",
  rules: [
    "Use only the supplied text. Do not invent. Be concrete and actionable (e.g. \"sentences of 6-10 words, often opening with an imperative verb\"), not generic (\"friendly, professional\").",
    "Descriptive fields (summary, personality, sentence_style, mechanics, do, dont, devices, vocabulary.jargon_level) are written in VIETNAMESE. tone and mood are ENGLISH keywords of 1-2 words. vocabulary.favored / avoided are written in the website's own language.",
    "sample_phrases, headline_patterns[].example and cta_patterns[].example MUST be copied VERBATIM from the supplied text, character for character: no edits, no translation. The server checks each one against the real copy and drops those that do not match.",
    "headline_patterns / cta_patterns: `pattern` is a generalised template (e.g. \"[Verb] + [concrete benefit], not [annoyance]\"); `example` is a real line that fits it.",
    "do / dont: short rules a writer can apply immediately (4-8 each).",
    "language: ISO 639-1 code of the website's text (e.g. \"en\", \"vi\"), not the language name.",
    "formality: integer 1 (very casual) to 5 (very formal). avg_sentence_words: estimated mean words per sentence in the paragraphs.",
  ],
  schema: {
    type: "object",
    properties: {
      language: STR, summary: STR, tone: STRS(3, 6), mood: STRS(2, 4), personality: STR, point_of_view: STR,
      formality: { type: "integer", minimum: 1, maximum: 5 }, sentence_style: STR,
      avg_sentence_words: { type: "integer", minimum: 1, maximum: 60 },
      vocabulary: { type: "object", properties: { favored: STRS(0, 15), avoided: STRS(0, 10), jargon_level: STR }, required: ["favored", "avoided", "jargon_level"] },
      devices: STRS(1, 8), mechanics: STR, headline_patterns: PATTERNS, cta_patterns: PATTERNS,
      do: STRS(3, 8), dont: STRS(3, 8), sample_phrases: STRS(4, 14),
    },
    required: ["language", "summary", "tone", "mood", "personality", "point_of_view", "formality", "sentence_style", "avg_sentence_words",
      "vocabulary", "devices", "mechanics", "headline_patterns", "cta_patterns", "do", "dont", "sample_phrases"],
    additionalProperties: false,
  },
};
// ---------- 3. Phân loại section ----------
export const SECTION_ANALYSIS = {
  role: "You are a UI designer classifying images of individual SECTIONS of web pages. Each image below is labelled with the device and index of the section.",
  rules: [
    `kind: exactly ONE of ${SECTION_KINDS.join(", ")}. hero = the main introductory block at the top of a page; logos = row of customer/partner logos; features/benefits = features or benefits; how-it-works = steps; gallery/work = grid of images or projects; text = long text block; other if nothing fits.`,
    "content: ONE short sentence in VIETNAMESE saying what the section is (e.g. \"Hero giới thiệu sản phẩm kèm CTA\", \"Lưới 3 thẻ tính năng\", \"Footer\").",
    "has_image: true for photos, illustrations, mockups or video. Small icons and logos do not count.",
    "has_text: true if any readable text is present.",
    "has_heading: true if there is a prominent heading (large or bold text acting as a title).",
    "columns: integer 1-6, the number of main content columns across the width (1 for a single or centred column; a row of 3 cards is 3).",
    "asymmetric: true when columns/blocks have uneven width or visual weight (2/3 + 1/3, a large image pushed to one side, staggered layout). A centred single column or equal columns is false.",
    "Return one entry per image you were shown, using the same `device` and `index` as its label.",
  ],
  schema: {
    type: "object",
    properties: {
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            device: { type: "string", enum: ["desktop", "mobile"] },
            index: { type: "integer", minimum: 0 },
            kind: { type: "string", enum: [...SECTION_KINDS] },
            content: STR,
            has_image: { type: "boolean" }, has_text: { type: "boolean" }, has_heading: { type: "boolean" },
            columns: { type: "integer", minimum: 1, maximum: 6 },
            asymmetric: { type: "boolean" },
          },
          required: ["device", "index", "kind", "content", "has_image", "has_text", "has_heading", "columns", "asymmetric"],
        },
      },
    },
    required: ["sections"],
    additionalProperties: false,
  },
};
export const RUBRICS = { site_analysis: SITE_ANALYSIS, brand_voice: BRAND_VOICE, section_analysis: SECTION_ANALYSIS } as const;
// ---------- Kiểm tra và chuẩn hoá kết quả (giống giới hạn của nút phân tích trong admin) ----------
const obj = (v: unknown): Record<string, any> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new RubricError("`result` must be a JSON object that follows the output schema.");
  return v as Record<string, any>;
};
const text = (v: unknown, len: number) => String(v ?? "").trim().slice(0, len);
const strs = (v: unknown, max: number, len = 200) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, len)).slice(0, max);
function fail(problems: string[]): never {
  throw new RubricError(`The result was rejected, nothing was saved. Fix these and call submit_result again:\n- ${problems.join("\n- ")}`);
}
export function normalizeSiteAnalysis(raw: unknown, ctx: { pagesUsed: number; model: string }) {
  const d = obj(raw);
  const p: string[] = [];
  const summary = text(d.summary, 600), industry = text(d.industry, 80), site_type = text(d.site_type, 60), style = text(d.style, 600);
  const industry_tags = strs(d.industry_tags, 4, 40), style_tags = strs(d.style_tags, 6, 40);
  if (!summary) p.push("summary is required (2-3 Vietnamese sentences).");
  if (!industry) p.push("industry is required.");
  if (!site_type) p.push("site_type is required.");
  if (!style) p.push("style is required (2-3 Vietnamese sentences).");
  if (industry_tags.length < 1) p.push("industry_tags needs 1-4 strings.");
  if (style_tags.length < 2) p.push("style_tags needs 2-6 short English labels.");
  if (p.length) fail(p);
  return { summary, industry, industry_tags, site_type, style, style_tags, pages_used: ctx.pagesUsed, model: ctx.model, at: new Date().toISOString() };
}
/** Chuẩn hoá để so khớp câu trích: bỏ khác biệt dấu nháy, khoảng trắng, hoa thường. */
const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
export function normalizeBrandVoice(raw: unknown, ctx: { corpus: string; pagesUsed: number; model: string }) {
  const d = obj(raw);
  const haystack = norm(ctx.corpus);
  const real = (s: string) => norm(s).length >= 3 && haystack.includes(norm(s));
  const patterns = (v: unknown) => (Array.isArray(v) ? v : [])
    .filter((x): x is { pattern: string; example: string } => typeof x?.pattern === "string" && typeof x?.example === "string" && real(x.example))
    .map((x) => ({ pattern: x.pattern.trim().slice(0, 160), example: x.example.trim().slice(0, 200) })).slice(0, 6);
  const asked = strs(d.sample_phrases, 14, 300);
  const sample_phrases = [...new Set(asked.filter(real))];
  const p: string[] = [];
  const summary = text(d.summary, 700), tone = strs(d.tone, 6, 40);
  if (!summary) p.push("summary is required.");
  if (tone.length < 3) p.push("tone needs 3-6 English keywords.");
  if (!text(d.language, 20)) p.push("language is required (ISO 639-1 code).");
  if (strs(d.do, 8).length < 3 || strs(d.dont, 8).length < 3) p.push("do and dont each need at least 3 rules.");
  if (sample_phrases.length < 3) {
    p.push(`only ${sample_phrases.length} of your ${asked.length} sample_phrases appear verbatim in the website copy (need at least 3). Copy lines exactly as written in the DATA section, character for character.`);
  }
  if (p.length) fail(p);
  const v = d.vocabulary ?? {};
  const voice = {
    language: text(d.language, 20),
    summary,
    tone,
    mood: strs(d.mood, 4, 40),
    personality: text(d.personality, 400),
    point_of_view: text(d.point_of_view, 100),
    formality: Math.min(5, Math.max(1, Math.round(Number(d.formality) || 3))),
    sentence_style: text(d.sentence_style, 500),
    avg_sentence_words: Math.min(60, Math.max(1, Math.round(Number(d.avg_sentence_words) || 12))),
    vocabulary: { favored: strs(v.favored, 15, 40), avoided: strs(v.avoided, 10, 40), jargon_level: text(v.jargon_level, 200) },
    devices: strs(d.devices, 8, 200),
    mechanics: text(d.mechanics, 500),
    headline_patterns: patterns(d.headline_patterns),
    cta_patterns: patterns(d.cta_patterns),
    do: strs(d.do, 8, 200),
    dont: strs(d.dont, 8, 200),
    sample_phrases,
    pages_used: ctx.pagesUsed,
    model: ctx.model,
    at: new Date().toISOString(),
  };
  return { voice, dropped_quotes: asked.length - sample_phrases.length };
}
export function normalizeSections(raw: unknown, ctx: { model: string }) {
  const d = obj(raw);
  if (!Array.isArray(d.sections) || d.sections.length === 0) fail(["`sections` must be a non-empty array with one entry per image you were shown."]);
  const p: string[] = [];
  const seen = new Set<string>();
  const items = d.sections.map((s: any, n: number) => {
    const at = `sections[${n}]`;
    const device = s?.device, index = Number(s?.index);
    if (device !== "desktop" && device !== "mobile") p.push(`${at}.device must be "desktop" or "mobile".`);
    if (!Number.isInteger(index) || index < 0) p.push(`${at}.index must be the integer from the image label.`);
    const key = `${device}:${index}`;
    if (seen.has(key)) p.push(`${at}: ${device} #${index} appears twice.`);
    seen.add(key);
    if (!(SECTION_KINDS as readonly string[]).includes(s?.kind)) p.push(`${at}.kind must be one of: ${SECTION_KINDS.join(", ")}.`);
    if (!text(s?.content, 300)) p.push(`${at}.content is required (one short Vietnamese sentence).`);
    for (const f of ["has_image", "has_text", "has_heading", "asymmetric"]) if (typeof s?.[f] !== "boolean") p.push(`${at}.${f} must be true or false.`);
    if (!Number.isFinite(Number(s?.columns))) p.push(`${at}.columns must be an integer 1-6.`);
    return {
      device, i: index,
      analysis: {
        kind: s?.kind,
        content: text(s?.content, 300),
        has_image: s?.has_image === true,
        has_text: s?.has_text === true,
        has_heading: s?.has_heading === true,
        columns: Math.min(6, Math.max(1, Math.round(Number(s?.columns) || 1))),
        asymmetric: s?.asymmetric === true,
        model: ctx.model,
        at: new Date().toISOString(),
      },
    };
  });
  if (p.length) fail(p.slice(0, 12));
  return items;
}
