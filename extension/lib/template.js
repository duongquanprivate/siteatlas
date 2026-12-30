// Nhận diện trang cùng "template" (sản phẩm, bài viết, dự án...): chỉ chụp một trang đại diện cho mỗi template.
// Lớp 1: nhìn URL trước khi mở (rẻ). Lớp 2: nhìn cấu trúc DOM sau khi mở trang (bắt được slug ngắn như /team/john).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Tối đa bao nhiêu trang chụp cho một template URL "chắc chắn là nội dung động" / "nghi là nội dung động". */
export const STRONG_LIMIT = 1;
export const WEAK_LIMIT = 2;
// Chắc chắn là slug nội dung: có số (id, năm, ngày), UUID/hash, từ 3 từ trở lên, hoặc rất dài.
const isStrongSlug = (s) => /\d/.test(s) || UUID.test(s) || /^[0-9a-f]{12,}$/i.test(s) || s.split("-").length >= 3 || s.length > 30;
// Nghi là slug: 2 từ nối bằng gạch hoặc khá dài (có thể là trang tĩnh như /about/our-story).
const isWeakSlug = (s) => s.includes("-") || s.length > 14;
/** Trả về { sig, limit } cho URL. limit = null nghĩa là URL tĩnh, không giới hạn theo template. */
export function templateOf(url) {
  const parts = new URL(url).pathname.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length < 2) return { sig: "/" + parts.join("/"), limit: null }; // trang cấp 1 (/about, /work) luôn chụp
  let limit = null;
  const sig = parts.map((p, i) => {
    const s = p.toLowerCase();
    if (isStrongSlug(s)) { limit = STRONG_LIMIT; return ":slug"; }
    // Chỉ coi slug "nghi ngờ" là động khi nó là đoạn cuối (lá).
    if (i === parts.length - 1 && isWeakSlug(s)) { limit ??= WEAK_LIMIT; return ":slug"; }
    return s;
  });
  return { sig: "/" + sig.join("/"), limit };
}
/** Hàm chạy TRONG trang: trả về dấu vân tay cấu trúc các khối nội dung chính (không phụ thuộc chữ). */
export function pageFingerprint() {
  let root = document.querySelector("main") || document.body;
  const kids = (el) => [...el.children].filter((c) => !/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test(c.tagName) && c.offsetHeight > 0);
  // Bỏ các lớp div bọc ngoài chỉ có một con
  for (let i = 0; i < 4; i++) { const k = kids(root); if (k.length === 1) root = k[0]; else break; }
  const blocks = kids(root).filter((c) => c.offsetHeight >= 80);
  return blocks.slice(0, 30).map((c) => {
    const cls = [...c.classList].slice(0, 2).join(".");
    return `${c.tagName.toLowerCase()}${cls ? "." + cls : ""}`;
  });
}
/** Hai dấu vân tay giống nhau tới đâu (0..1), so theo vị trí. */
export function similarity(a, b) {
  const n = Math.max(a.length, b.length);
  if (!n) return 0;
  let same = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] === b[i]) same++;
  return same / n;
}
export const MIN_BLOCKS = 4;
export const SAME_TEMPLATE = 0.9;
