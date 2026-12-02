"use server";

import { revalidatePath } from "next/cache";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { normalizeNigerianPhone } from "@/lib/phone";

export async function updateGuestProfileAction(input: {
  fullName: string;
  phone: string;
  avatarId: string;
}): Promise<{ ok: boolean; error?: string; normalizedPhone?: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Not signed in." };
  }

  const normalized = input.phone.trim()
    ? normalizeNigerianPhone(input.phone)
    : null;
  if (input.phone.trim() && !normalized) {
    return {
      ok: false,
      error: "Please enter a valid Nigerian WhatsApp number.",
    };
  }

  // Use service role on the server to bypass the recursive RLS policy on profiles.update
  // while strictly updating ONLY full_name, phone, and avatar_id for the authenticated user.
  const writer =
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { autoRefreshToken: false, persistSession: false } }
        )
      : supabase;

  const { error } = await writer
    .from("profiles")
    .update({
      full_name: input.fullName.trim(),
      phone: normalized,
      avatar_id: input.avatarId,
    })
    .eq("id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/account");
  return { ok: true, normalizedPhone: normalized };
}
