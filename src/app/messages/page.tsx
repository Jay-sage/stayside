import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  MessagesInboxClient,
  type InboxConversationSummary,
} from "@/components/MessagesInboxClient";
import type { PresenceStatus } from "@/types/database";

export const metadata = {
  title: "Messages & Calls | Stayside",
};

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{
    hotelId?: string;
    conversationId?: string;
    call?: string;
  }>;
}) {
  const { hotelId, conversationId, call } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const query = new URLSearchParams();
    if (hotelId) query.set("hotelId", hotelId);
    if (conversationId) query.set("conversationId", conversationId);
    if (call) query.set("call", call);
    const nextUrl = `/messages${query.toString() ? `?${query.toString()}` : ""}`;
    redirect(`/login?next=${encodeURIComponent(nextUrl)}`);
  }

  const { data: rawConvs } = await supabase
    .from("conversations")
    .select(
      "id, hotel_id, booking_id, guest_user_id, host_user_id, last_message_at, hotels(name, slug, area, photos)"
    )
    .or(`guest_user_id.eq.${user.id},host_user_id.eq.${user.id}`)
    .order("last_message_at", { ascending: false });

  const hostIds = Array.from(
    new Set((rawConvs ?? []).map((c) => c.host_user_id).filter(Boolean))
  );

  const { data: presences } =
    hostIds.length > 0
      ? await supabase
          .from("host_presence")
          .select("user_id, display_name, avatar_url, status")
          .in("user_id", hostIds)
      : { data: [] };

  const presenceByHost = new Map(
    (presences ?? []).map((p) => [
      p.user_id as string,
      {
        displayName: (p.display_name as string) || "Host",
        avatarUrl: (p.avatar_url as string | null) ?? null,
        status: ((p.status as PresenceStatus) || "online") as PresenceStatus,
      },
    ])
  );

  const conversations: InboxConversationSummary[] = (rawConvs ?? []).map((c) => {
    const hotel = Array.isArray(c.hotels) ? c.hotels[0] : c.hotels;
    const isHost = c.host_user_id === user.id;
    const hostInfo = presenceByHost.get(c.host_user_id);
    return {
      id: c.id,
      hotelId: c.hotel_id,
      hotelName: hotel?.name ?? "Property",
      hotelSlug: hotel?.slug ?? "",
      hotelArea: hotel?.area ?? "Lagos",
      hotelPhoto: hotel?.photos?.[0] ?? "",
      peerName: isHost ? "Guest Inquiry" : hostInfo?.displayName || hotel?.name || "Host",
      peerAvatarUrl: isHost ? null : hostInfo?.avatarUrl ?? null,
      peerStatus: isHost ? "online" : hostInfo?.status ?? "online",
      hostUserId: c.host_user_id,
      lastMessageAt: c.last_message_at,
      isHost,
    };
  });

  return (
    <MessagesInboxClient
      currentUserId={user.id}
      initialConversations={conversations}
      initialHotelId={hotelId ?? null}
      initialConversationId={conversationId ?? null}
      autoStartCall={call === "1"}
    />
  );
}
