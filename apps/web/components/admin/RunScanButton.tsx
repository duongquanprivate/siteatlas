"use client";
import { useState } from "react";
import { runOnBot } from "../../lib/run-on-bot";
import BotPicker from "./BotPicker";
import Icon from "./Icon";
import { useBots } from "./useBots";
/** Nút "Quét lại website" trên trang chi tiết: chọn trình duyệt chạy rồi quét tối đa `pages` trang. */
export default function RunScanButton({ url, pages = 20 }: { url: string; pages?: number }) {
  const bots = useBots();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const go = async () => {
    setBusy(true);
    const u = new URL(url); u.hash = `siteatlas-scan=${pages}`;
    const plain = new URL(url); plain.hash = "";
    await runOnBot({ chosen: bots.chosen, local: bots.local, localUrl: u.href, kind: "scan", payload: { url: plain.href, pages }, onMsg: setMsg });
    setBusy(false);
  };
  return (
    <>
      <BotPicker bots={bots} />
      <button type="button" className="adm-btn primary" disabled={busy} onClick={go} title={`Quét lại tối đa ${pages} trang, AI phân tích và tự duyệt`}>
        <Icon name="refresh" size={14} />{busy ? "Đang gửi…" : "Quét lại website"}
      </button>
      {msg && <span className={`bot-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</span>}
    </>
  );
}
