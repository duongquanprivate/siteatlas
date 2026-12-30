import { fmtDate } from "../../lib/format";
interface Font { family: string; share: number; weights: number[]; roles: string[]; source: string }
interface TypeStyle { size: number; weight: number; lineHeight: number; letterSpacing: number; family: string }
export interface Profile {
  fonts?: Font[];
  type?: Record<string, TypeStyle | null>;
  grid?: {
    container: number | null; columns: { columns: number; count: number }[]; gaps: { px: number; count: number }[];
    breakpoints: number[]; uses: { grid: number; flex: number; float: number; multicolumn: number }; css_blocked?: number;
  };
  tech?: { name: string; category: string }[];
  grid_url?: string;
  pages_analyzed?: number;
  updated_at?: string;
}
const ROLE: Record<string, string> = { heading: "Tiêu đề", body: "Nội dung", mono: "Mono" };
/** Hồ sơ kỹ thuật của website: font chữ, grid, công nghệ (do extension ghi nhận khi chụp). */
export default function SiteProfile({ profile }: { profile: Profile | null | undefined }) {
  if (!profile || (!profile.fonts?.length && !profile.tech?.length && !profile.grid)) {
    return (
      <section className="adm-panel">
        <h2 className="adm-h2" style={{ marginTop: 0 }}>Hồ sơ kỹ thuật</h2>
        <p className="muted">Chưa có dữ liệu. Chụp một trang của website này bằng extension bản mới để ghi nhận font chữ, grid và công nghệ.</p>
      </section>
    );
  }
  const { fonts = [], type, grid, tech = [] } = profile;
  const groups = new Map<string, string[]>();
  for (const t of tech) groups.set(t.category, [...(groups.get(t.category) ?? []), t.name]);
  const styles = Object.entries(type ?? {}).filter(([, v]) => v) as [string, TypeStyle][];
  const label: Record<string, string> = { h1: "H1", h2: "H2", h3: "H3", body: "Đoạn văn" };
  return (
    <section className="sp">
      <div className="sp-head">
        <h2 className="adm-h2" style={{ margin: 0 }}>Hồ sơ kỹ thuật</h2>
        <span className="muted small">{profile.pages_analyzed ?? 1} lần phân tích{profile.updated_at ? ` · cập nhật ${fmtDate(profile.updated_at)}` : ""}</span>
      </div>
      <div className="sp-cols">
        <div className="adm-panel">
          <h3>Font chữ</h3>
          {fonts.length === 0 ? <p className="muted">Không phát hiện.</p> : (
            <ul className="sp-fonts">
              {fonts.map((f) => (
                <li key={f.family}>
                  <div className="sp-fam"><b>{f.family}</b><span className="muted">{f.share}%</span></div>
                  <div className="sp-bar"><i style={{ width: `${Math.max(3, f.share)}%` }} /></div>
                  <div className="sp-meta">
                    {f.roles.map((r) => ROLE[r] ?? r).join(", ")} · {f.source} · weight {f.weights.join(", ")}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {styles.length > 0 && (
            <table className="sp-type">
              <thead><tr><th></th><th>Cỡ</th><th>Weight</th><th>Dòng</th><th>Letter</th></tr></thead>
              <tbody>
                {styles.map(([k, s]) => (
                  <tr key={k}><td>{label[k] ?? k}</td><td>{s.size}px</td><td>{s.weight}</td><td>{s.lineHeight}</td><td>{s.letterSpacing}px</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="adm-panel">
          <h3>Grid &amp; layout</h3>
          {!grid ? <p className="muted">Không phát hiện.</p> : (
            <dl className="sp-dl">
              <dt>Container tối đa</dt><dd>{grid.container ? `${grid.container}px` : "Không đặt max-width cố định"}</dd>
              <dt>Số cột (CSS grid)</dt><dd>{grid.columns.length ? grid.columns.map((c) => `${c.columns} cột × ${c.count}`).join(" · ") : "Không dùng"}</dd>
              <dt>Khoảng cách (gap)</dt><dd>{grid.gaps.length ? grid.gaps.map((g) => `${g.px}px`).join(" · ") : "—"}</dd>
              <dt>Breakpoint</dt><dd>{grid.breakpoints.length ? grid.breakpoints.map((b) => `${b}px`).join(" · ") : grid.css_blocked ? "Không đọc được (CSS từ domain khác)" : "—"}</dd>
              <dt>Cách bố cục</dt>
              <dd>Grid {grid.uses.grid} · Flex {grid.uses.flex}{grid.uses.float ? ` · Float ${grid.uses.float}` : ""}{grid.uses.multicolumn ? ` · Multi-column ${grid.uses.multicolumn}` : ""}</dd>
            </dl>
          )}
          {profile.grid_url && <p className="muted small">Đo trên {new URL(profile.grid_url).pathname}</p>}
        </div>
        <div className="adm-panel">
          <h3>Công nghệ</h3>
          {groups.size === 0 ? <p className="muted">Không phát hiện công nghệ nào.</p> : (
            <dl className="sp-dl">
              {[...groups].map(([cat, names]) => (
                <div key={cat} className="sp-tech">
                  <dt>{cat}</dt>
                  <dd>{names.map((n) => <span key={n} className="adm-chip">{n}</span>)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
