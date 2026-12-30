-- Quét tiếp: lưu hàng đợi trang còn lại của lượt quét để tiếp tục đúng chỗ sau khi bị dừng, lỗi hoặc ngắt kết nối.
-- Dạng: [[url, depth], ...] (tối đa 300 trang)
alter table scan_jobs add column if not exists queue jsonb;
