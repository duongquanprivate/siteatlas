# Siteatlas Capture (Chrome extension)

Chụp và crawl giao diện ngay trên trình duyệt, ghi thẳng vào unqualified pool (Supabase) bằng tài khoản admin.

## Cài đặt
1. Mở `chrome://extensions`, bật **Developer mode**.
2. Bấm **Load unpacked**, chọn thư mục `extension/` này.
3. Ghim icon Siteatlas lên thanh công cụ, mở popup và đăng nhập tài khoản admin.

## Tính năng
- **Chụp section:** chia trang thành từng section (header, khối nội dung, footer), chụp riêng từng ảnh ở desktop 1920px (đổi trong popup, 1440–2560px) và mobile 390px @2x (qua Chrome DevTools Protocol). Ảnh toàn trang chỉ giữ làm ảnh đại diện.
- **Quét & phân tích tự động** (mặc định bật, chỉnh trong popup mục "Tốc độ & AI"): sau khi chụp, AI xem từng section.
  Section trống hoặc lỗi thì tải lại trang và chụp lại chậm hơn (×1,8 mỗi lần; từ lần 2 còn ép hiện nội dung bị ẩn bởi animation).
  Ảnh đạt thì AI phân tích section, chọn loại trang, tự duyệt; cuối lượt AI phân tích website (nội dung, ngành nghề, style) và gắn tag.
- **Tốc độ chụp:** hệ số ×0,5 đến ×5 nhân mọi thời gian chờ (cuộn, chờ ảnh, chờ animation). Có thêm "nghỉ giữa các trang" khi crawl và số lần chụp lại tối đa.
- **Chụp trạng thái đang hiện:** mở menu/modal/tab trước, rồi bấm; lưu thành `<url>#state-N`.
- **Crawl website:** mở tab mới, đi theo link nội bộ (tối đa 100 trang, sâu 3 cấp, 5 trang mỗi thư mục con),
  tôn trọng robots.txt, nghỉ 1,5 giây giữa các trang. Có thể đóng popup; bấm **Dừng** hoặc đóng tab để dừng.

Trong lúc chụp, Chrome hiện thanh "Siteatlas Capture đang gỡ lỗi trình duyệt này". Đó là quyền `debugger`
dùng để chụp toàn trang và giả lập mobile. Bấm "Hủy" trên thanh đó sẽ dừng lượt crawl.
