"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteSite } from "../../app/admin/site-actions";
import Icon from "./Icon";
/** Xoá hẳn website: chạm lần 1 để hỏi lại (nêu số trang sẽ mất), lần 2 trong 5 giây để xoá. */
export default function DeleteSiteButton({ siteId, title, pages, redirectTo, variant = "icon" }: {
  siteId: number; title: string; pages: number; redirectTo?: string; variant?: "icon" | "button";
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const click = () => {
    if (!confirm) {
      setConfirm(true);
      setError(null);
      setTimeout(() => setConfirm(false), 5000);
      return;
    }
    setConfirm(false);
    start(async () => {
      const r = await deleteSite(siteId);
      if (!r.ok) return setError(r.error);
      if (redirectTo) router.push(redirectTo); else router.refresh();
    });
  };
  const label = pending ? "Đang xoá…" : confirm ? `Xoá hẳn ${title} và ${pages} trang?` : "Xoá website";
  return (
    <>
      <button type="button" disabled={pending} onClick={click} title={`Xoá hẳn website ${title} cùng ${pages} trang và ảnh`}
        aria-label={confirm ? `Chạm lần nữa để xoá hẳn ${title}` : `Xoá website ${title}`}
        className={variant === "button" ? `adm-btn ${confirm ? "danger" : ""}` : `adm-del ${confirm ? "confirm" : ""}`}>
        <Icon name="trash" size={variant === "button" ? 14 : 15} />
        {(variant === "button" || confirm || pending) && <span>{variant === "button" ? label : confirm ? "Xoá hẳn?" : "Đang xoá…"}</span>}
      </button>
      {error && <span className="sv-err" role="alert">{error}</span>}
    </>
  );
}
