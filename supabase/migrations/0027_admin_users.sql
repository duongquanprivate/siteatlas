-- Quản lý tài khoản admin ngay trong trang admin (web chỉ giữ anon key, không có service role).
-- Quyền admin = raw_app_meta_data.role = 'admin' trong auth.users. Chỉ hàm security definer dưới đây sửa được, và chỉ admin đang đăng nhập gọi được.
--   is_admin_live()     kiểm tra quyền trong DB ngay lúc gọi (không dựa vào JWT, vốn còn hiệu lực tới 1 giờ sau khi bị gỡ quyền)
--   admin_list()        danh sách admin
--   admin_create(...)   tạo tài khoản admin mới (đã xác nhận email, đặt sẵn mật khẩu)
--   admin_promote(...)  cấp quyền admin cho tài khoản đã có (đã xác nhận email)
--   admin_demote(...)   gỡ quyền admin, đăng xuất mọi phiên của người đó; không tự gỡ chính mình

create or replace function is_admin_live() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin')
$$;

create or replace function admin_list()
returns table (id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin_live() then raise exception 'access_denied'; end if;
  return query
    select u.id, u.email::text, u.raw_user_meta_data ->> 'full_name', u.created_at, u.last_sign_in_at
    from auth.users u where coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    order by u.created_at;
end $$;

create or replace function admin_create(p_email text, p_password text, p_name text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_id uuid := extensions.gen_random_uuid(); v_name text := nullif(left(trim(coalesce(p_name, '')), 80), '');
begin
  if not is_admin_live() then raise exception 'access_denied'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'invalid_email'; end if;
  if p_password is null or length(p_password) < 8 or length(p_password) > 72 then raise exception 'invalid_password'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then raise exception 'exists'; end if;
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', 'admin'),
    case when v_name is null then '{}'::jsonb else jsonb_build_object('full_name', v_name) end, now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());
  return jsonb_build_object('id', v_id, 'email', v_email);
end $$;

create or replace function admin_promote(p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin_live() then raise exception 'access_denied'; end if;
  update auth.users u set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb, updated_at = now()
  where lower(u.email) = lower(trim(coalesce(p_email, ''))) and u.email_confirmed_at is not null
  returning u.id into v_id;
  if v_id is null then raise exception 'not_found'; end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function admin_demote(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_live() then raise exception 'access_denied'; end if;
  if p_user = auth.uid() then raise exception 'self'; end if;
  update auth.users u set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'role', updated_at = now() where u.id = p_user;
  -- Đăng xuất mọi phiên để quyền admin trong JWT cũ không còn được làm mới
  delete from auth.sessions where user_id = p_user;
  update oauth_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
end $$;

revoke execute on function is_admin_live(), admin_list(), admin_create(text, text, text), admin_promote(text), admin_demote(uuid) from public, anon;
grant execute on function is_admin_live(), admin_list(), admin_create(text, text, text), admin_promote(text), admin_demote(uuid) to authenticated;
