-- Only the server can create reservations. Never authorize from object metadata.
create or replace function public.can_upload_reserved_media(object_path text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.media_versions v
    where v.storage_path = object_path
      and v.status = 'uploading'
      and v.created_by = auth.uid()
  );
$$;
revoke all on function public.can_upload_reserved_media(text) from public, anon;
grant execute on function public.can_upload_reserved_media(text) to authenticated;

create policy media_reserved_insert on storage.objects
for insert to authenticated
with check (bucket_id = 'media-originals' and public.can_upload_reserved_media(name));
create policy media_reserved_select on storage.objects
for select to authenticated
using (bucket_id = 'media-originals' and public.can_upload_reserved_media(name));
create policy media_reserved_update on storage.objects
for update to authenticated
using (bucket_id = 'media-originals' and public.can_upload_reserved_media(name))
with check (bucket_id = 'media-originals' and public.can_upload_reserved_media(name));
