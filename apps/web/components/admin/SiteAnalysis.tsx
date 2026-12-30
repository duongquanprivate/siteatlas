"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeSite } from "../../app/admin/site-analysis-actions";
import type { SiteAnalysis as Analysis } from "../../lib/site-analysis";
import { fmtDate } from "../../lib/format";
/** AI nhận xét website: nội dung, ngành nghề, style. Tự chạy lần đầu nếu website chưa có. */
export default function SiteAnalysis({ siteId, initial, hasImages }: { siteId: number; initial: Analysis | null; hasImages: boolean }) {
  const [data, setData] = useState<Analysis | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const run = async () => {
    setBusy(true);
    setError(null);
    const r = await analyzeSite(siteId);
    if (r.ok) setData(r.analysis); else setError(r.error);
    setBusy(false);
  };
  useEffect(() => {
    if (!initial && hasImages && !started.current) { started.current = true; run(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Phân tích AI</h2>
        <button type="button" className="adm-btn" disabled={busy || !hasImages} onClick={run}>{busy ? "AI đang phân tích…" : data ? "Phân tích lại" : "Phân tích"}</button>
      </div>
      {!hasImages && !data && <p className="muted">Website chưa có ảnh. Chụp một trang bằng extension để AI phân tích.</p>}
      {busy && !data && <p className="muted">AI đang xem ảnh và phân tích website…</p>}
      {error && <p className="adm-alert err">{error}</p>}
      {data && (
        <div className="sa-body">
          <p className="sa-summary">{data.summary}</p>
          <dl className="sa-grid">
            <div>
              <dt>Ngành nghề</dt>
              <dd><b>{data.industry}</b>{data.site_type && <span className="muted"> · {data.site_type}</span>}</dd>
              <dd className="sa-tags">{data.industry_tags.map((t) => <span key={t} className="adm-chip">{t}</span>)}</dd>
            </div>
            <div>
              <dt>Style</dt>
              <dd>{data.style}</dd>
              <dd className="sa-tags">{data.style_tags.map((t) => <span key={t} className="adm-chip">{t}</span>)}</dd>
            </div>
          </dl>
          <p className="muted small">AI {data.model} · dựa trên {data.pages_used ?? 1} trang{data.at ? ` · ${fmtDate(data.at)}` : ""}</p>
        </div>
      )}
    </section>
  );
}
