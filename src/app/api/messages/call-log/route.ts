import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/messages/call-log
 * Inserts a verified system call event into the conversation timeline:
 * - answered / completed (with duration)
 * - declined
 * - missed (no answer)
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const body = (await request.json()) as {
    conversationId?: string;
    eventType?: "answered" | "ended" | "declined" | "missed";
    durationSeconds?: number;
  };

  const { conversationId, eventType, durationSeconds = 0 } = body;
  if (!conversationId || !eventType) {
    return NextResponse.json(
      { error: "conversationId and eventType are required." },
      { status: 400 }
    );
  }

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, guest_user_id, host_user_id")
    .eq("id", conversationId)
    .maybeSingle();

  if (
    !conv ||
    (conv.guest_user_id !== user.id && conv.host_user_id !== user.id)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const mins = Math.floor(Math.max(0, durationSeconds) / 60);
  const secs = Math.max(0, durationSeconds) % 60;
  const durLabel = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  let text = "[CALL_EVENT:ENDED] Audio call ended";
  if (eventType === "answered") {
    text = "[CALL_EVENT:ANSWERED] Audio call connected";
  } else if (eventType === "ended") {
    text = `[CALL_EVENT:ENDED] Audio call ended · Duration ${durLabel}`;
  } else if (eventType === "declined") {
    text = "[CALL_EVENT:DECLINED] Audio call declined";
  } else if (eventType === "missed") {
    text = "[CALL_EVENT:MISSED] Missed audio call (No answer)";
  }

  const { data: saved, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conv.id,
      sender_id: user.id,
      body: text,
      was_redacted: false,
    })
    .select("id, conversation_id, sender_id, body, media_url, was_redacted, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conv.id);

  return NextResponse.json({ message: saved });
}
