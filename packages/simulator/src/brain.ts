// AI quyết định bước tiếp theo dựa trên ảnh màn hình đã đánh số.
import Anthropic from "@anthropic-ai/sdk";
import type { Candidate } from "./overlay.js";

export type Decision =
  | { action: "click"; index: number; reason: string; capture_state: boolean }
  | { action: "scroll_down" | "scroll_up" | "back" | "done"; reason: string; capture_state: boolean };

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5";
const client = new Anthropic(); // đọc ANTHROPIC_API_KEY

const SYSTEM = `Bạn điều khiển một trình duyệt để khám phá giao diện một website, giống một UI designer đi tham khảo.
Mục tiêu: tìm càng nhiều TRANG và TRẠNG THÁI UI khác nhau càng tốt (trang con, menu mở, modal, tab, dropdown, carousel, hover state).
Quy tắc:
- Ưu tiên link nội bộ CHƯA ghé thăm, và các loại trang mới (about, pricing, product, case study, contact...).
- Không chọn link ra domain khác, đăng nhập, đăng ký, giỏ hàng, thanh toán, tải file, mạng xã hội, mailto/tel.
- Không lặp lại cùng một loại trang nhiều lần (vd. 10 bài blog).
- Cuộn xuống khi phần dưới trang có thể còn link hoặc section chưa thấy.
- capture_state = true khi màn hình hiện tại đang hiển thị trạng thái UI đáng lưu mà ảnh chụp trang bình thường không có
  (menu/modal/dropdown đang mở, tab khác được chọn). Trang vừa tải bình thường thì false (đã tự chụp).
- Chọn "done" khi không còn gì mới đáng khám phá.
Ô hồng có số là phần tử bấm được. Trả lời bằng tool decide. reason viết ngắn bằng tiếng Việt.`;

const tool: Anthropic.Tool = {
  name: "decide",
  description: "Chọn hành động tiếp theo",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["click", "scroll_down", "scroll_up", "back", "done"] },
      index: { type: "integer", description: "Số trên ô hồng, bắt buộc khi action = click" },
      reason: { type: "string" },
      capture_state: { type: "boolean" },
    },
    required: ["action", "reason", "capture_state"],
  },
};

export async function decide(input: {
  screenshot: Buffer;
  url: string;
  candidates: Candidate[];
  visited: string[];
  history: string[];
  scroll: { y: number; max: number };
}): Promise<Decision> {
  const list = input.candidates
    .map((c) => `${c.index}. <${c.tag}${c.role ? ` role=${c.role}` : ""}> "${c.text}"${c.href ? ` → ${c.href}` : ""}`)
    .join("\n");
  const text = [
    `URL hiện tại: ${input.url}`,
    `Vị trí cuộn: ${Math.round(input.scroll.y)}/${Math.round(input.scroll.max)}px`,
    `Đã ghé (${input.visited.length}):\n${input.visited.slice(-40).join("\n")}`,
    `Các bước gần đây:\n${input.history.slice(-8).join("\n") || "(chưa có)"}`,
    `Phần tử bấm được:\n${list || "(không có trên màn hình này)"}`,
  ].join("\n\n");

  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 400,
    system: SYSTEM,
    tools: [tool],
    tool_choice: { type: "tool", name: "decide" },
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: input.screenshot.toString("base64") } },
        { type: "text", text },
      ],
    }],
  });
  const use = res.content.find((b) => b.type === "tool_use");
  const d = (use as Anthropic.ToolUseBlock | undefined)?.input as Decision & { index?: number } | undefined;
  if (!d) return { action: "done", reason: "AI không trả lời", capture_state: false };
  if (d.action === "click" && !input.candidates.some((c) => c.index === d.index)) {
    return { action: "scroll_down", reason: `AI chọn số không tồn tại (${d.index})`, capture_state: false };
  }
  return d;
}
