import { NextResponse } from "next/server";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Avatar image file is required." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds 5 MB limit." },
        { status: 400 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());

    // Square-crop and compress to crisp 256x256 WebP
    const avatarBuffer = await sharp(rawBuffer)
      .rotate()
      .resize(256, 256, { fit: "cover", position: "centre" })
      .webp({ quality: 86 })
      .toBuffer();

    const storagePath = `avatars/${user.id}-${Date.now()}.webp`;

    const { error: uploadError } = await supabase.storage
      .from("hotel-photos")
      .upload(storagePath, avatarBuffer, {
        contentType: "image/webp",
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: uploadError.message },
        { status: 500 }
      );
    }

    const { data: urlData } = supabase.storage
      .from("hotel-photos")
      .getPublicUrl(storagePath);

    const avatarUrl = urlData.publicUrl;

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, presence_status")
      .eq("id", user.id)
      .maybeSingle();

    await Promise.all([
      supabase
        .from("profiles")
        .update({ avatar_url: avatarUrl })
        .eq("id", user.id),
      supabase.from("host_presence").upsert(
        {
          user_id: user.id,
          display_name: profile?.full_name || "Host",
          avatar_url: avatarUrl,
          status: profile?.presence_status || "online",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      ),
    ]);

    return NextResponse.json({ avatarUrl });
  } catch (err) {
    console.error("Avatar upload failed:", err);
    return NextResponse.json(
      { error: "Could not upload profile photo." },
      { status: 500 }
    );
  }
}
