"use client";
import { useState } from "react";
const TABS = ["OAuth", "Cursor", "Claude Code", "VS Code"] as const;
/** Hướng dẫn kết nối: OAuth (không cần khoá) hoặc dán khoá vào header Authorization. */
export default function ConnectGuide({ url }: { url: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("OAuth");
  const hdr = { Authorization: "Bearer sa_key_…khoá của bạn" };
  const code: Record<(typeof TABS)[number], string> = {
    OAuth: JSON.stringify({ mcpServers: { siteatlas: { url } } }, null, 2),
    Cursor: JSON.stringify({ mcpServers: { siteatlas: { url, headers: hdr } } }, null, 2),
    "Claude Code": `claude mcp add --transport http siteatlas ${url} \\\n  --header "Authorization: Bearer sa_key_…khoá của bạn"`,
    "VS Code": JSON.stringify({ servers: { siteatlas: { type: "http", url, headers: hdr } } }, null, 2),
  };
  const note: Record<(typeof TABS)[number], string> = {
    OAuth: "Chỉ cần địa chỉ MCP. Lần đầu, ứng dụng mở trình duyệt để bạn đăng nhập Siteatlas và bấm Cho phép. Cách này dùng được cho ChatGPT, Claude, Cursor, Kiro và mọi ứng dụng hỗ trợ MCP qua OAuth.",
    Cursor: "Dán vào ~/.cursor/mcp.json. Thay phần sau “Bearer ” bằng khoá của bạn.",
    "Claude Code": "Chạy lệnh trong terminal. Thay phần sau “Bearer ” bằng khoá của bạn.",
    "VS Code": "Dán vào .vscode/mcp.json trong dự án. Thay phần sau “Bearer ” bằng khoá của bạn.",
  };
  return (
    <div>
      <div className="ac-tabs" role="tablist">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <p className="ac-muted" style={{ margin: "0 0 10px" }}>{note[tab]}</p>
      <pre className="ac-code">{code[tab]}<button type="button" onClick={() => navigator.clipboard.writeText(code[tab])}>Sao chép</button></pre>
    </div>
  );
}
