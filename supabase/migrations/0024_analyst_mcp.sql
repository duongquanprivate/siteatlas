-- MCP "analyst": AI bên ngoài (ChatGPT, Claude...) nhận việc phân tích từ Siteatlas rồi nạp kết quả về.
-- Web chỉ giữ anon key, nên mọi thao tác đọc dữ liệu chưa duyệt và ghi kết quả đều đi qua các hàm security definer
-- dưới đây. Mỗi hàm tự kiểm tra access token OAuth (token chỉ được cấp cho admin) trước khi làm gì.
--   analyst_work          danh sách việc còn thiếu (website chưa phân tích, chưa có giọng văn, section chưa phân loại)
--   analyst_get_site      dữ liệu một website: hồ sơ, tag, trang (kèm ảnh, chữ)
--   analyst_get_page      dữ liệu một trang: các section
--   analyst_claim         giữ chỗ một việc 20 phút để hai AI không làm trùng
--   analyst_save_site     ghi sites.ai_analysis / sites.voice (không đè phần người đã sửa tay)
--   analyst_save_sections ghi pages.sections[].analysis một lần, có khoá dòng (không đè phần người đã sửa tay)
--   analyst_sync_tags     gắn tag style / site_type / subject cho website

create table if not exists analyst_leases (
  kind text not null check (kind in ('site_analysis', 'brand_voice', 'section_analysis')),
  target_id bigint not null,
  leased_by text,
  leased_until timestamptz not null,
  primary key (kind, target_id)
);
-- Không có policy: chỉ các hàm security definer bên dưới chạm được bảng này.
alter table analyst_leases enable row level security;

