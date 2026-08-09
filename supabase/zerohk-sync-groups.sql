-- ZeroHK multi-group sync migration.
-- Run once in Supabase SQL Editor after zerohk-sync.sql and zerohk-sync-update.sql.
create extension if not exists pgcrypto;

create table if not exists public.zerohk_sync_devices (
  id uuid primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create table if not exists public.zerohk_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid not null references public.zerohk_sync_devices(id),
  created_at timestamptz not null default now()
);
create table if not exists public.zerohk_group_members (
  group_id uuid not null references public.zerohk_groups(id) on delete cascade,
  device_id uuid not null references public.zerohk_sync_devices(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, device_id)
);
create table if not exists public.zerohk_group_codes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.zerohk_groups(id) on delete cascade,
  code_hash bytea not null unique,
  created_by uuid not null references public.zerohk_sync_devices(id),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.zerohk_group_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create table if not exists public.zerohk_group_bars (
  group_id uuid not null references public.zerohk_groups(id) on delete cascade,
  profile_id text not null,
  button_id text not null,
  profile_data jsonb not null,
  button_data jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_by uuid not null references public.zerohk_sync_devices(id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (group_id, profile_id, button_id)
);
create index if not exists zerohk_group_members_device_idx on public.zerohk_group_members(device_id);
create index if not exists zerohk_group_bars_updated_idx on public.zerohk_group_bars(group_id, updated_at);
create index if not exists zerohk_group_attempts_idx on public.zerohk_group_join_attempts(user_id, attempted_at);

-- Convert the original single workspace into a normal group without losing its bars.
insert into public.zerohk_sync_devices(id,user_id,name,created_at,last_seen_at)
select id,user_id,name,created_at,last_seen_at from public.zerohk_devices on conflict do nothing;
insert into public.zerohk_groups(id,name,created_by,created_at)
select w.id,'Grupo principal',(array_agg(d.id order by d.created_at))[1],w.created_at
from public.zerohk_workspaces w join public.zerohk_devices d on d.workspace_id=w.id group by w.id,w.created_at on conflict do nothing;
insert into public.zerohk_group_members(group_id,device_id,joined_at)
select workspace_id,id,created_at from public.zerohk_devices on conflict do nothing;
insert into public.zerohk_group_bars(group_id,profile_id,button_id,profile_data,button_data,revision,updated_by,updated_at,deleted_at)
select p.workspace_id,p.profile_id::text,coalesce(b.value->>'id',gen_random_uuid()::text),p.data-'buttons',b.value,p.revision,p.updated_by_device,p.updated_at,p.deleted_at
from public.zerohk_profiles p cross join lateral jsonb_array_elements(coalesce(p.data->'buttons','[]'::jsonb)) b(value) on conflict do nothing;

alter table public.zerohk_sync_devices enable row level security;
alter table public.zerohk_groups enable row level security;
alter table public.zerohk_group_members enable row level security;
alter table public.zerohk_group_codes enable row level security;
alter table public.zerohk_group_join_attempts enable row level security;
alter table public.zerohk_group_bars enable row level security;

create or replace function public.zerohk_is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.zerohk_group_members gm join public.zerohk_sync_devices d on d.id=gm.device_id where gm.group_id=p_group and d.user_id=auth.uid()) $$;
revoke all on function public.zerohk_is_group_member(uuid) from public;
grant execute on function public.zerohk_is_group_member(uuid) to authenticated;

drop policy if exists zerohk_groups_read on public.zerohk_groups;
create policy zerohk_groups_read on public.zerohk_groups for select to authenticated using (public.zerohk_is_group_member(id));
drop policy if exists zerohk_members_read on public.zerohk_group_members;
create policy zerohk_members_read on public.zerohk_group_members for select to authenticated using (public.zerohk_is_group_member(group_id));
drop policy if exists zerohk_bars_read on public.zerohk_group_bars;
create policy zerohk_bars_read on public.zerohk_group_bars for select to authenticated using (public.zerohk_is_group_member(group_id));
drop policy if exists zerohk_devices_read on public.zerohk_sync_devices;
create policy zerohk_devices_read on public.zerohk_sync_devices for select to authenticated using (
  user_id=auth.uid()
);
revoke all on public.zerohk_sync_devices,public.zerohk_groups,public.zerohk_group_members,public.zerohk_group_codes,public.zerohk_group_join_attempts,public.zerohk_group_bars from anon,authenticated;
grant select on public.zerohk_sync_devices,public.zerohk_groups,public.zerohk_group_members,public.zerohk_group_bars to authenticated;

