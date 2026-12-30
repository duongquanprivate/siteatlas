import "server-only";
import { getSupabase, imageUrl } from "../supabase";
import { PAGE_TYPES, PAGE_TYPE_LABEL } from "../page-types";
import { SECTION_KINDS } from "../section-analysis-kinds";
import { sliceCount, sliceImage, type Device } from "./images";

const SITE = process.env.SITE_URL ?? "https://markdao.site";

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
export type ToolResult = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };

export class ToolError extends Error {}

// ---- tiện ích đọc tham số ----
const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()).slice(0, 20) : undefined);
const int = (v: unknown, def: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : def;
};
const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
const pathOf = (url: string) => {
  const u = new URL(url);
  return u.pathname + (u.hash.startsWith("#state-") ? u.hash : "");
};
const json = (data: Record<string, unknown>): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });

interface Row {
  id: number; url: string; title: string | null; page_type: string | null;
  site_id: number; site_title: string; site_url: string; source: string;
  screenshot_path: string; width: number | null; height: number | null; mobile_path: string | null; mobile_height: number | null;
  tags: { category: string; name: string }[]; total?: number;
  matched_sections?: { device: string; index: number }[] | null;
}

function design(r: Row) {
  const isState = new URL(r.url).hash.startsWith("#state-");
  return {
    id: r.id,
    site: { id: r.site_id, title: r.site_title, url: r.site_url, source: r.source },
    page: { url: r.url, path: pathOf(r.url), title: r.title, type: r.page_type, type_label: r.page_type ? PAGE_TYPE_LABEL[r.page_type] : null, is_ui_state: isState },
    tags: r.tags,
    images: {
      desktop: { url: imageUrl(r.screenshot_path), width: r.width ?? 1920, height: r.height, slices: sliceCount(r.height) },
      ...(r.mobile_path ? { mobile: { url: imageUrl(r.mobile_path), width: 390, height: r.mobile_height, slices: sliceCount(r.mobile_height) } } : {}),
    },
    ...(r.matched_sections ? { matched_sections: r.matched_sections } : {}),
    library_url: `${SITE}/admin/sites/${r.site_id}`,
  };
}

async function fetchRow(id: number): Promise<Row> {
  const { data, error } = await getSupabase().rpc("search_pages", { lim: 30 }).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ToolError(`Không tìm thấy thiết kế #${id} (chỉ ảnh đã duyệt mới truy cập được).`);
  return data as Row;
}

