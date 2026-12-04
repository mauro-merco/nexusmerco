-- Keep RPC argument names while qualifying them separately from table columns.
create or replace function public.permanently_delete_media_version(version_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.media_versions; p public.media_pieces; replacement uuid;
begin
  lock table public.media_monthly_archives in share row exclusive mode;
  select mv.* into v from public.media_versions mv
    where mv.id = permanently_delete_media_version.version_id for update;
  if not found then raise exception 'Version no disponible'; end if;
  select mp.* into p from public.media_pieces mp where mp.id = v.piece_id for update;
  if exists (select 1 from public.media_monthly_archives a
    where (a.status in ('queued','processing','ready','delete_queued','deleting') or a.confirmed_at is not null)
    and a.manifest @> jsonb_build_array(jsonb_build_object('id', v.id::text))) then
    raise exception 'Esta version pertenece a un backup activo o confirmado.';
  end if;
  if v.status <> 'deleted' or v.storage_deleted_at is null then
    raise exception 'Primero elimina el original de Storage';
  end if;
  delete from public.media_annotations ma where ma.parent_id in
    (select parent.id from public.media_annotations parent where parent.version_id = v.id);
  delete from public.media_annotations ma where ma.version_id = v.id;
  delete from public.activity_events ae where ae.media_version_id = v.id;
  delete from public.media_versions mv where mv.id = v.id;
  if not exists (select 1 from public.media_versions mv where mv.piece_id = p.id) then
    select mp.id into replacement from public.media_pieces mp
      where mp.id <> p.id and mp.client_id = p.client_id
      and mp.entity_type = p.entity_type and mp.entity_id = p.entity_id
      and exists (select 1 from public.media_versions mv where mv.piece_id = mp.id and mv.status = 'ready')
      order by mp.created_at, mp.id limit 1;
    if replacement is not null then
      update public.media_review_links ml set piece_id = replacement where ml.piece_id = p.id and ml.scope = 'entity';
    end if;
    delete from public.media_review_links ml where ml.piece_id = p.id;
    delete from public.media_pieces mp where mp.id = p.id;
  end if;
end $$;
revoke all on function public.permanently_delete_media_version(uuid) from public, anon, authenticated;
grant execute on function public.permanently_delete_media_version(uuid) to service_role;

create or replace function public.mark_media_version_deleted(version_id uuid, actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  lock table public.media_monthly_archives in share row exclusive mode;
  perform 1 from public.media_versions mv
    where mv.id = mark_media_version_deleted.version_id and mv.status in ('ready','deleted') for update;
  if not found then raise exception 'Version no disponible'; end if;
  if exists (select 1 from public.media_monthly_archives a
    where (a.status in ('queued','processing','ready','delete_queued','deleting') or a.confirmed_at is not null)
    and a.manifest @> jsonb_build_array(jsonb_build_object('id', mark_media_version_deleted.version_id::text))) then
    raise exception 'La version pertenece a un backup activo o confirmado.';
  end if;
  update public.media_versions mv set status = 'deleted',
    deleted_at = coalesce(mv.deleted_at, now()),
    deleted_by = coalesce(mv.deleted_by, mark_media_version_deleted.actor_id)
    where mv.id = mark_media_version_deleted.version_id;
end $$;
revoke all on function public.mark_media_version_deleted(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mark_media_version_deleted(uuid, uuid) to service_role;

-- Remove only abandoned deleted originals, never archived or backup-protected files.
do $$
declare item record;
begin
  for item in select mv.id from public.media_versions mv
    where mv.status = 'deleted' and mv.storage_deleted_at is not null
    and not exists (select 1 from public.media_monthly_archives a
      where (a.status in ('queued','processing','ready','delete_queued','deleting') or a.confirmed_at is not null)
      and a.manifest @> jsonb_build_array(jsonb_build_object('id', mv.id::text)))
  loop
    perform public.permanently_delete_media_version(item.id);
  end loop;
end $$;

-- Clean structured references whose source disappeared, without touching task updates.
delete from public.activity_events ae
where (ae.media_version_id is not null and not exists
  (select 1 from public.media_versions mv where mv.id = ae.media_version_id))
or (ae.media_annotation_id is not null and not exists
  (select 1 from public.media_annotations ma where ma.id = ae.media_annotation_id));
