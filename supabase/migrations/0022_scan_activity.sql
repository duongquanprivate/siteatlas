-- Nhật ký trực tiếp của lượt quét: bot đang làm gì (cuộn, chụp section, tải ảnh, AI kiểm tra…) và số trang AI đã duyệt xong.
--   activity: bước hiện tại; steps: 80 bước gần nhất dạng [[thời_điểm_ms, mức, nội_dung], ...]
alter table scan_jobs
  add column if not exists activity text,
  add column if not exists steps jsonb,
  add column if not exists reviewed int not null default 0;
-- Hàng đợi quét tiếp tách riêng để mỗi sự kiện realtime của scan_jobs không phải mang theo hàng chục KB.
create table if not exists scan_job_queue (
  job_id bigint primary key references scan_jobs(id) on delete cascade,
  queue jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
alter table scan_job_queue enable row level security;
create policy "admin all" on scan_job_queue for all using (is_admin()) with check (is_admin());
