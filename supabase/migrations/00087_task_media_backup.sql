alter table public.tasks add column closure_backup_pending boolean not null default false;
alter table public.media_monthly_archives add column task_id uuid references public.tasks(id);
drop index public.media_archive_active_month;
create unique index media_archive_active_month on public.media_monthly_archives(client_id,month) where task_id is null and status in ('queued','processing','ready','delete_queued','deleting');
create index media_archive_task on public.media_monthly_archives(task_id,created_at desc) where task_id is not null;

-- Serialize new uploads with closure; the closure trigger sees all committed versions.
create function public.lock_task_media_change() returns trigger language plpgsql security definer set search_path = public as $$
declare task_status text;
begin
  select t.status into task_status from public.tasks t join public.media_pieces p on p.entity_id = t.id and p.entity_type = 'task' where p.id = new.piece_id for update of t;
  if task_status = 'cerrada' and new.status in ('uploading','ready') then
    raise exception 'Reabre la tarea antes de subir nuevas versiones';
  end if;
  return new;
end $$;
create trigger task_media_lock before insert or update of status on public.media_versions for each row execute function public.lock_task_media_change();

create function public.guard_task_media_closure() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'cerrada' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'cerrada' then return new; end if;
  end if;
  if exists (select 1 from public.media_versions v join public.media_pieces p on p.id = v.piece_id where p.entity_type = 'task' and p.entity_id = new.id and v.status = 'uploading')
    or (exists (select 1 from public.media_versions v join public.media_pieces p on p.id = v.piece_id where p.entity_type = 'task' and p.entity_id = new.id and v.status = 'ready')
      and not exists (
        select 1 from public.media_monthly_archives a where a.task_id = new.id and a.status in ('ready','delete_queued','deleting','deleted') and a.confirmed_at is not null and a.confirmed_by is not null and a.drive_url is not null and jsonb_array_length(a.outputs) > 0
        and not exists (
          select 1 from public.media_versions v join public.media_pieces p on p.id = v.piece_id
          where p.entity_type = 'task' and p.entity_id = new.id and v.status = 'ready'
          and not exists (select 1 from jsonb_array_elements(a.manifest) entry where entry->>'id' = v.id::text and entry->'media_pieces'->>'entity_type' = 'task' and entry->'media_pieces'->>'entity_id' = new.id::text)
        )
      )) then
    raise exception 'backup_required' using errcode = 'P0001';
  end if;
  new.closure_backup_pending = false;
  return new;
end $$;
create trigger task_media_closure before insert or update of status on public.tasks for each row execute function public.guard_task_media_closure();
revoke all on function public.lock_task_media_change(), public.guard_task_media_closure() from public;
