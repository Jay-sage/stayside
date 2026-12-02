"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { PresenceStatus } from "@/types/database";

export async function updateHostPresenceAction(
  status: PresenceStatus
): Promise<{ ok: boolean; error?: string }> {
  if (!["online", "away", "offline"].includes(status)) {
    return { ok: false, error: "Invalid presence status." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Not signed in." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  const nowIso = new Date().toISOString();

  const [profileRes, presenceRes] = await Promise.all([
    supabase
      .from("profiles")
      .update({ presence_status: status, last_seen_at: nowIso })
      .eq("id", user.id),
    supabase.from("host_presence").upsert(
      {
        user_id: user.id,
        display_name: profile?.full_name || "Host",
        avatar_url: profile?.avatar_url ?? null,
        status,
        updated_at: nowIso,
      },
      { onConflict: "user_id" }
    ),
  ]);

  if (profileRes.error) {
    return { ok: false, error: profileRes.error.message };
  }
  if (presenceRes.error) {
    return { ok: false, error: presenceRes.error.message };
  }

  revalidatePath("/hotel");
  return { ok: true };
}
