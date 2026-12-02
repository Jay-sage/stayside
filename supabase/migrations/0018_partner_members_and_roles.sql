-- Migration 0018: Partner -> Multiple Hosts / Representatives (Alibaba Company + Reps model)

create table if not exists public.partner_members (
  id uuid primary key default gen_random_uuid(),
  partner_owner_id uuid not null references auth.users(id) on delete cascade,
  hotel_id uuid not null references public.hotels(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  email text not null,
  title text not null default 'Host Representative',
  avatar_url text,
  presence_status text not null default 'online'
    check (presence_status in ('online', 'away', 'offline')),
  can_manage_bookings boolean not null default true,
  can_chat boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (hotel_id, email)
);

create index if not exists idx_partner_members_hotel
  on public.partner_members(hotel_id, is_active);

create index if not exists idx_partner_members_user
  on public.partner_members(user_id)
  where user_id is not null;

alter table public.partner_members enable row level security;

-- Helper function: checks if current user is an active representative for a property
create or replace function private.is_partner_member(p_hotel_id uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.partner_members pm
    where pm.hotel_id = p_hotel_id
      and pm.user_id = auth.uid()
      and pm.is_active = true
  );
$$;

-- RLS Policies for partner_members
drop policy if exists "Partner owners can manage their representatives" on public.partner_members;
create policy "Partner owners can manage their representatives"
  on public.partner_members for all
  to authenticated
  using (partner_owner_id = auth.uid() or private.is_super_admin())
  with check (partner_owner_id = auth.uid() or private.is_super_admin());

drop policy if exists "Active representatives can view their own assignments" on public.partner_members;
create policy "Active representatives can view their own assignments"
  on public.partner_members for select
  to authenticated
  using (user_id = auth.uid() and is_active = true);

-- Allow active partner representatives to view & respond to conversations/messages/bookings for their property
drop policy if exists "Partner reps can view property conversations" on public.conversations;
create policy "Partner reps can view property conversations"
  on public.conversations for select
  to authenticated
  using (private.is_partner_member(hotel_id));

drop policy if exists "Partner reps can read property messages" on public.messages;
create policy "Partner reps can read property messages"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and private.is_partner_member(c.hotel_id)
    )
  );

drop policy if exists "Partner reps can send property messages" on public.messages;
create policy "Partner reps can send property messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and private.is_partner_member(c.hotel_id)
    )
  );

drop policy if exists "Partner reps can view property bookings" on public.bookings;
create policy "Partner reps can view property bookings"
  on public.bookings for select
  to authenticated
  using (private.is_partner_member(hotel_id));

drop policy if exists "Partner reps can update property bookings" on public.bookings;
create policy "Partner reps can update property bookings"
  on public.bookings for update
  to authenticated
  using (private.is_partner_member(hotel_id))
  with check (private.is_partner_member(hotel_id));
