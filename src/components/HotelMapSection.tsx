"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { type HotelWithRooms } from "@/components/HotelCard";
import { PinIcon } from "@/components/Icons";
import { getAnchorCoords, readUserLocation } from "@/lib/location";
import { type Hotel } from "@/types/database";

const InteractiveLagosMap = dynamic(
  () =>
    import("@/components/InteractiveLagosMap").then(
      (m) => m.InteractiveLagosMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[460px] w-full animate-pulse rounded-[24px] bg-brand-bg" />
    ),
  }
);

const DEFAULT_LAGOS = { lat: 6.4474, lng: 3.4357 };

function getOsmEmbedUrl(lat: number, lng: number, delta = 0.012): string {
  const bbox = `${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

function getGoogleDirectionsUrl(lat: number, lng: number, label: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&destination_place_id=${encodeURIComponent(label)}`;
}

/**
 * Multi-stay Interactive Leaflet Price-Pin Map for /hotels
 */
export function HotelsMapExplorer({ hotels }: { hotels: HotelWithRooms[] }) {
  const [anchor, setAnchor] = useState<{
    lat: number;
    lng: number;
    isGps: boolean;
  } | null>(null);

  useEffect(() => {
    setAnchor(getAnchorCoords(readUserLocation()));
  }, []);

  if (hotels.length === 0) return null;

  return (
    <InteractiveLagosMap
      hotels={hotels}
      anchor={anchor}
      heightClass="h-[460px] sm:h-[540px]"
    />
  );
}

/**
 * Compact Location & Directions Map Card for Hotel Detail (/hotels/[slug]).
 */
export function HotelLocationCard({ hotel }: { hotel: Hotel }) {
  const lat = hotel.lat ?? DEFAULT_LAGOS.lat;
  const lng = hotel.lng ?? DEFAULT_LAGOS.lng;

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-medium leading-[1.5] text-brand-ink">
          Location
        </h2>
        <a
          href={getGoogleDirectionsUrl(lat, lng, hotel.name)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline"
        >
          <PinIcon className="h-3.5 w-3.5" />
          Get Directions
        </a>
      </div>

      <div className="overflow-hidden rounded-[14px] bg-white shadow-[0_2px_20px_rgba(23,36,58,0.06)]">
        <div className="h-48 w-full bg-brand-bg">
          <iframe
            title={`Location of ${hotel.name}`}
            src={getOsmEmbedUrl(lat, lng, 0.008)}
            className="h-full w-full border-0"
            loading="lazy"
          />
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
          <span className="truncate text-brand-muted">{hotel.address}</span>
          <a
            href={getGoogleDirectionsUrl(lat, lng, hotel.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-full bg-night-bg px-3 py-1 text-[11px] font-semibold text-brand-primary transition hover:bg-brand-primary hover:text-white"
          >
            Open Maps
          </a>
        </div>
      </div>
    </div>
  );
}
