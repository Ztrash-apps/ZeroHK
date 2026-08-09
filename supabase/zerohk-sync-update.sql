-- Run after zerohk-sync.sql. Adds synchronized deletion support.
create or replace function public.zerohk_delete_profile(p_device_id uuid, p_profile_id uuid, p_expected_revision bigint default null)
returns public.zerohk_profiles language plpgsql volatile security definer
set search_path = public
as $$
declare v_workspace uuid; v_current bigint; v_result public.zerohk_profiles;
begin
  select workspace_id into v_workspace from public.zerohk_devices where id = p_device_id and user_id = auth.uid();
  if v_workspace is null then raise exception 'Dispositivo no autorizado'; end if;
  select revision into v_current from public.zerohk_profiles where workspace_id = v_workspace and profile_id = p_profile_id for update;
  if v_current is null then return null; end if;
  if p_expected_revision is not null and v_current <> p_expected_revision then raise exception 'CONFLICT'; end if;
  update public.zerohk_profiles set revision = revision + 1, updated_by_device = p_device_id, updated_at = now(), deleted_at = now()
  where workspace_id = v_workspace and profile_id = p_profile_id returning * into v_result;
  return v_result;
end $$;
revoke all on function public.zerohk_delete_profile(uuid,uuid,bigint) from public;
grant execute on function public.zerohk_delete_profile(uuid,uuid,bigint) to authenticated;