-- Kiểm token, trả về tên ứng dụng AI. Không cho gọi trực tiếp từ bên ngoài.
create or replace function analyst_guard(p_access text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select coalesce(c.client_name, 'MCP client') into v
  from oauth_tokens t join oauth_clients c on c.client_id = t.client_id
  where t.access_hash = oauth_hash(p_access) and t.revoked_at is null and t.access_expires_at > now();
  if v is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  return v;
end $$;
revoke execute on function analyst_guard(text) from public, anon, authenticated;

create or replace function analyst_work(
  p_access text, p_kind text, p_query text default null, p_redo boolean default false, p_lim int default 10, p_off int default 0
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_total bigint; v_items jsonb; v_leased bigint;
  q text := nullif(trim(coalesce(p_query, '')), '');
  v_lim int := least(greatest(coalesce(p_lim, 10), 1), 50);
  v_off int := greatest(coalesce(p_off, 0), 0);
begin
  perform analyst_guard(p_access);
  if p_kind = 'site_analysis' then
    with f as (
      select s.id as site_id, s.title, s.url, s.ai_analysis is not null as has_result,
        (select count(*) from pages p where p.site_id = s.id and p.screenshot_path is not null and p.url not like '%#state-%') as pages,
        exists (select 1 from analyst_leases l where l.kind = p_kind and l.target_id = s.id and l.leased_until > now()) as leased
      from sites s
      where (p_redo or s.ai_analysis is null)
        and not coalesce((s.ai_analysis ->> 'edited')::boolean, false)
        and (q is null or s.title ilike '%' || q || '%' or s.url ilike '%' || q || '%')
    ), ok as (select * from f where pages > 0)
    select (select count(*) from ok where not leased), (select count(*) from ok where leased),
      coalesce((select jsonb_agg(to_jsonb(x) order by x.site_id desc) from
        (select site_id, title, url, has_result, pages from ok where not leased order by site_id desc limit v_lim offset v_off) x), '[]'::jsonb)
    into v_total, v_leased, v_items;
  elsif p_kind = 'brand_voice' then
    with f as (
      select s.id as site_id, s.title, s.url, s.voice is not null as has_result,
        (select count(*) from pages p where p.site_id = s.id and p.copy is not null and p.url not like '%#state-%') as pages,
        exists (select 1 from analyst_leases l where l.kind = p_kind and l.target_id = s.id and l.leased_until > now()) as leased
      from sites s
      where (p_redo or s.voice is null)
        and not coalesce((s.voice ->> 'edited')::boolean, false)
        and (q is null or s.title ilike '%' || q || '%' or s.url ilike '%' || q || '%')
    ), ok as (select * from f where pages > 0)
    select (select count(*) from ok where not leased), (select count(*) from ok where leased),
      coalesce((select jsonb_agg(to_jsonb(x) order by x.site_id desc) from
        (select site_id, title, url, has_result, pages as pages_with_copy from ok where not leased order by site_id desc limit v_lim offset v_off) x), '[]'::jsonb)
    into v_total, v_leased, v_items;
  elsif p_kind = 'section_analysis' then
    with f as (
      select p.id as page_id, p.site_id, s.title as site_title, p.url,
        (select count(*) from jsonb_array_elements(coalesce(p.sections -> 'desktop', '[]'::jsonb) || coalesce(p.sections -> 'mobile', '[]'::jsonb)) e
          where (p_redo or e -> 'analysis' ->> 'kind' is null)
            and not coalesce((e -> 'analysis' ->> 'edited')::boolean, false)) as pending,
        exists (select 1 from analyst_leases l where l.kind = p_kind and l.target_id = p.id and l.leased_until > now()) as leased
      from pages p join sites s on s.id = p.site_id
      where p.sections is not null
        and (q is null or s.title ilike '%' || q || '%' or p.url ilike '%' || q || '%')
    ), ok as (select * from f where pending > 0)
    select (select count(*) from ok where not leased), (select count(*) from ok where leased),
      coalesce((select jsonb_agg(to_jsonb(x) order by x.page_id desc) from
        (select page_id, site_id, site_title, url, pending from ok where not leased order by page_id desc limit v_lim offset v_off) x), '[]'::jsonb)
    into v_total, v_leased, v_items;
  else
    raise exception 'invalid_kind';
  end if;
  return jsonb_build_object('kind', p_kind, 'total', v_total, 'leased_by_others', v_leased, 'items', v_items);
end $$;

create or replace function analyst_get_site(p_access text, p_site_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform analyst_guard(p_access);
  select jsonb_build_object(
    'site', to_jsonb(s),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('category', t.category, 'name', t.name))
                      from site_tags st join tags t on t.id = st.tag_id where st.site_id = s.id), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(to_jsonb(p) order by p.depth, p.id) from (
                select id, url, title, page_type, depth, screenshot_path, width, height, mobile_path, mobile_height, copy
                from pages
                where site_id = s.id and url not like '%#state-%' and (screenshot_path is not null or copy is not null)
                order by depth, id limit 60) p), '[]'::jsonb))
  into r
  from (select id, title, url, ai_analysis, voice, profile from sites where id = p_site_id) s;
  return r;
end $$;

