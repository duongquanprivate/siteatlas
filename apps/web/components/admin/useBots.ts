"use client";
import { useCallback, useEffect, useState } from "react";
import { listBots } from "../../app/admin/bot-actions";
import { isOnline, type Bot } from "../../lib/bots";
import { BOT_EVENT } from "./LiveRefresh";
const KEY = "siteatlas.bot";
const CHOSEN = "siteatlas:bot-chosen";
/**
 * Danh sách trình duyệt (bot) đang trực tuyến, cập nhật trực tiếp, và trình duyệt được chọn để chạy.
 * `local` là bot của chính trình duyệt đang mở trang này (extension cho trang biết), nếu có cài.
 * Mặc định chọn: máy này nếu có, không thì bot rảnh đầu tiên.
 */
export function useBots() {
  const [bots, setBots] = useState<Bot[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [local, setLocal] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const refresh = useCallback(async () => { setBots(await listBots()); setNow(Date.now()); }, []);
  useEffect(() => {
    const readLocal = () => setLocal(document.documentElement.dataset.siteatlasBot ?? null);
    readLocal();
    const late = setTimeout(readLocal, 1200);   // content script có thể gắn id hơi muộn
    setPick(localStorage.getItem(KEY) ?? "");
    refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 600); };
    const poll = setInterval(() => { if (!document.hidden) refresh(); }, 15000);
    const tick = setInterval(() => setNow(Date.now()), 10000);
    const onChosen = () => setPick(localStorage.getItem(KEY) ?? "");
    window.addEventListener(BOT_EVENT, soon);
    window.addEventListener(CHOSEN, onChosen);
    return () => { clearTimeout(late); clearTimeout(timer); clearInterval(poll); clearInterval(tick); window.removeEventListener(BOT_EVENT, soon); window.removeEventListener(CHOSEN, onChosen); };
  }, [refresh]);
  const online = bots.filter((b) => isOnline(b, now));
  const effective =
    online.find((b) => b.id === pick)?.id
    ?? online.find((b) => b.id === local)?.id
    ?? online.find((b) => b.status === "idle")?.id
    ?? online[0]?.id
    ?? "";
  const choose = (id: string) => { localStorage.setItem(KEY, id); setPick(id); window.dispatchEvent(new Event(CHOSEN)); };
  return { bots, online, local, chosen: effective, choose, now, refresh, chosenBot: online.find((b) => b.id === effective) ?? null };
}
