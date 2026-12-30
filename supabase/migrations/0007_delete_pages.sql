-- Admin xoá hẳn một trang (ảnh trong screenshots/screenshot_tags tự xoá theo khoá ngoại)
create policy "admin delete" on pages for delete using (is_admin());
