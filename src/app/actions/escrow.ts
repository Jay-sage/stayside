"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isPaystackConfigured, refundPaystackTransaction } from "@/lib/paystack";

/**
 * Guest confirms check-in -> starts the 24-hour escrow release window for host payout.
 */
export async function confirmGuestCheckinAction(
  bookingId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, hotel_id, guest_user_id, amount_ngn, status, hotels(caution_deposit_ngn)")
    .eq("id", bookingId)
    .eq("guest_user_id", user.id)
    .maybeSingle();

  if (!booking) {
    return { ok: false, error: "Booking not found." };
  }

  if (booking.status !== "confirmed") {
    return { ok: false, error: "Only confirmed bookings can confirm check-in." };
  }

  const now = new Date();
  const autoReleaseAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const hotel = Array.isArray(booking.hotels) ? booking.hotels[0] : booking.hotels;
  const depositNgn = Number(hotel?.caution_deposit_ngn ?? 0);

  const { error } = await supabase.from("escrow_ledger").upsert(
    {
      booking_id: booking.id,
      hotel_id: booking.hotel_id,
      guest_user_id: user.id,
      booking_amount_ngn: booking.amount_ngn,
      caution_deposit_ngn: depositNgn,
      escrow_status: "HELD",
      deposit_status: depositNgn > 0 ? "HELD" : "NONE",
      checkin_confirmed_at: now.toISOString(),
      auto_release_at: autoReleaseAt,
      updated_at: now.toISOString(),
    },
    { onConflict: "booking_id" }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/account/bookings");
  revalidatePath("/hotel");
  return { ok: true };
}

/**
 * Host confirms "No Damage" post-checkout -> releases refundable caution deposit
 * immediately (triggering Paystack refund when configured).
 */
export async function confirmNoDamageAction(
  bookingId: string
): Promise<{ ok: boolean; error?: string; refunded?: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "id, hotel_id, hotels!inner(owner_id, caution_deposit_ngn), payments(status, reference, paystack_transaction_id)"
    )
    .eq("id", bookingId)
    .maybeSingle();

  const hotel = Array.isArray(booking?.hotels)
    ? booking?.hotels[0]
    : booking?.hotels;

  if (!booking || hotel?.owner_id !== user.id) {
    return { ok: false, error: "Booking not found or access denied." };
  }

  const { data: ledger } = await supabase
    .from("escrow_ledger")
    .select("id, caution_deposit_ngn, deposit_status")
    .eq("booking_id", bookingId)
    .maybeSingle();

  const depositNgn = ledger?.caution_deposit_ngn ?? Number(hotel?.caution_deposit_ngn ?? 0);
  let refunded = false;

  if (depositNgn > 0 && isPaystackConfigured()) {
    const payments = Array.isArray(booking.payments)
      ? booking.payments
      : booking.payments
      ? [booking.payments]
      : [];
    const paid = payments.find((p) => p.status === "success");
    if (paid) {
      const txId = paid.paystack_transaction_id || paid.reference;
      const refundRes = await refundPaystackTransaction({
        transaction: txId,
        amountKobo: depositNgn * 100,
        merchantNote: "StaySide automated caution deposit refund (No Damage confirmed)",
      });
      if (refundRes.ok) refunded = true;
    }
  }

  const nowIso = new Date().toISOString();
  if (ledger) {
    await supabase
      .from("escrow_ledger")
      .update({
        deposit_status: "RELEASED",
        updated_at: nowIso,
      })
      .eq("id", ledger.id);
  } else {
    await supabase.from("escrow_ledger").insert({
      booking_id: booking.id,
      hotel_id: booking.hotel_id,
      booking_amount_ngn: 0,
      caution_deposit_ngn: depositNgn,
      escrow_status: "RELEASED",
      deposit_status: "RELEASED",
      payout_released_at: nowIso,
      updated_at: nowIso,
    });
  }

  revalidatePath("/hotel");
  revalidatePath("/account/bookings");
  return { ok: true, refunded };
}

/**
 * Host opens a caution deposit damage dispute within the 24–48h post-checkout window.
 */
export async function openDamageDisputeAction(input: {
  bookingId: string;
  notes: string;
  evidenceUrls?: string[];
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const notes = input.notes.trim();
  if (notes.length < 10) {
    return {
      ok: false,
      error: "Please describe the damage clearly (at least 10 characters).",
    };
  }

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, hotel_id, amount_ngn, hotels!inner(owner_id, caution_deposit_ngn)")
    .eq("id", input.bookingId)
    .maybeSingle();

  const hotel = Array.isArray(booking?.hotels)
    ? booking?.hotels[0]
    : booking?.hotels;

  if (!booking || hotel?.owner_id !== user.id) {
    return { ok: false, error: "Booking not found or access denied." };
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase.from("escrow_ledger").upsert(
    {
      booking_id: booking.id,
      hotel_id: booking.hotel_id,
      booking_amount_ngn: booking.amount_ngn,
      caution_deposit_ngn: Number(hotel?.caution_deposit_ngn ?? 0),
      escrow_status: "DISPUTED",
      deposit_status: "DISPUTED",
      dispute_notes: notes,
      damage_evidence_urls: (input.evidenceUrls ?? []).filter(Boolean),
      updated_at: nowIso,
    },
    { onConflict: "booking_id" }
  );

  if (error) return { ok: false, error: error.message };

  revalidatePath("/hotel");
  revalidatePath("/account/bookings");
  return { ok: true };
}
