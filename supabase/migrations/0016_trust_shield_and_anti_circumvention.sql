-- 0016_trust_shield_and_anti_circumvention.sql
-- Priority 1: Real-time chat, Nigerian anti-circumvention strike system,
-- Escrow & Caution Deposit ledger, restricted hotel private details, and conversion-weighted ranking fields.

-- 1. StaySide Verified Tier, Caution Deposits & Conversion-Weighted Ranking on public.hotels
alter table public.hotels
  add column if not exists is_verified boolean not null default false,
  add column if not exists verification_date timestamptz,
  add column if not exists caution_deposit_ngn integer not null default 0 check (caution_deposit_ngn >= 0),
  add column if not exists response_time_minutes integer not null default 15 check (response_time_minutes >= 1),
  add column if not exists inquiry_to_booking_conversion_rate numeric(5,4) not null default 0.3500
    check (inquiry_to_booking_conversion_rate >= 0 and inquiry_to_booking_conversion_rate <= 1);

-- Backfill existing approved properties as physically verified
update public.hotels
set
  is_verified = true,
  verification_date = coalesce(verification_date, now()),
  caution_deposit_ngn = case
    when property_type in ('shortlet', 'apartment') and caution_deposit_ngn = 0 then 50000
    else caution_deposit_ngn
  end
where status = 'approved';

-- Track anti-circumvention strikes & chat mute status on profiles
alter table public.profiles
  add column if not exists circumvention_strikes integer not null default 0,
  add column if not exists chat_muted boolean not null default false;

-- 2. Restricted Property Private Details (Exact Address, Gate Code, Exact Coords)
-- Accessible ONLY to hotel owner, super_admin, or a guest with a CONFIRMED/COMPLETED booking
create table if not exists public.hotel_private_details (
  hotel_id uuid primary key references public.hotels(id) on delete cascade,
  exact_address text not null,
  gate_code text,
  exact_lat double precision,
  exact_lng double precision,
  host_direct_phone text,
  updated_at timestamptz not null default now()
);

alter table public.hotel_private_details enable row level security;

create policy "hotel_private_details_select_confirmed_or_owner"
  on public.hotel_private_details
  for select
  to authenticated
  using (
    private.owns_hotel(hotel_id)
    or private.is_super_admin()
    or exists (
      select 1
      from public.bookings b
      where b.hotel_id = hotel_private_details.hotel_id
        and b.guest_user_id = (select auth.uid())
        and b.status in ('confirmed', 'completed')
    )
  );

create policy "hotel_private_details_manage_owner_or_admin"
  on public.hotel_private_details
  for all
  to authenticated
  using (private.owns_hotel(hotel_id) or private.is_super_admin())
  with check (private.owns_hotel(hotel_id) or private.is_super_admin());

-- Backfill private details from existing hotels
insert into public.hotel_private_details (hotel_id, exact_address, gate_code, exact_lat, exact_lng, host_direct_phone)
select
  h.id,
  h.address,
  'Ask reception / smart-lock sent upon arrival',
  h.lat,
  h.lng,
  h.phone
from public.hotels h
on conflict (hotel_id) do nothing;

-- 3. Real-Time Booking & Inquiry Conversations + Messages
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references public.hotels(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete set null,
  guest_user_id uuid not null references auth.users(id) on delete cascade,
  host_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_unique_guest_hotel unique (hotel_id, guest_user_id)
);

create index if not exists idx_conversations_guest on public.conversations (guest_user_id);
create index if not exists idx_conversations_host on public.conversations (host_user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  media_url text,
  was_redacted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at asc);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy "conversations_select_participants"
  on public.conversations
  for select
  to authenticated
  using (
    guest_user_id = (select auth.uid())
    or host_user_id = (select auth.uid())
    or private.is_super_admin()
  );

create policy "conversations_insert_guest"
  on public.conversations
  for insert
  to authenticated
  with check (
    guest_user_id = (select auth.uid())
    or private.is_super_admin()
  );

create policy "messages_select_participants"
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (
          c.guest_user_id = (select auth.uid())
          or c.host_user_id = (select auth.uid())
          or private.is_super_admin()
        )
    )
  );

create policy "messages_insert_participants"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.guest_user_id = (select auth.uid()) or c.host_user_id = (select auth.uid()))
    )
  );

-- Enable Supabase Realtime for public.messages
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- 4. Anti-Circumvention Flags (3-Strike System)
create table if not exists public.circumvention_flags (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hotel_id uuid not null references public.hotels(id) on delete cascade,
  original_message text not null,
  matched_rules text[] not null default '{}',
  strike_number integer not null default 1,
  reviewed_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_circumvention_flags_user on public.circumvention_flags (user_id, created_at desc);

alter table public.circumvention_flags enable row level security;

create policy "circumvention_flags_select_own_or_admin"
  on public.circumvention_flags
  for select
  to authenticated
  using (user_id = (select auth.uid()) or private.is_super_admin());

create policy "circumvention_flags_insert_self"
  on public.circumvention_flags
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) or private.is_super_admin());

create policy "circumvention_flags_update_admin"
  on public.circumvention_flags
  for update
  to authenticated
  using (private.is_super_admin())
  with check (private.is_super_admin());

-- 5. Escrow Payouts & Automated Caution Deposit Ledger (NGN ₦)
create table if not exists public.escrow_ledger (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  hotel_id uuid not null references public.hotels(id) on delete cascade,
  guest_user_id uuid references auth.users(id) on delete set null,
  room_amount_ngn integer not null check (room_amount_ngn >= 0),
  escrow_status text not null default 'HELD'
    check (escrow_status in ('HELD', 'RELEASED', 'DISPUTED', 'REFUNDED')),
  checkin_confirmed_at timestamptz,
  auto_release_at timestamptz,
  escrow_released_at timestamptz,
  deposit_amount_ngn integer not null default 0 check (deposit_amount_ngn >= 0),
  deposit_status text not null default 'NONE'
    check (deposit_status in ('NONE', 'HELD', 'RELEASED', 'DISPUTED')),
  checkout_at timestamptz,
  deposit_release_deadline timestamptz,
  damage_notes text,
  damage_evidence_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_escrow_ledger_hotel_status
  on public.escrow_ledger (hotel_id, escrow_status, deposit_status);

alter table public.escrow_ledger enable row level security;

create policy "escrow_ledger_select_participants"
  on public.escrow_ledger
  for select
  to authenticated
  using (
    guest_user_id = (select auth.uid())
    or private.owns_hotel(hotel_id)
    or private.is_super_admin()
  );

create policy "escrow_ledger_manage_participants"
  on public.escrow_ledger
  for all
  to authenticated
  using (
    guest_user_id = (select auth.uid())
    or private.owns_hotel(hotel_id)
    or private.is_super_admin()
  )
  with check (
    guest_user_id = (select auth.uid())
    or private.owns_hotel(hotel_id)
    or private.is_super_admin()
  );
