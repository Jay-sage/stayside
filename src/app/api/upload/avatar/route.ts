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

    const { data: ownedHotel } = await supabase
      .from("hotels")
      .select("id")
      .eq("owner_id", user.id)
      .limit(1)
      .maybeSingle();

    // hotel-photos storage RLS expects foldername[1] to be an owned hotel UUID
    const folderPrefix = ownedHotel?.id ?? user.id;
    const storagePath = `${folderPrefix}/avatar-${user.id}-${Date.now()}.webp`;

    let uploadError: { message: string } | null = null;
    if (
      !ownedHotel &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      const { createClient: createAdminClient } = await import(
        "@supabase/supabase-js"
      );
      const admin = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const res = await admin.storage
        .from("hotel-photos")
        .upload(storagePath, avatarBuffer, {
          contentType: "image/webp",
          upsert: true,
        });
      uploadError = res.error;
    } else {
      const res = await supabase.storage
        .from("hotel-photos")
        .upload(storagePath, avatarBuffer, {
          contentType: "image/webp",
          upsert: true,
        });
      uploadError = res.error;
    }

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
