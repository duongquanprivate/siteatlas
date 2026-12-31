import Link from "next/link";
import { getSupabase, imageUrl } from "../lib/supabase";
import { PAGE_TYPES } from "../lib/page-types";
import WireTile from "../components/landing/WireTile";
import "./landing.css";

export const dynamic = "force-dynamic";

type Shot = { screenshot_id: number; title: string; path: string; kind: string };
type Site = { id: number; title: string; url: string; source: string; published_at: string | null };

async function load() {
  try {
    const db = getSupabase();
    const [sites, shots, recent] = await Promise.all([
      db.from("sites").select("*", { count: "exact", head: true }),
      db.rpc("search_designs", { lim: 30 }),
      db.from("sites").select("id, title, url, source, published_at").neq("crawl_status", "blocked")
        .order("crawled_at", { ascending: false }).limit(6),
    ]);
    return {
      sites: sites.count ?? 0,
      shots: ((shots.data ?? []) as Shot[]).filter((s) => s.kind === "full"),
      recent: (recent.data ?? []) as Site[],
    };
  } catch {
    return { sites: 0, shots: [] as Shot[], recent: [] as Site[] };
  }
}

const STEPS = [
  ["Thu thập", "Lấy website mới đăng trên Siteinspire, đi từ mới nhất về cũ nhất.", "Siteinspire MCP"],
  ["Chụp", "Mỗi trang được chụp từng section ở desktop 1920px và mobile 390px.", "Playwright · Extension"],
  ["Khám phá bằng AI", "Simulator để Gemini tự bấm menu, modal, tab: những trạng thái crawler thường bỏ sót.", "Gemini"],
  ["Duyệt & phân loại", "Người duyệt chọn ảnh đáng giữ và gắn loại trang trước khi đưa lên thư viện.", `${PAGE_TYPES.length} loại trang`],
  ["Tra cứu qua MCP", "Trợ lý AI thiết kế hỏi thư viện bằng ngôn ngữ tự nhiên thay vì đoán.", "search_designs"],
] as const;

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—");
const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");

export default async function Home() {
  const { sites, shots, recent } = await load();

  // 3 hàng băng chuyền: xen ảnh đã duyệt (nếu có) với ô wireframe
  const rows = [0, 1, 2].map((r) =>
    Array.from({ length: 9 }, (_, k) => {
      const n = r * 9 + k;
      const shot = shots.length && n % 3 === 1 ? shots[Math.floor(n / 3) % shots.length] : null;
      return { n, shot };
    }),
  );

  return (
    <div className="lp">
      <header className="lp-top">
        <Link href="/" className="lp-logo">Siteatlas<sup>®</sup></Link>
        <nav>
          <Link href="/explore">Khám phá</Link>
          <a href="#how">Cách hoạt động</a>
          <a href="#mcp">MCP</a>
          <Link href="/login">Đăng nhập</Link>
          <Link href="/signup">Tạo tài khoản</Link>
        </nav>
        <span className="lp-live"><i />{sites.toLocaleString("vi-VN")} website · {shots.length} màn hình đã duyệt</span>
      </header>

      <section className="lp-hero">
        <p className="lp-kicker">[ 01 ] Thư viện tham khảo cho designer và AI</p>
        <h1>Atlas của<br />giao diện <em>web.</em></h1>
        <div className="lp-hero-foot">
          <p>
            Siteatlas chụp lại những website đẹp nhất, từng trang, cả desktop lẫn mobile. Con người duyệt,
            AI phân loại, và trợ lý thiết kế của bạn tra cứu trực tiếp qua MCP.
          </p>
          <div className="lp-cta">
            <Link href="/explore" className="lp-btn">Khám phá thư viện <span>→</span></Link>
            <a href="#mcp" className="lp-btn ghost">Kết nối MCP</a>
          </div>
        </div>
      </section>

      <section className="lp-wall" aria-label="Một phần thư viện">
        {rows.map((row, r) => (
          <div key={r} className={`lp-row ${r % 2 ? "rev" : ""}`}>
            <div className="lp-track">
              {[...row, ...row].map(({ n, shot }, k) => (
                <figure key={k} className="lp-tile" aria-hidden={k >= row.length}>
                  {shot ? <img src={imageUrl(shot.path)} alt={k < row.length ? shot.title : ""} loading="lazy" /> : <WireTile i={n} />}
                  <figcaption>{shot ? shot.title : `Mẫu ${String(n + 1).padStart(2, "0")}`}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="lp-index" id="how">
        <div className="lp-section-head">
          <p className="lp-kicker">[ 02 ] Cách hoạt động</p>
          <h2>Từ một đường link<br />đến một tham khảo dùng được.</h2>
        </div>
        <ol>
          {STEPS.map(([t, d, m], i) => (
            <li key={t}>
              <span className="no">{String(i + 1).padStart(2, "0")}</span>
              <b>{t}</b>
              <p>{d}</p>
              <span className="meta">{m}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp-mcp" id="mcp">
        <div>
          <p className="lp-kicker">[ 03 ] Model Context Protocol</p>
          <h2>Trợ lý AI của bạn<br />nhìn thấy <em>thật,</em><br />không đoán.</h2>
          <p className="lp-muted">
            Kết nối Siteatlas vào Kiro, Claude, Cursor hay bất kỳ client MCP nào. AI tìm màn hình theo loại trang,
            phong cách và thành phần, rồi thiết kế dựa trên ví dụ có thật.
          </p>
        </div>
        <pre className="lp-code" aria-label="Ví dụ gọi MCP">
          <span className="c">{"// markdao.site/api/mcp"}</span>{"\n"}
          <span className="f">search_designs</span>{"({\n"}
          {"  styles: ["}<span className="s">&quot;Minimal&quot;</span>{", "}<span className="s">&quot;Big Type&quot;</span>{"],\n"}
          {"  subjects: ["}<span className="s">&quot;Architecture&quot;</span>{"],\n"}
          {"  require_mobile: "}<span className="n">true</span>{"\n})\n\n"}
          <span className="c">{"// → ảnh desktop + mobile, chia đoạn để AI xem"}</span>{"\n"}
          <span className="f">get_screenshot</span>{"({ id: "}<span className="n">21</span>{", slice: "}<span className="n">0</span>{" })"}{"\n"}
        </pre>
      </section>

      <section className="lp-types">
        <p className="lp-kicker">[ 04 ] Phân loại theo loại trang</p>
        <p className="lp-typelist">
          {PAGE_TYPES.map(([v, l], i) => (
            <span key={v}>{l}{i < PAGE_TYPES.length - 1 && <em> / </em>}</span>
          ))}
        </p>
      </section>

      {recent.length > 0 && (
        <section className="lp-recent">
          <div className="lp-section-head row">
            <p className="lp-kicker">[ 05 ] Mới thu thập</p>
            <Link href="/explore" className="lp-link">Xem thư viện →</Link>
          </div>
          <table>
            <tbody>
              {recent.map((s, i) => (
                <tr key={s.id}>
                  <td className="no">{String(i + 1).padStart(3, "0")}</td>
                  <td className="t">{s.title}</td>
                  <td className="hide-sm">{host(s.url)}</td>
                  <td className="hide-sm">{s.source}</td>
                  <td className="r">{fmt(s.published_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="lp-foot">
        <div className="lp-foot-links">
          <span>© {new Date().getFullYear()} Siteatlas</span>
          <Link href="/explore">Khám phá</Link>
          <a href="#mcp">MCP</a>
          <Link href="/admin/login">Admin</Link>
        </div>
        <p className="lp-mark" aria-hidden="true">Siteatlas</p>
      </footer>
    </div>
  );
}
