"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizeNigerianPhone } from "@/lib/phone";
import type { PropertyType } from "@/types/database";

function slugifyProperty(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export interface PartnerSignupInput {
  fullName: string;
  email: string;
  password: string;
  propertyType: PropertyType;
  propertyName: string;
  area: string;
  address: string;
  whatsapp: string;
  description: string;
  firstUnitName: string;
  dayPriceNgn: number;
  nightPriceNgn: number;
  amenities: string[];
}

export async function partnerSignupAction(
  input: PartnerSignupInput
): Promise<
  | { ok: true; needsEmailConfirm: boolean }
  | { ok: false; error: string }
> {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const propertyName = input.propertyName.trim();
  const area = input.area.trim();
  const address = input.address.trim();

  if (fullName.length < 2) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }
  if (propertyName.length < 2) {
    return { ok: false, error: "Please enter your property name." };
  }
  if (!area || !address) {
    return { ok: false, error: "Please provide the Lagos area and street address." };
  }

  const normalizedWa = normalizeNigerianPhone(input.whatsapp);
  if (!normalizedWa) {
    return {
      ok: false,
      error: "Please enter a valid Nigerian WhatsApp number (e.g. 0803 123 4567).",
    };
  }

  const dayPrice = Math.round(Number(input.dayPriceNgn));
  const nightPrice = Math.round(Number(input.nightPriceNgn));
  if (!Number.isFinite(dayPrice) || dayPrice < 1000) {
    return { ok: false, error: "Day-stay rate must be at least ₦1,000." };
  }
  if (!Number.isFinite(nightPrice) || nightPrice < 1000) {
    return { ok: false, error: "Full-night rate must be at least ₦1,000." };
  }

  const validType: PropertyType =
    input.propertyType === "shortlet" || input.propertyType === "apartment"
      ? input.propertyType
      : "hotel";

  const supabase = await createClient();

  // 1. Create the partner auth user (handle_new_user trigger assigns role = 'hotel_admin')
  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        full_name: fullName,
        phone: normalizedWa,
        role: "hotel_admin",
      },
    },
  });

  if (signUpError || !authData.user) {
    return {
      ok: false,
      error: signUpError?.message ?? "Could not create partner account.",
    };
  }

  const ownerId = authData.user.id;
  const baseSlug = slugifyProperty(propertyName) || "stayside-partner";
  const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

  // Use service role if email confirmation is required so the pending property is still created immediately
  let dbClient = supabase;
  const needsEmailConfirm = !authData.session;

  if (needsEmailConfirm && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient: createAdminClient } = await import("@supabase/supabase-js");
    dbClient = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) as unknown as typeof supabase;
  }

  // 2. Insert the property strictly as 'pending' (In Review until Super Admin approves)
  const { data: createdHotel, error: hotelError } = await dbClient
    .from("hotels")
    .insert({
      owner_id: ownerId,
      property_type: validType,
      branch_label: area,
      name: propertyName,
      slug: uniqueSlug,
      area,
      address,
      description:
        input.description.trim() ||
        `Verified Lagos ${validType} in ${area} offering 10am–4pm day stays and full-night bookings.`,
      phone: normalizedWa,
      whatsapp: normalizedWa,
      photos: [],
      amenities:
        input.amenities.length > 0
          ? input.amenities
          : ["Free Wi-Fi", "24/7 Power", "Air Conditioning"],
      day_start: "10:00:00",
      day_end: "16:00:00",
      check_in_time: "14:00:00",
      check_out_time: "12:00:00",
      status: "pending",
    })
    .select("id")
    .single();

  if (hotelError || !createdHotel) {
    return {
      ok: false,
      error:
        hotelError?.message ??
        "Account created, but we could not register your property. Please sign in to finish setup.",
    };
  }

  // 3. Create their starter room/unit so their Partner Portal is immediately populated
  const unitName =
    input.firstUnitName.trim() ||
    (validType === "shortlet"
      ? "Standard Studio Shortlet"
      : validType === "apartment"
      ? "1-Bedroom Serviced Apartment"
      : "Standard Day-Stay Room");

  await dbClient.from("room_types").insert({
    hotel_id: createdHotel.id,
    name: unitName,
    description: `Private ${unitName.toLowerCase()} available for 10am–4pm day stays and overnight bookings.`,
    day_price_ngn: dayPrice,
    night_price_ngn: nightPrice,
    capacity: 2,
    total_rooms: 3,
    day_rooms_per_day: 2,
    photos: [],
    amenities: input.amenities.slice(0, 4),
  });

  revalidatePath("/admin");
  revalidatePath("/hotel");

  return { ok: true, needsEmailConfirm };
}
