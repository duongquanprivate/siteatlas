"use client";
import { useState, useTransition } from "react";
import { testMobbin, type TestResult } from "../app/admin/integrations-actions";

export default function MobbinTest() {
  const [r, setR] = useState<TestResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="adm-test">
      <button type="button" className="adm-btn" disabled={pending} onClick={() => start(async () => setR(await testMobbin()))}>
        {pending ? "Đang gọi Mobbin…" : "Kiểm tra kết nối"}
      </button>
      {r && !r.ok && <p className="adm-alert err">{r.error}</p>}
      {r?.ok && (
        <>
          <p className="adm-alert ok">Hoạt động{r.server ? ` · ${r.server}` : ""} · {r.tools.length} tool</p>
          <ul className="adm-tools">
            {r.tools.map((t) => (
              <li key={t.name}><code>{t.name}</code>{t.description && <span className="muted">{t.description.split(". ")[0]}.</span>}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
