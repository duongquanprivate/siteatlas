import Link from "next/link";
import { createSessionClient } from "../../../../lib/supabase-server";
import { PAGE_TYPES } from "../../../../lib/page-types";
import PageGrid from "../../../../components/PageGrid";
import PageHeader from "../../../../components/admin/PageHeader";
import Tabs from "../../../../components/admin/Tabs";
import Pager from "../../../../components/admin/Pager";
import TypeFilter from "../../../../components/admin/TypeFilter";

export const metadata = { title: "Duyệt ảnh · Siteatlas Admin" };
const PAGE_SIZE = 48;
const POOLS = [["unqualified", "Chờ duyệt"], ["qualified", "Đã duyệt"], ["rejected", "Đã loại"]] as const;

export default async function PoolPage({ searchParams }: { searchParams: Promise<{ pool?: string; type?: string; page?: string }> }) {
  const sp = await searchParams;
  const pool = POOLS.some(([p]) => p === sp.pool) ? sp.pool! : "unqualified";
  const type = sp.type ?? "";
  const current = Math.max(1, Number(sp.page) || 1);
  const db = await createSessionClient();

  const counts = Object.fromEntries(await Promise.all(POOLS.map(async ([p]) => {
    const { count } = await db.from("pages").select("*", { count: "exact", head: true }).eq("pool", p).not("screenshot_path", "is", null);
    return [p, count ?? 0];
  })));
  let q = db.from("pages")
    .select("id, url, title, screenshot_path, mobile_path, pool, page_type, found_by, site:sites(id, title)", { count: "exact" })
    .eq("pool", pool)
    .not("screenshot_path", "is", null)
    .order("captured_at", { ascending: false })
    .range((current - 1) * PAGE_SIZE, current * PAGE_SIZE - 1);
  if (type === "none") q = q.is("page_type", null);
  else if (type) q = q.eq("page_type", type);
  const { data, count } = await q;
  const qs = (o: Record<string, string | number>) =>
    "?" + new URLSearchParams(Object.entries({ pool, type, ...o }).filter(([, v]) => v !== "" && String(v) !== "1").map(([k, v]) => [k, String(v)]));

  return (
    <>
      <PageHeader title="Duyệt ảnh" subtitle="Ảnh crawler, simulator và extension vừa chụp. Duyệt để đưa lên trang Khám phá, kèm loại trang."
        actions={counts.unqualified > 0 && <Link className="adm-btn primary lg" href="/admin/pool/review">Duyệt nhanh · {counts.unqualified} ảnh</Link>} />
      <div className="adm-toolbar">
        <Tabs items={POOLS.map(([p, l]) => ({ href: `?pool=${p}`, label: l, count: counts[p], on: pool === p }))} />
        <TypeFilter value={type} options={PAGE_TYPES as unknown as [string, string][]} />
      </div>
      {type && <p className="adm-sub">{count ?? 0} ảnh khớp bộ lọc</p>}
      <PageGrid pages={(data ?? []) as any} />
      <Pager current={current} total={Math.ceil((count ?? 0) / PAGE_SIZE)} href={(p) => qs({ page: p })} />
    </>
  );
}
