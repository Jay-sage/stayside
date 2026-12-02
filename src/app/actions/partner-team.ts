"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface PartnerMemberRow {
  id: string;
  hotel_id: string;
  full_name: string;
  email: string;
  title: string;
  presence_status: "online" | "away" | "offline";
  can_manage_bookings: boolean;
  can_chat: boolean;
  is_active: boolean;
  created_at: string;
}

export async function addPartnerMemberAction(input: {
  hotelId: string;
  fullName: string;
  email: string;
  title: string;
  canManageBookings?: boolean;
  canChat?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Not signed in." };

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const title = input.title.trim() || "Host Representative";

  if (!fullName || !email.includes("@")) {
    return {
      ok: false,
      error: "Please enter a valid representative name and email address.",
    };
  }

  const { data: hotel } = await supabase
    .from("hotels")
    .select("id, owner_id")
    .eq("id", input.hotelId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!hotel) {
    return { ok: false, error: "Property not found or access denied." };
  }

  // If SUPABASE_SERVICE_ROLE_KEY is configured, check if a StaySide user already exists with this email
  let linkedUserId: string | null = null;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient: createAdminClient } = await import("@supabase/supabase-js");
    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { data: listData } = await admin.auth.admin.listUsers();
    const matched = (listData?.users ?? []).find(
      (u) => u.email?.toLowerCase() === email
    );
    if (matched) linkedUserId = matched.id;
  }

  const { error } = await supabase.from("partner_members").insert({
    partner_owner_id: user.id,
    hotel_id: hotel.id,
    user_id: linkedUserId,
    full_name: fullName,
    email,
    title,
    can_manage_bookings: input.canManageBookings ?? true,
    can_chat: input.canChat ?? true,
    is_active: true,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        error: "This representative email is already added to this property.",
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/host");
  revalidatePath("/hotel");
  return { ok: true };
}

export async function togglePartnerMemberAction(
  memberId: string,
  nextActive: boolean
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("partner_members")
    .update({ is_active: nextActive })
    .eq("id", memberId)
    .eq("partner_owner_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/host");
  revalidatePath("/hotel");
  return { ok: true };
}

export async function removePartnerMemberAction(
  memberId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("partner_members")
    .delete()
    .eq("id", memberId)
    .eq("partner_owner_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/host");
  revalidatePath("/hotel");
  return { ok: true };
}
