-- Выполни весь файл в Supabase → SQL Editor → New query → Run.
-- Включи Anonymous sign-ins: Authentication → Sign In / Providers → Anonymous.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('photographer','editor')),
  full_name text not null,
  signature_data text not null,
  status text not null default 'pending' check (status in ('pending','answered')),
  created_at timestamptz not null default now()
);

create table if not exists public.replies (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  admin_id uuid not null references auth.users(id),
  body text not null check (char_length(body) between 2 and 3000),
  created_at timestamptz not null default now()
);

create or replace function public.is_photo_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()); $$;

alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.submissions enable row level security;
alter table public.replies enable row level security;

drop policy if exists "Profiles visible to everyone" on public.profiles;
create policy "Profiles visible to everyone" on public.profiles for select using (true);
drop policy if exists "Users create own profile" on public.profiles;
create policy "Users create own profile" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Admin can read own admin row" on public.admins;
create policy "Admin can read own admin row" on public.admins for select using (auth.uid() = user_id);

drop policy if exists "Users and admin read submissions" on public.submissions;
create policy "Users and admin read submissions" on public.submissions for select using (auth.uid() = user_id or public.is_photo_admin());
drop policy if exists "Users create own submissions" on public.submissions;
create policy "Users create own submissions" on public.submissions for insert with check (auth.uid() = user_id);
drop policy if exists "Admin updates submission status" on public.submissions;
create policy "Admin updates submission status" on public.submissions for update using (public.is_photo_admin()) with check (public.is_photo_admin());

drop policy if exists "Users and admin read replies" on public.replies;
create policy "Users and admin read replies" on public.replies for select using (
  public.is_photo_admin() or exists (
    select 1 from public.submissions s
    where s.id = submission_id and s.user_id = auth.uid()
  )
);
drop policy if exists "Only admin sends replies" on public.replies;
create policy "Only admin sends replies" on public.replies for insert with check (public.is_photo_admin() and admin_id = auth.uid());

-- ВАЖНО: добавь аккаунт директора в public.admins вручную после создания его в Authentication.
-- См. README: это защищает админку; пароль не хранится в HTML/JavaScript.
