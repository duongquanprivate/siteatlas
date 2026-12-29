import Link from "next/link";
import { createSessionClient } from "../../../lib/supabase-server";
import { fmtDate, STATUS_LABEL } from "../../../lib/format";

export const metadata = { title: "Admin · Siteatlas" };

export default async function AdminHome() {
  const db = await createSessionClient();
  const count = async (table: string, filter?: [string, string]) => {
    let q = db.from(table).select("*", { count: "exact", head: true });
    if (filter) q = q.eq(...filter);
    return (await q).count ?? 0;
  };
  const [sites, unqualified, qualified, runs] = await Promise.all([
    count("sites"),
    count("pages", ["pool", "unqualified"]),
    count("pages", ["pool", "qualified"]),
    db.from("crawl_runs").select("*").order("id", { ascending: false }).limit(10),
  ]);
  const stats = [
    ["Website", sites, "/admin/sites"],
    ["Unqualified pool", unqualified, "/admin/pool"],
    ["Đã duyệt", qualified, null],
  ] as const;

  return (
    <>
      <h1>Tổng quan</h1>
      <div className="grid3">
        {stats.map(([label, n, href]) => {
          const body = <><span className="muted">{label}</span><b>{n}</b></>;
          return href
            ? <Link key={label} href={href} className="card stat">{body}</Link>
            : <div key={label} className="card stat">{body}</div>;
        })}
      </div>

      <h2>Lần chạy crawler gần đây</h2>
      <table className="table">
        <thead><tr><th>#</th><th>Nguồn</th><th>Bắt đầu</th><th>Kết thúc</th><th>Trạng thái</th><th>Website</th><th>Trang</th></tr></thead>
        <tbody>
          {(runs.data ?? []).map((r) => (
            <tr key={r.id}>
              <td>{r.id}</td><td>{r.source}</td><td>{fmtDate(r.started_at)}</td><td>{fmtDate(r.finished_at)}</td>
              <td><span className={`badge ${r.status}`} title={r.error ?? ""}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
              <td>{r.sites_done}</td><td>{r.pages_done}</td>
            </tr>
          ))}
          {!runs.data?.length && <tr><td colSpan={7} className="muted">Chưa chạy lần nào. Chạy: <code>npm run crawl -- siteinspire</code></td></tr>}
        </tbody>
      </table>
    </>
  );
}
