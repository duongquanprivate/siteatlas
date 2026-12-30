// Phân tích kỹ thuật của một trang: font chữ, grid, công nghệ. Hàm analyzeInPage chạy TRONG trang (qua Runtime.evaluate),
// nên phải tự chứa, không dùng biến bên ngoài.
function analyzeInPage() {
  const num = (v) => parseFloat(v) || 0;
  const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  const bump = (map, k, by = 1) => map.set(k, (map.get(k) ?? 0) + by);
  const els = [...document.body.querySelectorAll("*")].slice(0, 5000);
  const vw = innerWidth;

  // ---------- Font ----------
  const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|emoji|math|fangsong|inherit|initial)$/i;
  const clean = (s) => s.trim().replace(/^["']|["']$/g, "");
  const familyOf = (ff) => {
    const parts = ff.split(",").map(clean);
    const named = parts.find((f) => f && !GENERIC.test(f));
    if (parts[0] && /^(system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif)$/i.test(parts[0])) return "System UI";
    return named || parts[0] || "";
  };
  const loaded = new Map(); // tên font -> nguồn
  const loadedNames = new Set([...document.fonts].map((f) => clean(f.family).toLowerCase()));
  const hasLink = (re) => [...document.querySelectorAll("link[href], style")].some((n) => re.test(n.href || n.textContent || ""));
  const gfonts = hasLink(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  const adobe = hasLink(/use\.typekit\.net|fonts\.adobe\.com/);
  const bunny = hasLink(/fonts\.bunny\.net/);
  const fontshare = hasLink(/fontshare\.com/);
  try {
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type !== CSSRule.FONT_FACE_RULE) continue;
        const fam = clean(r.style.getPropertyValue("font-family")).toLowerCase();
        const src = r.style.getPropertyValue("src");
        loaded.set(fam, /fonts\.gstatic\.com/.test(src) ? "Google Fonts" : /typekit|adobe/.test(src) ? "Adobe Fonts" : /bunny/.test(src) ? "Bunny Fonts" : /fontshare|cdnfonts/.test(src) ? "Fontshare" : "Tự host");
      }
    }
  } catch {}
  const sourceOf = (fam) => {
    const k = fam.toLowerCase();
    if (fam === "System UI") return "Hệ thống";
    if (loaded.has(k)) return loaded.get(k);
    if (loadedNames.has(k)) return adobe ? "Adobe Fonts" : gfonts ? "Google Fonts" : "Tự host";
    if (gfonts && !adobe) return "Google Fonts";
    return "Hệ thống";
  };
  const fonts = new Map(); // family -> {chars, weights, roles}
  let totalChars = 0;
  for (const el of els) {
    let text = 0;
    for (const n of el.childNodes) if (n.nodeType === 3) text += n.textContent.trim().length;
    if (!text) continue;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") continue;
    const fam = familyOf(s.fontFamily);
    if (!fam) continue;
    const f = fonts.get(fam) ?? { chars: 0, weights: new Set(), roles: new Set() };
    f.chars += text; totalChars += text;
    f.weights.add(Number(s.fontWeight) || 400);
    f.roles.add(/^H[1-6]$/.test(el.tagName) ? "heading" : /^(CODE|PRE|KBD|SAMP)$/.test(el.tagName) || /monospace/i.test(s.fontFamily) ? "mono" : "body");
    fonts.set(fam, f);
  }
  const fontList = top(new Map([...fonts].map(([k, v]) => [k, v.chars])), 6).map(([family, chars]) => {
    const f = fonts.get(family);
    return { family, share: totalChars ? Math.round((chars / totalChars) * 100) : 0, weights: [...f.weights].sort((a, b) => a - b), roles: [...f.roles], source: sourceOf(family) };
  });
  const sample = (sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.offsetParent !== null && e.textContent.trim());
    if (!el) return null;
    const s = getComputedStyle(el), size = num(s.fontSize);
    return { size: Math.round(size * 10) / 10, weight: Number(s.fontWeight) || 400, lineHeight: s.lineHeight === "normal" ? 1.2 : Math.round((num(s.lineHeight) / size) * 100) / 100,
      letterSpacing: s.letterSpacing === "normal" ? 0 : Math.round(num(s.letterSpacing) * 100) / 100, family: familyOf(s.fontFamily) };
  };
  const type = { h1: sample("h1"), h2: sample("h2"), h3: sample("h3"), body: sample("p") };

  // ---------- Grid ----------
  let nGrid = 0, nFlex = 0, nFloat = 0, nColumns = 0;
  const cols = new Map(), gaps = new Map(), maxW = new Map();
  for (const el of els) {
    const s = getComputedStyle(el);
    if (s.display === "none") continue;
    const w = el.getBoundingClientRect().width;
    if (s.display.includes("grid")) {
      nGrid++;
      const tracks = s.gridTemplateColumns === "none" ? 0 : s.gridTemplateColumns.trim().split(/\s+/).length;
      if (tracks >= 2 && w >= 500) bump(cols, tracks);
    } else if (s.display.includes("flex")) nFlex++;
    if ((s.float === "left" || s.float === "right") && w > 100) nFloat++;
    if (s.columnCount !== "auto") nColumns++;
    if ((s.display.includes("grid") || s.display.includes("flex")) && w >= 500) {
      const g = num(s.columnGap);
      if (g >= 4 && g <= 160) bump(gaps, Math.round(g));
    }
    if (s.maxWidth.endsWith("px") && w >= 600 && num(s.maxWidth) >= 600 && num(s.maxWidth) <= vw) bump(maxW, Math.round(num(s.maxWidth)));
  }
  const bp = new Map();
  let blocked = 0;
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { blocked++; continue; }
    const walk = (list) => { for (const r of list) {
      if (r.type === CSSRule.MEDIA_RULE) {
        for (const m of r.conditionText.matchAll(/(?:min|max)-width:\s*([\d.]+)(px|em|rem)/g)) bump(bp, Math.round(num(m[1]) * (m[2] === "px" ? 1 : 16)));
        walk(r.cssRules);
      }
    } };
    walk(rules);
  }
  const grid = {
    container: top(maxW, 1)[0]?.[0] ?? null,
    columns: top(cols, 4).map(([n, count]) => ({ columns: n, count })),
    gaps: top(gaps, 4).map(([px, count]) => ({ px, count })),
    breakpoints: top(bp, 10).map(([px]) => px).sort((a, b) => a - b).filter((px, i, a) => i === 0 || px - a[i - 1] > 1).slice(0, 8), // bỏ cặp 600/601
    uses: { grid: nGrid, flex: nFlex, float: nFloat, multicolumn: nColumns },
    css_blocked: blocked,
  };

  // ---------- Công nghệ ----------
  const tech = new Map();
  const add = (name, category) => tech.set(name, category);
  const srcs = [...document.scripts].map((s) => s.src).filter(Boolean).join(" ");
  const links = [...document.querySelectorAll("link[href]")].map((l) => l.href).join(" ");
  const all = srcs + " " + links;
  const gen = document.querySelector('meta[name="generator"]')?.content ?? "";
  const q = (sel) => !!document.querySelector(sel);
  const w = window;
  const hasKey = (el, p) => el && Object.keys(el).some((k) => k.startsWith(p));
  // Framework
  if (w.__NEXT_DATA__ || q("#__next") || /\/_next\//.test(all)) add("Next.js", "Framework");
  if (w.__NUXT__ || q("#__nuxt") || /\/_nuxt\//.test(all)) add("Nuxt", "Framework");
  if (q("#___gatsby")) add("Gatsby", "Framework");
  if (w.__remixContext) add("Remix", "Framework");
  if (w.__sveltekit_dev || q("[data-sveltekit-preload-data]")) add("SvelteKit", "Framework");
  if (q("astro-island, astro-slot") || /astro/i.test(gen)) add("Astro", "Framework");
  if (q("[ng-version]")) add("Angular", "Framework");
  if (q("[data-reactroot]") || hasKey(document.body.firstElementChild, "__react") || [...document.querySelectorAll("body > div")].some((d) => hasKey(d, "__reactContainer"))) add("React", "Framework");
  if (w.__VUE__ || w.Vue || q("[data-v-app]") || els.slice(0, 400).some((e) => [...e.attributes].some((a) => a.name.startsWith("data-v-")))) add("Vue", "Framework");
  if (els.slice(0, 400).some((e) => [...e.classList].some((c) => /^svelte-/.test(c)))) add("Svelte", "Framework");
  if (q("[x-data]")) add("Alpine.js", "Framework");
  if (w.htmx) add("htmx", "Framework");
  if (w.jQuery) add("jQuery", "Thư viện JS");
  // CMS / nền tảng
  if (/wordpress/i.test(gen) || /\/wp-content\/|\/wp-includes\//.test(all + document.documentElement.innerHTML.slice(0, 20000))) add("WordPress", "CMS");
  if (q("html[data-wf-site]") || /webflow/i.test(srcs) || /webflow/i.test(gen)) add("Webflow", "Nền tảng");
  if (/framer/i.test(gen) || /framerusercontent|framer\.com/.test(all) || q("[data-framer-name], [data-framer-component-type]")) add("Framer", "Nền tảng");
  if (/wixstatic|parastorage/.test(all)) add("Wix", "Nền tảng");
  if (/squarespace/i.test(all + gen)) add("Squarespace", "Nền tảng");
  if (w.Shopify || /cdn\.shopify\.com/.test(all)) add("Shopify", "Thương mại điện tử");
  if (/ghost/i.test(gen)) add("Ghost", "CMS");
  if (/drupal/i.test(gen)) add("Drupal", "CMS");
  if (/joomla/i.test(gen)) add("Joomla", "CMS");
  if (q('[class*="elementor"]')) add("Elementor", "Page builder");
  if (/notion/i.test(all) && q(".notion-page-content, [class*='notion-']")) add("Notion", "Nền tảng");
  // CSS
  const tw = /^(?:(?:sm|md|lg|xl|2xl|hover|focus|dark):)?(?:flex|grid|hidden|block|px-\d+|py-\d+|p-\d+|mt-\d+|mb-\d+|text-(?:xs|sm|base|lg|xl|\dxl)|rounded(?:-\w+)?|items-center|justify-between|gap-\d+|w-full|font-(?:bold|medium|semibold))$/;
  let twHits = 0;
  for (const e of els) { if ([...e.classList].some((c) => tw.test(c))) twHits++; if (twHits >= 20) break; }
  if (twHits >= 20 || /tailwind/i.test(all)) add("Tailwind CSS", "CSS");
  if (/bootstrap/i.test(all) || (q(".container .row") && q('[class*="col-"]'))) add("Bootstrap", "CSS");
  if (q("style[data-styled], style[data-styled-components]")) add("styled-components", "CSS");
  if (q("style[data-emotion]")) add("Emotion", "CSS");
  if (q('[class*="chakra-"]')) add("Chakra UI", "CSS");
  if (q('[class*="MuiBox-"], [class*="MuiButton-"], .MuiTypography-root')) add("Material UI", "CSS");
  // Animation / 3D / cuộn
  if (w.gsap || w.TweenMax || /gsap|ScrollTrigger/i.test(srcs)) add("GSAP", "Animation");
  if (w.THREE || /three(\.min)?\.js|three\.module/i.test(srcs)) add("Three.js", "3D / WebGL");
  if (q("canvas") && [...document.querySelectorAll("canvas")].some((c) => { try { return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } })) add("WebGL", "3D / WebGL");
  if (document.documentElement.classList.contains("lenis") || w.Lenis || /lenis/i.test(srcs)) add("Lenis", "Cuộn mượt");
  if (q("[data-scroll-container]") || /locomotive/i.test(srcs)) add("Locomotive Scroll", "Cuộn mượt");
  if (w.Swiper || q(".swiper, .swiper-container")) add("Swiper", "Thư viện JS");
  if (w.lottie || w.bodymovin || q("lottie-player, dotlottie-player")) add("Lottie", "Animation");
  if (/framer-motion|motion\.dev/i.test(srcs)) add("Framer Motion", "Animation");
  if (w.barba) add("Barba.js", "Chuyển trang");
  // Dịch vụ
  if (/googletagmanager\.com\/gtm/.test(srcs)) add("Google Tag Manager", "Analytics");
  if (/googletagmanager\.com\/gtag|google-analytics\.com/.test(srcs) || w.gtag || w.ga) add("Google Analytics", "Analytics");
  if (/plausible\.io/.test(srcs)) add("Plausible", "Analytics");
  if (/segment\.(com|io)/.test(srcs) || w.analytics?.identify) add("Segment", "Analytics");
  if (/hotjar/.test(srcs) || w.hj) add("Hotjar", "Analytics");
  if (/clarity\.ms/.test(srcs)) add("Microsoft Clarity", "Analytics");
  if (/vercel-insights|_vercel\//.test(srcs) || w.__VERCEL_ANALYTICS) add("Vercel Analytics", "Analytics");
  if (/intercom/.test(srcs) || w.Intercom) add("Intercom", "Hỗ trợ");
  if (/cdn\.jsdelivr\.net/.test(all)) add("jsDelivr", "CDN");
  if (/cdnjs\.cloudflare\.com/.test(all)) add("cdnjs", "CDN");
  if (/unpkg\.com/.test(all)) add("unpkg", "CDN");
  if (gfonts) add("Google Fonts", "Font");
  if (adobe) add("Adobe Fonts", "Font");
  if (bunny) add("Bunny Fonts", "Font");
  if (fontshare) add("Fontshare", "Font");
  return { fonts: fontList, type, grid, tech: [...tech].map(([name, category]) => ({ name, category })), generator: gen || null };
}
/** Chạy phân tích trên tab đã attach debugger. Lỗi thì trả null để không ảnh hưởng việc chụp. */
export async function analyzeTab(send, tabId) {
  try {
    const r = await send(tabId, "Runtime.evaluate", { expression: `(${analyzeInPage.toString()})()`, returnByValue: true });
    return r.result?.value ?? null;
  } catch { return null; }
}
