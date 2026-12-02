-- Migration 0017: Host Profile Avatar & Real-Time Presence (Online / Away / Offline)

alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists presence_status text not null default 'online'
    check (presence_status in ('online', 'away', 'offline')),
  add column if not exists last_seen_at timestamptz not null default now();

-- Public-safe host avatar & live presence table (no phone/email/strikes exposed)
create table if not exists public.host_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Host',
  avatar_url text,
  status text not null default 'online'
    check (status in ('online', 'away', 'offline')),
  updated_at timestamptz not null default now()
);

alter table public.host_presence enable row level security;

drop policy if exists "Anyone can view host presence" on public.host_presence;
create policy "Anyone can view host presence"
  on public.host_presence for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can insert own host presence" on public.host_presence;
create policy "Users can insert own host presence"
  on public.host_presence for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update own host presence" on public.host_presence;
create policy "Users can update own host presence"
  on public.host_presence for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Backfill existing hotel owners into host_presence
insert into public.host_presence (user_id, display_name, avatar_url, status)
select distinct p.id, coalesce(nullif(p.full_name, ''), 'Host'), p.avatar_url, coalesce(p.presence_status, 'online')
from public.profiles p
inner join public.hotels h on h.owner_id = p.id
on conflict (user_id) do nothing;

-- Enable Supabase Realtime on host_presence so guests see live Online/Away/Offline switches
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'host_presence'
  ) then
    alter publication supabase_realtime add table public.host_presence;
  end if;
end $$;
