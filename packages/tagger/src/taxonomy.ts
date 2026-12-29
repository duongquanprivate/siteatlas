import type { TagCategory } from "@siteatlas/core";

/** Từ vựng tag cố định để kết quả AI nhất quán. Mở rộng sau. */
export const taxonomy: Record<TagCategory, string[]> = {
  page_type: ["landing", "pricing", "about", "portfolio", "blog", "product", "contact"],
  industry: ["saas", "agency", "ecommerce", "fintech", "education", "creative"],
  style: ["minimal", "brutalist", "editorial", "playful", "dark", "3d", "illustrative"],
  component: ["hero", "navbar", "footer", "card-grid", "testimonial", "cta", "form"],
  color: [],
  layout: ["split", "bento", "single-column", "asymmetric"],
  typography: ["serif", "sans", "mono", "display"],
};
