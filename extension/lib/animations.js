// Quét hiệu ứng animation của các phần tử nằm trong một vùng dọc [y0, y1) của trang, kèm đoạn code gốc nếu đọc được.
// collectInPage chạy TRONG trang (qua Runtime.evaluate) nên phải tự chứa.
function collectInPage(y0, y1) {
  const W = window;
  const CODE_MAX = 1400, TOTAL_CODE = 7000, MAX_ITEMS = 14;
  const cut = (s, n = CODE_MAX) => (s && s.length > n ? s.slice(0, n) + "\n/* … đã cắt bớt */" : s || "");
  const describe = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return cls.length ? s + "." + cls.join(".") : s;
  };
  const textOf = (el) => (el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 50);
  const inRange = (el) => {
    if (!(el instanceof Element)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const top = r.top + scrollY;
    return top >= y0 - 1 && top < y1;
  };
  // ---- Chỉ mục CSS (dựng một lần cho mỗi trang): @keyframes và các rule có animation/transition ----
  if (!W.__saAnimIdx) {
    const keyframes = {}, rules = [];
    let blocked = 0;
    const walk = (list, media) => {
      for (const r of list) {
        if (r.type === 7) keyframes[r.name] = r.cssText;
        else if (r.type === 1) {
          const st = r.style;
          const anim = (st.getPropertyValue("animation-name") || st.getPropertyValue("animation") || st.getPropertyValue("animation-timeline") || "").trim();
          const tr = (st.getPropertyValue("transition") || st.getPropertyValue("transition-property") || st.getPropertyValue("transition-duration") || "").trim();
          const isAnim = anim && !/^none\b/.test(anim);
          const isTrans = tr && !/^(none|0s|all 0s)\b/.test(tr);
          const hover = /:(hover|focus|active|focus-visible|focus-within)/.test(r.selectorText);
          if (isAnim || isTrans || (hover && /transform|opacity|color|background|translate|scale|rotate|filter/.test(r.cssText))) {
            rules.push({ sel: r.selectorText, text: media ? `@media ${media} {\n  ${r.cssText}\n}` : r.cssText, anim: !!isAnim, trans: !!isTrans, hover });
          }
        } else if (r.cssRules) walk(r.cssRules, r.conditionText || r.media?.mediaText || media); // @media, @supports, @layer…
      }
    };
    for (const sheet of document.styleSheets) {
      let list; try { list = sheet.cssRules; } catch { blocked++; continue; }
      walk(list, "");
    }
    W.__saAnimIdx = { keyframes, rules, blocked };
  }
  const idx = W.__saAnimIdx;
  const match = (el, sel) => { try { return el.matches(sel); } catch { return false; } };
  const stripPseudo = (sel) => sel.split(",").map((p) => p.replace(/:(hover|focus-visible|focus-within|focus|active)/g, "").trim()).join(",");
  const rulesFor = (el, want) => {
    const out = [];
    for (const r of idx.rules) {
      if (out.length >= 3) break;
      if (want === "anim" ? (r.anim && !r.hover && match(el, r.sel)) : (r.trans && !r.hover && match(el, r.sel))) out.push(r.text);
    }
    if (want === "trans") {
      let n = 0;
      for (const r of idx.rules) { if (n >= 2) break; if (r.hover && match(el, stripPseudo(r.sel))) { out.push(r.text); n++; } }
    }
    return out;
  };
  const els = [...document.body.querySelectorAll("*")].filter(inRange);
  const found = new Map();
  const add = (key, item, el) => {
    const e = found.get(key);
    if (e) { e.count++; return; }
    found.set(key, { ...item, count: 1, example: describe(el), text: textOf(el) });
  };
  const list = (v) => (v || "").split(",").map((x) => x.trim());
  const at = (arr, i) => arr[i % arr.length];
  const secs = (v) => (/ms$/.test(v) ? parseFloat(v) / 1000 : parseFloat(v)) || 0;
  const ser = (obj) => {
    const seen = new WeakSet();
    try {
      return JSON.stringify(obj, (k, v) => {
        if (k.startsWith("_") || k === "parent" || k === "callbackScope") return undefined; // trường nội bộ của GSAP
        if (k === "containerAnimation" || k === "animation") return "[Animation]";
        if (typeof v === "function") return `ƒ ${String(v).replace(/\s+/g, " ").slice(0, 160)}`;
        if (v instanceof Element) return `<${describe(v)}>`;
        if (v && typeof v === "object") { if (seen.has(v)) return "[vòng lặp]"; seen.add(v); }
        return v;
      }, 2);
    } catch { return ""; }
  };

  for (const el of els) {
    const cs = getComputedStyle(el);
    // CSS animation (@keyframes)
    const names = list(cs.animationName).filter((n) => n && n !== "none");
    if (names.length) {
      const dur = list(cs.animationDuration), ease = list(cs.animationTimingFunction), delay = list(cs.animationDelay),
        iter = list(cs.animationIterationCount), dir = list(cs.animationDirection), fill = list(cs.animationFillMode);
      names.forEach((name, i) => {
        const timeline = cs.animationTimeline && cs.animationTimeline !== "auto" ? cs.animationTimeline : null;
        const key = `a|${name}|${at(dur, i)}|${at(ease, i)}`;
        if (found.has(key)) return add(key, {}, el);
        const code = [idx.keyframes[name], ...rulesFor(el, "anim")].filter(Boolean).map((c) => cut(c)).join("\n\n");
        add(key, {
          kind: timeline ? "scroll-timeline" : "css-animation", name, duration: secs(at(dur, i)), easing: at(ease, i), delay: secs(at(delay, i)),
          iterations: at(iter, i), direction: at(dir, i), fill: at(fill, i), timeline, code,
        }, el);
      });
    }
    // CSS transition (hiệu ứng khi hover/đổi trạng thái)
    const td = list(cs.transitionDuration);
    if (td.some((d) => secs(d) > 0)) {
      const props = cs.transitionProperty, ease = list(cs.transitionTimingFunction);
      const key = `t|${props}|${cs.transitionDuration}|${ease[0]}`;
      if (found.has(key)) add(key, {}, el);
      else add(key, { kind: "css-transition", name: props, duration: secs(td[0]), easing: ease[0], delay: secs(list(cs.transitionDelay)[0]), code: rulesFor(el, "trans").map((c) => cut(c)).join("\n\n") }, el);
    }
    // Thuộc tính điều khiển bởi thư viện (AOS, Locomotive, WOW, sal, Rellax, Webflow IX…)
    const attrs = [...el.attributes].filter((a) => /^data-(aos|scroll|wow|sal|animate|animation|parallax|rellax|speed|lag|reveal|motion|framer-appear|w-id|anim)/.test(a.name));
    if (attrs.length || /\bwow\b|\banimate__animated\b|\bfade-in\b|\breveal\b/.test(typeof el.className === "string" ? el.className : "")) {
      const lib = attrs.some((a) => a.name.startsWith("data-aos")) ? "AOS" : attrs.some((a) => a.name === "data-w-id") ? "Webflow Interactions"
        : attrs.some((a) => a.name.startsWith("data-scroll")) ? "Locomotive Scroll" : attrs.some((a) => a.name.startsWith("data-wow")) ? "WOW.js"
        : attrs.some((a) => a.name.startsWith("data-sal")) ? "sal.js" : attrs.some((a) => /rellax|parallax|speed|lag/.test(a.name)) ? "Parallax" : "Scroll reveal";
      const code = `<${el.tagName.toLowerCase()} ${[...el.attributes].filter((a) => a.name !== "style").slice(0, 8).map((a) => `${a.name}="${a.value.slice(0, 60)}"`).join(" ")}>`;
      add(`d|${lib}|${attrs.map((a) => a.name + a.value).join(",")}`, { kind: "attribute", name: lib, code: cut(code) }, el);
    }
    // Canvas / WebGL / video / Lottie: code nằm trong JS bundle, chỉ ghi nhận có hiệu ứng
    const tag = el.tagName;
    if (tag === "CANVAS") add("c|canvas", { kind: "canvas", name: "Canvas / WebGL", note: "Animation vẽ bằng JavaScript (canvas); code nằm trong bundle JS của site." }, el);
    else if (tag === "VIDEO" && el.autoplay) add("c|video", { kind: "video", name: "Video tự phát", note: (el.currentSrc || el.src || "").slice(0, 160) }, el);
    else if (/^(LOTTIE-PLAYER|DOTLOTTIE-PLAYER)$/.test(tag)) add("c|lottie", { kind: "lottie", name: "Lottie", note: (el.getAttribute("src") || "").slice(0, 160) }, el);
  }
  // Web Animations API (Framer Motion, code JS gọi element.animate…)
  try {
    for (const a of document.getAnimations()) {
      if ((W.CSSAnimation && a instanceof CSSAnimation) || (W.CSSTransition && a instanceof CSSTransition)) continue;
      const t = a.effect && a.effect.target;
      if (!t || !inRange(t)) continue;
      const timing = a.effect.getTiming();
      const kf = a.effect.getKeyframes().map((k) => { const { computedOffset, composite, ...rest } = k; return rest; });
      const sc = a.timeline && /Scroll|View/.test(a.timeline.constructor.name);
      add(`w|${describe(t)}|${timing.duration}|${kf.length}`, {
        kind: sc ? "scroll-timeline" : "waapi", name: "element.animate()", duration: (Number(timing.duration) || 0) / 1000, easing: timing.easing, delay: (timing.delay || 0) / 1000,
        iterations: String(timing.iterations), code: cut(`${describe(t)}.animate(${ser(kf)}, ${ser({ duration: timing.duration, easing: timing.easing, delay: timing.delay, iterations: timing.iterations, fill: timing.fill })})`),
      }, t);
    }
  } catch {}
  // GSAP + ScrollTrigger (khi thư viện gắn vào window)
  try {
    if (W.gsap && gsap.globalTimeline) {
      for (const tw of gsap.globalTimeline.getChildren(true, true, false)) {
        const targets = (tw.targets ? tw.targets() : []).filter(inRange);
        if (!targets.length) continue;
        const { scrollTrigger, ...v } = tw.vars || {};
        const sel = describe(targets[0]);
        const method = v.runBackwards ? "from" : "to";
        delete v.runBackwards; delete v.immediateRender;
        add(`g|${sel}|${ser(v).slice(0, 120)}`, {
          kind: "gsap", name: `gsap.${method}()`, duration: tw.duration ? tw.duration() : undefined, easing: typeof v.ease === "string" ? v.ease : undefined,
          code: cut(`gsap.${method}("${sel}", ${ser(scrollTrigger ? { ...v, scrollTrigger } : v)})`),
        }, targets[0]);
      }
    }
    if (W.ScrollTrigger && ScrollTrigger.getAll) {
      for (const st of ScrollTrigger.getAll()) {
        const trig = st.trigger || (st.vars && st.vars.trigger);
        if (!trig || !inRange(trig)) continue;
        const { animation, ...v } = st.vars || {};
        add(`s|${describe(trig)}|${v.start}|${v.end}`, {
          kind: "scrolltrigger", name: "ScrollTrigger", scrub: v.scrub ?? null, pin: !!v.pin,
          code: cut(`ScrollTrigger.create(${ser(v)})`),
        }, trig);
      }
    }
  } catch {}
  const ORDER = { scrolltrigger: 0, gsap: 1, "scroll-timeline": 2, waapi: 3, "css-animation": 4, attribute: 5, canvas: 6, lottie: 7, video: 8, "css-transition": 9 };
  const items = [...found.values()].sort((a, b) => (ORDER[a.kind] ?? 99) - (ORDER[b.kind] ?? 99) || b.count - a.count);
  const transitions = items.filter((i) => i.kind === "css-transition");
  const keep = items.filter((i) => i.kind !== "css-transition").concat(transitions.slice(0, 4)).slice(0, MAX_ITEMS);
  let budget = TOTAL_CODE;
  for (const it of keep) {
    if (!it.code) continue;
    if (it.code.length > budget) it.code = ""; else budget -= it.code.length;
  }
  return { items: keep, transitions_total: transitions.length, css_blocked: idx.blocked };
}
/** Quét animation của vùng [y0, y1) trên tab đã attach debugger. Lỗi thì trả mảng rỗng, không ảnh hưởng việc chụp. */
export async function collectAnimations(send, tabId, y0, y1) {
  try {
    const r = await send(tabId, "Runtime.evaluate", { expression: `(${collectInPage.toString()})(${Math.round(y0)}, ${Math.round(y1)})`, returnByValue: true });
    return r.result?.value?.items ?? [];
  } catch { return []; }
}
