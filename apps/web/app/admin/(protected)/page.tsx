import Link from "next/link";
import { createSessionClient } from "../../../lib/supabase-server";
import { fmtDate } from "../../../lib/format";
import PageHeader from "../../../components/admin/PageHeader";
import Status from "../../../components/admin/Status";
import ScanProgress from "../../../components/admin/ScanProgress";
import Icon from "../../../components/admin/Icon";

export const metadata = { title: "Tổng quan · Siteatlas Admin" };

export default async function AdminHome() {
  const db = await createSessionClient();
  const count = async (table: string, f?: (q: any) => any) => {
    let q = db.from(table).select("*", { count: "exact", head: true });
    if (f) q = f(q);
    return (await q).count ?? 0;
  };
  const shot = (q: any) => q.not("screenshot_path", "is", null);
  const [sites, pending, qualified, runs, recent] = await Promise.all([
    count("sites"),
    count("pages", (q) => shot(q.eq("pool", "unqualified"))),
    count("pages", (q) => shot(q.eq("pool", "qualified"))),
    db.from("crawl_runs").select("*").order("id", { ascending: false }).limit(6),
    db.from("sites").select("id, title, url, crawl_status, crawled_at, pages(count)").order("crawled_at", { ascending: false }).limit(6),
  ]);
  const reviewed = qualified;
  const total = pending + reviewed;
  const pct = total ? Math.round((reviewed / total) * 100) : 0;
  const steps = [
    { n: "01 · Thu thập", value: sites, hint: "website đã thu thập", href: "/admin/sites", tone: "" },
    { n: "02 · Chờ duyệt", value: pending, hint: "ảnh trong unqualified pool", href: "/admin/pool", tone: "warn" },
    { n: "03 · Công khai", value: qualified, hint: "ảnh đã duyệt, hiện trên Khám phá", href: "/admin/pool?pool=qualified", tone: "ok" },
  ];

  return (
    <>
      <PageHeader kicker="Siteatlas / Admin" title={<>Tổng <em>quan</em></>} subtitle="Tình hình thu thập và duyệt giao diện." />

      <ScanProgress />
      {pending > 0 && (
        <Link href="/admin/pool" className="adm-callout">
          <span className="adm-callout-icon"><Icon name="inbox" /></span>
          <span><b>{pending} ảnh đang chờ duyệt</b><small>Duyệt và phân loại để đưa lên trang Khám phá.</small></span>
          <span className="adm-btn primary">Duyệt ngay <Icon name="arrow" size={14} /></span>
        </Link>
      )}

      <section className="adm-flow" aria-label="Quy trình từ thu thập đến công khai">
        {steps.map((s) => (
          <Link key={s.n} href={s.href} className={`step ${s.tone}`}>
            <span className="k">{s.n}</span>
            <b>{s.value.toLocaleString("vi-VN")}</b>
            <span className="hint">{s.hint}</span>
            <span className="go"><Icon name="arrow" size={16} /></span>
          </Link>
        ))}
      </section>

      <section className="adm-panel">
        <div className="adm-panel-head"><h2>Tiến độ duyệt</h2><span className="muted">{reviewed}/{total} ảnh · {pct}%</span></div>
        <div className="adm-progress" aria-label={`${pct}% đã duyệt`}>
          <span className="q" style={{ width: `${total ? (qualified / total) * 100 : 0}%` }} />
        </div>
        <div className="adm-legend"><span><i className="q" />Đã duyệt</span><span><i />Chờ duyệt</span></div>
      </section>

      <div className="adm-cols">
        <section className="adm-panel flush">
          <div className="adm-panel-head"><h2>Website mới crawl</h2><Link href="/admin/sites" className="adm-link-sm">Xem tất cả</Link></div>
          <ul className="adm-list">
            {(recent.data ?? []).map((s: any) => (
              <li key={s.id}>
                <Link href={`/admin/sites/${s.id}`} className="adm-row">
                  <span className="adm-fav">{s.title.slice(0, 1).toUpperCase()}</span>
                  <span className="grow"><b>{s.title}</b><small>{new URL(s.url).hostname} · {s.pages?.[0]?.count ?? 0} trang</small></span>
                  <Status value={s.crawl_status} />
                </Link>
              </li>
            ))}
            {!recent.data?.length && <li className="adm-empty">Chưa có website.</li>}
          </ul>
        </section>

        <section className="adm-panel flush">
          <div className="adm-panel-head"><h2>Lần chạy crawler</h2></div>
          <table className="adm-table">
            <thead><tr><th>#</th><th>Nguồn</th><th>Bắt đầu</th><th className="num">Web</th><th className="num">Trang</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {(runs.data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="muted">{r.id}</td><td>{r.source}</td><td>{fmtDate(r.started_at)}</td>
                  <td className="num">{r.sites_done}</td><td className="num">{r.pages_done}</td>
                  <td><Status value={r.status} title={r.error ?? ""} /></td>
                </tr>
              ))}
              {!runs.data?.length && <tr><td colSpan={6} className="adm-empty">Chưa chạy. Dùng <code>npm run crawl -- siteinspire</code></td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
