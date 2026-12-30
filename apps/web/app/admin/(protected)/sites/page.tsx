import Link from "next/link";
import { createSessionClient } from "../../../../lib/supabase-server";
import { DEFAULT_AUTOMATION, type Automation } from "../../../../lib/automation";
import { getIntegration as getSiteinspire } from "../../../../lib/siteinspire";
import { fmtDate, STATUS_LABEL } from "../../../../lib/format";
import PageHeader from "../../../../components/admin/PageHeader";
import Tabs from "../../../../components/admin/Tabs";
import Pager from "../../../../components/admin/Pager";
import Status from "../../../../components/admin/Status";
import AddUrlForm from "../../../../components/admin/AddUrlForm";
import ScanProgress from "../../../../components/admin/ScanProgress";
import AutomationPanel from "../../../../components/admin/AutomationPanel";
import QueuePanel from "../../../../components/admin/QueuePanel";
import AnalyzeAllSites from "../../../../components/admin/AnalyzeAllSites";
import DeleteSiteButton from "../../../../components/admin/DeleteSiteButton";
import Icon from "../../../../components/admin/Icon";

export const metadata = { title: "Website · Siteatlas Admin" };
const PAGE_SIZE = 50;
const STATUSES = ["done", "crawling", "failed", "blocked", "pending"];

export default async function SitesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const { status: raw, page } = await searchParams;
  const status = raw && STATUSES.includes(raw) ? raw : "";
  const current = Math.max(1, Number(page) || 1);
  const db = await createSessionClient();

  const counts = await Promise.all(["", ...STATUSES].map(async (s) => {
    let q = db.from("sites").select("*", { count: "exact", head: true });
    if (s) q = q.eq("crawl_status", s);
    return [s, (await q).count ?? 0] as const;
  }));
  let q = db.from("sites")
    .select("id, source, title, url, source_url, published_at, crawl_status, crawl_error, crawled_at, pages(count)", { count: "exact" })
    .order("published_at", { ascending: false, nullsFirst: false })
    .range((current - 1) * PAGE_SIZE, current * PAGE_SIZE - 1);
  if (status) q = q.eq("crawl_status", status);
  const { data, count } = await q;
  // Phân tích AI (cột có thể chưa tồn tại nếu chưa chạy migration 0013)
  const { data: ai } = await db.from("sites").select("id, ai_analysis").range(0, 4999);
  const analysis = new Map((ai ?? []).map((r: any) => [r.id as number, r.ai_analysis as { industry?: string; style_tags?: string[] } | null]));
  const missing = ai ? (ai as any[]).filter((r) => !r.ai_analysis).map((r) => r.id as number) : [];
  const { data: autoRow } = await db.from("app_settings").select("value").eq("key", "automation").maybeSingle();
  const si = await getSiteinspire(db).catch(() => null);
  const automation: Automation = { ...DEFAULT_AUTOMATION, ...(autoRow?.value ?? {}) };
  const qs = (o: Record<string, string | number>) =>
    "?" + new URLSearchParams(Object.entries({ status, ...o }).filter(([, v]) => v !== "" && String(v) !== "1").map(([k, v]) => [k, String(v)]));

  return (
    <>
      <PageHeader kicker="Thu thập" title="Website" subtitle="Các website lấy từ Siteinspire và nhập tay, mới nhất trước." />
      <AddUrlForm />
      <QueuePanel pending={counts.find(([s]) => s === "pending")?.[1] ?? 0} />
      <ScanProgress />
      <AutomationPanel initial={automation} connected={Boolean(si?.access_token || si?.refresh_token)} />
      <AnalyzeAllSites ids={missing} />
      <Tabs items={counts.filter(([s, n]) => !s || n > 0 || s === status).map(([s, n]) => ({
        href: s ? `?status=${s}` : "?", label: s ? STATUS_LABEL[s] : "Tất cả", count: n, on: s === status,
      }))} />
      <section className="adm-panel flush">
        <table className="adm-table">
          <thead><tr><th>Website</th><th>Nguồn</th><th>Ngày đăng</th><th className="num">Trang</th><th>Trạng thái</th><th>Crawl lúc</th><th></th></tr></thead>
          <tbody>
            {(data ?? []).map((s: any) => (
              <tr key={s.id} className="click">
                <td>
                  <Link href={`/admin/sites/${s.id}`} className="adm-cell-site">
                    <span className="adm-fav">{s.title.slice(0, 1).toUpperCase()}</span>
                    <span><b>{s.title}</b><small>{new URL(s.url).hostname}{analysis.get(s.id)?.industry ? ` · ${analysis.get(s.id)!.industry}` : ""}</small></span>
                  </Link>
                </td>
                <td><a href={s.source_url} target="_blank" rel="noreferrer" className="adm-chip">{s.source}<Icon name="external" size={11} /></a></td>
                <td className="muted">{fmtDate(s.published_at)}</td>
                <td className="num">{s.pages?.[0]?.count ?? 0}</td>
                <td><Status value={s.crawl_status} title={s.crawl_error ?? ""} /></td>
                <td className="muted">{fmtDate(s.crawled_at)}</td>
                <td><DeleteSiteButton siteId={s.id} title={s.title} pages={s.pages?.[0]?.count ?? 0} /></td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={7} className="adm-empty">Không có website nào.</td></tr>}
          </tbody>
        </table>
      </section>
      <Pager current={current} total={Math.ceil((count ?? 0) / PAGE_SIZE)} href={(p) => qs({ page: p })} />
    </>
  );
}
