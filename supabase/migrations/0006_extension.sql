-- Chrome extension ghi bằng phiên đăng nhập admin (không dùng service role)
alter table pages drop constraint pages_found_by_check;
alter table pages add constraint pages_found_by_check check (found_by in ('crawler','simulator','extension'));

create policy "admin insert" on sites for insert with check (is_admin());
create policy "admin update" on sites for update using (is_admin()) with check (is_admin());
create policy "admin insert" on pages for insert with check (is_admin());
