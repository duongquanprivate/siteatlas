-- Nhật ký công việc của AI bên ngoài (MCP analyst) theo từng website: nhận việc, xem ảnh, báo tiến độ, bị từ chối, đã lưu.
--   stage: claimed | viewing | progress | rejected | saved | skipped
--   data:  { step, total } khi AI tự báo tiến độ
-- Chỉ ghi qua analyst_log (kiểm token OAuth); admin đọc và nhận realtime. Mỗi website giữ 200 dòng mới nhất.
create table if not exists analyst_events (
  id bigint generated always as identity primary key,
  site_id bigint not null references sites(id) on delete cascade,
  page_id bigint references pages(id) on delete set null,
  kind text,
  stage text not null,
  level text not null default 'info' check (level in ('info', 'ok', 'warn', 'error')),
  message text not null,
  data jsonb,
  client_name text,
  created_at timestamptz not null default now()
);
create index if not exists analyst_events_site on analyst_events (site_id, id desc);
alter table analyst_events enable row level security;
create policy "admin read" on analyst_events for select using (is_admin());

create or replace function analyst_log(
  p_access text, p_site_id bigint, p_page_id bigint, p_kind text, p_stage text, p_level text, p_message text, p_data jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_client text;
begin
  v_client := analyst_guard(p_access);
  insert into analyst_events (site_id, page_id, kind, stage, level, message, data, client_name)
  values (p_site_id, (select id from pages where id = p_page_id and site_id = p_site_id), p_kind,
    left(coalesce(p_stage, 'progress'), 30), case when p_level in ('info', 'ok', 'warn', 'error') then p_level else 'info' end,
    left(coalesce(nullif(trim(p_message), ''), '-'), 300), p_data, v_client);
  delete from analyst_events where site_id = p_site_id
    and id < (select id from analyst_events where site_id = p_site_id order by id desc offset 199 limit 1);
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'analyst_events') then
    alter publication supabase_realtime add table public.analyst_events;
  end if;
end $$;
