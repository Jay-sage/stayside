import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  BookingsHistoryClient,
  type BookingOrderItem,
} from "@/components/BookingsHistoryClient";

export default async function AccountBookingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/account/bookings");
  }

  const { data: rawOrders } = await supabase
    .from("bookings")
    .select(
      "id, booking_type, check_in_date, check_out_date, amount_ngn, status, created_at, notes, hotels(name, slug, area, address, lat, lng, photos, whatsapp, day_start, day_end, checkin_instructions, caution_deposit_ngn), room_types(name), payments(status, reference), escrow_ledger(escrow_status, deposit_status, caution_deposit_ngn, checkin_confirmed_at, auto_release_at)"
    )
    .eq("guest_user_id", user.id)
    .order("created_at", { ascending: false });

  const orders: BookingOrderItem[] = (rawOrders ?? []).map((b) => {
    const hotel = Array.isArray(b.hotels) ? b.hotels[0] : b.hotels;
    const room = Array.isArray(b.room_types) ? b.room_types[0] : b.room_types;
    const payment = Array.isArray(b.payments) ? b.payments[0] : b.payments;
    const escrow = Array.isArray(b.escrow_ledger)
      ? b.escrow_ledger[0]
      : b.escrow_ledger;
    return {
      id: b.id,
      booking_type: b.booking_type,
      check_in_date: b.check_in_date,
      check_out_date: b.check_out_date,
      amount_ngn: b.amount_ngn,
      status: b.status,
      created_at: b.created_at,
      notes: b.notes,
      hotel_name: hotel?.name ?? "Hotel",
      hotel_slug: hotel?.slug ?? "",
      hotel_area: hotel?.area ?? "Lagos",
      hotel_address: hotel?.address ?? "",
      hotel_lat: hotel?.lat ?? null,
      hotel_lng: hotel?.lng ?? null,
      hotel_photo: hotel?.photos?.[0] ?? "",
      hotel_whatsapp: hotel?.whatsapp ?? "",
      checkin_instructions: hotel?.checkin_instructions ?? null,
      day_start: hotel?.day_start ?? "10:00",
      day_end: hotel?.day_end ?? "16:00",
      room_name: room?.name ?? "Room",
      payment_status: payment?.status ?? null,
      payment_reference: payment?.reference ?? null,
      escrow_status: escrow?.escrow_status ?? null,
      deposit_status: escrow?.deposit_status ?? null,
      caution_deposit_ngn:
        escrow?.caution_deposit_ngn ?? Number(hotel?.caution_deposit_ngn ?? 0),
      checkin_confirmed_at: escrow?.checkin_confirmed_at ?? null,
    };
  });

  return <BookingsHistoryClient orders={orders} />;
}
