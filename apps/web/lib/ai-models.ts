// Nhà cung cấp và model rẻ để chọn trong Cài đặt AI. Dùng được cả ở client (không import server-only).
// Giá tham khảo mỗi 1 triệu token (vào / ra), theo trang giá của từng hãng. Có thể nhập model khác bằng ô "Model khác".
export const AI_PROVIDERS = ["gemini", "openai", "deepseek"] as const;
export type Provider = (typeof AI_PROVIDERS)[number];
export const isProvider = (v: unknown): v is Provider => typeof v === "string" && (AI_PROVIDERS as readonly string[]).includes(v);
export const PROVIDER_LABEL: Record<Provider, string> = { gemini: "Google Gemini", openai: "OpenAI", deepseek: "DeepSeek" };
export const KEY_LINK: Record<Provider, string> = {
  gemini: "https://aistudio.google.com/apikey",
  openai: "https://platform.openai.com/api-keys",
  deepseek: "https://platform.deepseek.com/api_keys",
};
export const MODEL_PRESETS: Record<Provider, { id: string; label: string }[]> = {
  gemini: [
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite · vào $0.30, có ảnh (đang dùng)" },
    { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite · vào $0.25, rẻ hơn, có ảnh" },
  ],
  openai: [
    { id: "gpt-6-luna", label: "GPT-6 Luna · $0.10 / $0.50, có ảnh" },
    { id: "gpt-4o-mini", label: "GPT-4o mini · $0.15 / $0.60, có ảnh" },
    { id: "gpt-5.4-nano", label: "GPT-5.4 nano · $0.20 / $1.25, có ảnh" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini · $0.40 / $1.60, có ảnh" },
  ],
  deepseek: [
    { id: "deepseek-flash", label: "DeepSeek Flash · $0.15–0.30 / $0.6–1.2, có ảnh" },
  ],
};
export const DEFAULT_MODEL: Record<Provider, string> = { gemini: "gemini-3.5-flash-lite", openai: "gpt-4o-mini", deepseek: "deepseek-flash" };
