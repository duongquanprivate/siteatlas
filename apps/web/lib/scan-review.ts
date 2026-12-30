import "server-only";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GEMINI_MODEL, gemini, pool, withRetry } from "./gemini";
import { analyzeSectionImage } from "./section-analysis";
import { PAGE_TYPES, isPageType, suggestPageType } from "./page-types";
import { applyReview } from "./review-core";
import { imageUrl } from "./supabase";
type Device = "desktop" | "mobile";
export type Quality = { status: "ok" | "blank" | "broken"; reason: string; at: string };
export interface Verdict { device: Device; index: number; status: Quality["status"]; reason: string }
const fetchBuf = async (path: string) => {
  const r = await fetch(imageUrl(path), { cache: "no-store" });
  if (!r.ok) throw new Error(`Không tải được ảnh (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
};
/** Ảnh gần như một màu thì chắc chắn trống: không cần hỏi AI. */
async function uniformRatio(buf: Buffer) {
  const { data } = await sharp(buf).resize({ width: 64 }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const hist = new Array(256).fill(0);
  for (const v of data) hist[v]++;
  let best = 0;
  for (let i = 0; i < 256; i++) {
    const sum = [i - 3, i - 2, i - 1, i, i + 1, i + 2, i + 3].reduce((n, j) => n + (hist[j] ?? 0), 0);
    if (sum > best) best = sum;
  }
  return best / data.length;
}
const QUALITY_SYSTEM = `Bạn kiểm tra chất lượng ảnh chụp tự động từng section của một trang web. Với MỖI section được gửi (theo index), cho status:
- ok: nội dung hiển thị đầy đủ. Khoảng trắng rộng và nền trơn là thiết kế chủ ý thì vẫn là ok.
- blank: trống vì nội dung chưa kịp tải hoặc đang bị ẩn bởi animation chưa chạy (vd. vùng trắng/đen lớn đáng lẽ có chữ hoặc ảnh, chỉ thấy nền).
- broken: lỗi hiển thị (ảnh vỡ hoặc ô xám giữ chỗ, skeleton loading, spinner, chữ chồng lên nhau, menu dính lặp lại giữa ảnh, banner cookie hoặc popup che nội dung, bị cắt cụt giữa chừng).
reason: tiếng Việt CÓ DẤU đầy đủ, tối đa 12 từ. Trả đủ mọi index được gửi.`;
const QUALITY_SCHEMA = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, status: { type: "string", enum: ["ok", "blank", "broken"] }, reason: { type: "string" } },
        required: ["index", "status", "reason"],
      },
    },
  },
  required: ["results"],
};
/** Hỏi AI về chất lượng một lô ảnh section (mỗi ảnh là JPEG thu nhỏ). */
export async function askQuality(batch: { index: number; tag?: string; heading?: string; jpeg: Buffer }[]) {
  const res = await withRetry(() => gemini().models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: "user", parts: batch.flatMap((b) => [
      { text: `Section index=${b.index} (${b.tag ?? "?"}${b.heading ? `, heading "${b.heading}"` : ""}):` },
      { inlineData: { mimeType: "image/jpeg", data: b.jpeg.toString("base64") } },
    ]) }],
    config: { systemInstruction: QUALITY_SYSTEM, responseMimeType: "application/json", responseJsonSchema: QUALITY_SCHEMA, temperature: 0 },
  }));
  return (JSON.parse(res.text ?? "null") as { results?: { index: number; status: Quality["status"]; reason: string }[] } | null)?.results ?? [];
}
type SectionRow = { i: number; path: string; tag?: string; heading?: string; analysis?: unknown; quality?: Quality };
type Sections = Record<Device, SectionRow[] | undefined>;
async function loadSections(db: SupabaseClient, pageId: number) {
  const { data, error } = await db.from("pages").select("*").eq("id", pageId).single();
  if (error || !data) throw new Error(error?.message ?? "Không tìm thấy trang");
  return { page: data, sections: (data.sections ?? {}) as Sections };
}
/** Ghi lại một phần của pages.sections: đọc lại ngay trước khi ghi để không đè các thay đổi khác (vd. kết quả phân tích). */
async function patchSections(db: SupabaseClient, pageId: number, apply: (s: Sections) => void) {
  const { sections } = await loadSections(db, pageId);
  apply(sections);
  const { error } = await db.from("pages").update({ sections }).eq("id", pageId);
  if (error) throw new Error(error.message);
}
/** Bước 1: AI xem ảnh từng section (desktop + mobile), chỉ ra section nào trống hoặc lỗi. Ghi kết quả vào sections[..].quality. */
export async function reviewSections(db: SupabaseClient, pageId: number) {
  const { sections } = await loadSections(db, pageId);
  const verdicts: Verdict[] = [];
  for (const device of ["desktop", "mobile"] as Device[]) {
    const list = sections[device] ?? [];
    if (!list.length) continue;
    type Thumb = { s: SectionRow; jpeg?: Buffer; blank?: true; error?: true };
    const thumbs = await pool<SectionRow, Thumb>(list, 6, async (s) => {
      try {
        const buf = await fetchBuf(s.path);
        if ((await uniformRatio(buf)) >= 0.995) return { s, blank: true as const };
        return { s, jpeg: await sharp(buf).resize({ width: 420 }).jpeg({ quality: 65 }).toBuffer() };
      } catch { return { s, error: true as const }; }
    });
    const toAsk = thumbs.filter((t): t is { s: SectionRow; jpeg: Buffer } => Boolean(t.jpeg));
    for (const t of thumbs) {
      if (t.blank) verdicts.push({ device, index: t.s.i, status: "blank", reason: "Ảnh chỉ có một màu, nội dung chưa hiện" });
      else if (t.error) verdicts.push({ device, index: t.s.i, status: "broken", reason: "Không tải được ảnh section" });
    }
    // Gửi theo lô để một lần gọi không quá lớn
    for (let k = 0; k < toAsk.length; k += 12) {
      const batch = toAsk.slice(k, k + 12);
      const out = await askQuality(batch.map(({ s, jpeg }) => ({ index: s.i, tag: s.tag, heading: s.heading, jpeg })));
      for (const { s } of batch) {
        const r = out.find((x) => x.index === s.i);
        verdicts.push({ device, index: s.i, status: r?.status ?? "ok", reason: (r?.reason ?? "").slice(0, 120) });
      }
    }
  }
  const at = new Date().toISOString();
  await patchSections(db, pageId, (all) => {
    for (const v of verdicts) {
      const item = all[v.device]?.find((s) => s.i === v.index);
      if (item) item.quality = { status: v.status, reason: v.reason, at };
    }
  });
  const bad = verdicts.filter((v) => v.status !== "ok").sort((a, b) => a.index - b.index);
  return { checked: verdicts.length, bad, ok_ratio: verdicts.length ? (verdicts.length - bad.length) / verdicts.length : 1 };
}
const TYPE_SCHEMA = { type: "object", properties: { page_type: { type: "string", enum: PAGE_TYPES.map(([v]) => v) } }, required: ["page_type"] };
/** AI chọn loại trang (home, pricing, about…) từ ảnh phần đầu trang và URL. */
async function classifyPage(buf: Buffer, url: string, title: string | null) {
  const hint = suggestPageType(url);
  const jpeg = await sharp(buf).resize({ width: 700 }).jpeg({ quality: 70 }).toBuffer();
  const res = await withRetry(() => gemini().models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: "user", parts: [
      { inlineData: { mimeType: "image/jpeg", data: jpeg.toString("base64") } },
      { text: `URL: ${url}\nTiêu đề: ${title ?? ""}\nGợi ý từ URL: ${hint ?? "không có"}\nChọn loại của trang web này.` },
    ] }],
    config: {
      systemInstruction: `Phân loại một trang web vào đúng một loại: ${PAGE_TYPES.map(([v, l]) => `${v} (${l})`).join(", ")}. Trang chủ là "home". Không chắc thì chọn "other".`,
      responseMimeType: "application/json", responseJsonSchema: TYPE_SCHEMA, temperature: 0,
    },
  }));
  const t = (JSON.parse(res.text ?? "null") as { page_type?: string } | null)?.page_type;
  return t && isPageType(t) ? t : hint ?? "other";
}
const MIN_OK_RATIO = 0.7;
/** Bước 2 (sau khi ảnh đã đạt): AI phân tích từng section, chọn loại trang, tự duyệt nếu đủ tốt. */
export async function finalizePage(db: SupabaseClient, pageId: number) {
  const { page, sections } = await loadSections(db, pageId);
  const jobs = (["desktop", "mobile"] as Device[]).flatMap((device) =>
    (sections[device] ?? []).filter((s) => s.quality?.status !== "blank" && s.quality?.status !== "broken").map((s) => ({ device, s })));
  const done: { device: Device; i: number; analysis: unknown }[] = [];
  let failed = 0;
  await pool(jobs, 4, async ({ device, s }) => {
    try {
      const buf = await fetchBuf(s.path);
      done.push({ device, i: s.i, analysis: await analyzeSectionImage(buf, "image/jpeg", { tag: s.tag, heading: s.heading }) });
    } catch { failed++; }
  });
  if (done.length) await patchSections(db, pageId, (all) => {
    for (const d of done) { const item = all[d.device]?.find((s) => s.i === d.i); if (item && !(item.analysis as { edited?: boolean } | undefined)?.edited) item.analysis = d.analysis; }
  });
  const first = sections.desktop?.[0]?.path ?? page.screenshot_path;
  let pageType: string = page.page_type ?? suggestPageType(page.url) ?? "other";
  if (!page.page_type && first) { try { pageType = await classifyPage(await fetchBuf(first), page.url, page.title); } catch { /* giữ loại đoán từ URL */ } }
  const all = [...(sections.desktop ?? []), ...(sections.mobile ?? [])];
  const bad = all.filter((s) => s.quality && s.quality.status !== "ok").length;
  const okRatio = all.length ? (all.length - bad) / all.length : 1;
  const isState = new URL(page.url).hash.startsWith("#state-");
  let approved = page.pool === "qualified";
  if (!approved && !isState && okRatio >= MIN_OK_RATIO && page.screenshot_path) {
    await applyReview(db, pageId, "qualified", pageType);
    approved = true;
  } else if (!page.page_type) {
    await db.from("pages").update({ page_type: pageType }).eq("id", pageId);
  }
  return { page_type: pageType, analyzed: done.length, failed, ok_ratio: okRatio, approved, needs_review: !approved };
}
