import Link from "next/link";
import { redirect } from "next/navigation";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import AccountNav from "../../components/account/AccountNav";
import { logoutUser } from "./actions";
import "../account.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Tài khoản · Siteatlas" };
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const { data: { user } } = await (await createSessionClient()).auth.getUser();
  if (!user) redirect("/login?next=/account");
  const email = user.email ?? "";
  return (
    <div className="ac ac-app">
      <aside className="ac-side">
        <Link href="/" className="ac-logo">Siteatlas</Link>
        <AccountNav admin={isAdmin(user)} />
        <div className="ac-me">
          <span className="ac-avatar">{email.slice(0, 1).toUpperCase()}</span>
          <span title={email}>{email}</span>
          <form action={logoutUser}><button className="ac-btn sm" aria-label="Đăng xuất">Thoát</button></form>
        </div>
      </aside>
      <main className="ac-main">{children}</main>
    </div>
  );
}
