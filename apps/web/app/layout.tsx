import { Inter_Tight, JetBrains_Mono, Fraunces } from "next/font/google";
import "./globals.css";

const sans = Inter_Tight({ subsets: ["latin", "vietnamese"], variable: "--f-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "vietnamese"], variable: "--f-mono", display: "swap" });
const serif = Fraunces({ subsets: ["latin", "vietnamese"], style: ["italic"], variable: "--f-serif", display: "swap" });

export const metadata = {
  title: "Siteatlas — Atlas của giao diện web",
  description: "Thư viện giao diện web được chụp, duyệt và gắn tag, để designer và trợ lý AI tra cứu qua MCP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
