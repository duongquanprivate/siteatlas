"use client";
import { useState } from "react";

/** Ô chữ có nút sao chép (dùng cho chrome://extensions vì trình duyệt không cho bấm link chrome://). */
export default function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="adm-copy">
      <code>{text}</code>
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
        {done ? "Đã chép" : "Sao chép"}
      </button>
    </span>
  );
}
