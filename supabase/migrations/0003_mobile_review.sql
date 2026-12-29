-- Ảnh mobile và phân loại trang
alter table pages
  add column mobile_path text,
  add column mobile_height int,
  add column page_type text,                 -- landing, about, pricing... (xem PAGE_TYPES trong web)
  add column reviewed_at timestamptz,
  add column found_by text not null default 'crawler' check (found_by in ('crawler','simulator'));

-- Website nhập tay (simulator --url)
alter table sites drop constraint sites_source_check;
alter table sites add constraint sites_source_check check (source in ('awwwards','siteinspire','manual'));

-- Mỗi trang có tối đa một ảnh mỗi loại
create unique index screenshots_page_kind on screenshots(page_id, kind) where page_id is not null;

-- Admin ghi được screenshots (khi duyệt trang)
create policy "admin write" on screenshots for all using (is_admin()) with check (is_admin());

-- Admin di chuyển file giữa unqualified/ qualified/ rejected/ trong bucket
create policy "admin read objects" on storage.objects for select
  using (bucket_id = 'screenshots' and is_admin());
create policy "admin insert objects" on storage.objects for insert
  with check (bucket_id = 'screenshots' and is_admin());
create policy "admin update objects" on storage.objects for update
  using (bucket_id = 'screenshots' and is_admin()) with check (bucket_id = 'screenshots' and is_admin());
create policy "admin delete objects" on storage.objects for delete
  using (bucket_id = 'screenshots' and is_admin());
