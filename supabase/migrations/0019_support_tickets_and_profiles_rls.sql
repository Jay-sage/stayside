-- Migration 0019: Native Support Tickets (synced with Chatwoot Web + WhatsApp)
-- + Fix recursive profiles UPDATE RLS policy

-- 1. Helper to read current user's role without RLS recursion
create or replace function private.current_user_role()
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select role::text from public.profiles where id = auth.uid();
$$;

drop policy if exists "profiles_update_own_or_super_admin" on public.profiles;
create policy "profiles_update_own_or_super_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or private.is_super_admin())
  with check (
    private.is_super_admin()
    or (id = auth.uid() and role::text = private.current_user_role())
  );

-- 2. Support Tickets table (receives Chatwoot Web + WhatsApp + Contact Form tickets)
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,
  channel text not null default 'web'
    check (channel in ('web', 'whatsapp', 'email', 'contact_form')),
  requester_name text not null default 'Guest',
  requester_email text,
  requester_phone text,
  subject text not null default 'Support Inquiry',
  last_message text,
  status text not null default 'open'
    check (status in ('open', 'pending', 'resolved')),
  chatwoot_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_status_updated
  on public.support_tickets(status, updated_at desc);

alter table public.support_tickets enable row level security;

drop policy if exists "Super admin can manage support tickets" on public.support_tickets;
create policy "Super admin can manage support tickets"
  on public.support_tickets for all
  to authenticated
  using (private.is_super_admin())
  with check (private.is_super_admin());
