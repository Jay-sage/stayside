import { NextResponse, type NextRequest } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

/**
 * POST /api/webhooks/chatwoot
 * Mirrors incoming Chatwoot Web, WhatsApp, and Email support conversations
 * into public.support_tickets so Super Admin sees everything inside admin-stayside.vercel.app.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CHATWOOT_WEBHOOK_SECRET?.trim();
  if (secret) {
    const provided =
      request.nextUrl.searchParams.get("secret") ||
      request.headers.get("x-chatwoot-secret");
    if (provided !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase service credentials missing." },
      { status: 500 }
    );
  }

  const payload = (await request.json()) as {
    event?: string;
    id?: number | string;
    content?: string;
    status?: string;
    channel?: string;
    account?: { id?: number };
    conversation?: {
      id?: number;
      status?: string;
      channel?: string;
      meta?: {
        sender?: {
          name?: string;
          email?: string;
          phone_number?: string;
        };
      };
    };
    meta?: {
      sender?: {
        name?: string;
        email?: string;
        phone_number?: string;
      };
    };
  };

  const conv = payload.conversation ?? payload;
  const convId = conv?.id;
  if (!convId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const rawChannel = String(conv.channel ?? payload.channel ?? "").toLowerCase();
  const channel: "whatsapp" | "email" | "web" = rawChannel.includes("whatsapp")
    ? "whatsapp"
    : rawChannel.includes("email")
    ? "email"
    : "web";

  const sender = conv.meta?.sender ?? payload.meta?.sender;
  const rawStatus = String(conv.status ?? payload.status ?? "open").toLowerCase();
  const status: "open" | "pending" | "resolved" =
    rawStatus === "resolved"
      ? "resolved"
      : rawStatus === "pending"
      ? "pending"
      : "open";

  const baseUrl = (process.env.NEXT_PUBLIC_CHATWOOT_BASE_URL || "").replace(
    /\/$/,
    ""
  );
  const accountId = payload.account?.id ?? 1;
  const chatwootUrl = baseUrl
    ? `${baseUrl}/app/accounts/${accountId}/conversations/${convId}`
    : null;

  const admin = createAdminClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error } = await admin.from("support_tickets").upsert(
    {
      external_id: `chatwoot-${convId}`,
      channel,
      requester_name: sender?.name || "Stayside User",
      requester_email: sender?.email || null,
      requester_phone: sender?.phone_number || null,
      subject:
        channel === "whatsapp"
          ? `WhatsApp Support #${convId}`
          : `Live Support #${convId}`,
      last_message: payload.content?.slice(0, 500) || null,
      status,
      chatwoot_url: chatwootUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "external_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, synced: `chatwoot-${convId}` });
}
