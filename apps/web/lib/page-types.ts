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
