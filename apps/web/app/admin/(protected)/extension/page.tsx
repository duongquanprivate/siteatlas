import PageHeader from "../../../../components/admin/PageHeader";
import CopyText from "../../../../components/admin/CopyText";
import Icon from "../../../../components/admin/Icon";
import { extensionBuild } from "../../../../lib/extension";
import { fmtDate } from "../../../../lib/format";

export const metadata = { title: "Chrome extension · Siteatlas Admin" };

const FEATURES = [
  { icon: "images", title: "Chụp section", body: "Tự chia trang thành từng section (header, khối nội dung, footer) và chụp riêng từng ảnh ở desktop 1920px (đổi được trong popup) và mobile 390px. Cuộn chậm để nội dung tải kịp. Đưa vào unqualified pool." },
  { icon: "sparkle", title: "Quét & phân tích tự động", body: "Một nút Quét: extension mở website, chụp từng section, AI kiểm tra và tự chụp lại phần bị trống hoặc lỗi (chậm hơn, ép hiện nội dung), rồi phân tích section, website, tự duyệt. Chỉnh tốc độ chụp trong popup." },
  { icon: "sparkle", title: "Chụp trạng thái đang hiện", body: "Tự mở menu, modal hoặc tab rồi bấm. Lưu đúng phần màn hình đang thấy." },
  { icon: "globe", title: "Crawl website", body: "Mở tab mới, tự đi theo link nội bộ (tối đa 100 trang), tôn trọng robots.txt." },
];

const FAQ = [
  ["Chrome hiện thanh “đang gỡ lỗi trình duyệt này”", "Bình thường. Extension dùng quyền debugger để chụp từng section và giả lập mobile. Thanh tự tắt khi chụp xong. Bấm “Hủy” trên thanh này khi đang crawl sẽ dừng lượt crawl."],
  ["Báo “robots.txt không cho phép”", "Website đó chặn bot crawl tự động. Bạn vẫn có thể mở từng trang và bấm “Chụp section”."],
  ["Báo “Phiên đăng nhập hết hạn”", "Mở popup và đăng nhập lại bằng tài khoản admin."],
  ["Ảnh bị thiếu nội dung hoặc có thanh menu ở giữa ảnh", "Một số trang có menu dính (sticky) hoặc nội dung tải chậm. Cuộn qua trang một lượt rồi chụp lại, hoặc dùng “Chụp trạng thái” cho phần cần thiết."],
  ["Chrome báo lỗi khi Load unpacked", "Chọn đúng thư mục siteatlas-extension (thư mục chứa manifest.json), không chọn file zip hay thư mục cha."],
] as const;

