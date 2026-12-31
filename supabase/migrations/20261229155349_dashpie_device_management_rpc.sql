-- Recovered from Supabase production migration history (20261229155349).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

-- Device sessions are managed only by trusted owner-scoped RPCs.
drop policy if exists "single owner manages own device sessions" on public.device_sessions;
drop policy if exists "single owner reads own devices" on public.device_sessions;

create policy "single owner reads own devices" on public.device_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));

revoke insert, update, delete on public.device_sessions from anon, authenticated;
grant select on public.device_sessions to authenticated;

create or replace function private.dashpie_list_devices()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_devices jsonb;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'deviceId', d.device_id,
        'label', d.label,
        'platform', d.platform,
        'appVersion', d.app_version,
        'lastSeenAt', d.last_seen_at,
        'revokedAt', d.revoked_at
      ) order by d.last_seen_at desc
    ),
    '[]'::jsonb
  )
  into v_devices
  from public.device_sessions d
  where d.user_id = v_user_id;

  return v_devices;
end;
$$;

create or replace function private.dashpie_revoke_device(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_device public.device_sessions%rowtype;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;

  if p_device_id is null or length(trim(p_device_id)) < 8 or length(p_device_id) > 128 then
    raise exception using errcode = '22023', message = 'Invalid device id';
  end if;

  update public.device_sessions d
  set revoked_at = coalesce(d.revoked_at, now())
  where d.user_id = v_user_id and d.device_id = p_device_id
  returning d.* into v_device;

  if not found then
    return jsonb_build_object(
      'success', false,
      'errorCode', 'device_not_found',
      'deviceId', p_device_id
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'deviceId', v_device.device_id,
    'revokedAt', v_device.revoked_at
  );
end;
$$;

revoke all on function private.dashpie_list_devices() from public, anon;
revoke all on function private.dashpie_revoke_device(text) from public, anon;
grant execute on function private.dashpie_list_devices() to authenticated;
grant execute on function private.dashpie_revoke_device(text) to authenticated;

create or replace function public.dashpie_list_devices()
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_list_devices();
$$;

create or replace function public.dashpie_revoke_device(p_device_id text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_revoke_device(p_device_id);
$$;

revoke all on function public.dashpie_list_devices() from public, anon;
revoke all on function public.dashpie_revoke_device(text) from public, anon;
grant execute on function public.dashpie_list_devices() to authenticated;
grant execute on function public.dashpie_revoke_device(text) to authenticated;