create or replace function public.zerohk_register_device(p_device_id uuid,p_name text)
returns uuid language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Autenticación requerida'; end if;
  insert into public.zerohk_sync_devices(id,user_id,name,last_seen_at) values(p_device_id,auth.uid(),left(trim(p_name),80),now())
  on conflict(user_id) do update set name=excluded.name,last_seen_at=now()
  returning id into p_device_id;
  return p_device_id;
end $$;

create or replace function public.zerohk_groups_for_device(p_device_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'members',
  (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name),'[]'::jsonb) from public.zerohk_group_members mx join public.zerohk_sync_devices d on d.id=mx.device_id where mx.group_id=g.id)
) order by g.created_at),'[]'::jsonb)
from public.zerohk_groups g join public.zerohk_group_members gm on gm.group_id=g.id
join public.zerohk_sync_devices me on me.id=gm.device_id
where gm.device_id=p_device_id and me.user_id=auth.uid() $$;

create or replace function public.zerohk_group_random_code()
returns text language plpgsql volatile security definer set search_path=public,extensions as $$
declare b bytea;n bigint; begin b:=gen_random_bytes(4); n:=((get_byte(b,0)::bigint<<24)+(get_byte(b,1)::bigint<<16)+(get_byte(b,2)::bigint<<8)+get_byte(b,3))%1000000;
return 'ZHK-'||lpad((n/1000)::text,3,'0')||'-'||lpad((n%1000)::text,3,'0'); end $$;

