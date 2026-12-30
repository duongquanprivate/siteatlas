-- Kết nối OAuth tới dịch vụ ngoài (Mobbin MCP...). Mỗi provider một dòng.
create table integrations (
  provider text primary key,
  client_id text,                 -- client OAuth đã đăng ký (công khai)
  redirect_uris text[] not null default '{}',
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  account jsonb not null default '{}',   -- email/tên tài khoản đã kết nối
  connected_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Chỉ admin (và service role) đọc/ghi được. Anon không thấy gì.
alter table integrations enable row level security;
create policy "admin all" on integrations for all using (is_admin()) with check (is_admin());
