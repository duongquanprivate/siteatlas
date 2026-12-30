import { getBotCommand, sendBotCommand } from "../app/admin/bot-actions";
import type { BotKind } from "./bots";
export interface RunSpec {
  chosen: string;                       // bot được chọn ("" = chưa có bot nào trực tuyến)
  local: string | null;                 // bot của chính trình duyệt đang mở trang này
  localUrl: string;                     // URL kèm dấu hiệu để extension trên máy NÀY tự chạy
  kind: BotKind;
  payload: Record<string, unknown>;     // dữ liệu lệnh gửi cho máy KHÁC
  onMsg: (m: { ok: boolean; text: string } | null) => void;
}
/**
 * Chạy việc quét trên trình duyệt đã chọn.
 * - Máy này (hoặc chưa có bot nào kết nối, để extension bản cũ vẫn dùng được): mở tab ngay.
 * - Máy khác: gửi lệnh, extension bên đó nhận qua realtime rồi tự mở tab; theo dõi tới khi nhận lệnh.
 */
export async function runOnBot({ chosen, local, localUrl, kind, payload, onMsg }: RunSpec): Promise<boolean> {
  if (!chosen || chosen === local) {
    if (!window.open(localUrl, "_blank")) { onMsg({ ok: false, text: "Trình duyệt chặn mở tab mới. Hãy cho phép popup cho trang này." }); return false; }
    onMsg({ ok: true, text: "Đã mở tab mới trên máy này. Extension tự quét, xong tab tự đóng. Cần extension bản mới nhất và đã đăng nhập." });
    return true;
  }
  onMsg({ ok: true, text: "Đang gửi lệnh…" });
  const sent = await sendBotCommand(chosen, kind, payload);
  if (!sent.ok) { onMsg({ ok: false, text: sent.error }); return false; }
  onMsg({ ok: true, text: `Đã gửi lệnh tới “${sent.botName}”. Đang chờ trình duyệt đó nhận…` });
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const c = await getBotCommand(sent.id);
    if (!c) continue;
    if (c.status === "failed") { onMsg({ ok: false, text: `“${sent.botName}” không chạy được: ${c.result ?? "lỗi không rõ"}` }); return false; }
    if (c.status === "done") { onMsg({ ok: true, text: `“${sent.botName}” đã nhận lệnh và mở tab quét. Theo dõi tiến độ ngay ở thẻ bên dưới.` }); return true; }
    if (c.status === "claimed") onMsg({ ok: true, text: `“${sent.botName}” đã nhận lệnh, đang mở trang…` });
  }
  onMsg({ ok: false, text: `“${sent.botName}” chưa phản hồi sau 30 giây. Có thể Chrome trên máy đó đã tắt hoặc extension chưa đăng nhập.` });
  return false;
}
