create extension if not exists pg_trgm;

create table sites (
  id bigint generated always as identity primary key,
  source text not null check (source in ('awwwards','siteinspire')),
  source_url text not null unique,
  url text not null,
  title text not null,
  crawled_at timestamptz not null default now()
);

create table screenshots (
  id bigint generated always as identity primary key,
  site_id bigint not null references sites(id) on delete cascade,
  kind text not null check (kind in ('full','viewport','section','mobile')),
  path text not null,            -- đường dẫn trong bucket "screenshots"
  width int not null,
  height int not null,
  tagged_at timestamptz          -- null = chưa được AI gắn tag
);
create index on screenshots(site_id);
create index on screenshots(tagged_at) where tagged_at is null;

create table tags (
  id bigint generated always as identity primary key,
  category text not null,
  name text not null,
  unique (category, name)
);

create table screenshot_tags (
  screenshot_id bigint not null references screenshots(id) on delete cascade,
  tag_id bigint not null references tags(id) on delete cascade,
  confidence real not null check (confidence between 0 and 1),
  primary key (screenshot_id, tag_id)
);
create index on screenshot_tags(tag_id);
create index sites_title_trgm on sites using gin (title gin_trgm_ops);

-- RLS: ai cũng đọc được; chỉ service role (bỏ qua RLS) mới ghi được.
alter table sites enable row level security;
alter table screenshots enable row level security;
alter table tags enable row level security;
alter table screenshot_tags enable row level security;
create policy "public read" on sites for select using (true);
create policy "public read" on screenshots for select using (true);
create policy "public read" on tags for select using (true);
create policy "public read" on screenshot_tags for select using (true);

-- Bucket ảnh công khai (đọc công khai, ghi bằng service role).
insert into storage.buckets (id, name, public) values ('screenshots','screenshots', true)
on conflict (id) do nothing;

-- Tìm kiếm dùng chung cho web và MCP: lọc theo tag (AND) và từ khóa trong title.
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
  where (q is null or st.title ilike '%' || q || '%')
    and (src is null or st.source = src)
    and (tag_names is null or (
      select count(distinct t.name) from screenshot_tags x
      join tags t on t.id = x.tag_id
      where x.screenshot_id = s.id and t.name = any(tag_names)
    ) = cardinality(tag_names))
  order by s.id desc
  limit lim
$$;
