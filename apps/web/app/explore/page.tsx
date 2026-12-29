import { getSupabase, imageUrl } from "../../lib/supabase";

export const dynamic = "force-dynamic";

// TODO: bộ lọc tag, tìm kiếm, trang chi tiết /sites/[id], phân trang.
export default async function Explore() {
  const { data } = await getSupabase().rpc("search_designs", { lim: 24 });
  return (
    <main style={{ padding: 24, display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" }}>
      {(data ?? []).map((d: any) => (
        <figure key={d.screenshot_id} style={{ margin: 0 }}>
          <img src={imageUrl(d.path)} alt={d.title} style={{ width: "100%", borderRadius: 8 }} loading="lazy" />
          <figcaption>{d.title}</figcaption>
        </figure>
      ))}
    </main>
  );
}
