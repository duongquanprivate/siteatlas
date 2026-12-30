import { getSupabase, imageUrl } from "../../lib/supabase";
import { PAGE_TYPES } from "../../lib/page-types";
export const dynamic = "force-dynamic";
export const metadata = { title: "Khám phá · Siteatlas" };
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** "" = bỏ qua, "1" = có, "0" = không */
const tri = (v: string): boolean | null => (v === "1" ? true : v === "0" ? false : null);
const PAGE_SIZE = 24;
const TRI_FIELDS: [string, string][] = [
  ["image", "Hình ảnh"],
  ["text", "Chữ"],
  ["heading", "Heading"],
  ["asym", "Bất đối xứng"],
];
export default async function Explore({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const type = one(sp.type);
  const device = one(sp.device);
  const cols = Number(one(sp.cols));
  const page = Math.max(1, Math.trunc(Number(one(sp.page))) || 1);
  const { data, error } = await getSupabase().rpc("search_pages", {
    q: q || null,
    page_types: PAGE_TYPES.some(([v]) => v === type) ? [type] : null,
    sec_device: device === "desktop" || device === "mobile" ? device : null,
    sec_has_image: tri(one(sp.image)),
    sec_has_text: tri(one(sp.text)),
    sec_has_heading: tri(one(sp.heading)),
    sec_columns: Number.isInteger(cols) && cols >= 1 && cols <= 6 ? cols : null,
    sec_asymmetric: tri(one(sp.asym)),
    lim: PAGE_SIZE,
    off: (page - 1) * PAGE_SIZE,
  });
  const rows = (data ?? []) as any[];
  const total = Number(rows[0]?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (n: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (k !== "page" && one(v)) p.set(k, one(v));
    if (n > 1) p.set("page", String(n));
    return `/explore?${p}`;
  };
  return (
    <main style={{ padding: 24 }}>
      <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end", marginBottom: 20 }}>
        <label>Từ khoá<br /><input name="q" defaultValue={q} placeholder="Tên site, URL, tag…" /></label>
        <label>Loại trang<br />
          <select name="type" defaultValue={type}>
            <option value="">Tất cả</option>
            {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <fieldset style={{ display: "flex", gap: 12, alignItems: "end", border: "1px solid #ddd", borderRadius: 8 }}>
          <legend>Section (có ít nhất một section thoả tất cả)</legend>
          <label>Thiết bị<br />
            <select name="device" defaultValue={device}>
              <option value="">Cả hai</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option>
            </select>
          </label>
          {TRI_FIELDS.map(([k, l]) => (
            <label key={k}>{l}<br />
              <select name={k} defaultValue={one(sp[k])}>
                <option value="">Bất kỳ</option><option value="1">Có</option><option value="0">Không</option>
              </select>
            </label>
          ))}
          <label>Số cột<br />
            <select name="cols" defaultValue={one(sp.cols)}>
              <option value="">Bất kỳ</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </fieldset>
        <button type="submit">Lọc</button>
        <a href="/explore">Xoá lọc</a>
      </form>
      {error && <p role="alert">Lỗi tải dữ liệu: {error.message}</p>}
      {!error && <p>{total} kết quả</p>}
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" }}>
        {rows.map((d) => (
          <figure key={d.id} style={{ margin: 0 }}>
            <div style={{ aspectRatio: "4 / 3", overflow: "hidden", borderRadius: 8, border: "1px solid #ddd" }}>
              <img src={imageUrl(d.screenshot_path)} alt={d.title ?? d.site_title} loading="lazy"
                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            </div>
            <figcaption>
              {d.site_title}
              {Array.isArray(d.matched_sections) && <small> · {d.matched_sections.length} section khớp</small>}
            </figcaption>
          </figure>
        ))}
      </div>
      {pages > 1 && (
        <nav style={{ display: "flex", gap: 16, marginTop: 24 }}>
          {page > 1 && <a href={link(page - 1)}>← Trước</a>}
          <span>Trang {page}/{pages}</span>
          {page < pages && <a href={link(page + 1)}>Sau →</a>}
        </nav>
      )}
    </main>
  );
}
