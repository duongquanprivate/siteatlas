-- Bật Realtime cho các bảng trang admin theo dõi: thay đổi được đẩy tới trình duyệt, không cần tải lại trang.
-- Realtime tuân theo RLS: chỉ admin nhận được sự kiện của pages (chưa duyệt), scan_jobs, app_settings.
do $$
declare t text;
begin
  foreach t in array array['sites', 'pages', 'scan_jobs', 'app_settings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
