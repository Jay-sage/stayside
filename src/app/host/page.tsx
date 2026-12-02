import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ShortletHostDashboardClient } from "@/components/host-studio/ShortletHostDashboardClient";
import type { HotelAdminBooking } from "@/components/hotel-admin/BookingsInboxTab";
import type { PartnerMemberRow } from "@/app/actions/partner-team";
import type {
  DatePriceOverride,
  Hotel,
  PresenceStatus,
  RoomType,
} from "@/types/database";

export default async function ShortletHostStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ unit?: string }>;
}) {
  const { unit } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login?next=/host");

  const [{ data: profile }, { data: presenceRow }] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .single(),
    supabase
      .from("host_presence")
      .select("avatar_url, status")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (profile?.role === "super_admin") redirect("/admin");
  if (profile?.role !== "hotel_admin") redirect("/account");

  const { data: ownedProperties } = await supabase
    .from("hotels")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true });

  const listings = (ownedProperties ?? []) as Hotel[];

  // If this partner only operates Hotels (no shortlets/apartments), send them to the Hotel Operations Portal
  const shortletListings = listings.filter(
    (h) => h.property_type === "shortlet" || h.property_type === "apartment"
  );
  if (listings.length > 0 && shortletListings.length === 0) {
    redirect("/hotel");
  }

  const activeListing =
    shortletListings.find((h) => h.id === unit) ??
    shortletListings[0] ??
    listings[0] ??
    null;

  if (!activeListing) {
    return (
      <div className="mx-auto max-w-lg px-5 py-16 text-center">
        <div className="dark-card-surface rounded-3xl bg-white p-8 shadow-sm">
          <span className="inline-flex rounded-full bg-day-bg px-3 py-1 text-[11px] font-bold text-day-text">
            Shortlet Host Studio
          </span>
          <h1 className="mt-3 font-jakarta text-xl font-bold text-brand-ink">
            No shortlet or apartment linked yet
          </h1>
          <p className="mt-2 text-xs text-brand-muted">
            Submit your shortlet or serviced apartment to activate your Host Studio.
          </p>
          <a
            href="/partner"
            className="mt-5 inline-flex rounded-full bg-[#FF7138] px-5 py-2.5 text-xs font-bold text-white"
          >
            List Your Shortlet →
          </a>
        </div>
      </div>
    );
  }

  const [
    { data: rooms },
    { data: rawBookings },
    { data: priceOverrides },
    { data: privateDetails },
    { data: teamMembers },
  ] = await Promise.all([
      supabase
        .from("room_types")
        .select("*")
        .eq("hotel_id", activeListing.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("bookings")
        .select(
          "id, guest_name, guest_phone, guest_email, booking_type, check_in_date, check_out_date, amount_ngn, status, notes, created_at, room_types(name), payments(status), escrow_ledger(escrow_status, deposit_status, caution_deposit_ngn)"
        )
        .eq("hotel_id", activeListing.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("date_price_overrides")
        .select("id, hotel_id, date, day_price_ngn, is_blocked")
        .eq("hotel_id", activeListing.id),
      supabase
        .from("hotel_private_details")
        .select("exact_address, gate_code")
        .eq("hotel_id", activeListing.id)
        .maybeSingle(),
      supabase
        .from("partner_members")
        .select("id, hotel_id, full_name, email, title, presence_status, can_manage_bookings, can_chat, is_active, created_at")
        .eq("hotel_id", activeListing.id)
        .order("created_at", { ascending: false }),
    ]);

  const bookings: HotelAdminBooking[] = (rawBookings ?? []).map((b) => {
    const room = Array.isArray(b.room_types) ? b.room_types[0] : b.room_types;
    const payment = Array.isArray(b.payments) ? b.payments[0] : b.payments;
    const escrow = Array.isArray(b.escrow_ledger)
      ? b.escrow_ledger[0]
      : b.escrow_ledger;
    return {
      id: b.id,
      guest_name: b.guest_name,
      guest_phone: b.guest_phone,
      guest_email: b.guest_email,
      booking_type: b.booking_type,
      check_in_date: b.check_in_date,
      check_out_date: b.check_out_date,
      amount_ngn: b.amount_ngn,
      status: b.status,
      notes: b.notes,
      created_at: b.created_at,
      room_name: room?.name ?? "Unit",
      payment_status: payment?.status ?? null,
      escrow_status: escrow?.escrow_status ?? null,
      deposit_status: escrow?.deposit_status ?? null,
      caution_deposit_ngn:
        escrow?.caution_deposit_ngn ?? Number(activeListing.caution_deposit_ngn ?? 0),
    };
  });

  const now = new Date();
  const lagos = new Date(now.getTime() + 60 * 60 * 1000);
  const todayIso = lagos.toISOString().slice(0, 10);

  return (
    <ShortletHostDashboardClient
      listing={activeListing}
      allListings={shortletListings.length > 0 ? shortletListings : listings}
      hasHotelListings={listings.some((h) => (h.property_type ?? "hotel") === "hotel")}
      ownerName={profile?.full_name || "Host"}
      ownerAvatarUrl={(presenceRow?.avatar_url as string | null) ?? null}
      ownerPresence={
        ((presenceRow?.status as PresenceStatus) || "online") as PresenceStatus
      }
      rooms={(rooms ?? []) as RoomType[]}
      bookings={bookings}
      priceOverrides={(priceOverrides ?? []) as DatePriceOverride[]}
      teamMembers={(teamMembers ?? []) as PartnerMemberRow[]}
      privateGateCode={privateDetails?.gate_code ?? null}
      todayIso={todayIso}
    />
  );
}
