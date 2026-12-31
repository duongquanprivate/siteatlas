"use client";
import { useState } from "react";
export default function CopyButton({ text, label = "Sao chép", className = "ac-btn sm" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}>
      {done ? "Đã chép ✓" : label}
    </button>
  );
}
