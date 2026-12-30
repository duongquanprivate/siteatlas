// Lớp gọi AI dùng chung: Gemini, OpenAI, DeepSeek. Chọn nhà cung cấp, model và nhập API key ở Admin → Cài đặt AI.
// Cài đặt lưu ở app_settings (key = 'ai', chỉ admin đọc được). Chưa nhập key thì dùng biến môi trường *_API_KEY.
import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_PROVIDERS, DEFAULT_MODEL, isProvider, type Provider } from "./ai-models";

export interface AiSettings {
  provider: Provider;
  fallback: Provider | null;                 // dự phòng: thử nhà cung cấp này khi nhà chính lỗi (hết tiền, sai key, quá tải)
  models: Record<Provider, string>;
  keys: Partial<Record<Provider, string>>;
}
const ENV_KEY: Record<Provider, string> = { gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", deepseek: "DEEPSEEK_API_KEY" };
const BASE_URL: Record<Exclude<Provider, "gemini">, string> = { openai: "https://api.openai.com/v1", deepseek: "https://api.deepseek.com" };

export const defaultSettings = (): AiSettings => ({
  provider: "gemini", fallback: null,
  models: { gemini: process.env.GEMINI_MODEL ?? DEFAULT_MODEL.gemini, openai: DEFAULT_MODEL.openai, deepseek: DEFAULT_MODEL.deepseek },
  keys: {},
});
/** Gộp dữ liệu lưu trong DB với mặc định, bỏ giá trị không hợp lệ. */
export function normalizeSettings(raw: unknown): AiSettings {
  const d = defaultSettings();
  const v = (raw ?? {}) as Partial<AiSettings>;
  if (isProvider(v.provider)) d.provider = v.provider;
  if (isProvider(v.fallback) && v.fallback !== d.provider) d.fallback = v.fallback;
  for (const p of AI_PROVIDERS) {
    const m = v.models?.[p];
    if (typeof m === "string" && /^[\w.:/-]{1,80}$/.test(m)) d.models[p] = m;
    const k = v.keys?.[p];
    if (typeof k === "string" && k.trim()) d.keys[p] = k.trim();
  }
  return d;
}
export const keyOf = (s: AiSettings, p: Provider) => s.keys[p] || process.env[ENV_KEY[p]] || "";

// Cài đặt được nạp từ DB bởi primeAi(db) ở đầu mỗi việc cần AI (server action, API route) và giữ trong bộ nhớ vài giây.
const TTL = 15_000;
let cache: { at: number; settings: AiSettings } | null = null;
export const invalidateAi = () => { cache = null; };
export async function loadAiSettings(db: SupabaseClient): Promise<AiSettings> {
  const { data, error } = await db.from("app_settings").select("value").eq("key", "ai").maybeSingle();
  if (error && !/app_settings/.test(error.message)) throw new Error(error.message);
  return normalizeSettings(data?.value);
}
export async function primeAi(db: SupabaseClient): Promise<AiSettings> {
  if (cache && Date.now() - cache.at < TTL) return cache.settings;
  const settings = await loadAiSettings(db).catch(() => cache?.settings ?? defaultSettings());
  cache = { at: Date.now(), settings };
  return settings;
}

export type AiPart = { text: string } | { image: { mimeType: string; data: string } }; // data = base64
export interface AiRequest {
  system: string;
  parts: AiPart[];
  schema: object;          // JSON Schema của kết quả
  temperature?: number;
}
export interface AiResult { text: string; provider: Provider; model: string }
class AiHttpError extends Error { constructor(msg: string, public status: number) { super(msg); } }

const QUOTA = /insufficient|quota|balance|billing|credit|payment|exceeded your current/i;
const retryable = (e: unknown) => {
  const m = (e as Error).message ?? "";
  if (e instanceof AiHttpError) return [500, 502, 503, 504].includes(e.status) || (e.status === 429 && !QUOTA.test(m));
  return /"code":\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/.test(m) && !QUOTA.test(m);
};
async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries || !retryable(e)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** (i - 1)));
    }
  }
}
/** Bỏ rào ```json và phần thừa quanh JSON (model không có chế độ JSON chặt hay thêm). */
export function cleanJson(text: string): string {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

const gemClients = new Map<string, GoogleGenAI>();
async function callGemini(key: string, model: string, r: AiRequest): Promise<string> {
  let ai = gemClients.get(key);
  if (!ai) gemClients.set(key, (ai = new GoogleGenAI({ apiKey: key })));
  const res = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: r.parts.map((p) => ("text" in p ? { text: p.text } : { inlineData: { mimeType: p.image.mimeType, data: p.image.data } })) }],
    config: { systemInstruction: r.system, responseMimeType: "application/json", responseJsonSchema: r.schema, temperature: r.temperature ?? 0.2 },
  });
  if (!res.text) throw new Error("Gemini không trả về nội dung");
  return res.text;
}
/** OpenAI và DeepSeek dùng chung định dạng chat/completions. */
async function callChat(provider: "openai" | "deepseek", key: string, model: string, r: AiRequest): Promise<string> {
  const system = `${r.system}\n\nTrả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm chữ nào khác) đúng theo JSON Schema sau:\n${JSON.stringify(r.schema)}`;
  const content = r.parts.map((p) => ("text" in p ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${p.image.mimeType};base64,${p.image.data}` } }));
  const body: Record<string, unknown> = {
    model,
    messages: [{ role: "system", content: system }, { role: "user", content }],
    response_format: { type: "json_object" },
  };
  // DeepSeek: tắt chế độ suy nghĩ (mặc định bật, tốn token và chậm). OpenAI: không gửi temperature vì dòng model suy luận không nhận.
  if (provider === "deepseek") { body.thinking = { type: "disabled" }; body.temperature = r.temperature ?? 0.2; }
  const res = await fetch(`${BASE_URL[provider]}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiHttpError(j?.error?.message ?? j?.message ?? `HTTP ${res.status}`, res.status);
  const text = j?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error(`${provider} không trả về nội dung`);
  return text;
}
function explain(provider: Provider, model: string, e: unknown): Error {
  const m = (e as Error).message ?? String(e);
  const st = e instanceof AiHttpError ? e.status : 0;
  let hint = "";
  if (st === 401 || st === 403 || /API key (not valid|expired)|invalid.*api.?key|permission_denied/i.test(m)) hint = " → API key sai hoặc không có quyền.";
  else if (st === 402 || QUOTA.test(m)) hint = " → hết tiền hoặc hết hạn mức, hãy nạp thêm hoặc đổi nhà cung cấp.";
  else if (st === 404 || /not found|does not exist|model_not_found/i.test(m)) hint = " → model không tồn tại hoặc tài khoản chưa dùng được model này.";
  return new Error(`AI ${provider}/${model}: ${m.slice(0, 300)}${hint}`);
}
async function runOn(provider: Provider, s: AiSettings, r: AiRequest): Promise<AiResult> {
  const key = keyOf(s, provider);
  const model = s.models[provider];
  if (!key) throw new Error(`Chưa có API key ${provider}. Vào Admin → Cài đặt AI để nhập.`);
  try {
    const text = await withRetry(() => (provider === "gemini" ? callGemini(key, model, r) : callChat(provider, key, model, r)));
    return { text: cleanJson(text), provider, model };
  } catch (e) { throw explain(provider, model, e); }
}
/** Gọi AI theo cài đặt hiện tại; lỗi thì thử nhà cung cấp dự phòng (nếu có). Kết quả là chuỗi JSON. */
export async function generateJson(r: AiRequest, override?: { settings?: AiSettings }): Promise<AiResult> {
  const s = override?.settings ?? cache?.settings ?? defaultSettings();
  try {
    return await runOn(s.provider, s, r);
  } catch (e) {
    const fb = s.fallback;
    if (!fb || !keyOf(s, fb)) throw e;
    try { return await runOn(fb, s, r); }
    catch (e2) { throw new Error(`${(e as Error).message}\nDự phòng cũng lỗi: ${(e2 as Error).message}`); }
  }
}
/** Dùng cho nút "Kiểm tra": gọi một lệnh nhỏ (có ảnh) bằng đúng nhà cung cấp, model và key đang chọn. */
export async function testProvider(provider: Provider, s: AiSettings) {
  const t0 = Date.now();
  // PNG 1x1 đỏ: kiểm tra model nhận được ảnh
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const res = await runOn(provider, { ...s, fallback: null }, {
    system: "Trả lời bằng JSON.",
    parts: [{ image: { mimeType: "image/png", data: png } }, { text: 'Ảnh này có bao nhiêu pixel? Trả {"ok": true, "answer": "<một từ>"}.' }],
    schema: { type: "object", properties: { ok: { type: "boolean" }, answer: { type: "string" } }, required: ["ok"] },
    temperature: 0,
  });
  JSON.parse(res.text);
  return { ms: Date.now() - t0, model: res.model };
}
