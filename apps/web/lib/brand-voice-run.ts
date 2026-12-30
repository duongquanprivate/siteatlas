import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { primeAi } from "./ai";
import { analyzeBrandVoice, type BrandVoice } from "./brand-voice";

export interface PageCopy {
  lang?: string | null; title?: string; description?: string;
  headings?: { level: number; text: string }[]; ctas?: string[]; paragraphs?: string[]; nav?: string[]; footer?: string[]; micro?: string[];
}
const MAX_CHARS = 28000;
const MAX_PAGES = 12;

/** Ghép copy của một trang thành văn bản dễ đọc cho AI. */
export function copyToText(path: string, c: PageCopy): string {
  const lines = [`## ${path}${c.title ? ` — ${c.title}` : ""}`];
  if (c.description) lines.push(`Mô tả meta: ${c.description}`);
  if (c.headings?.length) lines.push("Heading:", ...c.headings.map((h) => `- h${h.level}: ${h.text}`));
  if (c.ctas?.length) lines.push("Nút / CTA:", ...c.ctas.map((t) => `- ${t}`));
  if (c.paragraphs?.length) lines.push("Đoạn văn:", ...c.paragraphs.map((t) => `- ${t}`));
  if (c.nav?.length) lines.push(`Menu: ${c.nav.join(" | ")}`);
  if (c.footer?.length) lines.push("Chân trang:", ...c.footer.map((t) => `- ${t}`));
  if (c.micro?.length) lines.push("Microcopy (form, thông báo):", ...c.micro.map((t) => `- ${t}`));
  return lines.join("\n");
}

/** Đọc pages.copy của website. Trang chủ trước, mỗi trang đại diện một template. `db` phải là client của admin. */
export async function loadSiteCopy(db: SupabaseClient, siteId: number) {
  const { data, error } = await db.from("pages").select("url, copy, depth").eq("site_id", siteId).not("copy", "is", null).order("depth").order("id").limit(60);
  if (error) throw new Error(/copy/.test(error.message) ? "Chưa có cột copy: chạy migration 0016_brand_voice.sql." : error.message);
  const rows = (data ?? []).filter((p) => !new URL(p.url).hash.startsWith("#state-"));
  rows.sort((a, b) => Number(new URL(b.url).pathname === "/") - Number(new URL(a.url).pathname === "/"));
  return rows.slice(0, MAX_PAGES).map((p) => ({ path: new URL(p.url).pathname, copy: p.copy as PageCopy }));
}

/** AI đọc chữ của website, đúc kết giọng văn và lưu vào sites.voice. */
export async function runBrandVoice(db: SupabaseClient, siteId: number): Promise<BrandVoice> {
  await primeAi(db);
  const { data: site, error: sErr } = await db.from("sites").select("*").eq("id", siteId).maybeSingle();
  if (sErr) throw new Error(sErr.message);
  if (!site) throw new Error("Không tìm thấy website");
  const pages = await loadSiteCopy(db, siteId);
  if (!pages.length) throw new Error("Website chưa có dữ liệu chữ. Hãy quét lại website bằng extension bản mới.");
  let corpus = "";
  let used = 0;
  for (const p of pages) {
    const block = copyToText(p.path, p.copy);
    if (corpus.length + block.length > MAX_CHARS) break;
    corpus += `${block}\n\n`;
    used++;
  }
  const context = [`Tên website: ${site.title}`, `URL: ${site.url}`, site.ai_analysis?.summary && `Website là: ${site.ai_analysis.summary}`].filter(Boolean).join("\n");
  const voice = await analyzeBrandVoice(corpus, context, used);
  const { error } = await db.from("sites").update({ voice }).eq("id", siteId);
  if (error) throw new Error(/voice/.test(error.message) ? "Chưa có cột voice: chạy migration 0016_brand_voice.sql." : error.message);
  return voice;
}
