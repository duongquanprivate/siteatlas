import Link from "next/link";
import { createSessionClient } from "../../lib/supabase-server";
const ACTIVE_MS = 20 * 60_000;   // quá lâu không có động tĩnh thì coi như AI đã dừng
const KIND: Record<string, string> = { site_analysis: "Phân tích website", brand_voice: "Giọng văn", section_analysis: "Phân loại section" };
interface Ev {
  id: number; site_id: number; kind: string | null; stage: string; level: "info" | "ok" | "warn" | "error"; message: string;
  client_name: string | null; created_at: string; sites?: { title: string } | null;
}
const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s} giây trước` : s < 3600 ? `${Math.round(s / 60)} phút trước` : `${Math.round(s / 3600)} giờ trước`;
};
/**
 * Nhật ký công việc của AI bên ngoài (MCP analyst): nhận việc, xem ảnh, tự báo tiến độ, bị từ chối, đã lưu.
 * Có siteId thì chỉ của website đó; không thì của mọi website. Trang tự làm mới nhờ LiveRefresh (bảng analyst_events).
 */
export default async function AnalystActivity({ siteId, limit = 30 }: { siteId?: number; limit?: number }) {
  const db = await createSessionClient();
  let q = db.from("analyst_events").select("id, site_id, kind, stage, level, message, client_name, created_at, sites(title)").order("id", { ascending: false }).limit(limit);
  if (siteId !== undefined) q = q.eq("site_id", siteId);
  const { data, error } = await q;
  const rows = (error ? [] : (data ?? [])) as unknown as Ev[];   // chưa chạy migration 0025 thì không hiện gì
  if (!rows.length) return null;
  // Đang làm: sự kiện mới nhất của website còn mới và chưa phải "đã lưu"
  const latest = new Map<number, Ev>();
  for (const e of rows) if (!latest.has(e.site_id)) latest.set(e.site_id, e);
  const working = [...latest.values()].filter((e) => e.stage !== "saved" && e.stage !== "skipped" && Date.now() - new Date(e.created_at).getTime() < ACTIVE_MS);
  const lead = siteId !== undefined ? working[0] : undefined;
  return (
    <section className={`scan ${lead ? "live" : "ok"}`} aria-label="Nhật ký AI bên ngoài">
      <div className="scan-head">
        <span className="scan-state"><i />{lead ? `${lead.client_name ?? "AI"} đang làm việc` : siteId !== undefined ? "AI bên ngoài: lần làm gần nhất" : working.length ? `${working.length} website đang có AI làm việc` : "AI bên ngoài: hoạt động gần đây"}</span>
        <b>MCP Analyst</b>
        {lead?.kind && <small>{KIND[lead.kind] ?? lead.kind}</small>}
      </div>
      <div className="scan-log">
        {lead && <p className="scan-now"><i />{lead.message}</p>}
        <ol className="full">
          {rows.map((e) => (
            <li key={e.id} className={e.level}>
              <time>{new Date(e.created_at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>
              <span title={ago(e.created_at)}>
                {siteId === undefined && e.sites?.title && <><Link href={`/admin/sites/${e.site_id}`}>{e.sites.title}</Link>{" · "}</>}
                {e.kind && <em>{KIND[e.kind] ?? e.kind}: </em>}{e.message}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
