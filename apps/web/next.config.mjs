/** @type {import('next').NextConfig} */
export default {
  output: "standalone", // gọn khi upload lên hosting Node
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }] },
};
