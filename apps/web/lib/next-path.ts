/** Chỉ cho phép quay về trang nội bộ an toàn sau khi đăng nhập (chống open redirect). */
export function safeNext(raw: unknown, fallback = "/admin"): string {
  const v = typeof raw === "string" ? raw : "";
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
  return v.startsWith("/oauth/authorize") || v.startsWith("/admin") || v.startsWith("/account") ? v : fallback;
}
