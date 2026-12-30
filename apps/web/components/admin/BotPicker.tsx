"use client";
import Link from "next/link";
import { useBots } from "./useBots";
/** Ô chọn "Chạy trên": trình duyệt nào sẽ chạy bot quét (máy này hoặc máy khác đang mở Chrome có extension). */
export default function BotPicker({ bots }: { bots: ReturnType<typeof useBots> }) {
  const { online, local, chosen, choose } = bots;
  if (!online.length) {
    return <Link href="/admin/bots" className="bot-none" title="Chưa có Chrome nào có extension đang mở và đã đăng nhập">Chưa có trình duyệt trực tuyến</Link>;
  }
  return (
    <label className="bot-pick" title="Trình duyệt sẽ chạy bot quét">
      <i className={online.find((b) => b.id === chosen)?.status === "busy" ? "busy" : "on"} />
      <select value={chosen} onChange={(e) => choose(e.target.value)} aria-label="Chạy trên trình duyệt">
        {online.map((b) => (
          <option key={b.id} value={b.id}>{b.id === local ? "Máy này · " : ""}{b.name}{b.status === "busy" ? " (đang bận)" : ""}</option>
        ))}
      </select>
    </label>
  );
}