create or replace function public.zerohk_issue_group_code(p_device_id uuid,p_group_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=public,extensions as $$
declare c text;e timestamptz:=now()+interval '5 minutes'; begin
if not exists(select 1 from public.zerohk_group_members gm join public.zerohk_sync_devices d on d.id=gm.device_id where gm.group_id=p_group_id and gm.device_id=p_device_id and d.user_id=auth.uid()) then raise exception 'Grupo no autorizado'; end if;
update public.zerohk_group_codes set used_at=now() where group_id=p_group_id and used_at is null;
loop c:=public.zerohk_group_random_code(); begin insert into public.zerohk_group_codes(group_id,code_hash,created_by,expires_at) values(p_group_id,digest(upper(c),'sha256'),p_device_id,e); exit; exception when unique_violation then null; end; end loop;
return jsonb_build_object('code',c,'expires_at',e,'group_id',p_group_id); end $$;

create or replace function public.zerohk_create_group(p_device_id uuid,p_name text)
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare g uuid;r jsonb; begin perform public.zerohk_register_device(p_device_id,(select name from public.zerohk_sync_devices where id=p_device_id));
insert into public.zerohk_groups(name,created_by) values(left(coalesce(nullif(trim(p_name),''),'Nuevo grupo'),80),p_device_id) returning id into g;
insert into public.zerohk_group_members values(g,p_device_id,now()); r:=public.zerohk_issue_group_code(p_device_id,g); return r; end $$;

create or replace function public.zerohk_join_group(p_device_id uuid,p_name text,p_code text)
returns jsonb language plpgsql volatile security definer set search_path=public,extensions as $$
declare c public.zerohk_group_codes%rowtype;n integer; begin perform public.zerohk_register_device(p_device_id,p_name);
delete from public.zerohk_group_join_attempts where attempted_at<now()-interval '1 day';
select count(*) into n from public.zerohk_group_join_attempts where user_id=auth.uid() and attempted_at>now()-interval '5 minutes';
if n>=10 then raise exception 'Demasiados intentos. Esperá cinco minutos'; end if;
insert into public.zerohk_group_join_attempts(user_id) values(auth.uid());
select * into c from public.zerohk_group_codes where code_hash=digest(upper(trim(p_code)),'sha256') and used_at is null and expires_at>now() for update skip locked;
if c.id is null then raise exception 'Código inválido o vencido'; end if;
insert into public.zerohk_group_members(group_id,device_id) values(c.group_id,p_device_id) on conflict do nothing;
update public.zerohk_group_codes set used_at=now() where id=c.id;
return jsonb_build_object('group_id',c.group_id); end $$;

create or replace function public.zerohk_leave_group(p_device_id uuid,p_group_id uuid)
returns boolean language plpgsql volatile security definer set search_path=public as $$
begin
  if not exists(select 1 from public.zerohk_group_members gm join public.zerohk_sync_devices d on d.id=gm.device_id where gm.group_id=p_group_id and gm.device_id=p_device_id and d.user_id=auth.uid()) then raise exception 'Grupo no autorizado'; end if;
  delete from public.zerohk_group_members where group_id=p_group_id and device_id=p_device_id;
  if not exists(select 1 from public.zerohk_group_members where group_id=p_group_id) then delete from public.zerohk_groups where id=p_group_id; end if;
  return true;
end $$;

create or replace function public.zerohk_put_group_bar(p_device_id uuid,p_group_id uuid,p_profile_id text,p_button_id text,p_profile_data jsonb,p_button_data jsonb,p_expected_revision bigint default null)
returns public.zerohk_group_bars language plpgsql volatile security definer set search_path=public as $$
declare v bigint;r public.zerohk_group_bars; begin
if not exists(select 1 from public.zerohk_group_members gm join public.zerohk_sync_devices d on d.id=gm.device_id where gm.group_id=p_group_id and gm.device_id=p_device_id and d.user_id=auth.uid()) then raise exception 'Grupo no autorizado'; end if;
select revision into v from public.zerohk_group_bars where group_id=p_group_id and profile_id=p_profile_id and button_id=p_button_id for update;
if v is not null and p_expected_revision is not null and v<>p_expected_revision then raise exception 'CONFLICT'; end if;
if v is not null and p_expected_revision is null then raise exception 'CONFLICT'; end if;
insert into public.zerohk_group_bars values(p_group_id,p_profile_id,p_button_id,p_profile_data,p_button_data,coalesce(v+1,1),p_device_id,now(),null)
on conflict(group_id,profile_id,button_id) do update set profile_data=excluded.profile_data,button_data=excluded.button_data,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now(),deleted_at=null returning * into r; return r; end $$;

create or replace function public.zerohk_delete_group_bar(p_device_id uuid,p_group_id uuid,p_profile_id text,p_button_id text,p_expected_revision bigint)
returns public.zerohk_group_bars language plpgsql volatile security definer set search_path=public as $$
declare r public.zerohk_group_bars; begin
if not exists(select 1 from public.zerohk_group_members gm join public.zerohk_sync_devices d on d.id=gm.device_id where gm.group_id=p_group_id and gm.device_id=p_device_id and d.user_id=auth.uid()) then raise exception 'Grupo no autorizado'; end if;
update public.zerohk_group_bars set revision=revision+1,updated_by=p_device_id,updated_at=now(),deleted_at=now() where group_id=p_group_id and profile_id=p_profile_id and button_id=p_button_id and revision=p_expected_revision returning * into r;
if r is null then raise exception 'CONFLICT'; end if; return r; end $$;

revoke all on function public.zerohk_register_device(uuid,text),public.zerohk_groups_for_device(uuid),public.zerohk_issue_group_code(uuid,uuid),public.zerohk_create_group(uuid,text),public.zerohk_join_group(uuid,text,text),public.zerohk_leave_group(uuid,uuid),public.zerohk_put_group_bar(uuid,uuid,text,text,jsonb,jsonb,bigint),public.zerohk_delete_group_bar(uuid,uuid,text,text,bigint) from public;
grant execute on function public.zerohk_register_device(uuid,text),public.zerohk_groups_for_device(uuid),public.zerohk_issue_group_code(uuid,uuid),public.zerohk_create_group(uuid,text),public.zerohk_join_group(uuid,text,text),public.zerohk_leave_group(uuid,uuid),public.zerohk_put_group_bar(uuid,uuid,text,text,jsonb,jsonb,bigint),public.zerohk_delete_group_bar(uuid,uuid,text,text,bigint) to authenticated;

do $$ begin alter publication supabase_realtime add table public.zerohk_group_bars; exception when duplicate_object then null; end $$;
