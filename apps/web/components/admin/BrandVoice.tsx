"use client";
import { useState } from "react";
import { analyzeVoice } from "../../app/admin/brand-voice-actions";
import type { BrandVoice as Voice } from "../../lib/brand-voice";
import { fmtDate } from "../../lib/format";

const chips = (a: string[]) => a.map((t) => <span key={t} className="adm-chip">{t}</span>);
/** Giọng văn thương hiệu: AI đọc chữ thật trên các trang đã quét, MCP dùng để viết theo. */
export default function BrandVoice({ siteId, initial, pagesWithCopy }: { siteId: number; initial: Voice | null; pagesWithCopy: number }) {
  const [v, setV] = useState<Voice | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    const r = await analyzeVoice(siteId);
    if (r.ok) setV(r.voice); else setError(r.error);
    setBusy(false);
  };
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Giọng văn thương hiệu</h2>
        <div className="sa-actions">
          <button type="button" className="adm-btn" disabled={busy || pagesWithCopy === 0} onClick={run}>
            {busy ? "AI đang đọc…" : v ? "AI phân tích lại" : "AI phân tích giọng văn"}
          </button>
        </div>
      </div>
      {error && <p className="adm-alert err">{error}</p>}
      {!v && pagesWithCopy === 0 && <p className="muted">Chưa có chữ nào được thu thập. Bấm “Quét lại website” bằng extension bản mới để lấy copy.</p>}
      {!v && pagesWithCopy > 0 && !busy && <p className="muted">Đã có chữ của {pagesWithCopy} trang. Bấm “AI phân tích giọng văn”.</p>}
      {v && (
        <div className="sa-body">
          <p className="sa-summary">{v.summary}</p>
          <dl className="sa-grid">
            <div><dt>Tone</dt><dd className="sa-tags">{chips(v.tone)}</dd></div>
            <div><dt>Mood</dt><dd className="sa-tags">{chips(v.mood)}</dd></div>
            <div><dt>Tính cách</dt><dd>{v.personality}</dd></div>
            <div><dt>Xưng hô · trang trọng</dt><dd>{v.point_of_view} · {v.formality}/5</dd></div>
            <div><dt>Nhịp câu (~{v.avg_sentence_words} từ/câu)</dt><dd>{v.sentence_style}</dd></div>
            <div><dt>Thủ pháp</dt><dd>{v.devices.join("; ")}</dd></div>
            <div><dt>Từ hay dùng</dt><dd className="sa-tags">{chips(v.vocabulary.favored)}</dd></div>
            <div><dt>Từ tránh · mức thuật ngữ</dt><dd>{v.vocabulary.avoided.join(", ") || "—"} · {v.vocabulary.jargon_level}</dd></div>
            <div><dt>Quy ước viết</dt><dd>{v.mechanics}</dd></div>
            <div><dt>Nên</dt><dd><ul>{v.do.map((t) => <li key={t}>{t}</li>)}</ul></dd></div>
            <div><dt>Không nên</dt><dd><ul>{v.dont.map((t) => <li key={t}>{t}</li>)}</ul></dd></div>
            <div><dt>Khuôn headline</dt><dd><ul>{v.headline_patterns.map((p) => <li key={p.example}>{p.pattern}<br /><i>“{p.example}”</i></li>)}</ul></dd></div>
            <div><dt>Khuôn CTA</dt><dd><ul>{v.cta_patterns.map((p) => <li key={p.example}>{p.pattern}<br /><i>“{p.example}”</i></li>)}</ul></dd></div>
            <div><dt>Câu trích nguyên văn</dt><dd><ul>{v.sample_phrases.map((t) => <li key={t}>“{t}”</li>)}</ul></dd></div>
          </dl>
          <p className="muted small">AI {v.model ?? ""} · dựa trên {v.pages_used ?? 1} trang · ngôn ngữ {v.language}{v.at ? ` · ${fmtDate(v.at)}` : ""}</p>
        </div>
      )}
    </section>
  );
}
