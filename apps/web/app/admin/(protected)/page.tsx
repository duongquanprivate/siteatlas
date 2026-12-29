import { createSessionClient } from "../../../lib/supabase-server";

export const metadata = { title: "Admin · Siteatlas" };

async function count(table: string) {
  const supabase = await createSessionClient();
  const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
  return count ?? 0;
}

export default async function AdminHome() {
  const [sites, shots, tags] = await Promise.all([count("sites"), count("screenshots"), count("tags")]);
  const stats = [["Website", sites], ["Ảnh chụp", shots], ["Tag", tags]] as const;
  return (
    <>
      <h1>Tổng quan</h1>
      <div className="grid3">
        {stats.map(([label, n]) => (
          <div key={label} className="card stat"><span className="muted">{label}</span><b>{n}</b></div>
        ))}
      </div>
      {/* TODO: quản lý nguồn crawl, chạy crawl/tag, duyệt và sửa tag */}
    </>
  );
}
