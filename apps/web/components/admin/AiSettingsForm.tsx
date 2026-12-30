"use client";
import { useState } from "react";
import { saveAiSettings, testAiProvider, type AiForm } from "../../app/admin/ai-actions";
import { AI_PROVIDERS, KEY_LINK, MODEL_PRESETS, PROVIDER_LABEL, type Provider } from "../../lib/ai-models";

export interface KeyInfo { saved: boolean; hint: string; env: boolean }
type Msg = { ok: boolean; text: string } | null;
/** Chọn nhà cung cấp chính và dự phòng, model, nhập API key cho từng nhà, và kiểm tra bằng một lệnh gọi thật. */
export default function AiSettingsForm({ initial, keys }: { initial: { provider: Provider; fallback: Provider | ""; models: Record<Provider, string> }; keys: Record<Provider, KeyInfo> }) {
  const [provider, setProvider] = useState<Provider>(initial.provider);
  const [fallback, setFallback] = useState<Provider | "">(initial.fallback);
  const [models, setModels] = useState(initial.models);
  const [newKeys, setNewKeys] = useState<Partial<Record<Provider, string>>>({});
  const [removed, setRemoved] = useState<Partial<Record<Provider, boolean>>>({});
  const [busy, setBusy] = useState<string>("");
  const [msg, setMsg] = useState<Msg>(null);
  const [tests, setTests] = useState<Partial<Record<Provider, Msg>>>({});
  const form = (): AiForm => {
    const keys: AiForm["keys"] = {};
    for (const p of AI_PROVIDERS) {
      if (removed[p]) keys[p] = null;
      else if (newKeys[p]?.trim()) keys[p] = newKeys[p]!.trim();
    }
    return { provider, fallback, models, keys };
  };
  const save = async () => {
    setBusy("save"); setMsg(null);
    const r = await saveAiSettings(form());
    setBusy("");
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setNewKeys({}); setRemoved({});
    setMsg({ ok: true, text: "Đã lưu. Các lần phân tích tiếp theo dùng cài đặt mới (có hiệu lực trong vài giây)." });
  };
  const test = async (p: Provider) => {
    setBusy(`test-${p}`); setTests((t) => ({ ...t, [p]: null }));
    const r = await testAiProvider(form(), p);
    setBusy("");
    setTests((t) => ({ ...t, [p]: r.ok ? { ok: true, text: `Chạy được: ${r.model}, ${r.ms} ms, đọc được ảnh.` } : { ok: false, text: r.error } }));
  };
  const presetIds = (p: Provider) => MODEL_PRESETS[p].map((m) => m.id);
  return (
    <>
      <section className="adm-panel sa">
        <div className="sa-head"><h2 className="adm-h2" style={{ margin: 0 }}>Nhà cung cấp</h2></div>
        <div className="sa-form">
          <label>Dùng chính
            <select className="adm-select" value={provider} onChange={(e) => { const p = e.target.value as Provider; setProvider(p); if (fallback === p) setFallback(""); }}>
              {AI_PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
            </select>
          </label>
          <label>Dự phòng (tự thử khi nhà chính lỗi, ví dụ hết tiền)
            <select className="adm-select" value={fallback} onChange={(e) => setFallback(e.target.value as Provider | "")}>
              <option value="">Không dùng dự phòng</option>
              {AI_PROVIDERS.filter((p) => p !== provider).map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}{keys[p].saved || keys[p].env || newKeys[p] ? "" : " (chưa có key)"}</option>)}
            </select>
          </label>
        </div>
      </section>
      {AI_PROVIDERS.map((p) => {
        const custom = !presetIds(p).includes(models[p]);
        const info = keys[p];
        const has = (info.saved && !removed[p]) || Boolean(newKeys[p]?.trim());
        return (
          <section key={p} className="adm-panel sa">
            <div className="sa-head">
              <h2 className="adm-h2" style={{ margin: 0 }}>{PROVIDER_LABEL[p]} {p === provider && <span className="adm-chip">Đang dùng chính</span>} {p === fallback && <span className="adm-chip">Dự phòng</span>}</h2>
              <div className="sa-actions">
                <a className="adm-btn" href={KEY_LINK[p]} target="_blank" rel="noreferrer">Lấy API key</a>
                <button type="button" className="adm-btn" disabled={!!busy || (!has && !info.env)} onClick={() => test(p)}>{busy === `test-${p}` ? "Đang thử…" : "Kiểm tra"}</button>
              </div>
            </div>
            <div className="sa-form">
              <label>Model
                <select className="adm-select" value={custom ? "__custom" : models[p]} onChange={(e) => setModels((m) => ({ ...m, [p]: e.target.value === "__custom" ? "" : e.target.value }))}>
                  {MODEL_PRESETS[p].map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  <option value="__custom">Model khác…</option>
                </select>
              </label>
              {custom && (
                <label>Tên model (ID)
                  <input className="sv-input" value={models[p]} placeholder="ví dụ gpt-4o-mini" onChange={(e) => setModels((m) => ({ ...m, [p]: e.target.value }))} />
                </label>
              )}
              <label className="wide">API key {info.saved && !removed[p] && <span className="muted">· đã lưu {info.hint}</span>}{!info.saved && info.env && <span className="muted"> · đang dùng key trong biến môi trường {p.toUpperCase()}_API_KEY</span>}
                <input className="sv-input" type="password" autoComplete="off" spellCheck={false} value={newKeys[p] ?? ""}
                  placeholder={info.saved && !removed[p] ? "Để trống để giữ key đang lưu" : "Dán API key vào đây"}
                  onChange={(e) => { setNewKeys((k) => ({ ...k, [p]: e.target.value })); setRemoved((r) => ({ ...r, [p]: false })); }} />
              </label>
              {info.saved && (
                <div className="sa-actions wide">
                  <button type="button" className="adm-btn sm" onClick={() => { setRemoved((r) => ({ ...r, [p]: !r[p] })); setNewKeys((k) => ({ ...k, [p]: "" })); }}>
                    {removed[p] ? "Huỷ xoá key" : "Xoá key đã lưu"}
                  </button>
                </div>
              )}
            </div>
            {tests[p] && <p className={`adm-card-msg ${tests[p]!.ok ? "ok" : "err"}`} role="status">{tests[p]!.text}</p>}
          </section>
        );
      })}
      <div className="sa-actions" style={{ margin: "12px 0" }}>
        <button type="button" className="adm-btn primary" disabled={!!busy} onClick={save}>{busy === "save" ? "Đang lưu…" : "Lưu cài đặt"}</button>
      </div>
      {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      <p className="muted small">
        API key lưu trong cơ sở dữ liệu của bạn (bảng <code>app_settings</code>, chỉ tài khoản admin đọc được) và chỉ dùng phía máy chủ, không gửi xuống trình duyệt.
        Giá là giá tham khảo mỗi 1 triệu token (vào / ra), có thể đổi theo hãng. Model phải đọc được ảnh vì AI phân tích ảnh section. Bộ mô phỏng (simulator) chạy trên máy bot vẫn dùng GEMINI_API_KEY trong .env.
      </p>
    </>
  );
}
