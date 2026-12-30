import Link from "next/link";
import Icon from "./Icon";

export default function PageHeader({ title, subtitle, back, actions, kicker }: {
  title: React.ReactNode; subtitle?: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode; kicker?: React.ReactNode;
}) {
  return (
    <header className="adm-head">
      <div>
        {back && <Link href={back.href} className="adm-back"><Icon name="back" size={14} />{back.label}</Link>}
        {kicker && !back && <p className="adm-kicker">{kicker}</p>}
        <h1>{title}</h1>
        {subtitle && <p className="adm-sub">{subtitle}</p>}
      </div>
      {actions && <div className="adm-actions">{actions}</div>}
    </header>
  );
}
