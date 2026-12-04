-- Keep review history distinct from originals archived to Drive.
alter table public.media_versions drop constraint media_versions_status_check;
alter table public.media_versions add constraint media_versions_status_check check (status in ('uploading','ready','archived','deleted'));
alter table public.media_versions add column deleted_at timestamptz;
alter table public.media_versions add column deleted_by uuid references public.users(id);
alter table public.media_versions add column storage_deleted_at timestamptz;

-- Serialize the tombstone against worker claims. Active immutable snapshots
-- must be removed through their existing confirmed-backup workflow instead.
create function public.mark_media_version_deleted(version_id uuid, actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  lock table public.media_monthly_archives in share row exclusive mode;
  perform 1 from public.media_versions where id = version_id and status in ('ready','deleted') for update;
  if not found then raise exception 'Version no disponible'; end if;
  if exists (select 1 from public.media_monthly_archives a where a.status in ('queued','processing','ready','delete_queued','deleting') and a.manifest @> jsonb_build_array(jsonb_build_object('id', version_id::text))) then
    raise exception 'La version pertenece a un backup activo. Usa el borrado de originales respaldados.';
  end if;
  update public.media_versions set status = 'deleted', deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, actor_id) where id = version_id;
end $$;
revoke all on function public.mark_media_version_deleted(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mark_media_version_deleted(uuid, uuid) to service_role;
