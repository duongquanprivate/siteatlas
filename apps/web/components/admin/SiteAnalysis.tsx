"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { analyzeSite } from "../../app/admin/site-analysis-actions";
import { saveSiteInfo, type SiteInfoInput } from "../../app/admin/site-actions";
import type { SiteAnalysis as Analysis } from "../../lib/site-analysis";
import { fmtDate } from "../../lib/format";
const csv = (a?: string[]) => (a ?? []).join(", ");
const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
/** Thông tin website: nội dung, ngành nghề, style. AI điền tự động (lần đầu thì tự chạy), người dùng nhập hoặc sửa tay được. */
export default function SiteAnalysis({ siteId, title, url, initial, hasImages }: {
  siteId: number; title: string; url: string; initial: Analysis | null; hasImages: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState<Analysis | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<SiteInfoInput | null>(null);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const run = async () => {
    if (data?.edited && !confirm("Phân tích lại sẽ ghi đè phần bạn đã nhập tay. Tiếp tục?")) return;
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
  const edit = () => {
    setError(null);
    setForm({
      title, url, summary: data?.summary ?? "", industry: data?.industry ?? "", site_type: data?.site_type ?? "",
      industry_tags: data?.industry_tags ?? [], style: data?.style ?? "", style_tags: data?.style_tags ?? [],
    });
  };
  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError(null);
    const r = await saveSiteInfo(siteId, form);
    setSaving(false);
    if (!r.ok) return setError(r.error);
    setData(r.analysis);
    setForm(null);
    router.refresh(); // cập nhật tên và URL ở tiêu đề trang
  };
  const set = <K extends keyof SiteInfoInput>(k: K, v: SiteInfoInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Thông tin website</h2>
        {!form && (
          <div className="sa-actions">
            <button type="button" className="adm-btn" disabled={busy} onClick={edit}>{data ? "Sửa thông tin" : "Nhập thông tin"}</button>
            <button type="button" className="adm-btn" disabled={busy || !hasImages} onClick={run}>{busy ? "AI đang phân tích…" : data ? "AI phân tích lại" : "AI phân tích"}</button>
          </div>
        )}
      </div>
      {error && <p className="adm-alert err">{error}</p>}
      {form ? (
        <form className="sa-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label>Tên website<input className="sv-input" required maxLength={200} value={form.title} onChange={(e) => set("title", e.target.value)} /></label>
          <label>URL<input className="sv-input" required inputMode="url" value={form.url} onChange={(e) => set("url", e.target.value)} /></label>
          <label className="wide">Nội dung website là gì
            <textarea className="sv-input" rows={3} maxLength={600} value={form.summary} onChange={(e) => set("summary", e.target.value)} placeholder="Website làm gì, phục vụ ai, nội dung chính…" />
          </label>
          <label>Ngành nghề<input className="sv-input" maxLength={80} value={form.industry} onChange={(e) => set("industry", e.target.value)} placeholder="vd. Kiến trúc & nội thất" /></label>
          <label>Loại website<input className="sv-input" maxLength={60} value={form.site_type} onChange={(e) => set("site_type", e.target.value)} placeholder="vd. Portfolio studio" /></label>
          <label className="wide">Từ khoá ngành nghề (cách nhau bằng dấu phẩy)
            <input className="sv-input" value={csv(form.industry_tags)} onChange={(e) => set("industry_tags", split(e.target.value))} placeholder="Thiết kế nội thất, Kiến trúc" />
          </label>
          <label className="wide">Style thiết kế
            <textarea className="sv-input" rows={3} maxLength={600} value={form.style} onChange={(e) => set("style", e.target.value)} placeholder="Bố cục, typography, màu sắc, cảm xúc…" />
          </label>
          <label className="wide">Nhãn style (cách nhau bằng dấu phẩy)
            <input className="sv-input" value={csv(form.style_tags)} onChange={(e) => set("style_tags", split(e.target.value))} placeholder="Minimal, Editorial, Big Type" />
          </label>
          <div className="sa-actions wide">
            <button type="submit" className="adm-btn primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
            <button type="button" className="adm-btn" disabled={saving} onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </form>
      ) : (
        <>
          {!hasImages && !data && <p className="muted">Chưa có thông tin. Bấm “Nhập thông tin” để tự nhập, hoặc chụp một trang bằng extension để AI phân tích.</p>}
          {busy && !data && <p className="muted">AI đang xem ảnh và phân tích website…</p>}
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
              <p className="muted small">
                {data.edited ? "Đã nhập tay" : `AI ${data.model ?? ""} · dựa trên ${data.pages_used ?? 1} trang`}{data.at ? ` · ${fmtDate(data.at)}` : ""}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
