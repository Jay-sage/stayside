import { redirect } from "next/navigation";
import { createClient as createAdminClient } from "@supabase/supabase-js";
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

  const [{ data: myProfile }, { data: rawConvs }] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, role")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("conversations")
      .select(
        "id, hotel_id, booking_id, guest_user_id, host_user_id, created_at, updated_at, hotels(name, slug, area, photos)"
      )
      .or(`guest_user_id.eq.${user.id},host_user_id.eq.${user.id}`)
      .order("updated_at", { ascending: false }),
  ]);

  const hostIds = Array.from(
    new Set((rawConvs ?? []).map((c) => c.host_user_id).filter(Boolean))
  );
  const participantIds = Array.from(
    new Set(
      (rawConvs ?? [])
        .flatMap((c) => [c.guest_user_id, c.host_user_id])
        .filter(Boolean)
    )
  );

  // Use service role (server-side only) to safely resolve participant display names (never phone/email)
  const nameClient =
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { autoRefreshToken: false, persistSession: false } }
        )
      : supabase;

  const [{ data: presences }, { data: participantProfiles }] = await Promise.all([
    hostIds.length > 0
      ? supabase
          .from("host_presence")
          .select("user_id, display_name, avatar_url, status")
          .in("user_id", hostIds)
      : Promise.resolve({ data: [] }),
    participantIds.length > 0
      ? nameClient
          .from("profiles")
          .select("id, full_name")
          .in("id", participantIds)
      : Promise.resolve({ data: [] }),
  ]);

  const nameByUserId = new Map(
    (participantProfiles ?? []).map((p) => [
      p.id as string,
      (p.full_name as string) || "",
    ])
  );

  const presenceByHost = new Map(
    (presences ?? []).map((p) => [
      p.user_id as string,
      {
        displayName: (p.display_name as string) || "",
        avatarUrl: (p.avatar_url as string | null) ?? null,
        status: ((p.status as PresenceStatus) || "online") as PresenceStatus,
      },
    ])
  );

  const conversations: InboxConversationSummary[] = (rawConvs ?? []).map((c) => {
    const hotel = Array.isArray(c.hotels) ? c.hotels[0] : c.hotels;
    const isHost = c.host_user_id === user.id;
    const hostInfo = presenceByHost.get(c.host_user_id);
    const guestDisplayName = nameByUserId.get(c.guest_user_id) || "Guest";
    const hostDisplayName =
      hostInfo?.displayName ||
      nameByUserId.get(c.host_user_id) ||
      "Host Representative";
    return {
      id: c.id,
      hotelId: c.hotel_id,
      hotelName: hotel?.name ?? "Property",
      hotelSlug: hotel?.slug ?? "",
      hotelArea: hotel?.area ?? "Lagos",
      hotelPhoto: hotel?.photos?.[0] ?? "",
      peerUserId: isHost ? c.guest_user_id : c.host_user_id,
      peerName: isHost ? guestDisplayName : hostDisplayName,
      peerAvatarUrl: isHost ? null : hostInfo?.avatarUrl ?? null,
      peerStatus: isHost ? "online" : hostInfo?.status ?? "online",
      hostUserId: c.host_user_id,
      updatedAt: c.updated_at ?? c.created_at,
      isHost,
    };
  });

  return (
    <MessagesInboxClient
      currentUserId={user.id}
      currentUserName={myProfile?.full_name || user.email?.split("@")[0] || "User"}
      initialConversations={conversations}
      initialHotelId={hotelId ?? null}
      initialConversationId={conversationId ?? null}
      autoStartCall={call === "1"}
    />
  );
}
