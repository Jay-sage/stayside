-- 0015_host_pricing_calendar_and_rules.sql
-- Adds host house rules, check-in instructions, weekend day rate, and per-date pricing/availability overrides

alter table public.hotels
  add column if not exists house_rules text,
  add column if not exists checkin_instructions text,
  add column if not exists weekend_day_price_ngn integer check (weekend_day_price_ngn is null or weekend_day_price_ngn > 0),
  add column if not exists weekly_discount_pct integer not null default 0 check (weekly_discount_pct between 0 and 50);

create table if not exists public.date_price_overrides (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references public.hotels(id) on delete cascade,
  date date not null,
  day_price_ngn integer check (day_price_ngn is null or day_price_ngn > 0),
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  constraint date_price_overrides_unique_hotel_date unique (hotel_id, date)
);

create index if not exists idx_date_price_overrides_hotel_date
  on public.date_price_overrides (hotel_id, date);

alter table public.date_price_overrides enable row level security;

create policy "date_price_overrides_select_public"
  on public.date_price_overrides
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.hotels h
      where h.id = hotel_id and h.status = 'approved'
    )
    or private.owns_hotel(hotel_id)
    or private.is_super_admin()
  );

create policy "date_price_overrides_manage_owner"
  on public.date_price_overrides
  for all
  to authenticated
  using (private.owns_hotel(hotel_id) or private.is_super_admin())
  with check (private.owns_hotel(hotel_id) or private.is_super_admin());
