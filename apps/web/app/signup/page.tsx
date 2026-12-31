import { redirect } from "next/navigation";
import AuthShell from "../../components/account/AuthShell";
import AuthForm from "../../components/account/AuthForm";
import { createSessionClient } from "../../lib/supabase-server";
import { safeNext } from "../../lib/next-path";
export const dynamic = "force-dynamic";
export const metadata = { title: "Tạo tài khoản · Siteatlas" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "");
  const { data: { user } } = await (await createSessionClient()).auth.getUser();
  if (user) redirect(next || "/account");
  return <AuthShell><AuthForm mode="signup" next={next || undefined} notice={sp.notice?.slice(0, 200)} /></AuthShell>;
}
