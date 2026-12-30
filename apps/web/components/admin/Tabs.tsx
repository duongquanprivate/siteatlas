import Link from "next/link";

export default function Tabs({ items }: { items: { href: string; label: string; count?: number; on: boolean }[] }) {
  return (
    <div className="adm-tabs" role="tablist">
      {items.map((t) => (
        <Link key={t.href} href={t.href} role="tab" aria-selected={t.on} className={t.on ? "on" : ""}>
          {t.label}{t.count !== undefined && <span className="n">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
