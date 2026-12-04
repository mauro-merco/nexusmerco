-- Private originals. All access is mediated by scoped server-issued capabilities.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media-originals', 'media-originals', false, 314572800, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']),
       ('media-archives', 'media-archives', false, 471859200, array['application/zip'])
on conflict (id) do nothing;

create table public.media_pieces (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id),
 entity_type text not null check (entity_type in ('task','social_idea','ads_idea')),
 entity_id uuid not null,
 title text not null,
 created_by uuid not null references public.users(id),
 created_at timestamptz not null default now()
);
create index on public.media_pieces(entity_type,entity_id);
create table public.media_versions (
 id uuid primary key default gen_random_uuid(),
 piece_id uuid not null references public.media_pieces(id),
 storage_path text not null unique,
 filename text not null,
 mime text not null,
 bytes bigint not null check(bytes > 0 and bytes <= 314572800),
 status text not null default 'uploading' check(status in ('uploading','ready','archived')),
 created_by uuid not null references public.users(id),
 created_at timestamptz not null default now(),
 finalized_at timestamptz,
 archived_at timestamptz
);
create index on public.media_versions(piece_id,created_at);
create table public.media_review_links (
 token uuid primary key default gen_random_uuid(),
 piece_id uuid not null references public.media_pieces(id),
 created_by uuid not null references public.users(id),
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 expires_at timestamptz
);
create table public.media_annotations (
 id uuid primary key default gen_random_uuid(),
 version_id uuid not null references public.media_versions(id),
 parent_id uuid references public.media_annotations(id),
 body text not null check(length(body) between 1 and 4000),
 author_id uuid references public.users(id),
 author_name text not null,
 guest boolean not null default false,
 x double precision check(x between 0 and 1),
 y double precision check(y between 0 and 1),
 seconds double precision check(seconds >= 0 and seconds <= 86400),
 resolved boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((x is null) = (y is null))
);
create index on public.media_annotations(version_id,created_at);
create table public.media_monthly_archives (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id),
 month text not null check(month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 status text not null default 'queued' check(status in ('queued','processing','ready','failed','delete_queued','deleting','deleted')),
 manifest jsonb not null,
 outputs jsonb not null default '[]',
 error text,
 created_by uuid not null references public.users(id),
 created_at timestamptz not null default now(),
 drive_url text,
 confirmed_by uuid references public.users(id),
 confirmed_at timestamptz,
 deleted_by uuid references public.users(id),
 deleted_at timestamptz
);
create unique index media_archive_active_month on public.media_monthly_archives(client_id,month) where status in ('queued','processing','ready','delete_queued','deleting');
alter table public.media_pieces enable row level security;
alter table public.media_versions enable row level security;
alter table public.media_review_links enable row level security;
alter table public.media_annotations enable row level security;
alter table public.media_monthly_archives enable row level security;
-- No authenticated/anon table or Storage policies: service role only.
revoke all on public.media_pieces, public.media_versions, public.media_review_links, public.media_annotations, public.media_monthly_archives from anon, authenticated;
grant all on public.media_pieces, public.media_versions, public.media_review_links, public.media_annotations, public.media_monthly_archives to service_role;
