"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { analyzeSite } from "../../app/admin/site-analysis-actions";
/** Chạy AI phân tích lần lượt cho các website chưa có phân tích. */
export default function AnalyzeAllSites({ ids }: { ids: number[] }) {
  const router = useRouter();
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  if (!ids.length && !running && !done) return null;
  const go = async () => {
    setRunning(true); setDone(0); setFailed([]);
    for (const id of ids) {
      const r = await analyzeSite(id);
      if (!r.ok) setFailed((f) => [...f, `#${id}: ${r.error}`]);
      setDone((n) => n + 1);
    }
    setRunning(false);
    router.refresh();
  };
  return (
    <div className="sa-all">
      <button type="button" className="adm-btn" disabled={running} onClick={go}>
        {running ? `Đang phân tích ${done}/${ids.length}…` : `AI phân tích ${ids.length} website chưa có`}
      </button>
      {failed.length > 0 && <small className="sv-err">{failed.length} lỗi: {failed[0]}</small>}
    </div>
  );
}
