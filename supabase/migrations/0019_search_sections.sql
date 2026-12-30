-- Tìm TỪNG SECTION (ảnh section) phù hợp nhất cho AI, dựa trên phân tích AI của từng section + tag của website.
-- q: các từ khoá (mô tả/heading section, tên website, tag, loại trang). Có q thì chỉ giữ section có ít nhất một từ khớp.
-- Điểm: +3 mỗi từ khớp mô tả, +3 mỗi từ khớp heading, +1 mỗi từ khớp tên site/URL/tag/loại trang, +0.5 nếu người duyệt đã sửa tay (đáng tin hơn).
create or replace function search_sections(
  q text default null,
  kinds text[] default null,
  page_types text[] default null,
  styles text[] default null,
  site_types text[] default null,
  subjects text[] default null,
  dev text default null,
  has_img boolean default null,
  has_txt boolean default null,
  has_head boolean default null,
  cols int default null,
  asym boolean default null,
  lim int default 8,
  off int default 0
) returns table (
  page_id bigint, site_id bigint, site_title text, site_url text, page_url text, page_type text,
  device text, idx int, tag text, heading text, kind text, content text,
  has_image boolean, has_text boolean, has_heading boolean, n_cols int, is_asym boolean, edited boolean,
  path text, height int, score numeric, total bigint
) language sql stable as $$
  with toks as (
    select coalesce(array_agg(distinct t), '{}') as a from (
      select lower(t) as t from regexp_split_to_table(regexp_replace(lower(coalesce(q, '')), '[^[:alnum:]]+', ' ', 'g'), ' ') t
      where length(t) >= 3 limit 8
    ) x
  ),
  base as (
    select p.id as page_id, s.id as site_id, s.title as site_title, s.url as site_url, p.url as page_url, p.page_type,
      d.key as device, (e->>'i')::int as idx, e->>'tag' as tag, e->>'heading' as heading,
      e->'analysis'->>'kind' as kind, e->'analysis'->>'content' as content,
      (e->'analysis'->>'has_image')::boolean as has_image,
      (e->'analysis'->>'has_text')::boolean as has_text,
      (e->'analysis'->>'has_heading')::boolean as has_heading,
      (e->'analysis'->>'columns')::int as n_cols,
      (e->'analysis'->>'asymmetric')::boolean as is_asym,
      coalesce((e->'analysis'->>'edited')::boolean, false) as edited,
      e->>'path' as path, (e->>'height')::int as height,
      coalesce((select string_agg(lower(t.name), ' ') from site_tags st join tags t on t.id = st.tag_id where st.site_id = s.id), '') as site_tags,
      coalesce((select array_agg(lower(t.category) || ':' || lower(t.name)) from site_tags st join tags t on t.id = st.tag_id where st.site_id = s.id), '{}') as tag_keys
    from pages p
    join sites s on s.id = p.site_id,
    jsonb_each(case when jsonb_typeof(p.sections) = 'object' then p.sections else '{}'::jsonb end) d,
    jsonb_array_elements(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) e
    where p.pool = 'qualified'
      and jsonb_typeof(e->'analysis') = 'object'
      and e->>'path' is not null
      and (dev is null or d.key = dev)
      and (page_types is null or cardinality(page_types) = 0 or p.page_type = any(page_types))
      and (has_img  is null or (e->'analysis'->>'has_image')::boolean   = has_img)
      and (has_txt  is null or (e->'analysis'->>'has_text')::boolean    = has_txt)
      and (has_head is null or (e->'analysis'->>'has_heading')::boolean = has_head)
      and (cols     is null or (e->'analysis'->>'columns')::int         = cols)
      and (asym     is null or (e->'analysis'->>'asymmetric')::boolean  = asym)
      and (kinds is null or cardinality(kinds) = 0 or lower(e->'analysis'->>'kind') = any(select lower(k) from unnest(kinds) k))
  ),
  filtered as (
    select b.* from base b
    where (styles is null or cardinality(styles) = 0 or exists (select 1 from unnest(styles) x where 'style:' || lower(x) = any(b.tag_keys)))
      and (site_types is null or cardinality(site_types) = 0 or exists (select 1 from unnest(site_types) x where 'site_type:' || lower(x) = any(b.tag_keys)))
      and (subjects is null or cardinality(subjects) = 0 or exists (select 1 from unnest(subjects) x where 'subject:' || lower(x) = any(b.tag_keys)))
  ),
  scored as (
    select f.*,
      coalesce((select sum(
          (case when lower(coalesce(f.content, '')) like '%' || t || '%' then 3 else 0 end)
        + (case when lower(coalesce(f.heading, '')) like '%' || t || '%' then 3 else 0 end)
        + (case when lower(f.site_title || ' ' || f.page_url || ' ' || f.site_tags || ' ' || coalesce(f.page_type, '') || ' ' || coalesce(f.kind, '')) like '%' || t || '%' then 1 else 0 end)
      ) from unnest((select a from toks)) t), 0) + (case when f.edited then 0.5 else 0 end) as score
    from filtered f
  )
  select page_id, site_id, site_title, site_url, page_url, page_type, device, idx, tag, heading, kind, content,
    has_image, has_text, has_heading, n_cols, is_asym, edited, path, height, score, count(*) over () as total
  from scored
  where cardinality((select a from toks)) = 0 or score >= 1
  order by score desc, page_id desc, idx
  limit least(greatest(lim, 1), 30) offset greatest(off, 0)
$$;

-- Số section đã phân tích theo từng đặc điểm (AI dùng để biết có thể lọc theo gì)
create or replace function section_facets()
returns table (facet text, value text, n bigint) language sql stable as $$
  with s as (
    select e->'analysis' as a from pages p,
      jsonb_each(case when jsonb_typeof(p.sections) = 'object' then p.sections else '{}'::jsonb end) d,
      jsonb_array_elements(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) e
    where p.pool = 'qualified' and jsonb_typeof(e->'analysis') = 'object'
  )
  select * from (
    select 'kind'::text, a->>'kind', count(*) from s where a->>'kind' is not null group by 2
    union all select 'columns', a->>'columns', count(*) from s where a->>'columns' is not null group by 2
    union all select 'has_image', a->>'has_image', count(*) from s where a->>'has_image' is not null group by 2
    union all select 'has_text', a->>'has_text', count(*) from s where a->>'has_text' is not null group by 2
    union all select 'has_heading', a->>'has_heading', count(*) from s where a->>'has_heading' is not null group by 2
    union all select 'asymmetric', a->>'asymmetric', count(*) from s where a->>'asymmetric' is not null group by 2
    union all select 'total', 'analyzed', count(*) from s
  ) c order by 1, 3 desc, 2
$$;
