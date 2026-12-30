"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
/** Sự kiện báo lượt quét thay đổi: ScanProgress nghe để cập nhật ngay, không chờ vòng hỏi lại. */
export const SCAN_EVENT = "siteatlas:scan-changed";
/** Sự kiện báo trình duyệt (bot) hoặc lệnh thay đổi: danh sách bot và ô chọn "Chạy trên" nghe để cập nhật ngay. */
export const BOT_EVENT = "siteatlas:bots-changed";
const TABLES = ["sites", "pages", "scan_jobs", "app_settings", "bots", "bot_commands", "analyst_events"] as const;
const MIN_GAP = 2500;   // làm mới dữ liệu tối đa mỗi 2,5 giây dù có nhiều thay đổi liên tiếp (đang quét ghi rất nhiều dòng)
const QUIET = 700;      // gom các thay đổi dồn dập: đợi yên 0,7 giây rồi mới làm mới
/**
 * Dữ liệu các trang admin cập nhật trực tiếp: lắng nghe thay đổi của sites, pages, scan_jobs, app_settings qua Supabase Realtime
 * rồi làm mới phần dữ liệu đang hiển thị (không tải lại trang, ô đang nhập và vị trí cuộn được giữ nguyên).
 * Mất kết nối thì tự thử lại và làm mới theo chu kỳ; quay lại tab cũng làm mới ngay.
 */
export default function LiveRefresh({ url, anonKey }: { url: string; anonKey: string }) {
  const router = useRouter();
  const path = usePathname();
  const [state, setState] = useState<"connecting" | "live" | "offline">("connecting");
  const [busy, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef(0);
  // Duyệt nhanh tự quản lý hàng đợi ảnh trong bộ nhớ, không làm mới chen vào lúc đang duyệt.
  const paused = path.startsWith("/admin/pool/review");
  const schedule = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(QUIET, MIN_GAP - (Date.now() - last.current));
    timer.current = setTimeout(() => {
      timer.current = undefined;
      last.current = Date.now();
      startTransition(() => router.refresh());
    }, wait);
  }, [router]);
  useEffect(() => {
    if (paused) return;
    let alive = true;
    const sb = createBrowserClient(url, anonKey);
    const channel = sb.channel("admin-live");
    for (const table of TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
        // Lượt quét: đẩy thẳng dòng mới tới thẻ tiến độ (cập nhật tức thì, không chờ gọi server)
        if (table === "scan_jobs") window.dispatchEvent(new CustomEvent(SCAN_EVENT, { detail: payload }));
        // Bot báo mặt mỗi ~25 giây: chỉ báo cho thành phần quan tâm, không làm mới cả trang
        if (table === "bots" || table === "bot_commands") { window.dispatchEvent(new Event(BOT_EVENT)); return; }
        schedule();
      });
    }
    (async () => {
      // Gắn phiên đăng nhập admin vào kênh TRƯỚC khi đăng ký: nếu không, Realtime coi là người ẩn danh và lọc mất các bảng chỉ admin được đọc
      const { data } = await sb.auth.getSession();
      if (!alive) return;
      if (data.session?.access_token) await sb.realtime.setAuth(data.session.access_token);
      channel.subscribe((s) => {
        setState(s === "SUBSCRIBED" ? "live" : s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED" ? "offline" : "connecting");
        if (s === "SUBSCRIBED") schedule(); // đồng bộ bù: thay đổi xảy ra lúc đang kết nối (hoặc vừa nối lại) không bị bỏ sót
      });
    })();
    // Token được làm mới định kỳ: cập nhật cho kênh để không bị ngắt quyền giữa chừng
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => { if (session?.access_token) sb.realtime.setAuth(session.access_token); });
    return () => { alive = false; sub.subscription.unsubscribe(); sb.removeChannel(channel); sb.realtime.disconnect(); };
  }, [url, anonKey, paused, schedule]);
  useEffect(() => {
    if (paused) return;
    // Phòng khi mất kết nối: làm mới theo chu kỳ (thưa khi đã có realtime) và ngay khi quay lại tab
    const t = setInterval(() => { if (!document.hidden) schedule(); }, state === "live" ? 60_000 : 15_000);
    const onVisible = () => { if (!document.hidden) schedule(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [paused, state, schedule]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (paused) return null;
  return (
    <div className={`live-pill ${busy ? "busy" : state}`} role="status" aria-live="polite" title="Dữ liệu tự cập nhật, không cần tải lại trang">
      <i />{busy ? "Đang cập nhật…" : state === "live" ? "Trực tiếp" : state === "offline" ? "Mất kết nối · tự thử lại" : "Đang kết nối…"}
    </div>
  );
}
