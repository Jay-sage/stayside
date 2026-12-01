-- 0014_property_types_and_partner_signup.sql
-- Expand Stayside to Hotels, Shortlets & Serviced Apartments + self-serve Partner Sign-Up

alter table public.hotels
  add column if not exists property_type text not null default 'hotel'
    check (property_type in ('hotel', 'shortlet', 'apartment'));

create index if not exists idx_hotels_property_type
  on public.hotels (property_type);

-- Allow self-serve partner signups to receive 'hotel_admin' role safely
-- (super_admin can NEVER be self-assigned via signup metadata)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (
    new.id,
    case
      when new.raw_user_meta_data ->> 'role' = 'hotel_admin' then 'hotel_admin'
      else 'guest'
    end,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
