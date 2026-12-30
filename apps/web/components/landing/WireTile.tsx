// Ô giao diện dạng wireframe vẽ bằng CSS: thay cho ảnh minh hoạ khi kho chưa có ảnh đã duyệt.
const VARIANTS = ["hero", "grid", "split", "pricing", "article", "dark", "gallery", "form"] as const;

const Lines = ({ n, cls = "ln" }: { n: number; cls?: string }) => <>{Array.from({ length: n }, (_, i) => <i key={i} className={cls} />)}</>;

export default function WireTile({ i }: { i: number }) {
  const v = VARIANTS[i % VARIANTS.length];
  const tone = (i * 3 + Math.floor(i / VARIANTS.length)) % 5;
  return (
    <div className={`wt wt-${v} tone-${tone}`} aria-hidden="true">
      <div className="wt-nav"><b /><i /><i /><i /><s /></div>
      {v === "hero" && <div className="wt-body"><i className="h1" /><i className="h1 w70" /><Lines n={2} /><s className="pill" /><u className="img" /></div>}
      {v === "grid" && <div className="wt-body"><i className="h2" /><div className="g3">{Array.from({ length: 6 }, (_, k) => <div key={k}><u /><i className="ln" /></div>)}</div></div>}
      {v === "split" && <div className="wt-body row"><div className="col"><i className="h1" /><i className="h1 w60" /><Lines n={3} /><s className="pill" /></div><u className="img tall" /></div>}
      {v === "pricing" && <div className="wt-body"><i className="h2 c" /><div className="g3 p">{[0, 1, 2].map((k) => <div key={k} className={k === 1 ? "hl" : ""}><i className="ln w40" /><i className="price" /><Lines n={3} /><s className="pill" /></div>)}</div></div>}
      {v === "article" && <div className="wt-body narrow"><i className="ln w30" /><i className="h1" /><i className="h1 w80" /><u className="img" /><Lines n={4} /></div>}
      {v === "dark" && <div className="wt-body c"><b className="dot" /><i className="h1 w60" /><Lines n={1} /><s className="pill" /></div>}
      {v === "gallery" && <div className="wt-body"><div className="mason"><u /><u /><u /><u /><u /><u /></div></div>}
      {v === "form" && <div className="wt-body c"><div className="card"><i className="h2" /><s className="inp" /><s className="inp" /><s className="pill full" /></div></div>}
    </div>
  );
}
