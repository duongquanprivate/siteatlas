-- Lọc trang theo phân tích AI của từng section (pages.sections[device][].analysis).
-- Một trang khớp khi CÓ ÍT NHẤT MỘT section thoả mọi điều kiện đã chọn.
create or replace function section_hits(
  secs jsonb, dev text, has_img boolean, has_txt boolean, has_head boolean, cols int, asym boolean
) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object('device', d.key, 'index', (s->>'i')::int) order by d.key, (s->>'i')::int), '[]'::jsonb)
  from jsonb_each(case when jsonb_typeof(secs) = 'object' then secs else '{}'::jsonb end) d,
       jsonb_array_elements(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) s
  where (dev is null or d.key = dev)
    and jsonb_typeof(s->'analysis') = 'object'
    and (has_img  is null or (s->'analysis'->>'has_image')::boolean   = has_img)
    and (has_txt  is null or (s->'analysis'->>'has_text')::boolean    = has_txt)
    and (has_head is null or (s->'analysis'->>'has_heading')::boolean = has_head)
    and (cols     is null or (s->'analysis'->>'columns')::int         = cols)
    and (asym     is null or (s->'analysis'->>'asymmetric')::boolean  = asym)
$$;

drop function if exists search_pages(text, text[], text[], text[], text[], text[], boolean, int, int);
create or replace function search_pages(
  q text default null,
  page_types text[] default null,
  styles text[] default null,
  site_types text[] default null,
  subjects text[] default null,
  tag_names text[] default null,
  need_mobile boolean default false,
  lim int default 12,
  off int default 0,
  sec_device text default null,
  sec_has_image boolean default null,
  sec_has_text boolean default null,
  sec_has_heading boolean default null,
  sec_columns int default null,
  sec_asymmetric boolean default null
) returns table (
  id bigint, url text, title text, page_type text,
  site_id bigint, site_title text, site_url text, source text,
  screenshot_path text, width int, height int, mobile_path text, mobile_height int,
  tags jsonb, total bigint, matched_sections jsonb
) language sql stable as $$
  with base as (
    select p.id, p.url, p.title, p.page_type, p.reviewed_at,
      s.id as site_id, s.title as site_title, s.url as site_url, s.source,
      p.screenshot_path, p.width, p.height, p.mobile_path, p.mobile_height,
      coalesce((select jsonb_agg(jsonb_build_object('category', t.category, 'name', t.name) order by t.category, t.name)
                from site_tags st join tags t on t.id = st.tag_id where st.site_id = s.id), '[]'::jsonb)
      || coalesce((select jsonb_agg(distinct jsonb_build_object('category', t.category, 'name', t.name))
                from screenshots sc join screenshot_tags x on x.screenshot_id = sc.id join tags t on t.id = x.tag_id
                where sc.page_id = p.id), '[]'::jsonb) as tags,
      section_hits(p.sections, sec_device, sec_has_image, sec_has_text, sec_has_heading, sec_columns, sec_asymmetric) as hits
    from pages p join sites s on s.id = p.site_id
    where p.pool = 'qualified' and p.screenshot_path is not null
  ),
  has as (
    select b.*, (select array_agg(lower(e->>'category') || ':' || lower(e->>'name')) from jsonb_array_elements(b.tags) e) as keys
    from base b
  )
  select id, url, title, page_type, site_id, site_title, site_url, source,
    screenshot_path, width, height, mobile_path, mobile_height, tags, count(*) over () as total,
    case when sec_has_image is null and sec_has_text is null and sec_has_heading is null
              and sec_columns is null and sec_asymmetric is null then null else h.hits end as matched_sections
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
    and ((sec_has_image is null and sec_has_text is null and sec_has_heading is null and sec_columns is null and sec_asymmetric is null)
         or jsonb_array_length(h.hits) > 0)
  order by h.reviewed_at desc nulls last, h.id desc
  limit least(greatest(lim, 1), 30) offset greatest(off, 0)
$$;