create or replace function analyst_get_page(p_access text, p_page_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform analyst_guard(p_access);
  select jsonb_build_object(
    'page', jsonb_build_object('id', p.id, 'url', p.url, 'title', p.title, 'page_type', p.page_type,
      'screenshot_path', p.screenshot_path, 'width', p.width, 'height', p.height,
      'mobile_path', p.mobile_path, 'mobile_height', p.mobile_height, 'sections', p.sections),
    'site', jsonb_build_object('id', s.id, 'title', s.title, 'url', s.url, 'summary', s.ai_analysis ->> 'summary'))
  into r
  from pages p join sites s on s.id = p.site_id where p.id = p_page_id;
  return r;
end $$;

-- Giữ chỗ một việc. Trả { ok: false, leased_until } nếu người khác đang giữ (trừ khi p_force).
create or replace function analyst_claim(p_access text, p_kind text, p_target bigint, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_client text; r analyst_leases;
begin
  v_client := analyst_guard(p_access);
  insert into analyst_leases as l (kind, target_id, leased_by, leased_until)
    values (p_kind, p_target, v_client, now() + interval '20 minutes')
  on conflict (kind, target_id) do update
    set leased_by = excluded.leased_by, leased_until = excluded.leased_until
    where l.leased_until <= now() or coalesce(p_force, false)
  returning * into r;
  if not found then
    select * into r from analyst_leases where kind = p_kind and target_id = p_target;
    return jsonb_build_object('ok', false, 'leased_by', r.leased_by, 'leased_until', r.leased_until);
  end if;
  return jsonb_build_object('ok', true, 'leased_until', r.leased_until);
end $$;

create or replace function analyst_save_site(p_access text, p_site_id bigint, p_field text, p_value jsonb, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur jsonb;
begin
  perform analyst_guard(p_access);
  if p_field not in ('ai_analysis', 'voice') then raise exception 'invalid_field'; end if;
  select to_jsonb(s) -> p_field into cur from sites s where s.id = p_site_id for update;
  if not found then raise exception 'not_found'; end if;
  if coalesce((cur ->> 'edited')::boolean, false) and not coalesce(p_force, false) then
    return jsonb_build_object('ok', false, 'reason', 'human_edited');
  end if;
  if p_field = 'ai_analysis' then update sites set ai_analysis = p_value where id = p_site_id;
  else update sites set voice = p_value where id = p_site_id;
  end if;
  delete from analyst_leases where kind = case p_field when 'voice' then 'brand_voice' else 'site_analysis' end and target_id = p_site_id;
  return jsonb_build_object('ok', true);
end $$;

-- p_items: [{ device: 'desktop'|'mobile', i: <số thứ tự section>, analysis: {...} }]
create or replace function analyst_save_sections(p_access text, p_page_id bigint, p_items jsonb, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb; it jsonb; dev text; idx int; saved int := 0; skipped jsonb := '[]'::jsonb;
begin
  perform analyst_guard(p_access);
  select sections into s from pages where id = p_page_id for update;
  if not found then raise exception 'not_found'; end if;
  if s is null then raise exception 'no_sections'; end if;
  for it in select value from jsonb_array_elements(p_items) loop
    dev := it ->> 'device';
    idx := (it ->> 'i')::int;
    if dev is null or dev not in ('desktop', 'mobile') or jsonb_typeof(s -> dev) is distinct from 'array'
       or not exists (select 1 from jsonb_array_elements(s -> dev) e where (e ->> 'i')::int = idx) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('device', dev, 'index', idx, 'reason', 'not_found'));
      continue;
    end if;
    if not coalesce(p_force, false) and exists (
      select 1 from jsonb_array_elements(s -> dev) e where (e ->> 'i')::int = idx and coalesce((e -> 'analysis' ->> 'edited')::boolean, false)) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('device', dev, 'index', idx, 'reason', 'human_edited'));
      continue;
    end if;
    s := jsonb_set(s, array[dev], (
      select jsonb_agg(case when (e ->> 'i')::int = idx then e || jsonb_build_object('analysis', it -> 'analysis') else e end order by ord)
      from jsonb_array_elements(s -> dev) with ordinality as x(e, ord)));
    saved := saved + 1;
  end loop;
  update pages set sections = s where id = p_page_id;
  delete from analyst_leases where kind = 'section_analysis' and target_id = p_page_id;
  return jsonb_build_object('ok', true, 'saved', saved, 'skipped', skipped);
end $$;

-- p_tags: [{ category: 'style'|'site_type'|'subject', name }]. Gộp theo tên không phân biệt hoa thường, giống nút phân tích trên admin.
create or replace function analyst_sync_tags(p_access text, p_site_id bigint, p_tags jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare it jsonb; c text; n text; tid bigint; cnt int := 0;
begin
  perform analyst_guard(p_access);
  if not exists (select 1 from sites where id = p_site_id) then raise exception 'not_found'; end if;
  for it in select value from jsonb_array_elements(p_tags) limit 20 loop
    c := it ->> 'category';
    n := left(trim(coalesce(it ->> 'name', '')), 60);
    if c not in ('style', 'site_type', 'subject') or n = '' then continue; end if;
    select id into tid from tags where category = c and lower(name) = lower(n) limit 1;
    if tid is null then
      insert into tags (category, name) values (c, n)
      on conflict (category, name) do update set name = tags.name returning id into tid;
    end if;
    insert into site_tags (site_id, tag_id) values (p_site_id, tid) on conflict do nothing;
    cnt := cnt + 1;
  end loop;
  return cnt;
end $$;
