-- TripVault database schema & storage setup
-- Run in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Albums table (stores SHA-256 hash of the secret code, never plaintext)
create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz default (now() + interval '30 days')
);

-- 2. Photos table
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums(id) on delete cascade,
  image_url text not null,
  storage_path text not null,
  uploaded_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists photos_album_id_created_at_idx
  on public.photos (album_id, created_at desc);

-- 3. Enable Row Level Security (RLS)
alter table public.albums enable row level security;
alter table public.photos enable row level security;

-- Basic policies for albums (select / insert / delete)
drop policy if exists "Allow public select on albums" on public.albums;
create policy "Allow public select on albums"
  on public.albums
  for select
  using (true);

drop policy if exists "Allow public insert on albums" on public.albums;
create policy "Allow public insert on albums"
  on public.albums
  for insert
  with check (true);

drop policy if exists "Allow public delete on albums" on public.albums;
create policy "Allow public delete on albums"
  on public.albums
  for delete
  using (true);

-- Basic policies for photos (select / insert / delete)
drop policy if exists "Allow public select on photos" on public.photos;
create policy "Allow public select on photos"
  on public.photos
  for select
  using (true);

drop policy if exists "Allow public insert on photos" on public.photos;
create policy "Allow public insert on photos"
  on public.photos
  for insert
  with check (true);

drop policy if exists "Allow public delete on photos" on public.photos;
create policy "Allow public delete on photos"
  on public.photos
  for delete
  using (true);

-- 4. Enable Realtime updates for photos
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'photos'
  ) then
    alter publication supabase_realtime add table public.photos;
  end if;
end $$;

-- 5. Public storage bucket: trip-photos
insert into storage.buckets (id, name, public)
values ('trip-photos', 'trip-photos', true)
on conflict (id) do update set public = true;

-- Basic storage policies for trip-photos (select / insert / delete)
drop policy if exists "Allow public select on trip-photos" on storage.objects;
create policy "Allow public select on trip-photos"
  on storage.objects
  for select
  using (bucket_id = 'trip-photos');

drop policy if exists "Allow public insert on trip-photos" on storage.objects;
create policy "Allow public insert on trip-photos"
  on storage.objects
  for insert
  with check (bucket_id = 'trip-photos');

drop policy if exists "Allow public delete on trip-photos" on storage.objects;
create policy "Allow public delete on trip-photos"
  on storage.objects
  for delete
  using (bucket_id = 'trip-photos');
