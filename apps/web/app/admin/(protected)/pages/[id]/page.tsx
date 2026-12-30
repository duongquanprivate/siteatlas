import { notFound } from "next/navigation";
import { createSessionClient } from "../../../../../lib/supabase-server";
import PageHeader from "../../../../../components/admin/PageHeader";
import Icon from "../../../../../components/admin/Icon";
import SectionViewer, { type SectionItem } from "../../../../../components/admin/SectionViewer";
import { recaptureUrl } from "../../../../../lib/recapture";
export const metadata = { title: "Section · Siteatlas Admin" };
export default async function PageSections({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createSessionClient();
  // "*" để vẫn chạy khi cột sections chưa được tạo
  const { data: page } = await db.from("pages").select("*, site:sites(id, title)").eq("id", Number(id)).maybeSingle();
  if (!page) notFound();
  const u = new URL(page.url);
  const sec = (page.sections ?? {}) as Partial<Record<"desktop" | "mobile", SectionItem[]>>;
  const isState = u.hash.startsWith("#state-");
  return (
    <>
      <PageHeader
        back={{ href: page.site ? `/admin/sites/${page.site.id}` : "/admin/pool", label: page.site?.title ?? "Duyệt ảnh" }}
        title={page.title || u.pathname}
        subtitle={<>{u.hostname}{u.pathname}</>}
        actions={<>
          <a className="adm-btn" href={page.url.split("#")[0]} target="_blank" rel="noreferrer">Mở trang<Icon name="external" size={13} /></a>
          {!isState && <a className="adm-btn primary" href={recaptureUrl(page)} target="_blank" rel="noreferrer"><Icon name="refresh" size={14} />Chụp lại section</a>}
        </>}
      />
      <SectionViewer
        pageId={page.id}
        host={u.hostname.replace(/^www\./, "")}
        sections={{ desktop: sec.desktop ?? [], mobile: sec.mobile ?? [] }}
        fallback={{ desktop: page.screenshot_path, mobile: page.mobile_path }}
      />
    </>
  );
}
