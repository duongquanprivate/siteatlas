-- Thông tin nguồn và trạng thái crawl của từng website
alter table sites
  add column external_id text,                       -- id trên nguồn (vd. Siteinspire 13735)
  add column published_at timestamptz,               -- ngày nguồn đăng website
  add column crawl_status text not null default 'pending'
    check (crawl_status in ('pending','crawling','done','failed','blocked')),
  add column crawl_error text,
  add column meta jsonb not null default '{}';
create unique index sites_source_external on sites(source, external_id);
create index sites_published on sites(published_at desc);

-- Mỗi trang (URL) bot tìm thấy trong một website. pool = trạng thái duyệt.
create table pages (
  id bigint generated always as identity primary key,
  site_id bigint not null references sites(id) on delete cascade,
  url text not null,
  title text,
  depth int not null default 0,
  pool text not null default 'unqualified' check (pool in ('unqualified','qualified','rejected')),
  screenshot_path text,                              -- đường dẫn trong bucket "screenshots"
  width int,
  height int,
  captured_at timestamptz,
  unique (site_id, url)
);
create index pages_pool on pages(pool, captured_at desc);

-- Ảnh dùng cho tag/tìm kiếm có thể gắn với một trang
alter table screenshots add column page_id bigint references pages(id) on delete cascade;

-- Nhật ký mỗi lần chạy crawler
create table crawl_runs (
  id bigint generated always as identity primary key,
  source text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','done','failed')),
  sites_done int not null default 0,
  pages_done int not null default 0,
  error text
);

-- RLS
create or replace function is_admin() returns boolean language sql stable as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

alter table pages enable row level security;
alter table crawl_runs enable row level security;
-- Công khai chỉ thấy trang đã duyệt; admin thấy tất cả và được đổi pool.
create policy "read qualified or admin" on pages for select using (pool = 'qualified' or is_admin());
create policy "admin update" on pages for update using (is_admin()) with check (is_admin());
create policy "admin read" on crawl_runs for select using (is_admin());

-- Trang tìm kiếm công khai chỉ trả ảnh chưa gắn trang hoặc trang đã duyệt
create or replace function search_designs(
  q text default null,
  tag_names text[] default null,
  src text default null,
  lim int default 20
) returns table (screenshot_id bigint, site_id bigint, title text, url text, path text, kind text)
language sql stable as $$
  select s.id, st.id, st.title, st.url, s.path, s.kind
  from screenshots s
  join sites st on st.id = s.site_id
  left join pages p on p.id = s.page_id
  where (p.id is null or p.pool = 'qualified')
    and (q is null or st.title ilike '%' || q || '%')
    and (src is null or st.source = src)
    and (tag_names is null or (
      select count(distinct t.name) from screenshot_tags x
      join tags t on t.id = x.tag_id
      where x.screenshot_id = s.id and t.name = any(tag_names)
    ) = cardinality(tag_names))
  order by s.id desc
  limit lim
$$;
