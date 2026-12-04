alter table public.media_annotations add column guest_avatar_seed text;
alter table public.activity_events
  add column media_piece_id uuid references public.media_pieces(id) on delete cascade,
  add column media_version_id uuid references public.media_versions(id) on delete cascade,
  add column media_annotation_id uuid references public.media_annotations(id) on delete cascade,
  add column actor_label text,
  add column actor_avatar_seed text;
create index on public.activity_events(media_version_id);
create index on public.activity_events(media_annotation_id);

-- Only exact, previously emitted version identifiers associate legacy uploads.
update public.activity_events e set media_piece_id = p.id, media_version_id = v.id
from public.media_versions v join public.media_pieces p on p.id = v.piece_id
where e.client_id = p.client_id and e.entity_type = p.entity_type and e.entity_id = p.entity_id
and ((e.action = 'material_added' and e.detail = 'Archivo: ' || v.filename || ' (version ' || v.id::text || ')')
or (e.action = 'material_removed' and e.detail = 'Original eliminado: ' || v.filename || ' (version ' || v.id::text || '); historial conservado'));

create function public.record_media_comment_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity_events(client_id, area, entity_type, entity_id, entity_title,
    action, detail, actor_id, actor_label, actor_avatar_seed, media_piece_id, media_version_id, media_annotation_id, created_at)
  select p.client_id, case p.entity_type when 'task' then 'task' when 'ads_idea' then 'ads' else 'social' end,
    p.entity_type, p.entity_id, p.title, 'media_commented',
    case when v.mime like 'video/%' then 'video ' else 'imagen ' end || v.filename,
    new.author_id, case when new.guest then new.author_name end, new.guest_avatar_seed,
    p.id, v.id, new.id, new.created_at
  from public.media_versions v join public.media_pieces p on p.id = v.piece_id where v.id = new.version_id;
  return new;
end $$;
revoke all on function public.record_media_comment_activity() from public, anon, authenticated;
create trigger media_comment_activity after insert on public.media_annotations
for each row execute function public.record_media_comment_activity();

insert into public.activity_events(client_id, area, entity_type, entity_id, entity_title,
  action, detail, actor_id, actor_label, actor_avatar_seed, media_piece_id, media_version_id, media_annotation_id, created_at)
select p.client_id, case p.entity_type when 'task' then 'task' when 'ads_idea' then 'ads' else 'social' end,
  p.entity_type, p.entity_id, p.title, 'media_commented',
  case when v.mime like 'video/%' then 'video ' else 'imagen ' end || v.filename,
  a.author_id, case when a.guest then a.author_name end, a.guest_avatar_seed,
  p.id, v.id, a.id, a.created_at
from public.media_annotations a join public.media_versions v on v.id = a.version_id
join public.media_pieces p on p.id = v.piece_id;

create function public.permanently_delete_media_version(version_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.media_versions; p public.media_pieces; replacement uuid;
begin
  lock table public.media_monthly_archives in share row exclusive mode;
  select mv.* into v from public.media_versions mv where mv.id = permanently_delete_media_version.version_id for update;
  if not found then raise exception 'Version no disponible'; end if;
  select * into p from public.media_pieces where id = v.piece_id for update;
  if exists (select 1 from public.media_monthly_archives a
    where (a.status in ('queued','processing','ready','delete_queued','deleting') or a.confirmed_at is not null)
    and a.manifest @> jsonb_build_array(jsonb_build_object('id', v.id::text))) then
    raise exception 'Esta version pertenece a un backup activo o confirmado. Conserva su historial y usa el flujo de originales respaldados.';
  end if;
  if v.status <> 'deleted' or v.storage_deleted_at is null then raise exception 'Primero elimina el original de Storage'; end if;
  delete from public.media_annotations where parent_id in (select id from public.media_annotations where version_id = v.id);
  delete from public.media_annotations where version_id = v.id;
  delete from public.media_versions where id = v.id;
  if not exists (select 1 from public.media_versions where piece_id = p.id) then
    select mp.id into replacement from public.media_pieces mp where mp.id <> p.id
      and mp.client_id = p.client_id and mp.entity_type = p.entity_type and mp.entity_id = p.entity_id
      and exists (select 1 from public.media_versions mv where mv.piece_id = mp.id)
      order by mp.created_at, mp.id limit 1;
    if replacement is not null then
      update public.media_review_links set piece_id = replacement where piece_id = p.id and scope = 'entity';
    end if;
    delete from public.media_review_links where piece_id = p.id;
    delete from public.media_pieces where id = p.id;
  end if;
end $$;
revoke all on function public.permanently_delete_media_version(uuid) from public, anon, authenticated;
grant execute on function public.permanently_delete_media_version(uuid) to service_role;

-- Protect confirmed manifests even after their Storage originals were archived.
create or replace function public.mark_media_version_deleted(version_id uuid, actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  lock table public.media_monthly_archives in share row exclusive mode;
  perform 1 from public.media_versions mv where mv.id = mark_media_version_deleted.version_id and mv.status in ('ready','deleted') for update;
  if not found then raise exception 'Version no disponible'; end if;
  if exists (select 1 from public.media_monthly_archives a where
    (a.status in ('queued','processing','ready','delete_queued','deleting') or a.confirmed_at is not null)
    and a.manifest @> jsonb_build_array(jsonb_build_object('id', mark_media_version_deleted.version_id::text))) then
    raise exception 'La version pertenece a un backup activo o confirmado. Usa el flujo de originales respaldados; su historial esta protegido.';
  end if;
  update public.media_versions mv set status = 'deleted', deleted_at = coalesce(mv.deleted_at, now()), deleted_by = coalesce(mv.deleted_by, mark_media_version_deleted.actor_id) where mv.id = mark_media_version_deleted.version_id;
end $$;
