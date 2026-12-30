-- Điều khiển từ xa: mỗi Chrome cài extension là một "bot" tự báo đang mở; admin chọn bot nào chạy và gửi lệnh tới bot đó.
--   bots: id do extension tạo và giữ cố định theo từng profile Chrome; last_seen cập nhật mỗi ~25 giây (quá 90 giây coi như tắt)
--   bot_commands: lệnh từ admin (scan, queue, resume, recapture); extension nhận qua realtime, nhận lệnh rồi báo claimed → done/failed
create table if not exists bots (
  id text primary key,
  name text not null,
  platform text,
  browser text,
  version text,
  timezone text,
  email text,
  status text not null default 'idle' check (status in ('idle', 'busy')),
  task text,
  job_id bigint,
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists bot_commands (
  id bigint generated always as identity primary key,
  bot_id text not null references bots(id) on delete cascade,
  kind text not null check (kind in ('scan', 'queue', 'resume', 'recapture')),
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'claimed', 'done', 'failed')),
  result text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz
);
create index if not exists bot_commands_bot_status on bot_commands (bot_id, status);
alter table bots enable row level security;
alter table bot_commands enable row level security;
create policy "admin all" on bots for all using (is_admin()) with check (is_admin());
create policy "admin all" on bot_commands for all using (is_admin()) with check (is_admin());
do $$
declare t text;
begin
  foreach t in array array['bots', 'bot_commands'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
