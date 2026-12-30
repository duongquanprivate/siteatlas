"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { analyzeSection } from "../../app/admin/section-actions";
import { analyzeSite } from "../../app/admin/site-analysis-actions";
import { analyzeVoice } from "../../app/admin/brand-voice-actions";

export interface Todo {
  sections: { pageId: number; device: "desktop" | "mobile"; i: number }[];
  sites: number[];
  voices: number[];
}
export interface Stats { pages: number; sectionsTotal: number; sectionsReady: number; sitesTotal: number; sitesAnalyzed: number; sitesVoice: number; pagesWithCopy: number }
type Job = "sections" | "sites" | "voices";
/** Độ phủ dữ liệu mà AI nhận qua MCP, và nút bổ sung phần còn thiếu (chạy lần lượt ngay trên trình duyệt). */
export default function DataCoverage({ stats, todo }: { stats: Stats; todo: Todo }) {
  const router = useRouter();
  const [running, setRunning] = useState<Job | null>(null);
  const [done, setDone] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const stopRef = useRef(false);
  const go = async (job: Job) => {
    setRunning(job); setDone(0); setErrors([]); stopRef.current = false;
    const list = todo[job];
    for (const item of list) {
      if (stopRef.current) break;
      const r = job === "sections"
        ? await analyzeSection((item as Todo["sections"][number]).pageId, (item as Todo["sections"][number]).device, (item as Todo["sections"][number]).i, true)
        : job === "sites" ? await analyzeSite(item as number) : await analyzeVoice(item as number);
      if (!r.ok) setErrors((e) => [...e, r.error]);
      setDone((n) => n + 1);
    }
    setRunning(null);
    router.refresh();
  };
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 100);
  const rows: { job: Job; label: string; value: string; todo: number; hint?: string }[] = [
    { job: "sections", label: "Section có phân tích AI + loại section", value: `${stats.sectionsReady}/${stats.sectionsTotal} (${pct(stats.sectionsReady, stats.sectionsTotal)}%)`, todo: todo.sections.length },
    { job: "sites", label: "Website có phân tích AI (ngành, style)", value: `${stats.sitesAnalyzed}/${stats.sitesTotal}`, todo: todo.sites.length },
    { job: "voices", label: "Website có giọng văn", value: `${stats.sitesVoice}/${stats.sitesTotal}`, todo: todo.voices.length,
      hint: `${stats.pagesWithCopy} trang đã có chữ. Website chưa có chữ cần quét lại bằng extension.` },
  ];
  return (
    <section className="adm-panel sa">
      <div className="sa-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Dữ liệu AI đang thấy qua MCP</h2>
        {running && <button type="button" className="adm-btn" onClick={() => { stopRef.current = true; }}>Dừng</button>}
      </div>
      <table className="adm-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.job}>
              <td>{r.label}{r.hint && <small className="muted" style={{ display: "block" }}>{r.hint}</small>}</td>
              <td className="num">{r.value}</td>
              <td className="num">
                <button type="button" className="adm-btn sm" disabled={!!running || r.todo === 0} onClick={() => go(r.job)}>
                  {running === r.job ? `Đang chạy ${done}/${r.todo}…` : r.todo ? `Bổ sung ${r.todo}` : "Đủ"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {errors.length > 0 && <p className="adm-alert err">{errors.length} lỗi, ví dụ: {errors[0]}</p>}
      <p className="muted small">Bổ sung section giữ nguyên phần bạn đã sửa tay, chỉ thêm loại section. Mỗi lần bấm chạy lần lượt, giữ tab mở đến khi xong.</p>
    </section>
  );
}
