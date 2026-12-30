import Link from "next/link";
export default function Pager({ current, total, href }: { current: number; total: number; href: (p: number) => string }) {
  if (total <= 1) return null;
  return (
    <div className="adm-pager">
      {current > 1 ? <Link className="adm-btn" href={href(current - 1)}>← Trước</Link> : <span />}
      <span className="muted">Trang {current} / {total}</span>
      {current < total ? <Link className="adm-btn" href={href(current + 1)}>Sau →</Link> : <span />}
    </div>
  );
}
