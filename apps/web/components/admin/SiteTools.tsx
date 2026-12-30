"use client";
import { useState } from "react";
import type { Automation } from "../../lib/automation";
import AnalyzeAllSites from "./AnalyzeAllSites";
import AutomationPanel from "./AutomationPanel";
import Icon from "./Icon";
import QueuePanel from "./QueuePanel";
/** Công cụ thêm và tự động hoá của trang Website, gộp thành một thanh chip. Chỉ khung nào được bấm mới mở. */
export default function SiteTools({ pending, automation, connected, missing }: {
  pending: number; automation: Automation; connected: boolean; missing: number[];
}) {
  const [open, setOpen] = useState<"" | "queue" | "auto">("");
  const toggle = (k: "queue" | "auto") => setOpen((o) => (o === k ? "" : k));
  const autoState = !connected ? "warn" : automation.enabled ? "on" : "off";
  return (
    <section className="tools" aria-label="Công cụ thu thập">
      <div className="tools-bar">
        <button type="button" className={`tool-chip ${open === "queue" ? "open" : ""}`} aria-expanded={open === "queue"} onClick={() => toggle("queue")}>
          <Icon name="inbox" size={14} />Thêm nhiều website{pending > 0 && <span className="n">{pending} chờ</span>}
        </button>
        <button type="button" className={`tool-chip ${open === "auto" ? "open" : ""}`} aria-expanded={open === "auto"} onClick={() => toggle("auto")}>
          <Icon name="refresh" size={14} />Tự động hoá
          <span className={`dot ${autoState}`} />
          <span className="n">{!connected ? "chưa kết nối" : automation.enabled ? automation.times.join(", ") : "tắt"}</span>
        </button>
        <AnalyzeAllSites ids={missing} />
      </div>
      <div className="tool-pane" hidden={open !== "queue"}><QueuePanel pending={pending} /></div>
      <div className="tool-pane" hidden={open !== "auto"}><AutomationPanel initial={automation} connected={connected} /></div>
    </section>
  );
}
