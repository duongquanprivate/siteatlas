/** @type {import('next').NextConfig} */
export default {
  // Hostinger tìm thư mục build ở gốc repo (/.next), nên ghi ra đó.
  distDir: "../../.next",
  output: "standalone",
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }] },
};
