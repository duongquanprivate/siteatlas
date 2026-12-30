"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeSection, saveSectionAnalysis, type EditableAnalysis } from "../../app/admin/section-actions";
import type { SectionAnalysis } from "../../lib/section-analysis";
import { SECTION_KINDS } from "../../lib/section-analysis-kinds";
import { imageUrl } from "../../lib/supabase";
import { save } from "./DownloadMenu";
import Icon from "./Icon";
export interface AnimItem {
  kind: string; name: string; count: number; example?: string; text?: string; code?: string; note?: string;
  duration?: number; easing?: string; delay?: number; iterations?: string; timeline?: string | null; scrub?: unknown; pin?: boolean;
}
export interface SectionItem { i: number; path: string; y: number; height: number; tag: string; heading?: string; part?: number; analysis?: SectionAnalysis; animations?: AnimItem[] }
type Device = "desktop" | "mobile";
const name = (host: string, device: Device, s: SectionItem) => `${host}-${device}-section-${String(s.i).padStart(2, "0")}.jpg`;
/** Xem ảnh từng section của một trang, tải riêng từng section hoặc tất cả. */
export default function SectionViewer({ pageId, host, sections, fallback }: {
  pageId: number;
  host: string;
  sections: Record<Device, SectionItem[]>;
  fallback: Record<Device, string | null>; // ảnh toàn trang, dùng khi trang chưa có ảnh section
}) {
  const has = (d: Device) => sections[d].length > 0 || Boolean(fallback[d]);
  const [device, setDevice] = useState<Device>(has("desktop") ? "desktop" : "mobile");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, SectionAnalysis>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const started = useRef(new Set<string>());
  const key = (d: Device, i: number) => `${d}-${i}`;
  const run = async (d: Device, i: number) => {
    const k = key(d, i);
    setPending((p) => new Set(p).add(k));
    setErrors((e) => { const { [k]: _, ...rest } = e; return rest; });
    const r = await analyzeSection(pageId, d, i);
    if (r.ok) setResults((x) => ({ ...x, [k]: r.analysis }));
    else setErrors((e) => ({ ...e, [k]: r.error }));
    setPending((p) => { const n = new Set(p); n.delete(k); return n; });
  };
  // Tự phân tích lần lượt các section chưa có kết quả của thiết bị đang xem (mỗi section thử 1 lần mỗi lần mở trang).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const s of sections[device]) {
        const k = key(device, s.i);
        if (cancelled) return;
        if (s.analysis || started.current.has(k)) continue;
        started.current.add(k);
        await run(device, s.i);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device]);
  const list: SectionItem[] = sections[device].length
    ? sections[device]
    : fallback[device] ? [{ i: 1, path: fallback[device]!, y: 0, height: 0, tag: "toàn trang" }] : [];
  const downloadAll = async () => {
    setBusy(true);
    for (const [k, s] of list.entries()) {
      if (k) await new Promise((r) => setTimeout(r, 400));
      await save(s.path, name(host, device, s));
    }
    setBusy(false);
  };
  return (
    <div className="sv">
      <div className="sv-bar">
        <div className="sv-tabs" role="tablist">
          {(["desktop", "mobile"] as Device[]).filter(has).map((d) => (
            <button key={d} type="button" role="tab" aria-selected={device === d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>
              {d === "desktop" ? "Desktop" : "Mobile"} · {sections[d].length || 1}
            </button>
          ))}
        </div>
        {list.length > 0 && (
          <button type="button" className="adm-btn" disabled={busy} onClick={downloadAll}>
            <Icon name="download" size={14} />{busy ? "Đang tải…" : `Tải tất cả (${list.length})`}
          </button>
        )}
      </div>
      {list.length === 0 && <div className="adm-emptybox"><b>Chưa có ảnh section</b><span>Bấm “Chụp lại section” để extension chụp.</span></div>}
      <ol className={`sv-list ${device}`}>
        {list.map((s) => (
          <li key={s.path} className="sv-item">
            <div className="sv-head">
              <span className="sv-n">{String(s.i).padStart(2, "0")}</span>
              <b>{s.heading || s.tag}</b>
              <small>{s.tag}{s.part ? ` · phần ${s.part}` : ""}{s.height ? ` · ${s.height}px` : ""}</small>
              <button type="button" className="sv-dl" onClick={() => save(s.path, name(host, device, s))} aria-label={`Tải section ${s.i}`}>
                <Icon name="download" size={14} />Tải
              </button>
            </div>
            {sections[device].length > 0 && (
              <AnalysisPanel
                value={results[key(device, s.i)] ?? s.analysis}
                busy={pending.has(key(device, s.i))}
                error={errors[key(device, s.i)]}
                onAnalyze={() => run(device, s.i)}
                onSave={async (f) => {
                  const r = await saveSectionAnalysis(pageId, device, s.i, f);
                  if (r.ok) setResults((x) => ({ ...x, [key(device, s.i)]: r.analysis }));
                  return r.ok ? null : r.error;
                }}
              />
            )}
            <a href={imageUrl(s.path)} target="_blank" rel="noreferrer" className="sv-img">
              <img src={imageUrl(s.path)} alt={s.heading || s.tag} loading="lazy" />
            </a>
            {s.animations && s.animations.length > 0 && (
              <details className="sv-anim">
                <summary>Animation trong section này · {s.animations.length}</summary>
                <ul>{s.animations.map((a, k) => <Anim key={k} a={a} />)}</ul>
              </details>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const FIELDS: { k: "has_image" | "has_text" | "has_heading" | "asymmetric"; label: string }[] = [
  { k: "has_image", label: "Hình ảnh" },
  { k: "has_text", label: "Chữ" },
  { k: "has_heading", label: "Heading" },
  { k: "asymmetric", label: "Bất đối xứng" },
];
/** Kết quả AI của một section, kèm form để người duyệt sửa tay. */
function AnalysisPanel({ value, busy, error, onAnalyze, onSave }: {
  value?: SectionAnalysis; busy: boolean; error?: string;
  onAnalyze: () => void; onSave: (f: EditableAnalysis) => Promise<string | null>;
}) {
  const [edit, setEdit] = useState<EditableAnalysis | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = () => {
    setErr(null);
    setEdit(value
      ? { kind: value.kind ?? "other", content: value.content, has_image: value.has_image, has_text: value.has_text, has_heading: value.has_heading, columns: value.columns, asymmetric: value.asymmetric }
      : { kind: "other", content: "", has_image: false, has_text: false, has_heading: false, columns: 1, asymmetric: false });
  };
  const save = async () => {
    if (!edit) return;
    setSaving(true);
    const e = await onSave(edit);
    setSaving(false);
    if (e) setErr(e); else setEdit(null);
  };
  if (edit) {
    return (
      <div className="sv-ai sv-edit">
        <input className="sv-input" value={edit.content} maxLength={300} placeholder="Nội dung section" aria-label="Nội dung"
          onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
        <div className="sv-chips">
          <label className="on">Loại
            <select value={edit.kind ?? "other"} onChange={(e) => setEdit({ ...edit, kind: e.target.value as EditableAnalysis["kind"] })}>
              {SECTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          {FIELDS.map((f) => (
            <label key={f.k} className={edit[f.k] ? "on" : ""}>
              <input type="checkbox" checked={edit[f.k]} onChange={(e) => setEdit({ ...edit, [f.k]: e.target.checked })} />{f.label}
            </label>
          ))}
          <label className="on">Số cột
            <select value={edit.columns} onChange={(e) => setEdit({ ...edit, columns: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        {err && <small className="sv-err">Lỗi: {err}</small>}
        <button type="button" className="sv-dl primary" disabled={saving} onClick={save}>{saving ? "Đang lưu…" : "Lưu"}</button>
        <button type="button" className="sv-dl" disabled={saving} onClick={() => setEdit(null)}>Huỷ</button>
      </div>
    );
  }
  const a = value;
  return (
    <div className="sv-ai">
      {a ? (
        <>
          <p>{a.content}</p>
          <div className="sv-chips">
            {a.kind && <span className="on">{a.kind}</span>}
            <span className={a.has_image ? "on" : ""}>Hình ảnh: {a.has_image ? "có" : "không"}</span>
            <span className={a.has_text ? "on" : ""}>Chữ: {a.has_text ? "có" : "không"}</span>
            <span className={a.has_heading ? "on" : ""}>Heading: {a.has_heading ? "có" : "không"}</span>
            <span className="on">{a.columns} cột</span>
            <span className={a.asymmetric ? "on" : ""}>{a.asymmetric ? "Bất đối xứng" : "Đối xứng"}</span>
            {a.edited && <span>Đã sửa tay</span>}
          </div>
        </>
      ) : busy ? <small>AI đang phân tích…</small> : null}
      {error && <small className="sv-err">Lỗi: {error}</small>}
      <button type="button" className="sv-dl" disabled={busy} onClick={start}>Sửa</button>
      <button type="button" className="sv-dl" disabled={busy}
        onClick={() => { if (!a?.edited || confirm("Phân tích lại sẽ ghi đè phần bạn đã sửa. Tiếp tục?")) onAnalyze(); }}>
        {a ? "Phân tích lại" : "Phân tích AI"}
      </button>
    </div>
  );
}

const KIND: Record<string, string> = {
  "css-animation": "CSS animation", "css-transition": "CSS transition", waapi: "Web Animations", gsap: "GSAP", scrolltrigger: "ScrollTrigger",
  "scroll-timeline": "Scroll timeline", attribute: "Thư viện (data-*)", canvas: "Canvas / WebGL", video: "Video", lottie: "Lottie",
};
/** Một hiệu ứng animation của section: loại, thông số, phần tử áp dụng và đoạn code. */
function Anim({ a }: { a: AnimItem }) {
  const [copied, setCopied] = useState(false);
  const meta = [
    a.duration ? `${a.duration}s` : "", a.easing ?? "", a.delay ? `delay ${a.delay}s` : "",
    a.iterations && a.iterations !== "1" ? `lặp ${a.iterations}` : "", a.scrub ? `scrub ${String(a.scrub)}` : "", a.pin ? "pin" : "", a.timeline ? `timeline ${a.timeline}` : "",
  ].filter(Boolean).join(" · ");
  return (
    <li className="sv-a">
      <div className="sv-a-head">
        <span className={`sv-kind k-${a.kind}`}>{KIND[a.kind] ?? a.kind}</span>
        <b>{a.name.length > 60 ? a.name.slice(0, 60) + "…" : a.name}</b>
        {meta && <small>{meta}</small>}
      </div>
      <div className="sv-a-on muted">Áp dụng cho <code>{a.example}</code>{a.count > 1 ? ` và ${a.count - 1} phần tử khác` : ""}{a.text ? ` · “${a.text}”` : ""}</div>
      {a.note && <div className="sv-a-on muted">{a.note}</div>}
      {a.code && (
        <div className="sv-code">
          <button type="button" onClick={() => { navigator.clipboard?.writeText(a.code!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Đã chép" : "Chép code"}</button>
          <pre><code>{a.code}</code></pre>
        </div>
      )}
    </li>
  );
}
