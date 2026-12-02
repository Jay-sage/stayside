import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

/**
 * Auto-releases HELD escrow payouts 24 hours after check-in if no dispute was raised.
 * Intended to be called by Vercel Cron (or an authorized admin job) with Bearer CRON_SECRET.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Missing Supabase service role credentials." },
      { status: 500 }
    );
  }

  const admin = createAdminClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: dueRows, error } = await admin
    .from("escrow_ledger")
    .select("id, booking_id")
    .eq("escrow_status", "HELD")
    .lte("auto_release_at", nowIso);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const ids = (dueRows ?? []).map((r) => r.id);
  if (ids.length > 0) {
    await admin
      .from("escrow_ledger")
      .update({
        escrow_status: "RELEASED",
        payout_released_at: nowIso,
        updated_at: nowIso,
      })
      .in("id", ids);
  }

  return NextResponse.json({
    ok: true,
    releasedCount: ids.length,
    checkedAt: nowIso,
  });
}
