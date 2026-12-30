"use client";
import { useState, useTransition } from "react";
import { testMobbin, type TestResult } from "../app/admin/integrations-actions";

export default function MobbinTest() {
  const [r, setR] = useState<TestResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <button type="button" className="btn sm ghost" disabled={pending} onClick={() => start(async () => setR(await testMobbin()))}>
        {pending ? "Đang gọi Mobbin…" : "Thử kết nối (liệt kê tool)"}
      </button>
      {r && !r.ok && <p className="msg err">{r.error}</p>}
      {r?.ok && (
        <div className="tools">
          <p className="msg ok">Kết nối OK{r.server ? ` · ${r.server}` : ""} · {r.tools.length} tool</p>
          <ul>
            {r.tools.map((t) => (
              <li key={t.name}><code>{t.name}</code>{t.params.length > 0 && <span className="muted"> ({t.params.join(", ")})</span>}
                {t.description && <div className="muted small">{t.description}</div>}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
