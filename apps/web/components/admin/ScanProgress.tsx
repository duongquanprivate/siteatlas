"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { controlScan, listScanJobs, type ScanCommand } from "../../app/admin/scan-actions";
import { ACTIVE, type ScanJob } from "../../lib/scan-jobs";
import { SCAN_EVENT } from "./LiveRefresh";
import { runOnBot } from "../../lib/run-on-bot";
import BotPicker from "./BotPicker";
import Icon from "./Icon";
import { useBots } from "./useBots";
const STALE_MS = 60_000; // extension báo còn sống mỗi 10 giây; quá lâu thì coi như đã tắt
/** Tiến độ các lượt quét đang chạy: số trang đã quét trên tổng, Tạm dừng / Tiếp tục, Dừng hẳn. Không có lượt nào thì không hiện gì. */
export default function ScanProgress({ siteId }: { siteId?: number }) {
  const router = useRouter();
  const bots = useBots();
  const [jobs, setJobs] = useState<ScanJob[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [armed, setArmed] = useState<number | null>(null); // lượt đang chờ chạm lần 2 để dừng hẳn
  const [open, setOpen] = useState<Record<number, boolean>>({}); // lượt đang mở nhật ký đầy đủ
  const [error, setError] = useState<string | null>(null);
  const prev = useRef<Record<number, string>>({});
  const refresh = useCallback(async () => {
    const list = await listScanJobs(siteId);
    setJobs(list);
    setNow(Date.now());
    // Lượt vừa kết thúc: làm mới dữ liệu trên trang (số trang, trạng thái website)
    let finished = false;
    for (const j of list) {
      if (prev.current[j.id] && ACTIVE.includes(prev.current[j.id] as never) && !ACTIVE.includes(j.status)) finished = true;
      prev.current[j.id] = j.status;
    }
    if (finished) router.refresh();
  }, [siteId, router]);
  const active = jobs.some((j) => ACTIVE.includes(j.status));
  useEffect(() => {
    let alive = true;
    const tick = async () => { if (alive && !document.hidden) await refresh(); };
    tick();
    const t = setInterval(tick, active ? 2000 : 10000);
    return () => { alive = false; clearInterval(t); };
  }, [refresh, active]);
  useEffect(() => {
    const on = (e: Event) => {
      const p = (e as CustomEvent<{ eventType?: string; new?: Partial<ScanJob>; old?: { id?: number } }>).detail;
      const row = p?.new;
      if (p?.eventType === "DELETE" && p.old?.id) { setJobs((l) => l.filter((j) => j.id !== p.old!.id)); return; }
      // Dòng mới có đủ cột (REPLICA IDENTITY mặc định gửi cả dòng với INSERT/UPDATE): ghép vào danh sách ngay
      if (row?.id && row.status && (siteId === undefined || row.site_id === siteId)) {
        setJobs((l) => {
          const next = l.some((j) => j.id === row.id) ? l.map((j) => (j.id === row.id ? { ...j, ...row } as ScanJob : j)) : [row as ScanJob, ...l];
          return next.slice(0, 8);
        });
        setNow(Date.now());
        if (!ACTIVE.includes(row.status)) refresh(); // kết thúc: lấy lại danh sách đầy đủ và làm mới số liệu trang
      } else refresh();
    };
    window.addEventListener(SCAN_EVENT, on);
    return () => window.removeEventListener(SCAN_EVENT, on);
  }, [refresh, siteId]);
  const send = async (id: number, c: ScanCommand) => {
    setError(null);
    const r = await controlScan(id, c);
    if (!r.ok) setError(r.error);
    await refresh();
  };
  const stop = (id: number) => {
    if (armed !== id) { setArmed(id); setTimeout(() => setArmed((a) => (a === id ? null : a)), 4000); return; }
    setArmed(null);
    send(id, "stop");
  };
  // Quét tiếp: mở website kèm hash, extension kiểm tra các trang đã quét, chụp lại trang lỗi rồi quét phần còn lại
  const resume = async (j: ScanJob) => {
    if (!j.site_url) return setError("Không tìm thấy địa chỉ website của lượt quét này.");
    const u = new URL(j.site_url);
    const plain = u.href.split("#")[0];
    u.hash = `siteatlas-resume=${j.id}`;
    setError(null);
    await runOnBot({ chosen: bots.chosen, local: bots.local, localUrl: u.href, kind: "resume", payload: { url: plain, jobId: j.id }, onMsg: (m) => setError(m && !m.ok ? m.text : null) });
  };
  if (!jobs.length) return null;
  return (
    <section className="scan-list" aria-label="Tiến độ quét">
      {error && <p className="adm-alert err">{error}</p>}
      {jobs.map((j) => {
        const live = ACTIVE.includes(j.status);
        const stale = live && now - new Date(j.updated_at).getTime() > STALE_MS;
        const pct = Math.min(100, Math.round((j.done / Math.max(1, j.max)) * 100));
        const label =
          stale ? "Mất kết nối với extension"
          : j.status === "stopping" ? "Đang dừng…"
          : j.status === "paused" ? (j.command === "run" ? "Đang tiếp tục…" : "Tạm dừng")
          : j.status === "running" ? (j.command === "pause" ? "Đang tạm dừng…" : "Đang quét")
          : j.status === "done" ? "Xong"
          : j.status === "stopped" ? "Đã dừng"
          : "Lỗi";
        const tone = stale || j.status === "error" ? "err" : j.status === "done" ? "ok" : j.status === "paused" || j.status === "stopping" ? "warn" : live ? "live" : "";
        const paused = j.status === "paused" || j.command === "pause";
        return (
          <article key={j.id} className={`scan ${tone}`}>
            <div className="scan-head">
              <span className="scan-state"><i />{label}</span>
              <b>{j.title || j.host}</b>
              <small>{j.host}</small>
              {live && !stale && (
                <div className="scan-actions">
                  <button type="button" className="adm-btn sm" disabled={j.status === "stopping"} onClick={() => send(j.id, paused ? "run" : "pause")}>
                    <Icon name={paused ? "arrow" : "pause"} size={13} />{paused ? "Tiếp tục" : "Tạm dừng"}
                  </button>
                  <button type="button" className={`adm-btn sm ${armed === j.id ? "danger" : ""}`} disabled={j.status === "stopping"} onClick={() => stop(j.id)}
                    title="Dừng hẳn lượt quét. Bạn vẫn có thể bấm Quét tiếp sau đó.">
                    <Icon name="stop" size={13} />{armed === j.id ? "Chạm lần nữa để dừng hẳn" : "Dừng hẳn"}
                  </button>
                </div>
              )}
              {(stale || j.status === "stopped" || j.status === "error") && (
                <div className="scan-actions">
                  <BotPicker bots={bots} />
                  <button type="button" className="adm-btn sm primary" onClick={() => resume(j)}
                    title="Kiểm tra lại các trang đã quét, chụp lại trang lỗi rồi quét tiếp phần còn lại">
                    <Icon name="play" size={13} />Quét tiếp
                  </button>
                  {stale && <button type="button" className="adm-btn sm" onClick={() => send(j.id, "dismiss")}>Đóng</button>}
                </div>
              )}
            </div>
            <div className="scan-bar" role="progressbar" aria-valuenow={j.done} aria-valuemin={0} aria-valuemax={j.max}><i style={{ width: `${pct}%` }} /></div>
            {(j.activity || (j.steps?.length ?? 0) > 0) && (
              <div className="scan-log">
                {live && !stale && j.activity && <p className="scan-now"><i />{j.activity}</p>}
                {(() => {
                  const all = j.steps ?? [];
                  const rows = open[j.id] ? all : all.slice(-5);
                  return (
                    <>
                      <ol className={open[j.id] ? "full" : ""}>
                        {rows.map(([t, lv, text], k) => (
                          <li key={`${t}-${k}`} className={lv}><time>{new Date(t).toLocaleTimeString("vi-VN")}</time><span>{text}</span></li>
                        ))}
                      </ol>
                      {all.length > 5 && (
                        <button type="button" className="scan-more" onClick={() => setOpen((o) => ({ ...o, [j.id]: !o[j.id] }))}>
                          {open[j.id] ? "Thu gọn nhật ký" : `Xem nhật ký đầy đủ (${all.length} bước)`}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
            <div className="scan-meta">
              <span><b>{j.done}</b>/{j.max} trang đã lưu</span>
              {(j.reviewed ?? 0) > 0 && <span>{j.reviewed} trang AI đã duyệt xong</span>}
              {live && j.queued > 0 && <span>còn {j.queued} trong hàng</span>}
              {!live && j.status !== "done" && j.queued > 0 && <span>còn {j.queued} trang chưa quét</span>}
              {j.skipped > 0 && <span>bỏ qua {j.skipped} trang trùng template</span>}
              {j.errors > 0 && <span className="e">{j.errors} lỗi</span>}
              {live && !stale && j.current && <span className="cur">{paused && j.status === "paused" ? "dừng trước" : "đang quét"} {j.current}</span>}
              {j.error && <span className="e">{j.error}</span>}
            </div>
          </article>
        );
      })}
    </section>
  );
}
