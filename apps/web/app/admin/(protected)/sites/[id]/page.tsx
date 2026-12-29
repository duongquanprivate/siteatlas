import Link from "next/link";
import { notFound } from "next/navigation";
import { createSessionClient } from "../../../../../lib/supabase-server";
import { fmtDate, STATUS_LABEL } from "../../../../../lib/format";
import PageGrid from "../../../../../components/PageGrid";

export default async function SiteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createSessionClient();
  const { data: site } = await db.from("sites").select("*").eq("id", Number(id)).maybeSingle();
  if (!site) notFound();
  const { data: pages } = await db.from("pages")
    .select("id, url, title, screenshot_path, mobile_path, pool, page_type, found_by")
    .eq("site_id", site.id).order("depth").order("id");

  return (
    <>
      <p><Link href="/admin/sites" className="muted">← Website</Link></p>
      <h1>{site.title}</h1>
      <p className="muted">
        <a href={site.url} target="_blank" rel="noreferrer">{site.url}</a> · <a href={site.source_url} target="_blank" rel="noreferrer">{site.source}</a>
        {" · "}Đăng {fmtDate(site.published_at)} · <span className={`badge ${site.crawl_status}`}>{STATUS_LABEL[site.crawl_status]}</span>
      </p>
      {site.crawl_error && <p className="error">{site.crawl_error}</p>}
      <h2>{pages?.length ?? 0} trang</h2>
      <PageGrid pages={pages ?? []} />
    </>
  );
}
