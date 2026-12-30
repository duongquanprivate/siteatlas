import { createSessionClient } from "../../../../../lib/supabase-server";
import ReviewDeck, { type DeckItem } from "../../../../../components/admin/ReviewDeck";

export const metadata = { title: "Duyệt nhanh · Siteatlas Admin" };
const BATCH = 80;

export default async function QuickReview({ searchParams }: { searchParams: Promise<{ site?: string; start?: string }> }) {
  const sp = await searchParams;
  const db = await createSessionClient();
  let q = db.from("pages")
    .select("id, url, title, screenshot_path, mobile_path, page_type, found_by, site:sites(id, title, url)", { count: "exact" })
    .eq("pool", "unqualified")
    .not("screenshot_path", "is", null)
    .order("captured_at", { ascending: false })
    .limit(BATCH);
  if (sp.site) q = q.eq("site_id", Number(sp.site));
  const { data, count } = await q;
  let items = (data ?? []) as unknown as DeckItem[];

  // Mở từ một ảnh cụ thể: đưa ảnh đó lên đầu
  const start = Number(sp.start);
  if (start) {
    const i = items.findIndex((x) => x.id === start);
    if (i > 0) items = [items[i], ...items.slice(0, i), ...items.slice(i + 1)];
  }
  return <ReviewDeck items={items} total={count ?? items.length} siteFilter={sp.site ? items[0]?.site?.title ?? `#${sp.site}` : null} />;
}
