import Link from "next/link";
import { notFound } from "next/navigation";
import { createSessionClient } from "../../../../../lib/supabase-server";
import { fmtDate } from "../../../../../lib/format";
import PageGrid from "../../../../../components/PageGrid";
import PageHeader from "../../../../../components/admin/PageHeader";
import Status from "../../../../../components/admin/Status";
import SiteProfile from "../../../../../components/admin/SiteProfile";
import BrandVoice from "../../../../../components/admin/BrandVoice";
import ScanProgress from "../../../../../components/admin/ScanProgress";
import SiteAnalysis from "../../../../../components/admin/SiteAnalysis";
import DeleteSiteButton from "../../../../../components/admin/DeleteSiteButton";
import Icon from "../../../../../components/admin/Icon";

export default async function SiteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createSessionClient();
  const { data: site } = await db.from("sites").select("*").eq("id", Number(id)).maybeSingle();
  if (!site) notFound();
  const { data: pages } = await db.from("pages")
    .select("id, url, title, screenshot_path, mobile_path, pool, page_type, found_by")
    .eq("site_id", site.id).order("depth").order("id");
  const list = pages ?? [];
  // Số trang đã có chữ để AI học giọng văn (0 nếu chưa chạy migration 0016)
  const { count: copyCount } = await db.from("pages").select("id", { count: "exact", head: true }).eq("site_id", site.id).not("copy", "is", null);
  const by = (p: string) => list.filter((x) => x.pool === p).length;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/sites", label: "Website" }}
        title={site.title}
        subtitle={<><Status value={site.crawl_status} /> · {new URL(site.url).hostname} · Đăng {fmtDate(site.published_at)}</>}
        actions={<>
          <a className="adm-btn" href={site.source_url} target="_blank" rel="noreferrer">{site.source}<Icon name="external" size={13} /></a>
          <a className="adm-btn" href={site.url} target="_blank" rel="noreferrer">Mở website<Icon name="external" size={13} /></a>
          <a className="adm-btn primary" href={`${site.url.split("#")[0]}#siteatlas-scan=20`} target="_blank" rel="noreferrer" title="Mở website, extension tự quét tối đa 20 trang, AI phân tích và tự duyệt"><Icon name="refresh" size={14} />Quét lại website</a>
          <DeleteSiteButton variant="button" siteId={site.id} title={site.title} pages={list.length} redirectTo="/admin/sites" />
          {by("unqualified") > 0 && <Link className="adm-btn primary" href={`/admin/pool/review?site=${site.id}`}>Duyệt nhanh · {by("unqualified")}</Link>}
        </>}
      />
      {site.crawl_error && <p className="adm-alert err">{site.crawl_error}</p>}
      <section className="adm-stats sm">
        <div className="adm-stat"><span className="label">Tổng trang</span><b>{list.length}</b></div>
        <div className="adm-stat"><span className="label">Chờ duyệt</span><b>{by("unqualified")}</b></div>
        <div className="adm-stat"><span className="label">Đã duyệt</span><b>{by("qualified")}</b></div>
      </section>
      <ScanProgress siteId={site.id} />
      <SiteAnalysis siteId={site.id} title={site.title} url={site.url} initial={((site as { ai_analysis?: unknown }).ai_analysis ?? null) as never} hasImages={list.some((p) => p.screenshot_path)} />
      <BrandVoice siteId={site.id} initial={((site as { voice?: unknown }).voice ?? null) as never} pagesWithCopy={copyCount ?? 0} />
      <SiteProfile profile={(site as { profile?: unknown }).profile as never} />
      <PageGrid pages={list} showSite={false} />
    </>
  );
}
