import Link from "next/link";
import "../../app/account.css";
/** Khung đăng nhập / đăng ký chia đôi: tranh bên trái, form bên phải. */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="ac ac-auth">
      <aside className="ac-art">
        <Link href="/" className="ac-logo">Siteatlas</Link>
        <div>
          <blockquote>Cho AI của bạn xem <em>giao diện thật.</em></blockquote>
          <ul>
            <li>Thư viện website đã duyệt, từng section</li>
            <li>Kết nối MCP bằng OAuth hoặc khoá cá nhân</li>
            <li>Miễn phí, chỉ đọc</li>
          </ul>
        </div>
      </aside>
      <section className="ac-form-side">{children}</section>
    </main>
  );
}
