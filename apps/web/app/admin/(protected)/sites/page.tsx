import Link from "next/link";
import { createSessionClient } from "../../../../lib/supabase-server";
import { fmtDate, STATUS_LABEL } from "../../../../lib/format";

export const metadata = { title: "Website · Siteatlas Admin" };
const PAGE_SIZE = 50;

export default async function SitesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const { status, page } = await searchParams;
  const current = Math.max(1, Number(page) || 1);
  const db = await createSessionClient();
  let q = db.from("sites")
    .select("id, source, title, url, source_url, published_at, crawl_status, crawl_error, crawled_at, pages(count)", { count: "exact" })
    .order("published_at", { ascending: false, nullsFirst: false })
    .range((current - 1) * PAGE_SIZE, current * PAGE_SIZE - 1);
  if (status) q = q.eq("crawl_status", status);
  const { data, count } = await q;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const qs = (p: number) => `?${new URLSearchParams({ ...(status ? { status } : {}), page: String(p) })}`;

  return (
    <>
      <h1>Website <span className="muted">({count ?? 0})</span></h1>
      <div className="filters">
        {["", "done", "crawling", "failed", "blocked", "pending"].map((s) => (
          <Link key={s} href={s ? `?status=${s}` : "?"} className={`chip ${status === s || (!status && !s) ? "on" : ""}`}>
            {s ? STATUS_LABEL[s] : "Tất cả"}
          </Link>
        ))}
      </div>
      <table className="table">
        <thead><tr><th>Website</th><th>Nguồn</th><th>Ngày đăng</th><th>Trang</th><th>Trạng thái</th><th>Crawl lúc</th></tr></thead>
        <tbody>
          {(data ?? []).map((s: any) => (
            <tr key={s.id}>
              <td>
                <Link href={`/admin/sites/${s.id}`}><b>{s.title}</b></Link><br />
                <a href={s.url} target="_blank" rel="noreferrer" className="muted small">{s.url}</a>
              </td>
              <td><a href={s.source_url} target="_blank" rel="noreferrer">{s.source}</a></td>
              <td>{fmtDate(s.published_at)}</td>
              <td>{s.pages?.[0]?.count ?? 0}</td>
              <td><span className={`badge ${s.crawl_status}`} title={s.crawl_error ?? ""}>{STATUS_LABEL[s.crawl_status] ?? s.crawl_status}</span></td>
              <td>{fmtDate(s.crawled_at)}</td>
            </tr>
          ))}
          {!data?.length && <tr><td colSpan={6} className="muted">Chưa có website.</td></tr>}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="pager">
          {current > 1 && <Link href={qs(current - 1)}>← Trước</Link>}
          <span className="muted">Trang {current}/{totalPages}</span>
          {current < totalPages && <Link href={qs(current + 1)}>Sau →</Link>}
        </div>
      )}
    </>
  );
}
