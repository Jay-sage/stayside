import { NextResponse, type NextRequest } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/livekit/token
 * Verifies the caller belongs to an active inquiry conversation or confirmed booking
 * in Supabase before issuing a short-lived LiveKit audio room token.
 */
export async function POST(request: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL?.trim();

  if (!apiKey || !apiSecret || !wsUrl) {
    return NextResponse.json(
      {
        error:
          "In-app VoIP calling requires LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and NEXT_PUBLIC_LIVEKIT_URL in environment variables.",
      },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to place a secure StaySide call." },
      { status: 401 }
    );
  }

  const body = (await request.json()) as {
    conversationId?: string;
    bookingId?: string;
  };

  let roomName: string | null = null;

  if (body.conversationId) {
    const { data: conv } = await supabase
      .from("conversations")
      .select("id, guest_user_id, host_user_id")
      .eq("id", body.conversationId)
      .single();

    if (
      !conv ||
      (conv.guest_user_id !== user.id && conv.host_user_id !== user.id)
    ) {
      return NextResponse.json(
        { error: "You are not a participant in this conversation." },
        { status: 403 }
      );
    }
    roomName = `stayside-conv-${conv.id}`;
  } else if (body.bookingId) {
    const { data: booking } = await supabase
      .from("bookings")
      .select("id, guest_user_id, hotel_id, hotels(owner_id)")
      .eq("id", body.bookingId)
      .single();

    const hotel = booking?.hotels
      ? Array.isArray(booking.hotels)
        ? booking.hotels[0]
        : booking.hotels
      : null;

    if (
      !booking ||
      (booking.guest_user_id !== user.id && hotel?.owner_id !== user.id)
    ) {
      return NextResponse.json(
        { error: "You are not authorized to call for this booking." },
        { status: 403 }
      );
    }
    roomName = `stayside-booking-${booking.id}`;
  } else {
    return NextResponse.json(
      { error: "conversationId or bookingId is required." },
      { status: 400 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  const at = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: profile?.full_name || "StaySide User",
    ttl: "15m",
  });

  at.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });

  const token = await at.toJwt();

  return NextResponse.json({
    token,
    wsUrl,
    roomName,
  });
}
