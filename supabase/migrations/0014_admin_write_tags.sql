-- Quét tự động: extension và AI (chạy bằng phiên đăng nhập admin) gắn tag cho website.
create policy "admin write" on tags for all using (is_admin()) with check (is_admin());
create policy "admin write" on site_tags for all using (is_admin()) with check (is_admin());
