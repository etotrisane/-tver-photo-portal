-- FRAME / STUDIO v3 migration. Run once in Supabase SQL Editor.
-- Safe additive migration: does not delete accounts, profiles, submissions or replies.

alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists avatar_url text;
alter table public.studio_posts add column if not exists image_path text;

create table if not exists public.studio_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.studio_moderators enable row level security;

create or replace function public.is_photo_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.admins a where a.user_id=auth.uid()); $$;

create or replace function public.is_photo_moderator()
returns boolean language sql stable security definer set search_path=public
as $$ select public.is_photo_admin() or exists(select 1 from public.studio_moderators m where m.user_id=auth.uid()); $$;

create or replace function public.get_director_id()
returns uuid language sql stable security definer set search_path=public
as $$ select a.user_id from public.admins a order by a.user_id limit 1; $$;
grant execute on function public.get_director_id() to authenticated;
grant execute on function public.is_photo_admin() to authenticated;
grant execute on function public.is_photo_moderator() to authenticated;

create table if not exists public.photos (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null,
 caption text not null default '',
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now()
);
create table if not exists public.photo_likes (
 photo_id uuid not null references public.photos(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(photo_id,user_id)
);
create table if not exists public.photo_views (
 photo_id uuid not null references public.photos(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(photo_id,user_id)
);
create table if not exists public.photo_comments (
 id uuid primary key default gen_random_uuid(),
 photo_id uuid not null references public.photos(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 500),
 created_at timestamptz not null default now()
);
create table if not exists public.studio_posts (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(title) between 1 and 100),
 body text not null check(length(body) between 1 and 4000),
 created_at timestamptz not null default now()
);
create table if not exists public.direct_messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 2000),
 created_at timestamptz not null default now(), check(sender_id<>recipient_id)
);
create table if not exists public.admin_audit (
 id uuid primary key default gen_random_uuid(),
 admin_id uuid not null references auth.users(id) on delete cascade,
 action text not null, details text not null default '', created_at timestamptz not null default now()
);

alter table public.photos enable row level security;
alter table public.photo_likes enable row level security;
alter table public.photo_views enable row level security;
alter table public.photo_comments enable row level security;
alter table public.studio_posts enable row level security;
alter table public.direct_messages enable row level security;
alter table public.admin_audit enable row level security;

-- Moderator directory: only the director can grant/revoke moderator rights.
drop policy if exists "moderators read own or admin" on public.studio_moderators;
create policy "moderators read own or admin" on public.studio_moderators for select to authenticated using(user_id=auth.uid() or public.is_photo_admin());
drop policy if exists "director add moderators" on public.studio_moderators;
create policy "director add moderators" on public.studio_moderators for insert to authenticated with check(public.is_photo_admin() and granted_by=auth.uid() and not exists(select 1 from public.admins a where a.user_id=studio_moderators.user_id));
drop policy if exists "director remove moderators" on public.studio_moderators;
create policy "director remove moderators" on public.studio_moderators for delete to authenticated using(public.is_photo_admin());
grant select,insert,delete on public.studio_moderators to authenticated;

-- Photos: everyone signed in can see approved photos and their own submissions;
-- director and moderators can see the moderation queue and change status.
drop policy if exists "photos visible approved or own or admin" on public.photos;
drop policy if exists "photos visible approved own staff" on public.photos;
create policy "photos visible approved own staff" on public.photos for select to authenticated using(status='approved' or user_id=auth.uid() or public.is_photo_moderator());
drop policy if exists "photos insert own" on public.photos;
create policy "photos insert own" on public.photos for insert to authenticated with check(user_id=auth.uid() and status='pending');
drop policy if exists "photos admin update" on public.photos;
drop policy if exists "photos staff update" on public.photos;
create policy "photos staff update" on public.photos for update to authenticated using(public.is_photo_moderator()) with check(public.is_photo_moderator());
grant select,insert,update on public.photos to authenticated;

-- Likes
drop policy if exists "likes readable authenticated" on public.photo_likes;
create policy "likes readable authenticated" on public.photo_likes for select to authenticated using(true);
drop policy if exists "likes insert own" on public.photo_likes;
create policy "likes insert own" on public.photo_likes for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "likes delete own" on public.photo_likes;
create policy "likes delete own" on public.photo_likes for delete to authenticated using(user_id=auth.uid());
grant select,insert,delete on public.photo_likes to authenticated;

-- Views
drop policy if exists "views readable" on public.photo_views;
create policy "views readable" on public.photo_views for select to authenticated using(true);
drop policy if exists "views insert own" on public.photo_views;
create policy "views insert own" on public.photo_views for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.photos p where p.id=photo_id and p.status='approved'));
grant select,insert on public.photo_views to authenticated;

-- Comments
drop policy if exists "comments readable" on public.photo_comments;
create policy "comments readable" on public.photo_comments for select to authenticated using(exists(select 1 from public.photos p where p.id=photo_id and (p.status='approved' or p.user_id=auth.uid() or public.is_photo_moderator())));
drop policy if exists "comments insert own" on public.photo_comments;
create policy "comments insert own" on public.photo_comments for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.photos p where p.id=photo_id and p.status='approved'));
grant select,insert on public.photo_comments to authenticated;

-- News: only director can publish/delete. Everyone signed in can read.
drop policy if exists "posts readable" on public.studio_posts;
create policy "posts readable" on public.studio_posts for select to authenticated using(true);
drop policy if exists "posts admin insert" on public.studio_posts;
create policy "posts admin insert" on public.studio_posts for insert to authenticated with check(author_id=auth.uid() and public.is_photo_admin());
drop policy if exists "posts admin delete" on public.studio_posts;
create policy "posts admin delete" on public.studio_posts for delete to authenticated using(public.is_photo_admin());
grant select,insert,delete on public.studio_posts to authenticated;

-- Direct messages: participants can read their own dialog; director can read incoming requests.
drop policy if exists "messages participant read" on public.direct_messages;
create policy "messages participant read" on public.direct_messages for select to authenticated using(sender_id=auth.uid() or recipient_id=auth.uid() or public.is_photo_admin());
drop policy if exists "messages sender insert" on public.direct_messages;
create policy "messages sender insert" on public.direct_messages for insert to authenticated with check(sender_id=auth.uid() and sender_id<>recipient_id and length(body) between 1 and 2000);
grant select,insert on public.direct_messages to authenticated;

-- Audit log: director only.
drop policy if exists "audit admin read" on public.admin_audit;
create policy "audit admin read" on public.admin_audit for select to authenticated using(public.is_photo_admin());
drop policy if exists "audit admin insert" on public.admin_audit;
create policy "audit admin insert" on public.admin_audit for insert to authenticated with check(admin_id=auth.uid() and public.is_photo_admin());
grant select,insert on public.admin_audit to authenticated;

-- Storage bucket and policies for user submissions and director news covers.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('studio-media','studio-media',true,8388608,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=8388608,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "studio media public read" on storage.objects;
create policy "studio media public read" on storage.objects for select using(bucket_id='studio-media');
drop policy if exists "studio media own upload" on storage.objects;
create policy "studio media own upload" on storage.objects for insert to authenticated with check(bucket_id='studio-media' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "studio media own delete" on storage.objects;
create policy "studio media own delete" on storage.objects for delete to authenticated using(bucket_id='studio-media' and (storage.foldername(name))[1]=auth.uid()::text);
