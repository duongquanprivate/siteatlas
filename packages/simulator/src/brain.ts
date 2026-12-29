// AI (Gemini) quyết định bước tiếp theo dựa trên ảnh màn hình đã đánh số.
import { GoogleGenAI } from "@google/genai";
import type { Candidate } from "./overlay.js";

export type Decision =
  | { action: "click"; index: number; reason: string; capture_after: boolean }
  | { action: "scroll_down" | "scroll_up" | "back" | "done"; reason: string; capture_after: boolean };

export const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
let ai: GoogleGenAI | undefined;
const client = () => (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));

const SYSTEM = `Bạn điều khiển một trình duyệt để khám phá giao diện một website, giống một UI designer đi tham khảo.
Mục tiêu: tìm càng nhiều TRANG và TRẠNG THÁI UI khác nhau càng tốt (trang con, menu mở, modal, tab, dropdown, carousel).
Quy tắc:
- Ưu tiên link nội bộ CHƯA ghé thăm, và các loại trang mới (about, pricing, product, case study, contact...).
- Không chọn link ra domain khác, đăng nhập, đăng ký, giỏ hàng, thanh toán, tải file, mạng xã hội, mailto/tel.
- Không lặp lại cùng một loại trang nhiều lần (vd. 10 bài blog).
- Bạn CHỈ thấy phần màn hình hiện tại. Trang mới vào: nếu "Còn chưa xem bên dưới" > 0 thì cuộn xuống từng màn hình
  cho tới cuối trang (để thấy hết các section, link, footer) rồi mới rời trang. Không cuộn khi đã ở cuối trang
  hoặc khi "Các bước gần đây" báo không cuộn được.
- capture_after = true khi cú bấm sẽ MỞ một trạng thái UI trên cùng trang (menu, modal, dropdown, tab, accordion,
  panel). Hệ thống sẽ chụp màn hình SAU khi bấm. Bấm link sang trang khác thì false (trang mới tự được chụp).
- Không bấm lại một nút đã mở trạng thái trước đó (xem "Các bước gần đây"), trừ khi cần đóng nó để tiếp tục.
- Chọn "done" khi không còn gì mới đáng khám phá.
Ô hồng có số là phần tử bấm được. index là số trên ô hồng (bắt buộc khi action = "click").
reason viết ngắn bằng tiếng Việt.`;

const SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["click", "scroll_down", "scroll_up", "back", "done"] },
    index: { type: "integer" },
    reason: { type: "string" },
    capture_after: { type: "boolean" },
  },
  required: ["action", "reason", "capture_after"],
};

/** Thử lại khi Gemini quá tải (503) hoặc chạm giới hạn (429). */
async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = (e as Error).message;
      if (i >= tries || !/"code":\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/.test(msg)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** (i - 1)));
    }
  }
}

export async function decide(input: {
  screenshot: Buffer;
  url: string;
  candidates: Candidate[];
  visited: string[];
  history: string[];
  scroll: { y: number; max: number; target: string };
}): Promise<Decision> {
  const list = input.candidates
    .map((c) => `${c.index}. <${c.tag}${c.role ? ` role=${c.role}` : ""}> "${c.text}"${c.href ? ` → ${c.href}` : ""}`)
    .join("\n");
  const text = [
    `URL hiện tại: ${input.url}`,
    input.scroll.target === "none"
      ? "Trang này không cuộn dọc được."
      : `Vị trí cuộn: ${Math.round(input.scroll.y)}/${Math.round(input.scroll.max)}px. Còn chưa xem bên dưới: ${Math.max(0, Math.round(input.scroll.max - input.scroll.y))}px`,
    `Đã ghé (${input.visited.length}):\n${input.visited.slice(-40).join("\n")}`,
    `Các bước gần đây:\n${input.history.slice(-8).join("\n") || "(chưa có)"}`,
    `Phần tử bấm được:\n${list || "(không có trên màn hình này)"}`,
  ].join("\n\n");

  const res = await withRetry(() => client().models.generateContent({
    model: MODEL,
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType: "image/jpeg", data: input.screenshot.toString("base64") } },
        { text },
      ],
    }],
    config: {
      systemInstruction: SYSTEM,
      responseMimeType: "application/json",
      responseJsonSchema: SCHEMA,
      temperature: 0.4,
    },
  }));
  const d = JSON.parse(res.text ?? "null") as (Decision & { index?: number }) | null;

  if (!d?.action) return { action: "done", reason: "AI không trả lời", capture_after: false };
  if (d.action === "click" && !input.candidates.some((c) => c.index === d.index)) {
    return { action: "scroll_down", reason: `AI chọn số không tồn tại (${d.index})`, capture_after: false };
  }
  return d;
}
