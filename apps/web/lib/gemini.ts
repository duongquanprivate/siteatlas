import "server-only";
import { GoogleGenAI } from "@google/genai";
export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
let ai: GoogleGenAI | undefined;
export const gemini = () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Thiếu biến môi trường GEMINI_API_KEY");
  return (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));
};
/** Thử lại khi Gemini quá tải (503) hoặc chạm giới hạn (429). */
export async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries || !/"code":\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** (i - 1)));
    }
  }
}
/** Chạy fn cho từng phần tử, tối đa `limit` việc cùng lúc. */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
