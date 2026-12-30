# Siteatlas Capture (Chrome extension)

Chụp và crawl giao diện ngay trên trình duyệt, ghi thẳng vào unqualified pool (Supabase) bằng tài khoản admin.

## Cài đặt
1. Mở `chrome://extensions`, bật **Developer mode**.
2. Bấm **Load unpacked**, chọn thư mục `extension/` này.
3. Ghim icon Siteatlas lên thanh công cụ, mở popup và đăng nhập tài khoản admin.

## Tính năng
- **Chụp section:** chia trang thành từng section (header, khối nội dung, footer), chụp riêng từng ảnh ở desktop 1440px và mobile 390px @2x (qua Chrome DevTools Protocol). Ảnh toàn trang chỉ giữ làm ảnh đại diện.
- **Chụp trạng thái đang hiện:** mở menu/modal/tab trước, rồi bấm; lưu thành `<url>#state-N`.
- **Crawl website:** mở tab mới, đi theo link nội bộ (tối đa 100 trang, sâu 3 cấp, 5 trang mỗi thư mục con),
  tôn trọng robots.txt, nghỉ 1,5 giây giữa các trang. Có thể đóng popup; bấm **Dừng** hoặc đóng tab để dừng.

Trong lúc chụp, Chrome hiện thanh "Siteatlas Capture đang gỡ lỗi trình duyệt này". Đó là quyền `debugger`
dùng để chụp toàn trang và giả lập mobile. Bấm "Hủy" trên thanh đó sẽ dừng lượt crawl.
