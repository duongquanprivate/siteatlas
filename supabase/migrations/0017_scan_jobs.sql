-- Tiến độ và điều khiển các lượt quét. Extension ghi tiến độ và đọc lệnh; trang admin hiển thị và gửi lệnh.
--   command: lệnh từ admin (pause = tạm dừng, run = tiếp tục, stop = dừng hẳn; dừng hẳn thì không tiếp tục được, quét lại sẽ chạy từ đầu)
--   status:  trạng thái do extension cập nhật (stopping = đã nhận lệnh dừng, đang chờ xong trang hiện tại)
create table scan_jobs (
  id bigint generated always as identity primary key,
  site_id bigint references sites(id) on delete cascade,
  host text not null,
  title text,
  status text not null default 'running' check (status in ('running', 'paused', 'stopping', 'stopped', 'done', 'error')),
  command text check (command in ('pause', 'run', 'stop')),
  done int not null default 0,
  max int not null default 1,
  errors int not null default 0,
  skipped int not null default 0,
  queued int not null default 0,
  current text,
  error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on scan_jobs (site_id);
create index on scan_jobs (status);
alter table scan_jobs enable row level security;
create policy "admin all" on scan_jobs for all using (is_admin()) with check (is_admin());
