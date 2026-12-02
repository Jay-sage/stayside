import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { inspectMessageForCircumvention } from "@/lib/antiCircumvention";

async function hasConfirmedBooking(
  supabase: Awaited<ReturnType<typeof createClient>>,
  hotelId: string,
  guestUserId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("bookings")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("guest_user_id", guestUserId)
    .in("status", ["confirmed", "completed"])
    .limit(1);

  return Boolean(data && data.length > 0);
}

/**
 * GET /api/messages?hotelId=<uuid>
 * Returns (or creates) the inquiry/booking conversation, its messages,
 * strike/mute status, and unlocks exact address/gate code if confirmed.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in to chat." }, { status: 401 });
  }

  const hotelId = request.nextUrl.searchParams.get("hotelId");
  const conversationIdParam = request.nextUrl.searchParams.get("conversationId");

  if (!hotelId && !conversationIdParam) {
    return NextResponse.json(
      { error: "hotelId or conversationId is required." },
      { status: 400 }
    );
  }

  let conversation: {
    id: string;
    hotel_id: string;
    booking_id: string | null;
    guest_user_id: string;
    host_user_id: string;
  } | null = null;

  if (conversationIdParam) {
    const { data } = await supabase
      .from("conversations")
      .select("id, hotel_id, booking_id, guest_user_id, host_user_id")
      .eq("id", conversationIdParam)
      .single();
    conversation = data;
  } else if (hotelId) {
    // Check existing conversation for this guest + hotel
    const { data: existing } = await supabase
      .from("conversations")
      .select("id, hotel_id, booking_id, guest_user_id, host_user_id")
      .eq("hotel_id", hotelId)
      .eq("guest_user_id", user.id)
      .maybeSingle();

    if (existing) {
      conversation = existing;
    } else {
      // Create new inquiry conversation with hotel owner
      const { data: hotel } = await supabase
        .from("hotels")
        .select("id, owner_id")
        .eq("id", hotelId)
        .single();

      if (!hotel) {
        return NextResponse.json({ error: "Property not found." }, { status: 404 });
      }

      const { data: created, error: createErr } = await supabase
        .from("conversations")
        .insert({
          hotel_id: hotel.id,
          guest_user_id: user.id,
          host_user_id: hotel.owner_id,
        })
        .select("id, hotel_id, booking_id, guest_user_id, host_user_id")
        .single();

      if (createErr || !created) {
        return NextResponse.json(
          { error: createErr?.message ?? "Could not start conversation." },
          { status: 500 }
        );
      }
      conversation = created;
    }
  }

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const [{ data: messages }, { data: profile }, isConfirmed, { data: hostPresenceRow }] =
    await Promise.all([
      supabase
        .from("messages")
        .select("id, conversation_id, sender_id, body, media_url, was_redacted, created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("profiles")
        .select("circumvention_strikes, chat_muted")
        .eq("id", user.id)
        .single(),
      hasConfirmedBooking(supabase, conversation.hotel_id, conversation.guest_user_id),
      supabase
        .from("host_presence")
        .select("user_id, display_name, avatar_url, status")
        .eq("user_id", conversation.host_user_id)
        .maybeSingle(),
    ]);

  let privateDetails: {
    exact_address: string;
    gate_code: string | null;
    host_direct_phone: string | null;
  } | null = null;

  if (isConfirmed) {
    const { data: priv } = await supabase
      .from("hotel_private_details")
      .select("exact_address, gate_code, host_direct_phone")
      .eq("hotel_id", conversation.hotel_id)
      .maybeSingle();
    privateDetails = priv ?? null;
  }

  return NextResponse.json({
    conversation,
    messages: messages ?? [],
    isConfirmed,
    strikes: profile?.circumvention_strikes ?? 0,
    chatMuted: Boolean(profile?.chat_muted),
    privateDetails,
    currentUserId: user.id,
    hostPresence: hostPresenceRow
      ? {
          userId: hostPresenceRow.user_id,
          displayName: hostPresenceRow.display_name,
          avatarUrl: hostPresenceRow.avatar_url,
          status: hostPresenceRow.status,
        }
      : {
          userId: conversation.host_user_id,
          displayName: "Host",
          avatarUrl: null,
          status: "online",
        },
  });
}

/**
 * POST /api/messages
 * Enforces Nigerian anti-circumvention regex & 3-strike auto-mute pre-booking.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in to send messages." }, { status: 401 });
  }

  const payload = (await request.json()) as {
    conversationId?: string;
    body?: string;
    mediaUrl?: string | null;
  };

  const conversationId = payload.conversationId;
  const body = (payload.body ?? "").trim();
  const mediaUrl = payload.mediaUrl?.trim() || null;

  if (!conversationId || (!body && !mediaUrl)) {
    return NextResponse.json(
      { error: "Message text is required." },
      { status: 400 }
    );
  }

  const [{ data: conversation }, { data: profile }] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, hotel_id, guest_user_id, host_user_id")
      .eq("id", conversationId)
      .single(),
    supabase
      .from("profiles")
      .select("circumvention_strikes, chat_muted")
      .eq("id", user.id)
      .single(),
  ]);

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  if (
    conversation.guest_user_id !== user.id &&
    conversation.host_user_id !== user.id
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (profile?.chat_muted) {
    return NextResponse.json(
      {
        error:
          "Your chat privileges have been muted after 3 off-platform contact attempts. Please contact StaySide Support.",
        muted: true,
        strikes: profile.circumvention_strikes ?? 3,
      },
      { status: 403 }
    );
  }

  const isConfirmed = await hasConfirmedBooking(
    supabase,
    conversation.hotel_id,
    conversation.guest_user_id
  );

  // Pre-booking guardrails: no media sharing + strict Nigerian anti-circumvention scan
  if (!isConfirmed) {
    if (mediaUrl) {
      return NextResponse.json(
        {
          error:
            "Photo & media sharing unlocks automatically once your booking is confirmed.",
        },
        { status: 403 }
      );
    }

    const check = inspectMessageForCircumvention(body);
    if (check.blocked) {
      const nextStrikes = (profile?.circumvention_strikes ?? 0) + 1;
      const shouldMute = nextStrikes >= 3;

      await supabase.from("circumvention_flags").insert({
        conversation_id: conversation.id,
        user_id: user.id,
        hotel_id: conversation.hotel_id,
        original_message: body,
        matched_rules: check.matchedRules,
        strike_number: nextStrikes,
      });

      await supabase
        .from("profiles")
        .update({
          circumvention_strikes: nextStrikes,
          chat_muted: shouldMute,
        })
        .eq("id", user.id);

      return NextResponse.json(
        {
          blocked: true,
          strikes: nextStrikes,
          muted: shouldMute,
          matchedRules: check.matchedRules,
          error: shouldMute
            ? "Message blocked (Strike 3/3). Chat has been muted and flagged for StaySide admin review. Off-app payments void escrow & caution deposit protection."
            : `Message blocked (Strike ${nextStrikes}/3): Sharing phone numbers, bank accounts, or social handles is disabled before booking confirmation to protect your escrow guarantee.`,
        },
        { status: 422 }
      );
    }
  }

  const { data: saved, error: insertErr } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversation.id,
      sender_id: user.id,
      body: body || "Shared an attachment",
      media_url: isConfirmed ? mediaUrl : null,
      was_redacted: false,
    })
    .select("id, conversation_id, sender_id, body, media_url, was_redacted, created_at")
    .single();

  if (insertErr || !saved) {
    return NextResponse.json(
      { error: insertErr?.message ?? "Could not send message." },
      { status: 500 }
    );
  }

  await supabase
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversation.id);

  return NextResponse.json({ ok: true, message: saved }, { status: 201 });
}
