-- Hash hình ảnh (dHash 256 bit, hex) của màn hình đầu tiên, để lọc ảnh trùng
alter table pages add column phash text;
