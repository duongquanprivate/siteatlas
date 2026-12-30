// robots.txt tối giản: chọn nhóm "SiteatlasBot" nếu có, không thì "*"; luật dài nhất thắng, hòa thì Allow.
const BOT = "siteatlasbot";
const cache = new Map();

function parse(txt) {
  const groups = [];
  let cur = null;
  let lastUA = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const i = line.indexOf(":");
    if (!line || i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === "user-agent") {
      if (!cur || !lastUA) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
      lastUA = true;
    } else {
      lastUA = false;
      if (cur && (k === "allow" || k === "disallow") && v) cur.rules.push({ allow: k === "allow", path: v });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && BOT.includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

function toRegex(path) {
  const body = path.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp("^" + body.replace(/\\\$$/, "$"));
}

function allowed(rules, url) {
  const u = new URL(url);
  let p = u.pathname + u.search;
  try { p = decodeURIComponent(p); } catch { /* giữ nguyên */ }
  let best = null;
  for (const r of rules) {
    if (!toRegex(r.path).test(p)) continue;
    if (!best || r.path.length > best.len || (r.path.length === best.len && r.allow)) best = { len: r.path.length, allow: r.allow };
  }
  return best ? best.allow : true;
}

/** Trả hàm isAllowed(url) cho một origin. Không đọc được robots.txt thì cho phép. */
export async function robotsFor(origin) {
  if (cache.has(origin)) return cache.get(origin);
  let txt = "";
  try {
    const r = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(10000) });
    if (r.ok) txt = await r.text();
  } catch { /* coi như không có */ }
  const rules = parse(txt);
  const fn = (url) => allowed(rules, url);
  cache.set(origin, fn);
  return fn;
}
