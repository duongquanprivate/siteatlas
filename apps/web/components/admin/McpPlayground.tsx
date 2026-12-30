"use client";
import { useState } from "react";
import { runMcpTool, type PlaygroundResult } from "../../app/admin/mcp-playground-actions";

const EXAMPLES: Record<string, object> = {
  list_filters: {},
  find_references: { brief: "hero giới thiệu sản phẩm", kinds: ["hero"], columns: 2, asymmetric: true, include_images: 3 },
  search_designs: { page_types: ["pricing"], styles: ["Minimal"], section_columns: 3, limit: 6 },
  get_design: { id: 1 },
  get_screenshot: { id: 1, device: "desktop", slice: 0 },
  get_section: { id: 1, device: "desktop" },
  get_brand_voice: { site: "" },
  get_site: { site_id: 1 },
};
/** Gọi thử tool MCP như AI sẽ gọi: chọn tool, sửa tham số JSON, xem kết quả và ảnh. */
export default function McpPlayground({ tools }: { tools: { name: string; description: string }[] }) {
  const [name, setName] = useState("find_references");
  const [args, setArgs] = useState(JSON.stringify(EXAMPLES.find_references, null, 2));
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PlaygroundResult | null>(null);
  const pick = (n: string) => { setName(n); setArgs(JSON.stringify(EXAMPLES[n] ?? {}, null, 2)); setRes(null); };
  const run = async () => { setBusy(true); setRes(null); setRes(await runMcpTool(name, args)); setBusy(false); };
  const desc = tools.find((t) => t.name === name)?.description ?? "";
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Thử gọi MCP</h2>
        <div className="sa-actions">
          <select className="adm-select" value={name} onChange={(e) => pick(e.target.value)} aria-label="Tool">
            {tools.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
          <button type="button" className="adm-btn primary" disabled={busy} onClick={run}>{busy ? "Đang chạy…" : "Chạy"}</button>
        </div>
      </div>
      <p className="muted small">{desc.split(". ")[0]}.</p>
      <textarea className="sv-input" rows={9} spellCheck={false} value={args} onChange={(e) => setArgs(e.target.value)} style={{ fontFamily: "monospace", fontSize: 12 }} aria-label="Tham số JSON" />
      {res && !res.ok && <p className="adm-alert err">{res.error}</p>}
      {res?.ok && (
        <div>
          <p className="muted small">{res.isError ? "AI sẽ nhận lỗi này" : "Kết quả AI nhận được"} · {res.ms} ms · {res.images.length} ảnh</p>
          {res.images.length > 0 && (
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", margin: "8px 0" }}>
              {res.images.map((im, i) => (
                <figure key={i} style={{ margin: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.src} alt={im.label ?? `ảnh ${i + 1}`} style={{ width: "100%", borderRadius: 8, border: "1px solid var(--line)" }} />
                  {im.label && <figcaption className="muted small">{im.label}</figcaption>}
                </figure>
              ))}
            </div>
          )}
          <pre className="adm-pre" style={{ maxHeight: 360, overflow: "auto" }}>{res.texts.join("\n\n")}</pre>
        </div>
      )}
    </section>
  );
}
