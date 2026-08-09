-- ZeroHK cloud sync schema. Run once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.zerohk_workspaces (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.zerohk_devices (
  id uuid primary key,
  workspace_id uuid not null references public.zerohk_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id)
);

create table if not exists public.zerohk_pair_codes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.zerohk_workspaces(id) on delete cascade,
  code_hash bytea not null unique,
  created_by_device uuid not null references public.zerohk_devices(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.zerohk_pair_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create table if not exists public.zerohk_profiles (
  workspace_id uuid not null references public.zerohk_workspaces(id) on delete cascade,
  profile_id uuid not null,
  data jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_by_device uuid not null references public.zerohk_devices(id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (workspace_id, profile_id)
);

create index if not exists zerohk_devices_workspace_idx on public.zerohk_devices(workspace_id);
create index if not exists zerohk_profiles_updated_idx on public.zerohk_profiles(workspace_id, updated_at);
create index if not exists zerohk_pair_attempts_rate_idx on public.zerohk_pair_attempts(user_id, attempted_at);

alter table public.zerohk_workspaces enable row level security;
alter table public.zerohk_devices enable row level security;
alter table public.zerohk_pair_codes enable row level security;
alter table public.zerohk_pair_attempts enable row level security;
alter table public.zerohk_profiles enable row level security;

create or replace function public.zerohk_workspace_id()
returns uuid language sql stable security definer
set search_path = public
as $$ select workspace_id from public.zerohk_devices where user_id = auth.uid() limit 1 $$;

revoke all on function public.zerohk_workspace_id() from public;
grant execute on function public.zerohk_workspace_id() to authenticated;

drop policy if exists "zerohk_read_own_workspace" on public.zerohk_workspaces;
create policy "zerohk_read_own_workspace" on public.zerohk_workspaces for select to authenticated
using (id = (select public.zerohk_workspace_id()));

drop policy if exists "zerohk_read_workspace_devices" on public.zerohk_devices;
create policy "zerohk_read_workspace_devices" on public.zerohk_devices for select to authenticated
using (workspace_id = (select public.zerohk_workspace_id()));

drop policy if exists "zerohk_read_workspace_profiles" on public.zerohk_profiles;
create policy "zerohk_read_workspace_profiles" on public.zerohk_profiles for select to authenticated
using (workspace_id = (select public.zerohk_workspace_id()));

revoke all on public.zerohk_workspaces, public.zerohk_devices, public.zerohk_pair_codes, public.zerohk_pair_attempts, public.zerohk_profiles from anon, authenticated;
grant select on public.zerohk_workspaces, public.zerohk_devices, public.zerohk_profiles to authenticated;

create or replace function public.zerohk_random_code()
returns text language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare b bytea; n bigint;
begin
  b := gen_random_bytes(4);
  n := (get_byte(b, 0)::bigint << 24) + (get_byte(b, 1)::bigint << 16) + (get_byte(b, 2)::bigint << 8) + get_byte(b, 3)::bigint;
  n := n % 1000000;
  return 'ZHK-' || lpad((n / 1000)::text, 3, '0') || '-' || lpad((n % 1000)::text, 3, '0');
end $$;

create or replace function public.zerohk_issue_pair_code(p_device_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_workspace uuid; v_code text; v_expires timestamptz := now() + interval '5 minutes';
begin
  select workspace_id into v_workspace from public.zerohk_devices where id = p_device_id and user_id = auth.uid();
  if v_workspace is null then raise exception 'Dispositivo no autorizado'; end if;
  update public.zerohk_pair_codes set used_at = now() where workspace_id = v_workspace and used_at is null;
  loop
    v_code := public.zerohk_random_code();
    begin
      insert into public.zerohk_pair_codes(workspace_id, code_hash, created_by_device, expires_at)
      values (v_workspace, digest(upper(v_code), 'sha256'), p_device_id, v_expires);
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end $$;

create or replace function public.zerohk_create_workspace(p_device_id uuid, p_device_name text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_workspace uuid; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Autenticación requerida'; end if;
  if exists(select 1 from public.zerohk_devices where user_id = auth.uid()) then raise exception 'Este dispositivo ya está vinculado'; end if;
  insert into public.zerohk_workspaces default values returning id into v_workspace;
  insert into public.zerohk_devices(id, workspace_id, user_id, name) values (p_device_id, v_workspace, auth.uid(), left(trim(p_device_name), 80));
  v_result := public.zerohk_issue_pair_code(p_device_id);
  return v_result || jsonb_build_object('workspace_id', v_workspace);
end $$;

create or replace function public.zerohk_join_workspace(p_device_id uuid, p_device_name text, p_code text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_pair public.zerohk_pair_codes%rowtype; v_recent_attempts integer;
begin
  if auth.uid() is null then raise exception 'Autenticación requerida'; end if;
  if exists(select 1 from public.zerohk_devices where user_id = auth.uid()) then raise exception 'Este dispositivo ya está vinculado'; end if;
  delete from public.zerohk_pair_attempts where attempted_at < now() - interval '1 day';
  select count(*) into v_recent_attempts from public.zerohk_pair_attempts where user_id = auth.uid() and attempted_at > now() - interval '5 minutes';
  if v_recent_attempts >= 10 then raise exception 'Demasiados intentos. Esperá cinco minutos'; end if;
  insert into public.zerohk_pair_attempts(user_id) values (auth.uid());
  select * into v_pair from public.zerohk_pair_codes
  where code_hash = digest(upper(trim(p_code)), 'sha256') and used_at is null and expires_at > now()
  for update skip locked;
  if v_pair.id is null then raise exception 'Código inválido o vencido'; end if;
  insert into public.zerohk_devices(id, workspace_id, user_id, name) values (p_device_id, v_pair.workspace_id, auth.uid(), left(trim(p_device_name), 80));
  update public.zerohk_pair_codes set used_at = now() where id = v_pair.id;
  return jsonb_build_object('workspace_id', v_pair.workspace_id);
end $$;

create or replace function public.zerohk_put_profile(p_device_id uuid, p_profile_id uuid, p_data jsonb, p_expected_revision bigint default null)
returns public.zerohk_profiles language plpgsql volatile security definer
set search_path = public
as $$
declare v_workspace uuid; v_current bigint; v_result public.zerohk_profiles;
begin
  select workspace_id into v_workspace from public.zerohk_devices where id = p_device_id and user_id = auth.uid();
  if v_workspace is null then raise exception 'Dispositivo no autorizado'; end if;
  select revision into v_current from public.zerohk_profiles where workspace_id = v_workspace and profile_id = p_profile_id for update;
  if v_current is not null and p_expected_revision is not null and v_current <> p_expected_revision then raise exception 'CONFLICT'; end if;
  insert into public.zerohk_profiles(workspace_id, profile_id, data, revision, updated_by_device, updated_at, deleted_at)
  values (v_workspace, p_profile_id, p_data, coalesce(v_current + 1, 1), p_device_id, now(), null)
  on conflict (workspace_id, profile_id) do update set data = excluded.data, revision = excluded.revision, updated_by_device = excluded.updated_by_device, updated_at = now(), deleted_at = null
  returning * into v_result;
  return v_result;
end $$;

revoke all on function public.zerohk_random_code(), public.zerohk_issue_pair_code(uuid), public.zerohk_create_workspace(uuid,text), public.zerohk_join_workspace(uuid,text,text), public.zerohk_put_profile(uuid,uuid,jsonb,bigint) from public;
grant execute on function public.zerohk_issue_pair_code(uuid), public.zerohk_create_workspace(uuid,text), public.zerohk_join_workspace(uuid,text,text), public.zerohk_put_profile(uuid,uuid,jsonb,bigint) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.zerohk_profiles;
exception when duplicate_object then null;
end $$;
