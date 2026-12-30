import "server-only";
import sharp from "sharp";
import { getSupabase, imageUrl } from "../supabase";
import { copyToText, type PageCopy } from "../brand-voice-run";
import { sliceCount, sliceImage } from "./images";
import {
  RUBRICS, RubricError, TASK_KINDS, isTaskKind, normalizeBrandVoice, normalizeSections, normalizeSiteAnalysis, type TaskKind,
} from "./analyst-rubrics";
// MCP "analyst": Siteatlas giao việc phân tích cho AI bên ngoài (ChatGPT, Claude...), AI dùng token của chính nó để làm,
// rồi nạp kết quả về. Máy chủ không gọi AI nào. Đọc và ghi đều qua hàm analyst_* trong Supabase (xem migration 0024),
// các hàm đó tự kiểm access token OAuth.
type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
export type ToolResult = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
export class ToolError extends Error {}
export interface Ctx { token: string; client: string }
const MAX_SITE_PAGES = 3;      // số trang đưa AI xem khi phân tích website
const MAX_VOICE_PAGES = 12;    // giống nút "Giọng văn" trong admin
const MAX_VOICE_CHARS = 28000;
const SECTION_BATCH = 6;
// ---- tham số ----
const int = (v: unknown, def: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : def;
};
const id = (v: unknown, name: string) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isInteger(n) || n <= 0) throw new ToolError(`${name} must be a positive integer.`);
  return n;
};
const kindOf = (v: unknown): TaskKind => {
  if (!isTaskKind(v)) throw new ToolError(`kind must be one of: ${TASK_KINDS.join(", ")}.`);
  return v;
};
const json = (data: Record<string, unknown>): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
const pathOf = (url: string) => { try { return new URL(url).pathname; } catch { return url; } };
/** Nhãn ghi vào cột model: cho biết kết quả do AI bên ngoài tạo, tên ứng dụng và (nếu AI khai) tên model. */
function modelLabel(ctx: Ctx, reported: unknown) {
  const m = typeof reported === "string" ? reported.replace(/[^\w .:/@+-]/g, "").trim().slice(0, 40) : "";
  return `external:${[ctx.client.replace(/[^\w .:/@+-]/g, "").trim().slice(0, 30), m].filter(Boolean).join("/")}`;
}
async function rpc<T = any>(fn: string, args: Record<string, unknown>, ctx: Ctx): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, { p_access: ctx.token, ...args });
  if (!error) return data as T;
  if (/unauthorized/.test(error.message)) throw new ToolError("Access token expired or revoked. Reconnect the Siteatlas MCP server.");
  if (/not_found/.test(error.message)) throw new ToolError("Target not found.");
  if (/Could not find the function|does not exist/.test(error.message)) throw new ToolError("The analyst functions are missing in the database: run migration 0024_analyst_mcp.sql.");
  throw new Error(error.message);
}
/** Ghi một dòng vào nhật ký của website (hiện trên trang website trong admin). Lỗi ghi nhật ký không được làm hỏng việc chính. */
async function note(ctx: Ctx, e: { siteId: number; pageId?: number | null; kind?: TaskKind | null; stage: string; level?: "info" | "ok" | "warn" | "error"; message: string; data?: Record<string, unknown> }) {
  try {
    await rpc("analyst_log", { p_site_id: e.siteId, p_page_id: e.pageId ?? null, p_kind: e.kind ?? null, p_stage: e.stage, p_level: e.level ?? "info", p_message: e.message, p_data: e.data ?? null }, ctx);
  } catch { /* chưa chạy migration 0025 hoặc lỗi mạng: bỏ qua */ }
}
const CONTINUE = "NEXT ACTION: call get_task with {} right now to take the next item. Keep repeating get_task → analyse → submit_result until get_task says QUEUE EMPTY. Do not stop, summarise or ask the user between items.";
async function queueCounts(ctx: Ctx) {
  const rows = await Promise.all(TASK_KINDS.map(async (k) => [k, (await rpc<{ total: number }>("analyst_work", { p_kind: k, p_query: null, p_redo: false, p_lim: 1, p_off: 0 }, ctx)).total] as const));
  return Object.fromEntries(rows) as Record<TaskKind, number>;
}
const queueLine = (q: Record<TaskKind, number>) => `${q.site_analysis} website(s) to analyse, ${q.brand_voice} brand voice(s), ${q.section_analysis} page(s) with unclassified sections`;
const KIND_VI: Record<TaskKind, string> = { site_analysis: "phân tích website", brand_voice: "giọng văn thương hiệu", section_analysis: "phân loại section" };
// ---- dữ liệu cần cho từng loại việc ----
interface SitePage { id: number; url: string; title: string | null; page_type: string | null; depth: number; screenshot_path: string | null; width: number | null; height: number | null; mobile_path: string | null; mobile_height: number | null; copy: PageCopy | null }
interface SiteData { site: { id: number; title: string; url: string; ai_analysis: any; voice: any; profile: any }; tags: { category: string; name: string }[]; pages: SitePage[] }
async function loadSite(siteId: number, ctx: Ctx): Promise<SiteData> {
  const d = await rpc<SiteData | null>("analyst_get_site", { p_site_id: siteId }, ctx);
  if (!d?.site) throw new ToolError(`Website #${siteId} not found.`);
  return d;
}
const homeFirst = <T extends { url: string }>(rows: T[]) => [...rows].sort((a, b) => Number(pathOf(b.url) === "/") - Number(pathOf(a.url) === "/"));
/** Trang chủ trước, rồi vài trang khác, chỉ lấy trang có ảnh. */
const sitePagesForImages = (d: SiteData) => homeFirst(d.pages.filter((p) => p.screenshot_path)).slice(0, MAX_SITE_PAGES);
/** Chữ đưa cho AI. Dùng lại đúng hàm này khi kiểm câu trích lúc nạp kết quả. */
function buildCorpus(d: SiteData) {
  const pages = homeFirst(d.pages.filter((p) => p.copy)).slice(0, MAX_VOICE_PAGES);
  let corpus = "";
  let used = 0;
  for (const p of pages) {
    const block = copyToText(pathOf(p.url), p.copy!);
    if (corpus.length + block.length > MAX_VOICE_CHARS) break;
    corpus += `${block}\n\n`;
    used++;
  }
  return { corpus, used };
}
async function sectionImage(path: string) {
  const res = await fetch(imageUrl(path), { cache: "no-store" });
  if (!res.ok) throw new Error(`image ${res.status}`);
  const img = sharp(Buffer.from(await res.arrayBuffer()));
  const m = await img.metadata();
  const w = m.width ?? 1;
  const scale = Math.min(1, 800 / w);
  const top = Math.min(m.height ?? 1, Math.round(2400 / scale)); // section quá cao thì chỉ lấy phần đầu
  const out = await img.extract({ left: 0, top: 0, width: w, height: top }).resize({ width: Math.min(800, w) }).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
  return { type: "image" as const, data: out.toString("base64"), mimeType: "image/jpeg" };
}
const rubricText = (kind: TaskKind) => {
  const r = RUBRICS[kind];
  return [`ROLE\n${r.role}`, `RULES\n${r.rules.map((x) => `- ${x}`).join("\n")}`, `PROGRESS\nThe admin watches this website's activity log. Call report_progress (same site_id / page_id) with one short sentence at the start of each step, e.g. "Reading the homepage", "Writing the style description".`, `OUTPUT SCHEMA (JSON Schema)\n${JSON.stringify(r.schema)}`].join("\n\n");
};
async function claim(kind: TaskKind, target: number, force: boolean, ctx: Ctx) {
  const c = await rpc<{ ok: boolean; leased_by?: string; leased_until?: string }>("analyst_claim", { p_kind: kind, p_target: target, p_force: force }, ctx);
  if (!c.ok) {
    throw new ToolError(`Another AI (${c.leased_by ?? "unknown"}) is already working on this until ${c.leased_until}. Pick another item from list_work, or pass force=true to take it over.`);
  }
}
// ---- tool ----
const KIND_ENUM = { type: "string", enum: TASK_KINDS };
export const TOOLS = [
  {
    name: "list_work",
    title: "Danh sách việc cần phân tích",
    description:
      "List analysis work that Siteatlas still needs an AI to do. Three kinds: `site_analysis` (what the website is, industry, design style; one item per website), `brand_voice` (the brand's writing voice; one item per website with collected copy) and `section_analysis` (classify page sections: kind, columns, has image...; one item per page). Without `kind` it returns the open count for each kind plus the first few items. Items already claimed by another AI are hidden. Start here, then call get_task on an item.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { ...KIND_ENUM, description: "Which kind of work. Omit for an overview of all kinds." },
        query: { type: "string", description: "Only websites/pages whose title or URL contains this text." },
        redo: { type: "boolean", default: false, description: "Also list items that already have a result so you can improve them (human-edited results are never listed)." },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_task",
    title: "Nhận một việc",
    description:
      "THE MAIN LOOP TOOL. Call it with `{}` (no arguments) to claim the next open work item automatically (optionally pass only `kind` to restrict to one kind); it returns \"QUEUE EMPTY\" when everything is done. Pass `site_id` / `page_id` only to pick a specific item from list_work. It claims one work item and returns everything needed to do it: the role, the rules, the exact JSON output schema and the data (screenshots of the website's pages, or the website's real copy, or the section images). The item is reserved for you for 20 minutes so another AI does not duplicate it. Do the analysis yourself with your own reasoning (you may also browse the live site to verify facts), then send the answer with submit_result. `site_analysis` and `brand_voice` take `site_id`; `section_analysis` takes `page_id` and returns up to 6 pending sections per call. After each submit_result, call get_task with `{}` again and keep going until it says the queue is empty; do not stop or ask the user in between.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { ...KIND_ENUM, description: "Optional. Omit to take the next item of any kind; with site_id / page_id it says which kind that item is." },
        site_id: { type: "integer", description: "Optional, for site_analysis and brand_voice: a specific website from list_work. Omit to get the next open one." },
        page_id: { type: "integer", description: "Optional, for section_analysis: a specific page from list_work. Omit to get the next open one." },
        device: { type: "string", enum: ["desktop", "mobile"], description: "section_analysis only: restrict to one device." },
        limit: { type: "integer", minimum: 1, maximum: 10, default: SECTION_BATCH, description: "section_analysis only: how many sections to return." },
        images: { type: "string", enum: ["inline", "urls"], default: "inline", description: "inline = attach the images to this result; urls = only return public image URLs (use when you cannot see inline images, then open the URLs)." },
        redo: { type: "boolean", default: false, description: "Work on an item that already has an AI result." },
        force: { type: "boolean", default: false, description: "Take over an item that another AI has claimed." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_page_image",
    title: "Xem thêm ảnh trang",
    description:
      "Return one slice of a captured page's full-page screenshot as an image (each slice covers 1600 CSS px of height; desktop 1000px wide, mobile 450px). Works for any captured page, approved or not. Use it during site_analysis to look further down a page than the first screenshot. The response says how many slices exist.",
    inputSchema: {
      type: "object",
      properties: {
        page_id: { type: "integer" },
        device: { type: "string", enum: ["desktop", "mobile"], default: "desktop" },
        slice: { type: "integer", minimum: 0, default: 0 },
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "report_progress",
    title: "Báo tiến độ",
    description:
      "Tell the Siteatlas admin what you are doing right now on a website, so the project's activity log shows your progress live (e.g. \"Reading the pricing page\", \"Drafting the style description\"). Call it at the start of each major step of a task and when you hit a problem. Pass `site_id` (or `page_id` for section_analysis). Optional `step` / `total_steps` show as a counter. Cheap and has no side effects on the data.",
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string", description: "One short sentence about what you are doing now (any language, max 200 characters)." },
        site_id: { type: "integer" },
        page_id: { type: "integer", description: "Use instead of site_id when working on section_analysis." },
        kind: { ...KIND_ENUM, description: "Which kind of task this belongs to." },
        step: { type: "integer", minimum: 0 },
        total_steps: { type: "integer", minimum: 1 },
        level: { type: "string", enum: ["info", "warn", "error"], default: "info", description: "Use warn/error for problems you want the admin to see." },
      },
      required: ["message"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "submit_result",
    title: "Nạp kết quả phân tích",
    description:
      "Send the finished analysis back to Siteatlas. `result` must follow the output schema returned by get_task. Siteatlas validates it (and checks quoted brand-voice lines against the real copy); if anything is wrong nothing is saved and the error lists what to fix, so correct it and call again. Results a human already edited are never overwritten. For section_analysis include one entry per section image you were shown. Afterwards call list_work or get_task again for the next item.",
    inputSchema: {
      type: "object",
      properties: {
        kind: KIND_ENUM,
        site_id: { type: "integer", description: "For site_analysis and brand_voice." },
        page_id: { type: "integer", description: "For section_analysis." },
        result: { type: "object", description: "The analysis, following the output schema from get_task." },
        model: { type: "string", description: "Optional: your model name (e.g. gpt-5). Stored with the result." },
      },
      required: ["kind", "result"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
] as const;
export const INSTRUCTIONS =
  "Siteatlas is a library of captured websites (full-page screenshots, section images, real page copy). This server hands YOU analysis work so the analysis runs on your tokens and the results are saved back into Siteatlas. " +
  "YOU MUST WORK IN A LOOP until the queue is empty: get_task with {} (claims the next item and returns rules, output schema and data) → analyse it yourself → submit_result (Siteatlas validates and saves) → immediately get_task with {} again. Stop only when get_task answers QUEUE EMPTY, when the user tells you to stop, or when you cannot continue (then say what is left). Do not stop after one item, do not summarise or ask for confirmation between items. list_work is optional, only to see what is open. " +
  "Every website has an activity log that the admin watches: call report_progress with a short sentence at the start of each major step and whenever you hit a problem, so they can see how far you are. " +
  "Kinds: site_analysis (what a website is, industry, design style), brand_voice (the brand's writing voice, from real copy), section_analysis (classify page sections). " +
  "Rules: use only the data you are given or can verify; copy quotes verbatim; follow the language each field asks for (many fields are Vietnamese); never fabricate. If submit_result reports problems, fix exactly those and resubmit. " +
  "If you cannot see inline images, call get_task with images='urls' and open the URLs.";
export async function callAnalystTool(name: string, args: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  switch (name) {
    case "list_work": return listWork(args, ctx);
    case "get_task": return getTask(args, ctx);
    case "get_page_image": return getPageImage(args, ctx);
    case "report_progress": return reportProgress(args, ctx);
    case "submit_result": return submitResult(args, ctx);
    default: throw new ToolError(`Unknown tool: ${name}`);
  }
}
async function listWork(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  const query = typeof a.query === "string" ? a.query.trim().slice(0, 100) : "";
  const redo = a.redo === true;
  const one = async (kind: TaskKind, limit: number, offset: number) =>
    rpc<{ total: number; leased_by_others: number; items: any[] }>("analyst_work", { p_kind: kind, p_query: query || null, p_redo: redo, p_lim: limit, p_off: offset }, ctx);
  const hint = (kind: TaskKind) => (kind === "section_analysis" ? "get_task { kind, page_id }" : "get_task { kind, site_id }");
  if (a.kind === undefined) {
    const all = await Promise.all(TASK_KINDS.map(async (k) => [k, await one(k, 3, 0)] as const));
    return json({
      overview: Object.fromEntries(all.map(([k, r]) => [k, { open: r.total, claimed_by_others: r.leased_by_others, next: r.items, how: hint(k) }])),
      next_step: "Call get_task with {} to start; it claims the next item for you.",
    });
  }
  const kind = kindOf(a.kind);
  const r = await one(kind, int(a.limit, 10, 1, 50), int(a.offset, 0, 0, 100000));
  return json({ kind, open: r.total, claimed_by_others: r.leased_by_others, items: r.items, how: hint(kind), next_step: r.items.length ? "Call get_task with {} (or { kind }) to claim the next item." : "Nothing open for this kind." });
}
/** Việc kế tiếp: không cần AI chọn id. Bỏ qua item vừa bị AI khác giữ chỗ. Hết việc thì báo QUEUE EMPTY. */
async function getTask(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  let res: ToolResult | undefined;
  if (a.site_id !== undefined || a.page_id !== undefined) {
    if (a.kind === undefined) a = { ...a, kind: a.page_id !== undefined && a.site_id === undefined ? "section_analysis" : "site_analysis" };
    res = await getTaskFor(a, ctx);
  } else {
    for (const kind of a.kind === undefined ? TASK_KINDS : [kindOf(a.kind)]) {
      const w = await rpc<{ items: any[] }>("analyst_work", { p_kind: kind, p_query: null, p_redo: a.redo === true, p_lim: 5, p_off: 0 }, ctx);
      for (const it of w.items) {
        try { res = await getTaskFor({ ...a, kind, ...(kind === "section_analysis" ? { page_id: it.page_id } : { site_id: it.site_id }) }, ctx); break; }
        catch (e) { if (!(e instanceof ToolError)) throw e; /* bị giữ chỗ hoặc thiếu dữ liệu: thử item kế */ }
      }
      if (res) break;
    }
  }
  const q = await queueCounts(ctx).catch(() => null);
  if (!res) {
    return json({ queue_empty: true, message: `QUEUE EMPTY: no open work${a.kind ? ` of kind ${a.kind}` : ""} is left (items claimed by another AI are excluded). You are done: tell the user what you completed.`, ...(q ? { open: q } : {}) });
  }
  const first = res.content[0];
  if (first.type === "text") first.text += `\n\nQUEUE (open items, including this one): ${q ? queueLine(q) : "unknown"}\n${CONTINUE.replace("call get_task with {} right now", "after submit_result, call get_task with {}")}`;
  return res;
}
async function getTaskFor(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  const kind = kindOf(a.kind);
  const inline = a.images !== "urls";
  const redo = a.redo === true, force = a.force === true;
  if (kind === "section_analysis") return getSectionTask(a, ctx, { inline, redo, force });
  const siteId = id(a.site_id, "site_id");
  const d = await loadSite(siteId, ctx);
  const existing = kind === "site_analysis" ? d.site.ai_analysis : d.site.voice;
  if (existing?.edited && !force) throw new ToolError("A human has edited this result, so it is protected. Pick another website (or pass force=true to overwrite it).");
  if (existing && !redo) throw new ToolError("This website already has a result. Pass redo=true to produce a new one.");
  const submit = { tool: "submit_result", arguments: { kind, site_id: siteId, result: "<object that follows OUTPUT SCHEMA>" } };
  if (kind === "site_analysis") {
    const picked = sitePagesForImages(d);
    if (!picked.length) throw new ToolError("This website has no screenshots yet, so it cannot be analysed. Capture it with the Siteatlas extension first.");
    await claim(kind, siteId, force, ctx);
    await note(ctx, { siteId, kind, stage: "claimed", message: `${ctx.client} nhận việc ${KIND_VI[kind]} (${picked.length} trang ảnh) cho ${d.site.title}` });
    const images: Content[] = [];
    const shown: SitePage[] = [];
    if (inline) {
      for (const p of picked) {
        try {
          const img = await sliceImage(p.screenshot_path!, "desktop", 0, { outWidth: 900, cssHeight: 1600 });
          images.push({ type: "text", text: `Screenshot ${shown.length + 1}: page_id ${p.id}, path ${pathOf(p.url)}, top of the page` }, { type: "image", data: img.data, mimeType: img.mimeType });
          shown.push(p);
        } catch { /* ảnh lỗi thì bỏ qua, AI vẫn có URL */ }
      }
    }
    const fonts = d.site.profile?.fonts?.map((f: any) => f.family).filter(Boolean).join(", ");
    const tagText = d.tags.map((t) => `${t.category}: ${t.name}`).join("; ");
    const data = [
      `Website: ${d.site.title}`,
      `URL: ${d.site.url}`,
      tagText && `Existing tags (from the curated source): ${tagText}`,
      `Page titles: ${d.pages.map((p) => p.title).filter(Boolean).slice(0, 12).join(" | ")}`,
      fonts && `Fonts: ${fonts}`,
      `Pages to look at (desktop full-page screenshots; URLs are public):`,
      ...picked.map((p) => `- page_id ${p.id} ${pathOf(p.url)} → ${imageUrl(p.screenshot_path!)}${p.mobile_path ? ` (mobile: ${imageUrl(p.mobile_path)})` : ""}, ${sliceCount(p.height)} slice(s); use get_page_image for more`),
    ].filter(Boolean).join("\n");
    const text = [`TASK: site_analysis for website #${siteId}`, rubricText(kind), `DATA\n${data}`, `WHEN DONE\nCall ${JSON.stringify(submit)}`].join("\n\n");
    return { content: [{ type: "text", text }, ...images], structuredContent: { kind, site_id: siteId, output_schema: RUBRICS[kind].schema, submit } };
  }
  // brand_voice
  const { corpus, used } = buildCorpus(d);
  if (!used) throw new ToolError("This website has no collected copy yet. Re-scan it with the latest Siteatlas extension.");
  await claim(kind, siteId, force, ctx);
  await note(ctx, { siteId, kind, stage: "claimed", message: `${ctx.client} nhận việc ${KIND_VI[kind]} (${used} trang chữ) cho ${d.site.title}` });
  const context = [`Website: ${d.site.title}`, `URL: ${d.site.url}`, d.site.ai_analysis?.summary && `What the website is: ${d.site.ai_analysis.summary}`].filter(Boolean).join("\n");
  const text = [`TASK: brand_voice for website #${siteId} (${used} page(s) of copy)`, rubricText(kind), `DATA\n${context}\n\n===== REAL TEXT ON THE WEBSITE =====\n${corpus}`, `WHEN DONE\nCall ${JSON.stringify(submit)}`].join("\n\n");
  return { content: [{ type: "text", text }], structuredContent: { kind, site_id: siteId, pages_used: used, output_schema: RUBRICS[kind].schema, submit } };
}
async function getSectionTask(a: Record<string, unknown>, ctx: Ctx, o: { inline: boolean; redo: boolean; force: boolean }): Promise<ToolResult> {
  const pageId = id(a.page_id, "page_id");
  const d = await rpc<{ page: any; site: any } | null>("analyst_get_page", { p_page_id: pageId }, ctx);
  if (!d?.page) throw new ToolError(`Page #${pageId} not found.`);
  const devices = a.device === "desktop" || a.device === "mobile" ? [a.device] : (["desktop", "mobile"] as const);
  const todo: { device: string; s: any }[] = [];
  for (const device of devices) {
    for (const s of (d.page.sections?.[device] ?? []) as any[]) {
      if (s.analysis?.edited) continue;
      if (o.redo || !s.analysis?.kind) todo.push({ device, s });
    }
  }
  if (!todo.length) throw new ToolError("No pending sections on this page.");
  await claim("section_analysis", pageId, o.force, ctx);
  const batch = todo.slice(0, int(a.limit, SECTION_BATCH, 1, 10));
  await note(ctx, { siteId: d.site.id, pageId, kind: "section_analysis", stage: "claimed", message: `${ctx.client} nhận ${batch.length}/${todo.length} section chưa phân loại của trang ${pathOf(d.page.url)}` });
  const content: Content[] = [];
  const listing: string[] = [];
  for (const { device, s } of batch) {
    const label = `${device} #${s.i}`;
    listing.push(`- ${label}: html tag=${s.tag ?? "?"}, heading hint="${s.heading ?? ""}"${o.inline ? "" : `, image ${imageUrl(s.path)}`}`);
    if (!o.inline) continue;
    try {
      content.push({ type: "text", text: `Section ${label} (html tag=${s.tag ?? "?"}, heading hint="${s.heading ?? ""}")` }, await sectionImage(s.path));
    } catch {
      content.push({ type: "text", text: `Section ${label}: image could not be loaded, open ${imageUrl(s.path)}` });
    }
  }
  const submit = { tool: "submit_result", arguments: { kind: "section_analysis", page_id: pageId, result: { sections: "<one entry per section below>" } } };
  const head = [
    `TASK: section_analysis for page #${pageId} (${pathOf(d.page.url)}) of ${d.site.title}`,
    rubricText("section_analysis"),
    `DATA\nSections in this batch (${batch.length} of ${todo.length} pending on this page):\n${listing.join("\n")}${o.inline ? "\nThe section images follow, each preceded by its label." : ""}`,
    `WHEN DONE\nCall ${JSON.stringify(submit)}. If more sections are pending, call get_task again for the same page.`,
  ].join("\n\n");
  return {
    content: [{ type: "text", text: head }, ...content],
    structuredContent: { kind: "section_analysis", page_id: pageId, batch: batch.map(({ device, s }) => ({ device, index: s.i })), pending_total: todo.length, output_schema: RUBRICS.section_analysis.schema, submit },
  };
}
async function getPageImage(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  const pageId = id(a.page_id, "page_id");
  const device = a.device === "mobile" ? "mobile" : "desktop";
  const d = await rpc<{ page: any; site: { id: number } } | null>("analyst_get_page", { p_page_id: pageId }, ctx);
  if (!d?.page) throw new ToolError(`Page #${pageId} not found.`);
  const path = device === "mobile" ? d.page.mobile_path : d.page.screenshot_path;
  if (!path) throw new ToolError(`This page has no ${device} screenshot.`);
  const img = await sliceImage(path, device, int(a.slice, 0, 0, 1000));
  await note(ctx, { siteId: d.site.id, pageId, stage: "viewing", message: `${ctx.client} xem ảnh trang ${pathOf(d.page.url)} (${device}, đoạn ${int(a.slice, 0, 0, 1000) + 1}/${img.slices})` });
  const height = device === "mobile" ? d.page.mobile_height : d.page.height;
  return {
    content: [
      { type: "text", text: `page_id ${pageId} ${pathOf(d.page.url)} · ${device} · ${img.slices} slice(s) in total. Full image: ${imageUrl(path)}${height ? ` (${height}px tall)` : ""}` },
      { type: "image", data: img.data, mimeType: img.mimeType },
    ],
  };
}
/** Một số AI gửi `result` dưới dạng chuỗi JSON thay vì object. */
function resultOf(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch { throw new ToolError("`result` is a string that is not valid JSON. Send a JSON object."); }
}
/** Website (và trang) mà một lệnh thuộc về, để ghi đúng vào nhật ký của website đó. */
async function whereOf(a: Record<string, unknown>, ctx: Ctx, kind?: TaskKind | null): Promise<{ siteId: number; pageId: number | null }> {
  if (a.page_id !== undefined && (kind === "section_analysis" || a.site_id === undefined)) {
    const pageId = id(a.page_id, "page_id");
    const d = await rpc<{ site: { id: number } } | null>("analyst_get_page", { p_page_id: pageId }, ctx);
    if (!d?.site) throw new ToolError(`Page #${pageId} not found.`);
    return { siteId: d.site.id, pageId };
  }
  return { siteId: id(a.site_id, "site_id"), pageId: null };
}
async function reportProgress(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  const message = typeof a.message === "string" ? a.message.trim().slice(0, 200) : "";
  if (!message) throw new ToolError("message is required.");
  if (a.site_id === undefined && a.page_id === undefined) throw new ToolError("Pass site_id (or page_id for section_analysis).");
  const w = await whereOf(a, ctx, isTaskKind(a.kind) ? a.kind : null);
  const step = a.step === undefined ? null : int(a.step, 0, 0, 1000);
  const total = a.total_steps === undefined ? null : int(a.total_steps, 1, 1, 1000);
  const level = a.level === "warn" || a.level === "error" ? a.level : "info";
  const counter = step !== null && total !== null ? `[${step}/${total}] ` : "";
  await rpc("analyst_log", {
    p_site_id: w.siteId, p_page_id: w.pageId, p_kind: isTaskKind(a.kind) ? a.kind : null, p_stage: "progress", p_level: level,
    p_message: `${counter}${message}`, p_data: step !== null || total !== null ? { step, total } : null,
  }, ctx);
  return json({ ok: true, logged: true });
}
async function submitResult(a: Record<string, unknown>, ctx: Ctx): Promise<ToolResult> {
  const kind = kindOf(a.kind);
  const model = modelLabel(ctx, a.model);
  a = { ...a, result: resultOf(a.result) };
  const w = await whereOf(a, ctx, kind);
  const log = (stage: string, level: "info" | "ok" | "warn" | "error", message: string) => note(ctx, { siteId: w.siteId, pageId: w.pageId, kind, stage, level, message });
  try {
    if (kind === "section_analysis") {
      const pageId = w.pageId!;
      const items = normalizeSections(a.result, { model });
      const r = await rpc<{ saved: number; skipped: { device: string; index: number; reason: string }[] }>("analyst_save_sections", { p_page_id: pageId, p_items: items, p_force: false }, ctx);
      const page = await rpc<{ page: any } | null>("analyst_get_page", { p_page_id: pageId }, ctx);
      const remaining = (["desktop", "mobile"] as const).reduce(
        (n, dv) => n + ((page?.page?.sections?.[dv] ?? []) as any[]).filter((s) => !s.analysis?.kind && !s.analysis?.edited).length, 0);
      const q = await queueCounts(ctx).catch(() => null);
      await log("saved", "ok", `Đã lưu ${r.saved} section của trang ${pathOf(page?.page?.url ?? "")}${r.skipped.length ? `, bỏ qua ${r.skipped.length}` : ""}, còn ${remaining} chưa phân loại`);
      return json({ ok: true, kind, page_id: pageId, saved: r.saved, skipped: r.skipped, remaining_pending: remaining, queue: q, next_step: `${remaining ? "This page still has unclassified sections. " : "This page is done. "}${CONTINUE}` });
    }
    const siteId = w.siteId;
    const d = await loadSite(siteId, ctx);
    if (kind === "site_analysis") {
      const analysis = normalizeSiteAnalysis(a.result, { pagesUsed: sitePagesForImages(d).length, model });
      const r = await rpc<{ ok: boolean; reason?: string }>("analyst_save_site", { p_site_id: siteId, p_field: "ai_analysis", p_value: analysis, p_force: false }, ctx);
      if (!r.ok) {
        await log("skipped", "warn", "Không ghi đè phân tích vì người dùng đã sửa tay");
        return json({ ok: false, reason: r.reason, message: "A human edited this analysis, so it was not overwritten." });
      }
      // Gắn tag để bộ lọc và MCP tra cứu dùng được. Lỗi tag không làm mất kết quả đã lưu.
      const tags = [
        ...analysis.style_tags.map((name) => ({ category: "style", name })),
        ...(analysis.site_type ? [{ category: "site_type", name: analysis.site_type }] : []),
        ...[analysis.industry, ...analysis.industry_tags].filter(Boolean).map((name) => ({ category: "subject", name })),
      ];
      const tagged = await rpc<number>("analyst_sync_tags", { p_site_id: siteId, p_tags: tags }, ctx).catch(() => null);
      await log("saved", "ok", `Đã lưu phân tích website: ${analysis.industry} · ${analysis.site_type}${tagged ? `, gắn ${tagged} tag` : ""}`);
      return json({ ok: true, kind, site_id: siteId, saved: analysis, tags_linked: tagged, queue: await queueCounts(ctx).catch(() => null), next_step: CONTINUE });
    }
    const { corpus, used } = buildCorpus(d);
    if (!used) throw new ToolError("This website has no collected copy.");
    const { voice, dropped_quotes } = normalizeBrandVoice(a.result, { corpus, pagesUsed: used, model });
    const r = await rpc<{ ok: boolean; reason?: string }>("analyst_save_site", { p_site_id: siteId, p_field: "voice", p_value: voice, p_force: false }, ctx);
    if (!r.ok) {
      await log("skipped", "warn", "Không ghi đè giọng văn vì người dùng đã sửa tay");
      return json({ ok: false, reason: r.reason, message: "A human edited this voice profile, so it was not overwritten." });
    }
    await log("saved", "ok", `Đã lưu giọng văn thương hiệu (${voice.sample_phrases.length} câu trích đã kiểm chứng${dropped_quotes ? `, loại ${dropped_quotes} câu không khớp` : ""})`);
    return json({ ok: true, kind, site_id: siteId, saved: voice, dropped_quotes, queue: await queueCounts(ctx).catch(() => null), next_step: CONTINUE });
  } catch (e) {
    if (e instanceof RubricError) {
      const first = e.message.split("\n").slice(1, 3).map((l) => l.replace(/^- /, "")).join("; ");
      await log("rejected", "warn", `Kết quả bị từ chối, AI cần sửa và gửi lại: ${first}`.slice(0, 300));
      throw new ToolError(e.message);
    }
    throw e;
  }
}
