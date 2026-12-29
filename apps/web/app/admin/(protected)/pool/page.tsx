import Link from "next/link";
import { createSessionClient } from "../../../../lib/supabase-server";
import { PAGE_TYPES } from "../../../../lib/page-types";
import PageGrid from "../../../../components/PageGrid";

export const metadata = { title: "Duyệt ảnh · Siteatlas Admin" };
const PAGE_SIZE = 48;
const POOLS = [["unqualified", "Chờ duyệt"], ["qualified", "Đã duyệt"], ["rejected", "Đã loại"]] as const;

export default async function PoolPage({ searchParams }: { searchParams: Promise<{ pool?: string; type?: string; page?: string }> }) {
  const sp = await searchParams;
  const pool = POOLS.some(([p]) => p === sp.pool) ? sp.pool! : "unqualified";
  const type = sp.type ?? "";
  const current = Math.max(1, Number(sp.page) || 1);

  const db = await createSessionClient();
  let q = db.from("pages")
    .select("id, url, title, screenshot_path, mobile_path, pool, page_type, found_by, site:sites(id, title)", { count: "exact" })
    .eq("pool", pool)
    .not("screenshot_path", "is", null)
    .order("captured_at", { ascending: false })
    .range((current - 1) * PAGE_SIZE, current * PAGE_SIZE - 1);
  if (type === "none") q = q.is("page_type", null);
  else if (type) q = q.eq("page_type", type);
  const { data, count } = await q;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const qs = (o: Record<string, string | number>) =>
    "?" + new URLSearchParams(Object.entries({ pool, type, ...o }).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)]));

  return (
    <>
      <h1>Duyệt ảnh <span className="muted">({count ?? 0})</span></h1>
      <div className="filters">
        {POOLS.map(([p, l]) => (
          <Link key={p} href={qs({ pool: p, page: 1 })} className={`chip ${pool === p ? "on" : ""}`}>{l}</Link>
        ))}
      </div>
      <form className="filters" action="">
        <input type="hidden" name="pool" value={pool} />
        <select name="type" defaultValue={type}>
          <option value="">Mọi loại trang</option>
          <option value="none">Chưa phân loại</option>
          {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn sm ghost">Lọc</button>
      </form>
      <PageGrid pages={(data ?? []) as any} />
      {totalPages > 1 && (
        <div className="pager">
          {current > 1 && <Link href={qs({ page: current - 1 })}>← Trước</Link>}
          <span className="muted">Trang {current}/{totalPages}</span>
          {current < totalPages && <Link href={qs({ page: current + 1 })}>Sau →</Link>}
        </div>
      )}
    </>
  );
}
