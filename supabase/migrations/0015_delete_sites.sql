-- Admin xoá hẳn một website. pages, screenshots và site_tags tự xoá theo khoá ngoại (on delete cascade).
create policy "admin delete" on sites for delete using (is_admin());
