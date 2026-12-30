// Thu thập chữ thật trên trang (copywriting) để AI học giọng văn của thương hiệu.
import { rest } from "./supabase.js";
/** Chạy TRONG trang. Trả về chữ đã làm sạch, chia theo vai trò. */
export function extractCopy() {
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const seen = new Set();
  const take = (list, text, min, max, cap) => {
    const t = clean(text);
    if (t.length < min || t.length > max || list.length >= cap) return;
    const k = t.toLowerCase();
    if (seen.has(k) || /\bcookies?\b/i.test(t)) return;
    seen.add(k);
    list.push(t);
  };
  // Banner cookie / đồng ý không phải giọng văn thương hiệu
  const NOISE = '[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="gdpr" i], [class*="gdpr" i], [id*="onetrust" i], [class*="onetrust" i], [aria-label*="cookie" i]';
  const shown = (el) => { const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || el.closest(NOISE)) return false;
    const box = el.closest('[role=dialog], [role=alertdialog], [class*="banner" i], [class*="notice" i], [class*="popup" i], [class*="modal" i], [class*="toast" i], aside');
    return !(box && box.innerText.length < 1200 && /cookie|consent|gdpr/i.test(box.innerText));
  };
  const inChrome = (el) => !!el.closest("nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]");
  const headings = [];
  for (const el of document.querySelectorAll("h1, h2, h3, h4")) {
    if (!shown(el)) continue;
    const t = clean(el.innerText);
    if (t.length < 2 || t.length > 200 || seen.has(`h:${t.toLowerCase()}`) || headings.length >= 40) continue;
    seen.add(`h:${t.toLowerCase()}`);
    headings.push({ level: Number(el.tagName[1]), text: t });
  }
  const ctas = [];
  for (const el of document.querySelectorAll("button, [role=button], a[class*=btn i], a[class*=button i], a[class*=cta i], input[type=submit]")) {
    if (!shown(el)) continue;
    const t = clean(el.value || el.innerText || el.getAttribute("aria-label"));
    if (/^(no,? thanks|yes,? that.?s fine|accept( all)?|reject( all)?|decline|got it|i agree|allow( all)?|ok(ay)?|dismiss|close|manage preferences)$/i.test(t)) continue;
    take(ctas, t, 2, 45, 30);
  }
  const paragraphs = [];
  for (const el of document.querySelectorAll("p, blockquote, li, figcaption, dd, div, span")) {
    if (!shown(el) || inChrome(el)) continue;
    // div/span chỉ lấy khi là nút lá chứa chữ (không có phần tử con), tránh lấy lại chữ của cha
    if (/^(DIV|SPAN)$/.test(el.tagName) && el.children.length) continue;
    if (el.closest("button, a[class*=btn i], [role=button], h1, h2, h3, h4")) continue;
    take(paragraphs, el.innerText, 25, 500, 60);
  }
  const nav = [];
  for (const el of document.querySelectorAll("nav a, header a")) take(nav, el.innerText, 2, 30, 20);
  const footer = [];
  for (const el of document.querySelectorAll("footer p, footer small, footer h2, footer h3")) take(footer, el.innerText, 8, 200, 8);
  const micro = [];
  for (const el of document.querySelectorAll("input[placeholder], textarea[placeholder]")) take(micro, el.getAttribute("placeholder"), 3, 80, 10);
  for (const el of document.querySelectorAll("label, [class*=error i], [class*=success i], [role=alert]")) take(micro, el.innerText, 3, 120, 14);
  const meta = (sel) => clean(document.querySelector(sel)?.getAttribute("content"));
  return {
    lang: document.documentElement.lang || null,
    title: clean(document.title),
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    headings, ctas, paragraphs, nav, footer, micro,
  };
}
/** Lấy copy của tab đang mở và lưu vào pages.copy. Lỗi (vd. chưa chạy migration 0016) thì bỏ qua, không ảnh hưởng ảnh chụp. */
export async function saveCopy(tabId, pageId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: extractCopy });
    if (!result || (!result.headings.length && !result.paragraphs.length)) return false;
    await rest(`pages?id=eq.${pageId}`, { method: "PATCH", body: { copy: { ...result, at: new Date().toISOString() } } });
    return true;
  } catch { return false; }
}
