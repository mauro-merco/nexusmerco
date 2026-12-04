-- Existing piece links keep their original scope. Entity links include future pieces.
alter table public.media_review_links
add column scope text not null default 'piece' check (scope in ('piece', 'entity'));
