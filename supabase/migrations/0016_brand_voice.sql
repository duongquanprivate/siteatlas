-- Giọng văn thương hiệu.
-- pages.copy: chữ thật trên trang do extension thu thập (tiêu đề, heading, CTA, đoạn văn, menu, microcopy).
-- sites.voice: hồ sơ giọng văn AI tổng hợp từ copy của nhiều trang (tone, mood, cách xưng hô, mẫu headline/CTA, câu trích nguyên văn...).
alter table pages add column if not exists copy jsonb;
alter table sites add column if not exists voice jsonb;
