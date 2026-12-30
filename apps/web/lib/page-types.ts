/** Loại trang dùng để phân loại khi duyệt. */
export const PAGE_TYPES = [
  ["home", "Trang chủ"],
  ["about", "Giới thiệu"],
  ["services", "Dịch vụ"],
  ["product", "Sản phẩm"],
  ["features", "Tính năng"],
  ["pricing", "Bảng giá"],
  ["work", "Dự án / Portfolio"],
  ["case-study", "Case study"],
  ["blog-list", "Danh sách blog"],
  ["blog-post", "Bài viết"],
  ["team", "Đội ngũ"],
  ["careers", "Tuyển dụng"],
  ["contact", "Liên hệ"],
  ["faq", "FAQ"],
  ["shop", "Cửa hàng"],
  ["docs", "Tài liệu"],
  ["legal", "Pháp lý"],
  ["menu", "Menu / Navigation"],
  ["modal", "Modal / Popup"],
  ["404", "404"],
  ["other", "Khác"],
] as const;

export type PageType = (typeof PAGE_TYPES)[number][0];
export const PAGE_TYPE_LABEL: Record<string, string> = Object.fromEntries(PAGE_TYPES);
export const isPageType = (v: string): v is PageType => v in PAGE_TYPE_LABEL;

/** Đoán loại trang từ URL để chọn sẵn khi duyệt (người duyệt vẫn đổi được). */
export function suggestPageType(url: string): PageType | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.hash.startsWith("#state-")) return null;
  const p = u.pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (p === "/") return "home";
  const rules: [RegExp, PageType][] = [
    [/(^|\/)(about|about-us|a-propos|ueber-uns|chi-siamo|gioi-thieu|studio|story)(\/|$)/, "about"],
    [/(^|\/)(pricing|prices|plans|tarifs?|bang-gia)(\/|$)/, "pricing"],
    [/(^|\/)(contact|contact-us|lien-he|kontakt)(\/|$)/, "contact"],
    [/(^|\/)(careers|jobs|join-us|hiring)(\/|$)/, "careers"],
    [/(^|\/)(team|people|our-team)(\/|$)/, "team"],
    [/(^|\/)(faq|help|support)(\/|$)/, "faq"],
    [/(privacy|terms|legal|cookie|imprint|impressum|conditions|mentions)/, "legal"],
    [/(^|\/)(docs|documentation|guides?)(\/|$)/, "docs"],
    [/(^|\/)(features|capabilities)(\/|$)/, "features"],
    [/(^|\/)(services|what-we-do|expertise)(\/|$)/, "services"],
    [/(^|\/)(shop|store|boutique)(\/|$)/, "shop"],
    [/(^|\/)(case-stud(y|ies)|projects?|work|portfolio)\/.+/, "case-study"],
    [/^\/(work|projects|portfolio|selected-work)$/, "work"],
    [/^\/(blog|journal|news|articles|magazine|stories|insights)$/, "blog-list"],
    [/^\/(blog|journal|news|articles|stories|insights|post)\/.+/, "blog-post"],
    [/(^|\/)(products?|objects?|collections?)\/.+/, "product"],
    [/404/, "404"],
  ];
  return rules.find(([re]) => re.test(p))?.[1] ?? null;
}
