"use client";
import { useState, useTransition } from "react";
import { approve, deny, type AuthRequest } from "../actions";

export default function Consent({ req, clientName, email }: { req: AuthRequest; clientName: string; email: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string; redirect?: string; approved?: boolean } | null>(null);

  const go = (allow: boolean) => start(async () => {
    const r = await (allow ? approve(req) : deny(req));
    if (!r.ok) return setResult({ ok: false, text: r.error });
    setResult({ ok: true, approved: allow, redirect: r.redirect, text: allow ? "Đã kết nối thành công" : "Đã từ chối kết nối" });
    // Cho người dùng thấy thông báo rồi mới trả về ứng dụng
    setTimeout(() => { window.location.href = r.redirect; }, allow ? 1400 : 800);
  });

  if (result?.ok) {
    return (
      <div className="oa-card oa-done">
        <div className={`oa-check ${result.approved ? "" : "no"}`} aria-hidden="true">{result.approved ? "✓" : "✕"}</div>
        <h1>{result.text}</h1>
        <p className="muted">
          {result.approved
            ? <><b>{clientName}</b> đã có thể đọc thư viện Siteatlas. Đang quay về ứng dụng…</>
            : <>Đang quay về <b>{clientName}</b>…</>}
        </p>
        <p className="muted small">Bạn có thể đóng tab này. Nếu ứng dụng không tự cập nhật, <a href={result.redirect}>bấm vào đây</a>.</p>
      </div>
    );
  }

  return (
    <div className="oa-card">
      <div className="oa-pair" aria-hidden="true">
        <span className="oa-app">{clientName.slice(0, 1).toUpperCase()}</span>
        <span className="oa-dots"><i /><i /><i /></span>
        <span className="adm-logo oa-logo">S</span>
      </div>
      <h1><b>{clientName}</b> muốn kết nối với Siteatlas</h1>
      <p className="muted">Đăng nhập với <b>{email}</b></p>
      <ul className="oa-perms">
        <li><span>✓</span>Tìm và lọc thiết kế đã duyệt theo loại trang, phong cách, lĩnh vực</li>
        <li><span>✓</span>Xem và tải ảnh chụp desktop, mobile</li>
        <li className="no"><span>✕</span>Không thể duyệt, sửa hay xoá dữ liệu</li>
      </ul>
      {result && !result.ok && <p className="adm-alert err">{result.text}</p>}
      <div className="oa-actions">
        <button type="button" className="adm-btn" disabled={pending} onClick={() => go(false)}>Từ chối</button>
        <button type="button" className="adm-btn primary" disabled={pending} onClick={() => go(true)}>{pending ? "Đang kết nối…" : "Cho phép"}</button>
      </div>
      <p className="muted small">Bạn có thể ngắt kết nối bất cứ lúc nào trong Tài khoản → Khoá MCP & kết nối.</p>
    </div>
  );
}