// ---- định nghĩa tool ----
export const TOOLS = [
  {
    name: "list_filters",
    title: "Liệt kê bộ lọc",
    description:
      "List every filter value available in the Siteatlas library with how many approved screens match it: page types (home, pricing, about…), visual styles (Minimal, Big Type…), site types (Portfolio…) and subjects (Architecture…). Also lists section kinds and layout facets (columns, asymmetric, has_image…) with counts, and how many sites have a brand-voice profile. Call this first to learn valid values for find_references and search_designs.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "search_designs",
    title: "Tìm thiết kế",
    description:
      "Search approved website screenshots in the Siteatlas library. Filters combine with AND across groups and OR inside a group. The section_* filters match pages that have at least one section meeting ALL the chosen section conditions (AI-classified); matching sections are listed in `matched_sections` (device + index, use with get_section). Returns screens with site, page path, page type, tags and image URLs (desktop up to 1920px wide, full-page, mobile 390px). Use get_design to see a screen, get_screenshot to page through a long screenshot, get_site for every screen of one website.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Free text matched against site name, page title, URL and tags, e.g. 'architecture studio' or 'newsletter'." },
        page_types: { type: "array", items: { type: "string", enum: PAGE_TYPES.map(([v]) => v) }, description: "Page types, e.g. ['pricing'] or ['about','team']." },
        styles: { type: "array", items: { type: "string" }, description: "Visual styles from list_filters, e.g. ['Minimal','Big Type']." },
        site_types: { type: "array", items: { type: "string" }, description: "Site types from list_filters, e.g. ['Portfolio']." },
        subjects: { type: "array", items: { type: "string" }, description: "Subjects / industries from list_filters, e.g. ['Architecture']." },
        tags: { type: "array", items: { type: "string" }, description: "Any tag names that must all be present (any category)." },
        section_device: { type: "string", enum: ["desktop", "mobile"], description: "Restrict the section_* filters to one device. Default: either." },
        section_has_image: { type: "boolean", description: "Section filter: true = has photos/illustrations/mockups, false = none." },
        section_has_text: { type: "boolean", description: "Section filter: has readable text." },
        section_has_heading: { type: "boolean", description: "Section filter: has a prominent heading." },
        section_columns: { type: "integer", minimum: 1, maximum: 6, description: "Section filter: number of columns in the section layout." },
        section_asymmetric: { type: "boolean", description: "Section filter: true = asymmetric layout (uneven columns / offset blocks)." },
        require_mobile: { type: "boolean", description: "Only screens that also have a mobile screenshot.", default: false },
        limit: { type: "integer", minimum: 1, maximum: 30, default: 12 },
        offset: { type: "integer", minimum: 0, default: 0, description: "For pagination." },
        include_previews: { type: "boolean", default: false, description: "Attach small top-of-page preview images for the first 6 results so you can compare them visually." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "find_references",
    title: "Tìm ảnh phù hợp nhất",
    description:
      "Best entry point when you need the RIGHT IMAGE for a design task. Searches individual SECTIONS (hero, pricing, footer…) across approved sites, ranks them against your brief and returns the best matches with why they matched, section image URLs and (by default) the top images inline. Combine a free-text `brief` (give keywords in both English and Vietnamese when possible, e.g. 'pricing bảng giá') with hard filters: kinds, page_types, styles, site_types, subjects, device and layout (columns, asymmetric, has_image/text/heading). Call list_filters first for valid values. Start with few filters; if results are empty, drop the layout filters first, then the style filters. Follow up with get_section (full-size image + analysis), get_design (the whole page) or get_brand_voice (the copy style of the same site).",
    inputSchema: {
      type: "object",
      properties: {
        brief: { type: "string", description: "What you need, in keywords. e.g. 'hero big typography architecture studio'." },
        kinds: { type: "array", items: { type: "string", enum: [...SECTION_KINDS] }, description: "Section kinds. e.g. ['hero'] or ['pricing','cta']." },
        page_types: { type: "array", items: { type: "string", enum: PAGE_TYPES.map(([v]) => v) } },
        styles: { type: "array", items: { type: "string" }, description: "Site visual styles from list_filters, e.g. ['Minimal']." },
        site_types: { type: "array", items: { type: "string" } },
        subjects: { type: "array", items: { type: "string" } },
        device: { type: "string", enum: ["desktop", "mobile"], description: "Default: either." },
        columns: { type: "integer", minimum: 1, maximum: 6, description: "Number of columns in the section layout." },
        asymmetric: { type: "boolean", description: "true = asymmetric layout (uneven columns / offset blocks)." },
        has_image: { type: "boolean" },
        has_text: { type: "boolean" },
        has_heading: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 8 },
        offset: { type: "integer", minimum: 0, default: 0 },
        include_images: { type: "integer", minimum: 0, maximum: 5, default: 3, description: "Attach the top N section images inline so you can look at them. 0 = links only." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_design",
    title: "Xem thiết kế",
    description:
      "Get one screen by id: metadata, tags, image URLs, the other approved pages of the same site, and (by default) the top of the desktop and mobile screenshots as images you can look at. Long pages are split into slices; use get_screenshot for the rest.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Screen id from search_designs." },
        include_images: { type: "boolean", default: true },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_screenshot",
    title: "Lấy ảnh chụp",
    description:
      "Return one slice of a screen's full-page screenshot as an image (each slice covers 1600 CSS px of page height). Desktop slices are 1000px wide, mobile 450px. Use slice 0 for the top and increase to scroll down; the response says how many slices exist.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        device: { type: "string", enum: ["desktop", "mobile"], default: "desktop" },
        slice: { type: "integer", minimum: 0, default: 0 },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_section",
    title: "Xem từng section",
    description:
      "A page is also captured section by section (header, each content block, footer), each as its own image. Without `index` this lists the sections (position, tag, heading text). With `index` it returns that section as an image plus every animation detected in it with its source code (CSS @keyframes and rules, transitions, Web Animations, GSAP/ScrollTrigger calls, data-* attributes). Prefer this over get_screenshot when you want to analyse one block of a page.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Screen id from search_designs." },
        device: { type: "string", enum: ["desktop", "mobile"], default: "desktop" },
        index: { type: "integer", minimum: 1, description: "Section number from the list (starts at 1). Omit to list sections." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_brand_voice",
    title: "Giọng văn thương hiệu",
    description:
      "Learn how a website's brand writes (tone, mood, point of view, sentence rhythm, vocabulary, headline and CTA patterns, real quotes) so you can write NEW copy in the same voice. Pass `site` as a name, domain or id (e.g. 'Linear', 'stripe.com'). Without `site` it lists the sites that have a voice profile. Returns the profile, real copy samples from the site (headings, buttons, paragraphs) and a ready-made `writing_brief`. To write: follow the brief, imitate the sample phrases' rhythm (never copy them), then check the result against `do` / `dont`.",
    inputSchema: {
      type: "object",
      properties: {
        site: { type: "string", description: "Site name, domain or numeric id. Omit to list sites with a voice profile." },
        samples: { type: "boolean", default: true, description: "Include real copy samples from the site." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_site",
    title: "Xem website",
    description: "Get one website with its tags, its AI analysis (what the site is about, industry, site type, design style), its tech profile (fonts, type scale, grid/container/breakpoints, technologies) and every approved screen (page and UI state) captured from it, to study a full site flow.",
    inputSchema: {
      type: "object",
      properties: { site_id: { type: "integer" } },
      required: ["site_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

function writingBrief(title: string, v: any): string {
  const q = (a: any[] = []) => a.map((x) => `  - ${x}`).join("\n");
  return [
    `Write in the voice of ${title}.`,
    `Voice: ${v.summary}`,
    `Tone: ${v.tone.join(", ")}. Mood: ${v.mood.join(", ")}. Personality: ${v.personality}`,
    `Point of view: ${v.point_of_view}. Formality ${v.formality}/5. Language: ${v.language}.`,
    `Sentences: ${v.sentence_style} (about ${v.avg_sentence_words} words per sentence).`,
    `Vocabulary: favour ${v.vocabulary.favored.join(", ") || "plain words"}; avoid ${v.vocabulary.avoided.join(", ") || "nothing specific"}. ${v.vocabulary.jargon_level}`,
    `Devices: ${v.devices.join("; ")}`,
    `Mechanics: ${v.mechanics}`,
    v.headline_patterns?.length ? `Headline patterns:\n${q(v.headline_patterns.map((p: any) => `${p.pattern} e.g. "${p.example}"`))}` : "",
    v.cta_patterns?.length ? `CTA patterns:\n${q(v.cta_patterns.map((p: any) => `${p.pattern} e.g. "${p.example}"`))}` : "",
    `Do:\n${q(v.do)}`,
    `Don't:\n${q(v.dont)}`,
    v.sample_phrases?.length ? `Real lines from the site (match their rhythm, do not copy):\n${q(v.sample_phrases.map((x: string) => `"${x}"`))}` : "",
  ].filter(Boolean).join("\n");
}
export const INSTRUCTIONS =
  "Siteatlas is a curated library of real website screenshots (desktop + mobile, full page and section by section), approved by a human, tagged by page type, visual style, site type and subject, with an AI description and layout analysis for every section (kind, columns, asymmetric, image/text/heading). " +
  "To pick the best image for a task: list_filters (valid values) → find_references (ranked SECTIONS for a brief + filters; the top images come back inline) → get_section (full-size section + analysis) or get_design / get_screenshot (whole page) → get_site (all pages, tech profile, AI analysis). " +
  "Use search_designs when you want whole pages instead of sections. To write copy like a given website (\"write like Linear\"), call get_brand_voice with the site name and follow its writing_brief. " +
  "Use the screens as visual references for layout, hierarchy, typography and components; cite the site and page you based a design on. Image URLs are public and can be downloaded.";
export async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const db = getSupabase();
  switch (name) {
    case "list_filters": {
      const { data, error } = await db.rpc("filter_counts");
      if (error) throw new Error(error.message);
      const groups: Record<string, { value: string; label?: string; screens: number }[]> = { page_type: [], style: [], site_type: [], subject: [] };
      for (const r of (data ?? []) as { category: string; name: string; n: number }[]) {
        (groups[r.category] ??= []).push({ value: r.name, ...(r.category === "page_type" ? { label: PAGE_TYPE_LABEL[r.name] } : {}), screens: Number(r.n) });
      }
      const { count } = await db.from("pages").select("*", { count: "exact", head: true }).eq("pool", "qualified");
      // Đặc điểm section đã được AI phân tích (dùng cho find_references / search_designs section_*)
      const facets: Record<string, Record<string, number>> = {};
      let analyzed = 0;
      const { data: fac } = await db.rpc("section_facets");
      for (const r of (fac ?? []) as { facet: string; value: string; n: number }[]) {
        if (r.facet === "total") { analyzed = Number(r.n); continue; }
        (facets[r.facet] ??= {})[r.value] = Number(r.n);
      }
      const { count: voices } = await db.from("sites").select("*", { count: "exact", head: true }).not("voice", "is", null);
      return json({
        approved_screens: count ?? 0,
        filters: groups,
        all_page_types: PAGE_TYPES.map(([v, l]) => ({ value: v, label: l })),
        sections: { analyzed, kinds: SECTION_KINDS, counts: facets },
        sites_with_brand_voice: voices ?? 0,
      });
    }

    case "search_designs": {
      const limit = int(args.limit, 12, 1, 30);
      const offset = int(args.offset, 0, 0, 100000);
      const { data, error } = await db.rpc("search_pages", {
        q: str(args.query) ?? null,
        page_types: strs(args.page_types) ?? null,
        styles: strs(args.styles) ?? null,
        site_types: strs(args.site_types) ?? null,
        subjects: strs(args.subjects) ?? null,
        tag_names: strs(args.tags) ?? null,
        need_mobile: args.require_mobile === true,
        lim: limit,
        off: offset,
        sec_device: args.section_device === "desktop" || args.section_device === "mobile" ? args.section_device : null,
        sec_has_image: bool(args.section_has_image),
        sec_has_text: bool(args.section_has_text),
        sec_has_heading: bool(args.section_has_heading),
        sec_columns: args.section_columns === undefined ? null : int(args.section_columns, 1, 1, 6),
        sec_asymmetric: bool(args.section_asymmetric),
      });
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Row[];
      const total = Number(rows[0]?.total ?? 0);
      const result = json({
        total, offset, returned: rows.length, next_offset: offset + rows.length < total ? offset + rows.length : null,
        results: rows.map(design),
        ...(total === 0 ? { hint: "Không có kết quả. Gọi list_filters để xem giá trị lọc hợp lệ, hoặc nới bớt bộ lọc." } : {}),
      });
      if (args.include_previews === true) {
        for (const r of rows.slice(0, 6)) {
          try {
            const img = await sliceImage(r.screenshot_path, "desktop", 0, { outWidth: 480, cssHeight: 900 });
            result.content.push({ type: "text", text: `Preview #${r.id} — ${r.site_title} ${pathOf(r.url)}` }, { type: "image", data: img.data, mimeType: img.mimeType });
          } catch { /* bỏ qua preview lỗi */ }
        }
      }
      return result;
    }

    case "find_references": {
      const limit = int(args.limit, 8, 1, 20);
      const offset = int(args.offset, 0, 0, 100000);
      const kinds = strs(args.kinds)?.filter((k) => (SECTION_KINDS as readonly string[]).includes(k));
      const { data, error } = await db.rpc("search_sections", {
        q: str(args.brief) ?? null,
        kinds: kinds?.length ? kinds : null,
        page_types: strs(args.page_types) ?? null,
        styles: strs(args.styles) ?? null,
        site_types: strs(args.site_types) ?? null,
        subjects: strs(args.subjects) ?? null,
        dev: args.device === "desktop" || args.device === "mobile" ? args.device : null,
        has_img: bool(args.has_image),
        has_txt: bool(args.has_text),
        has_head: bool(args.has_heading),
        cols: args.columns === undefined ? null : int(args.columns, 1, 1, 6),
        asym: bool(args.asymmetric),
        lim: limit,
        off: offset,
      });
      if (error) throw new ToolError("Chưa tìm section được (cần chạy migration 0019 và để AI phân tích section).");
      const rows = (data ?? []) as any[];
      const total = Number(rows[0]?.total ?? 0);
      const brief = str(args.brief)?.toLowerCase() ?? "";
      const results = rows.map((r, i) => {
        const why: string[] = [];
        if (r.kind) why.push(`kind=${r.kind}`);
        why.push(`${r.n_cols} col${r.n_cols > 1 ? "s" : ""}${r.is_asym ? ", asymmetric" : ""}`);
        why.push([r.has_image ? "image" : "no image", r.has_heading ? "heading" : "no heading"].join(", "));
        if (brief && r.score >= 3) why.push("brief matches the description/heading");
        if (r.edited) why.push("verified by a human reviewer");
        return {
          rank: offset + i + 1, score: Number(r.score), why,
          site: { id: r.site_id, title: r.site_title, url: r.site_url },
          page: { id: r.page_id, path: pathOf(r.page_url), type: r.page_type, type_label: r.page_type ? PAGE_TYPE_LABEL[r.page_type] : null },
          section: { device: r.device, index: r.idx, tag: r.tag, heading: r.heading, kind: r.kind, description: r.content, height: r.height, image_url: imageUrl(r.path) },
          next: `get_section {id:${r.page_id}, device:"${r.device}", index:${r.idx}}`,
        };
      });
      const out = json({
        total, offset, returned: results.length, next_offset: offset + results.length < total ? offset + results.length : null,
        results,
        ...(total === 0 ? { hint: "Không có section nào khớp. Bỏ bớt bộ lọc layout (columns/asymmetric/has_*) trước, rồi tới styles/subjects; hoặc đổi từ khoá brief (thử cả tiếng Anh và tiếng Việt). Gọi list_filters để xem giá trị hợp lệ." } : {}),
      });
      const n = int(args.include_images, 3, 0, 5);
      for (const r of rows.slice(0, n)) {
        try {
          const img = await sliceImage(r.path, r.device as Device, 0, { outWidth: 800, cssHeight: Math.min(r.height ?? 900, 1600) + 1 });
          out.content.push({ type: "text", text: `#${offset + rows.indexOf(r) + 1} ${r.site_title} ${pathOf(r.page_url)} · ${r.device} section ${r.idx} (${r.kind ?? r.tag})` }, { type: "image", data: img.data, mimeType: img.mimeType });
        } catch { /* bỏ qua ảnh lỗi */ }
      }
      return out;
    }

    case "get_design": {
      const id = int(args.id, NaN, 1, Number.MAX_SAFE_INTEGER);
      if (!Number.isFinite(id)) throw new ToolError("Thiếu id.");
      const row = await fetchRow(id);
      const { data: siblings } = await db.from("pages").select("id, url, page_type").eq("site_id", row.site_id).eq("pool", "qualified").order("id");
      const out = json({
        ...design(row),
        other_pages_of_site: (siblings ?? []).filter((s) => s.id !== id).map((s) => ({ id: s.id, path: pathOf(s.url), type: s.page_type })),
      });
      if (args.include_images !== false) {
        const d = await sliceImage(row.screenshot_path, "desktop", 0);
        out.content.push({ type: "text", text: `Desktop, phần 1/${d.slices} (get_screenshot để xem tiếp)` }, { type: "image", data: d.data, mimeType: d.mimeType });
        if (row.mobile_path) {
          const m = await sliceImage(row.mobile_path, "mobile", 0);
          out.content.push({ type: "text", text: `Mobile, phần 1/${m.slices}` }, { type: "image", data: m.data, mimeType: m.mimeType });
        }
      }
      return out;
    }

    case "get_screenshot": {
      const id = int(args.id, NaN, 1, Number.MAX_SAFE_INTEGER);
      if (!Number.isFinite(id)) throw new ToolError("Thiếu id.");
      const device: Device = args.device === "mobile" ? "mobile" : "desktop";
      const row = await fetchRow(id);
      const path = device === "mobile" ? row.mobile_path : row.screenshot_path;
      if (!path) throw new ToolError(`Thiết kế #${id} không có ảnh ${device}.`);
      const slices = sliceCount(device === "mobile" ? row.mobile_height : row.height);
      const slice = int(args.slice, 0, 0, slices - 1);
      const img = await sliceImage(path, device, slice);
      return {
        content: [
          { type: "text", text: `${row.site_title} ${pathOf(row.url)} — ${device}, phần ${slice + 1}/${img.slices}. Ảnh gốc: ${imageUrl(path)}` },
          { type: "image", data: img.data, mimeType: img.mimeType },
        ],
        structuredContent: { id, device, slice, slices: img.slices, source_url: imageUrl(path) },
      };
    }

    case "get_section": {
      const id = int(args.id, NaN, 1, Number.MAX_SAFE_INTEGER);
      if (!Number.isFinite(id)) throw new ToolError("Thiếu id.");
      const device: Device = args.device === "mobile" ? "mobile" : "desktop";
      await fetchRow(id); // chỉ ảnh đã duyệt mới truy cập được
      const { data, error } = await db.from("pages").select("sections").eq("id", id).maybeSingle();
      if (error) throw new ToolError("Chưa có dữ liệu section (cần chạy migration 0010 và chụp lại trang).");
      const list = ((data?.sections ?? {}) as Record<string, any[]>)[device] ?? [];
      if (!list.length) throw new ToolError(`Thiết kế #${id} chưa có ảnh section ${device}. Hãy chụp lại trang bằng extension bản mới.`);
      const sections = list.map((s) => ({
        index: s.i, tag: s.tag, heading: s.heading || null, y: s.y, height: s.height, part: s.part || null, url: imageUrl(s.path), analysis: s.analysis ?? null,
        animation_count: (s.animations ?? []).length,
        animations: (s.animations ?? []).map((a: any) => `${a.kind}: ${a.name}${a.duration ? ` ${a.duration}s` : ""}${a.easing ? ` ${a.easing}` : ""} on ${a.example}`),
      }));
      if (args.index === undefined) return json({ id, device, count: sections.length, sections });
      const index = int(args.index, 1, 1, list.length);
      const s = list[index - 1];
      const img = await sliceImage(s.path, device, 0, { cssHeight: s.height + 1 });
      const label = [s.tag, s.heading].filter(Boolean).join(" · ");
      const anims = (s.animations ?? []) as any[];
      const animText = anims.length
        ? "Animation của section này (kèm code):\n\n" + anims.map((a, n) => `${n + 1}. [${a.kind}] ${a.name} — ${[a.duration ? `${a.duration}s` : "", a.easing, a.delay ? `delay ${a.delay}s` : ""].filter(Boolean).join(", ")} — trên ${a.example}${a.count > 1 ? ` (+${a.count - 1})` : ""}${a.note ? `\n${a.note}` : ""}${a.code ? `\n${a.code}` : ""}`).join("\n\n")
        : "Section này không có animation được phát hiện.";
      return {
        content: [
          { type: "text", text: `#${id} ${device} — section ${index}/${list.length} (${label}), cao ${s.height}px, từ y=${s.y}. Ảnh gốc: ${imageUrl(s.path)}` },
          { type: "image", data: img.data, mimeType: img.mimeType },
          { type: "text", text: animText },
        ],
        structuredContent: { id, device, index, count: list.length, section: sections[index - 1], animations: anims },
      };
    }
    case "get_brand_voice": {
      const q = str(args.site);
      const cols = "id, title, url, voice";
      const qualified = async (ids: number[]) => {
        if (!ids.length) return new Set<number>();
        const { data } = await db.from("pages").select("site_id").in("site_id", ids).eq("pool", "qualified");
        return new Set((data ?? []).map((r: any) => r.site_id as number));
      };
      let rows: { id: number; title: string; url: string; voice: any }[] = [];
      if (!q) {
        const { data, error } = await db.from("sites").select(cols).not("voice", "is", null).order("title").limit(100);
        if (error) throw new ToolError("Chưa có dữ liệu giọng văn (cần chạy migration 0016 và quét website).");
        const ok = await qualified((data ?? []).map((r: any) => r.id));
        const list = (data ?? []).filter((r: any) => ok.has(r.id));
        return json({ count: list.length, sites: list.map((r: any) => ({ id: r.id, title: r.title, url: r.url, tone: r.voice.tone, language: r.voice.language })),
          hint: "Gọi lại get_brand_voice với site = tên hoặc id để lấy hồ sơ đầy đủ." });
      }
      if (/^\d+$/.test(q)) {
        const { data } = await db.from("sites").select(cols).eq("id", Number(q)).maybeSingle();
        if (data) rows = [data as any];
      }
      if (!rows.length) {
        const safe = q.replace(/[^\p{L}\p{N} .\-]/gu, "").trim();
        if (!safe) throw new ToolError("Tên website không hợp lệ.");
        const { data, error } = await db.from("sites").select(cols).or(`title.ilike.%${safe}%,url.ilike.%${safe}%`).limit(10);
        if (error) throw new ToolError("Chưa có dữ liệu giọng văn (cần chạy migration 0016 và quét website).");
        rows = (data ?? []) as any;
      }
      const ok = await qualified(rows.map((r) => r.id));
      rows = rows.filter((r) => ok.has(r.id));
      if (!rows.length) throw new ToolError(`Không tìm thấy website "${q}" trong thư viện.`);
      const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");
      const exact = rows.filter((r) => r.title.toLowerCase() === q.toLowerCase() || host(r.url) === q.toLowerCase().replace(/^www\./, ""));
      const picked = exact.length === 1 ? exact[0] : rows.length === 1 ? rows[0] : null;
      if (!picked) {
        return json({ ambiguous: true, candidates: rows.map((r) => ({ id: r.id, title: r.title, url: r.url, has_voice: Boolean(r.voice) })), hint: "Gọi lại với site = id của website bạn muốn." });
      }
      if (!picked.voice) throw new ToolError(`Website "${picked.title}" chưa có hồ sơ giọng văn. Vào admin của website này và bấm "AI phân tích giọng văn".`);
      let samples: Record<string, unknown>[] | undefined;
      if (args.samples !== false) {
        const { data } = await db.from("pages").select("url, copy").eq("site_id", picked.id).eq("pool", "qualified").not("copy", "is", null).order("depth").order("id").limit(30);
        const pages = (data ?? []).filter((p: any) => !new URL(p.url).hash.startsWith("#state-"));
        pages.sort((a: any, b: any) => Number(new URL(b.url).pathname === "/") - Number(new URL(a.url).pathname === "/"));
        samples = pages.slice(0, 4).map((p: any) => ({
          path: new URL(p.url).pathname,
          headings: (p.copy.headings ?? []).slice(0, 12).map((h: any) => h.text),
          buttons: (p.copy.ctas ?? []).slice(0, 10),
          paragraphs: (p.copy.paragraphs ?? []).slice(0, 8),
        }));
      }
      return json({
        site: { id: picked.id, title: picked.title, url: picked.url },
        voice: picked.voice,
        ...(samples ? { samples } : {}),
        writing_brief: writingBrief(picked.title, picked.voice),
      });
    }
    case "get_site": {
      const siteId = int(args.site_id, NaN, 1, Number.MAX_SAFE_INTEGER);
      if (!Number.isFinite(siteId)) throw new ToolError("Thiếu site_id.");
      const { data: site } = await db.from("sites").select("*").eq("id", siteId).maybeSingle(); // "*" để vẫn chạy khi chưa có cột profile
      if (!site) throw new ToolError(`Không tìm thấy website #${siteId}.`);
      const { data: tags } = await db.from("site_tags").select("tags(category, name)").eq("site_id", siteId);
      const { data: rows, error } = await db.rpc("search_pages", { lim: 30 }).eq("site_id", siteId);
      if (error) throw new Error(error.message);
      return json({
        site: {
          id: site.id, title: site.title, url: site.url, source: site.source, source_url: site.source_url, published_at: site.published_at,
          tags: (tags ?? []).map((t: any) => t.tags),
        },
        // Font chữ, grid, công nghệ do extension ghi nhận
        tech_profile: site.profile ?? null,
        // AI phân tích: nội dung, ngành nghề, style của website
        ai_analysis: site.ai_analysis ?? null,
        // Giọng văn: gọi get_brand_voice để lấy đầy đủ
        brand_voice: site.voice ? { tone: site.voice.tone, mood: site.voice.mood, language: site.voice.language, summary: site.voice.summary } : null,
        screens: ((rows ?? []) as Row[]).map(design),
      });
    }

    default:
      throw new ToolError(`Tool không tồn tại: ${name}`);
  }
}
