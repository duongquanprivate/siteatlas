-- Tag cấp website (Siteinspire: style / site_type / subject). Tag cấp ảnh vẫn ở screenshot_tags.
create table site_tags (
  site_id bigint not null references sites(id) on delete cascade,
  tag_id bigint not null references tags(id) on delete cascade,
  primary key (site_id, tag_id)
);
create index on site_tags(tag_id);
alter table site_tags enable row level security;
create policy "public read" on site_tags for select using (true);

-- Tìm trang đã duyệt theo bộ lọc. Trong một nhóm là OR, giữa các nhóm là AND. tag_names: phải có đủ (AND).
create or replace function search_pages(
  q text default null,
  page_types text[] default null,
  styles text[] default null,
  site_types text[] default null,
  subjects text[] default null,
  tag_names text[] default null,
  need_mobile boolean default false,
  lim int default 12,
  off int default 0
) returns table (
  id bigint, url text, title text, page_type text,
  site_id bigint, site_title text, site_url text, source text,
  screenshot_path text, width int, height int, mobile_path text, mobile_height int,
  tags jsonb, total bigint
) language sql stable as $$
  with base as (
    select p.id, p.url, p.title, p.page_type, p.reviewed_at,
      s.id as site_id, s.title as site_title, s.url as site_url, s.source,
      p.screenshot_path, p.width, p.height, p.mobile_path, p.mobile_height,
      coalesce((select jsonb_agg(jsonb_build_object('category', t.category, 'name', t.name) order by t.category, t.name)
                from site_tags st join tags t on t.id = st.tag_id where st.site_id = s.id), '[]'::jsonb)
      || coalesce((select jsonb_agg(distinct jsonb_build_object('category', t.category, 'name', t.name))
                from screenshots sc join screenshot_tags x on x.screenshot_id = sc.id join tags t on t.id = x.tag_id
                where sc.page_id = p.id), '[]'::jsonb) as tags
    from pages p join sites s on s.id = p.site_id
    where p.pool = 'qualified' and p.screenshot_path is not null
  ),
  has as (
    select b.*, (select array_agg(lower(e->>'category') || ':' || lower(e->>'name')) from jsonb_array_elements(b.tags) e) as keys
    from base b
  )
  select id, url, title, page_type, site_id, site_title, site_url, source,
    screenshot_path, width, height, mobile_path, mobile_height, tags, count(*) over () as total
  from has h
  where (page_types is null or cardinality(page_types) = 0 or h.page_type = any(page_types))
    and (not need_mobile or h.mobile_path is not null)
    and (styles is null or cardinality(styles) = 0 or exists (select 1 from unnest(styles) x where 'style:' || lower(x) = any(h.keys)))
    and (site_types is null or cardinality(site_types) = 0 or exists (select 1 from unnest(site_types) x where 'site_type:' || lower(x) = any(h.keys)))
    and (subjects is null or cardinality(subjects) = 0 or exists (select 1 from unnest(subjects) x where 'subject:' || lower(x) = any(h.keys)))
    and (tag_names is null or cardinality(tag_names) = 0 or not exists (
      select 1 from unnest(tag_names) x
      where not exists (select 1 from jsonb_array_elements(h.tags) e where lower(e->>'name') = lower(x))))
    and (q is null or q = '' or h.site_title ilike '%' || q || '%' or h.title ilike '%' || q || '%'
         or h.url ilike '%' || q || '%' or h.tags::text ilike '%' || q || '%')
  order by h.reviewed_at desc nulls last, h.id desc
  limit least(greatest(lim, 1), 30) offset greatest(off, 0)
$$;

-- Số trang đã duyệt theo từng giá trị lọc
create or replace function filter_counts()
returns table (category text, name text, n bigint) language sql stable as $$
  select * from (
    select 'page_type'::text, p.page_type, count(*) from pages p
      where p.pool = 'qualified' and p.page_type is not null group by p.page_type
    union all
    select t.category, t.name, count(distinct p.id) from pages p
      join site_tags st on st.site_id = p.site_id join tags t on t.id = st.tag_id
      where p.pool = 'qualified' group by t.category, t.name
    union all
    select t.category, t.name, count(distinct sc.page_id) from screenshot_tags x
      join tags t on t.id = x.tag_id join screenshots sc on sc.id = x.screenshot_id join pages p on p.id = sc.page_id
      where p.pool = 'qualified' group by t.category, t.name
  ) c order by 1, 3 desc, 2
$$;
