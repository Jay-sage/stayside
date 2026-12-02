import { NextResponse } from "next/server";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function buildWatermarkSvg(width: number, height: number): Buffer {
  const badgeW = Math.max(150, Math.min(240, Math.round(width * 0.24)));
  const badgeH = Math.round(badgeW * 0.2);
  const fontSize = Math.max(11, Math.round(badgeH * 0.42));
  const padX = Math.max(12, Math.round(width * 0.02));
  const padY = Math.max(12, Math.round(height * 0.025));

  const x = Math.max(8, width - badgeW - padX);
  const y = Math.max(8, height - badgeH - padY);

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <g opacity="0.72">
        <rect x="${x}" y="${y}" width="${badgeW}" height="${badgeH}" rx="${Math.round(badgeH / 2)}" fill="#0E172B" fill-opacity="0.62" />
        <circle cx="${x + Math.round(badgeH * 0.48)}" cy="${y + Math.round(badgeH / 2)}" r="${Math.round(badgeH * 0.22)}" fill="#FF7138" />
        <text
          x="${x + Math.round(badgeH * 0.85)}"
          y="${y + Math.round(badgeH * 0.64)}"
          font-family="Arial, Helvetica, sans-serif"
          font-size="${fontSize}"
          font-weight="700"
          fill="#FFFFFF"
          letter-spacing="0.4"
        >StaySide Verified</text>
      </g>
    </svg>
  `;
  return Buffer.from(svg);
}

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
    const hotelId = String(formData.get("hotelId") ?? "").trim();

    if (!hotelId) {
      return NextResponse.json({ error: "hotelId is required." }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds 5 MB limit." },
        { status: 400 }
      );
    }

    // Verify caller owns this hotel (or is super_admin)
    const [{ data: hotel }, { data: profile }] = await Promise.all([
      supabase
        .from("hotels")
        .select("id, owner_id")
        .eq("id", hotelId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

    if (!hotel || (hotel.owner_id !== user.id && profile?.role !== "super_admin")) {
      return NextResponse.json(
        { error: "Not authorized to upload photos for this listing." },
        { status: 403 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());

    // Resize large photos sensibly, stamp subtle "StaySide Verified" watermark, encode WebP
    const baseImage = sharp(rawBuffer).rotate().resize({
      width: 1600,
      height: 1200,
      fit: "inside",
      withoutEnlargement: true,
    });

    const { data: resizedBuf, info } = await baseImage
      .toBuffer({ resolveWithObject: true });

    const watermarkSvg = buildWatermarkSvg(info.width, info.height);

    const watermarkedBuffer = await sharp(resizedBuf)
      .composite([{ input: watermarkSvg, gravity: "northwest" }])
      .webp({ quality: 84 })
      .toBuffer();

    const storagePath = `${hotelId}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.webp`;

    const { error: uploadError } = await supabase.storage
      .from("hotel-photos")
      .upload(storagePath, watermarkedBuffer, {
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

    return NextResponse.json({
      publicUrl: urlData.publicUrl,
      watermarked: true,
    });
  } catch (err) {
    console.error("Watermarked photo upload failed:", err);
    return NextResponse.json(
      { error: "Could not process and upload photo." },
      { status: 500 }
    );
  }
}
