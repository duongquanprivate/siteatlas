"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { revokeConnection } from "../../app/account/actions";
export interface ConnRow { id: number; client_name: string; created_at: string; last_used_at: string | null }
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa dùng");
export default function ConnectionList({ rows }: { rows: ConnRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="ac-card">
      <table className="ac-table">
        <thead><tr><th>Ứng dụng</th><th>Kết nối lúc</th><th>Dùng gần nhất</th><th /></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td><b>{c.client_name}</b></td>
              <td className="ac-muted">{fmt(c.created_at)}</td>
              <td className="ac-muted">{fmt(c.last_used_at)}</td>
              <td className="num">
                <button type="button" className="ac-btn sm danger" disabled={pending}
                  onClick={() => { if (window.confirm(`Ngắt kết nối ${c.client_name}?`)) start(async () => { await revokeConnection(c.id); router.refresh(); }); }}>Ngắt</button>
              </td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={4} className="ac-empty">Chưa có ứng dụng nào kết nối bằng OAuth.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
