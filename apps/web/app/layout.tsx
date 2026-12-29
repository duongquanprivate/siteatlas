import "./globals.css";

export const metadata = {
  title: "Siteatlas",
  description: "Thư viện giao diện web được gắn tag bằng AI, kết nối MCP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body>{children}</body></html>;
}
