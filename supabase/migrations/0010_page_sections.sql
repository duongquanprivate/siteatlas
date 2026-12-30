-- Ảnh từng section của một trang (extension chụp riêng từng khối nội dung).
-- Dạng: { "desktop": [{ i, path, y, height, tag, id, cls, heading, part }], "mobile": [...] }
-- File nằm ở sections/<site_id>/<page_id>/{d|m}-NN.jpg, không phụ thuộc pool nên không bị di chuyển khi duyệt.
alter table pages add column if not exists sections jsonb;
