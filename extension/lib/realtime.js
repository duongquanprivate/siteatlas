// Ứng dụng khách Supabase Realtime tối giản (giao thức Phoenix) cho service worker: nghe INSERT của một bảng theo bộ lọc.
// Kết nối WebSocket đang mở và nhịp tim 25 giây giữ service worker không bị Chrome tắt khi rảnh.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";
import { accessToken } from "./supabase.js";
export function connectRealtime({ topic, table, filter, onInsert, onState }) {
  const full = `realtime:${topic}`;
  const url = `${SUPABASE_URL.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${SUPABASE_ANON_KEY}&vsn=1.0.0`;
  let ws = null, hb = null, tokenTimer = null, retry = 0, closed = false, ref = 0;
  const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const teardown = () => { clearInterval(hb); clearInterval(tokenTimer); hb = tokenTimer = null; };
  const again = () => {
    if (closed) return;
    teardown();
    onState?.("offline");
    setTimeout(open, Math.min(30000, 1000 * 2 ** Math.min(retry++, 5)));   // thử lại thưa dần, tối đa 30 giây
  };
  async function open() {
    if (closed) return;
    let token;
    try { token = await accessToken(); } catch { return again(); }
    try { ws = new WebSocket(url); } catch { return again(); }
    ws.onopen = () => {
      retry = 0;
      const join = String(++ref);
      send({ topic: full, event: "phx_join", ref: join, join_ref: join, payload: {
        config: { broadcast: { ack: false, self: false }, presence: { key: "" }, postgres_changes: [{ event: "INSERT", schema: "public", table, filter }], private: false },
        access_token: token,
      } });
      hb = setInterval(() => send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ref) }), 25000);
      // token Supabase hết hạn sau ~1 giờ: làm mới cho kênh trước khi hết hạn
      tokenTimer = setInterval(async () => {
        try { send({ topic: full, event: "access_token", payload: { access_token: await accessToken() }, ref: String(++ref) }); } catch { /* đăng xuất */ }
      }, 20 * 60 * 1000);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic === full && m.event === "phx_reply") onState?.(m.payload?.status === "ok" ? "live" : "error");
      else if (m.event === "postgres_changes") { const d = m.payload?.data; if (d?.type === "INSERT" && d.record) onInsert?.(d.record); }
      else if (m.topic === full && (m.event === "phx_error" || m.event === "phx_close")) ws.close();
    };
    ws.onclose = again;
    ws.onerror = () => { try { ws.close(); } catch { /* đã đóng */ } };
  }
  open();
  return { close() { closed = true; teardown(); try { ws?.close(); } catch { /* đã đóng */ } } };
}
