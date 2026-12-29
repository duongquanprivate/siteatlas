import Link from "next/link";

const features = [
  { title: "Thu thập", body: "Tự động lấy các website nổi bật từ Awwwards và Siteinspire." },
  { title: "Chụp giao diện", body: "Chụp toàn trang, màn hình đầu và bản mobile của từng website." },
  { title: "AI gắn tag", body: "AI nhận diện loại trang, ngành, phong cách, bố cục và thành phần UI." },
  { title: "Kết nối MCP", body: "Trợ lý AI tra cứu kho giao diện qua MCP khi thiết kế, thay vì đoán." },
];

export default function Home() {
  return (
    <>
      <header className="bar">
        <strong>Siteatlas</strong>
        <nav><Link href="/explore">Khám phá</Link><Link href="/admin/login">Admin</Link></nav>
      </header>
      <main>
        <section className="hero wrap">
          <h1>Thư viện giao diện web<br />cho người thiết kế và AI</h1>
          <p className="lead">
            Siteatlas thu thập những website đẹp nhất, chụp lại giao diện và gắn tag bằng AI,
            để bạn và trợ lý AI tìm đúng mẫu tham khảo trong vài giây.
          </p>
          <div className="actions">
            <Link className="btn" href="/explore">Xem giao diện</Link>
          </div>
        </section>
        <section className="wrap grid4">
          {features.map((f) => (
            <div key={f.title} className="card"><h3>{f.title}</h3><p className="muted">{f.body}</p></div>
          ))}
        </section>
      </main>
      <footer className="wrap muted foot">© {new Date().getFullYear()} Siteatlas</footer>
    </>
  );
}
