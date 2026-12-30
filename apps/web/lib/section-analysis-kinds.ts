// Danh sách loại section dùng chung cho server và client (không import server-only).
export const SECTION_KINDS = [
  "header", "hero", "logos", "features", "benefits", "how-it-works", "pricing", "testimonials", "stats", "cta", "faq",
  "team", "about", "gallery", "work", "blog-list", "contact", "form", "newsletter", "footer", "text", "other",
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];
export const isSectionKind = (v: unknown): v is SectionKind => typeof v === "string" && (SECTION_KINDS as readonly string[]).includes(v);