export default function ExtensionPage() {
  const build = extensionBuild();
  return (
    <>
      <PageHeader
        kicker="Cài đặt"
        title="Chrome extension"
        subtitle="Siteatlas Capture: chụp và crawl giao diện ngay trên trình duyệt, ảnh vào thẳng pool chờ duyệt."
        actions={build
          ? <a className="adm-btn primary" href="/api/extension/download">Tải về v{build.version} · {(build.size / 1024).toFixed(0)} KB</a>
          : <span className="adm-status s-failed"><i />Chưa có bản build</span>}
      />

      <section className="adm-ext-hero">
        <div className="adm-ext-popup" aria-hidden="true">
          <div className="pp-head"><span className="adm-logo">S</span><span><b>Siteatlas</b><small>admin@markdao.site</small></span></div>
          <div className="pp-site"><b>studiohagenhall.com</b><small>Đã có trong Siteatlas · 8 trang</small></div>
          <div className="pp-btn dark"><b>Chụp section</b><small>desktop + mobile</small></div>
          <div className="pp-btn"><b>Chụp trạng thái đang hiện</b><small>mở menu/modal trước rồi bấm</small></div>
          <div className="pp-crawl"><b>Crawl website</b><span className="pp-bar"><i /></span><small>12/20 trang · đang mở /about</small></div>
        </div>
        <div className="adm-ext-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="adm-ext-feature">
              <span className="ic"><Icon name={f.icon} /></span>
              <div><b>{f.title}</b><p className="muted">{f.body}</p></div>
            </div>
          ))}
          {build && <p className="muted small">Bản build {fmtDate(build.builtAt)} · {build.files} file · đóng gói từ thư mục <code>extension/</code> của repo</p>}
        </div>
      </section>

      <h2 className="adm-h2">Cài đặt (khoảng 1 phút)</h2>
      <ol className="adm-steps">
        <li>
          <span className="n">1</span>
          <div>
            <b>Tải về và giải nén</b>
            <p className="muted">Bấm nút <i>Tải về</i> ở góc trên. Giải nén file zip, bạn sẽ có thư mục <code>siteatlas-extension</code>. Để thư mục ở chỗ cố định, ví dụ trong Documents, vì Chrome đọc trực tiếp từ đó.</p>
            {build && <a className="adm-btn" href="/api/extension/download">Tải siteatlas-extension-v{build.version}.zip</a>}
          </div>
        </li>
        <li>
          <span className="n">2</span>
          <div>
            <b>Mở trang tiện ích của Chrome và bật Developer mode</b>
            <p className="muted">Dán địa chỉ này vào thanh địa chỉ (Chrome không cho mở link chrome:// từ trang web), rồi bật công tắc <i>Developer mode</i> ở góc phải trên.</p>
            <CopyText text="chrome://extensions" />
          </div>
        </li>
        <li>
          <span className="n">3</span>
          <div>
            <b>Bấm “Load unpacked” và chọn thư mục vừa giải nén</b>
            <p className="muted">Chọn thư mục <code>siteatlas-extension</code> (thư mục chứa <code>manifest.json</code>). Chrome sẽ cảnh báo về quyền đọc trang và quyền debugger: đây là quyền cần để chụp từng section và giả lập mobile.</p>
          </div>
        </li>
        <li>
          <span className="n">4</span>
          <div>
            <b>Ghim icon và đăng nhập</b>
            <p className="muted">Bấm biểu tượng mảnh ghép trên thanh công cụ, ghim <i>Siteatlas Capture</i>. Mở popup và đăng nhập bằng tài khoản admin này. Mật khẩu không được lưu, extension chỉ giữ phiên đăng nhập.</p>
          </div>
        </li>
      </ol>

      <div className="adm-cols eq">
        <section className="adm-panel">
          <div className="adm-panel-head"><h2>Cập nhật lên bản mới</h2></div>
          <ol className="adm-mini">
            <li>Tải bản mới ở trang này.</li>
            <li>Giải nén và chép đè vào đúng thư mục <code>siteatlas-extension</code> cũ.</li>
            <li>Mở <code>chrome://extensions</code>, bấm nút tải lại (↻) trên thẻ Siteatlas Capture.</li>
          </ol>
          <p className="muted small">Giữ cùng thư mục thì không phải đăng nhập lại.</p>
        </section>
        <section className="adm-panel">
          <div className="adm-panel-head"><h2>Extension làm gì với dữ liệu</h2></div>
          <ul className="adm-mini">
            <li>Ghi ảnh và trang vào Supabase bằng phiên admin của bạn, không dùng service role key.</li>
            <li>Ảnh mới luôn vào <b>Chờ duyệt</b>. Trang đã duyệt hoặc đã loại thì giữ nguyên mục, chỉ thay ảnh.</li>
            <li>Ảnh do extension chụp có nhãn <b>Extension</b> trong trang Duyệt ảnh.</li>
          </ul>
        </section>
      </div>

      <h2 className="adm-h2">Gặp sự cố</h2>
      <section className="adm-panel flush">
        {FAQ.map(([q, a]) => (
          <details key={q} className="adm-faq">
            <summary>{q}</summary>
            <p className="muted">{a}</p>
          </details>
        ))}
      </section>
    </>
  );
}
