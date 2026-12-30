-- Cài đặt tự động hoá do admin chỉnh trên web, extension đọc để chạy đúng giờ.
-- key 'automation': { enabled, times: ["08:00","20:00"], discover_max, stop_after, scan_sites, scan_pages, last_run_at, run_requested_at, last_result }
create table if not exists app_settings (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;
create policy "admin all" on app_settings for all using (is_admin()) with check (is_admin());
