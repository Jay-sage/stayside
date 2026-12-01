"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  getHotelDisplayRating,
  getHotelPriceSummary,
  type HotelWithRooms,
} from "@/components/HotelCard";
import { PinIcon, StarFilledIcon } from "@/components/Icons";
import { formatDistanceKm, haversineKm } from "@/lib/location";
import {
  formatNaira,
  formatPropertyType,
  formatTimeShort,
} from "@/types/database";

const LAGOS_DEFAULT_CENTER: [number, number] = [6.4549, 3.4346];

export function InteractiveLagosMap({
  hotels,
  anchor,
  selectedId: controlledSelectedId,
  onSelect,
  heightClass = "h-[460px] lg:h-[560px]",
}: {
  hotels: HotelWithRooms[];
  anchor?: { lat: number; lng: number; isGps: boolean } | null;
  selectedId?: string;
  onSelect?: (hotelId: string) => void;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const [internalSelectedId, setInternalSelectedId] = useState<string>(
    hotels[0]?.id ?? ""
  );
  const [isDark, setIsDark] = useState(false);
  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim() || "";
  const [mapStyle, setMapStyle] = useState<"osm" | "carto">("osm");

  const activeId = controlledSelectedId ?? internalSelectedId;
  const activeHotel = useMemo(
    () => hotels.find((h) => h.id === activeId) ?? hotels[0] ?? null,
    [hotels, activeId]
  );

  // Track dark mode so Carto switches cleanly between Voyager & Dark Matter
  useEffect(() => {
    const sync = () =>
      setIsDark(document.documentElement.classList.contains("dark"));
    sync();
    window.addEventListener("stayside:theme-change", sync);
    return () => window.removeEventListener("stayside:theme-change", sync);
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: LAGOS_DEFAULT_CENTER,
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: "topright" }).addTo(map);
    map.attributionControl?.setPrefix(false);
    const layerGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = layerGroup;

    // Ensure tiles paint cleanly once container layout settles
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Switch cleanly between OpenStreetMap (default) and Carto Voyager/Dark Matter
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    if (mapStyle === "carto" && cartoApiKey) {
      const style = isDark ? "dark_all" : "rastertiles/voyager";
      tileLayerRef.current = L.tileLayer(
        `https://basemaps.cartocdn.com/${style}/{z}/{x}/{y}.png?key=${encodeURIComponent(
          cartoApiKey
        )}`,
        {
          maxZoom: 19,
          attribution: "&copy; OSM &copy; CARTO",
        }
      ).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap",
        }
      ).addTo(map);
    }
    tileLayerRef.current.bringToBack();
    map.invalidateSize();
  }, [mapStyle, cartoApiKey, isDark]);

  // Render clickable Naira price pins + pulsing user location dot
  useEffect(() => {
    const map = mapRef.current;
    const group = markersLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    // User GPS or Lagos area anchor dot
    if (anchor) {
      boundsPoints.push([anchor.lat, anchor.lng]);
      const userIcon = L.divIcon({
        className: "stayside-user-pin",
        html: `<div class="relative flex h-5 w-5 items-center justify-center">
          <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2457D6] opacity-45"></span>
          <span class="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-[#2457D6] shadow-md"></span>
        </div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([anchor.lat, anchor.lng], {
        icon: userIcon,
        zIndexOffset: 200,
      })
        .bindTooltip(anchor.isGps ? "You are here" : "Selected area", {
          direction: "top",
          offset: [0, -10],
        })
        .addTo(group);
    }

    // Clickable Naira price pins for every stay
    for (const hotel of hotels) {
      const lat = hotel.lat ?? 6.4549;
      const lng = hotel.lng ?? 3.4346;
      boundsPoints.push([lat, lng]);

      const { lowestDay, lowestNight } = getHotelPriceSummary(hotel);
      const price = lowestDay ?? lowestNight;
      const priceText = price ? formatNaira(price) : "Stay";
      const isSelected = activeHotel?.id === hotel.id;

      const pinIcon = L.divIcon({
        className: "stayside-price-pin-wrapper",
        html: `<div class="stayside-price-pin ${
          isSelected ? "stayside-price-pin--active" : ""
        }">${priceText}</div>`,
        iconSize: [78, 30],
        iconAnchor: [39, 15],
      });

      const marker = L.marker([lat, lng], {
        icon: pinIcon,
        zIndexOffset: isSelected ? 500 : 100,
      }).addTo(group);

      marker.on("click", () => {
        setInternalSelectedId(hotel.id);
        onSelect?.(hotel.id);
        map.flyTo([lat, lng], Math.max(map.getZoom(), 13), { duration: 0.45 });
      });
    }

    if (boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, {
        paddingTopLeft: [48, 64],
        paddingBottomRight: [48, 165],
        maxZoom: 14,
      });
    } else if (boundsPoints.length === 1) {
      // Offset slightly downward so the single pin sits clearly above the floating preview card
      map.setView([boundsPoints[0][0] - 0.008, boundsPoints[0][1]], 13);
    }
  }, [hotels, anchor, activeHotel?.id, onSelect]);

  const activeDistance =
    activeHotel && anchor && activeHotel.lat != null && activeHotel.lng != null
      ? formatDistanceKm(
          haversineKm(anchor.lat, anchor.lng, activeHotel.lat, activeHotel.lng)
        )
      : null;

  const activePrices = activeHotel ? getHotelPriceSummary(activeHotel) : null;
  const activePrice =
    activePrices?.lowestDay ?? activePrices?.lowestNight ?? null;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[24px] border border-brand-border/80 bg-brand-bg shadow-[0_12px_40px_rgba(23,36,58,0.12)] ${heightClass} ${
        mapStyle === "carto" && cartoApiKey
          ? "stayside-carto-map"
          : "stayside-osm-map"
      }`}
    >
      {/* Leaflet Map Canvas — keep className static so React never strips Leaflet's .leaflet-container class */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Left Live Count Pill + OSM / Carto Comparison Toggle */}
      <div className="absolute top-3.5 left-3.5 z-[400] flex items-center gap-2">
        <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-bold text-brand-ink shadow-md backdrop-blur">
          <PinIcon className="h-3.5 w-3.5 text-brand-primary" />
          <span>
            {hotels.length} {hotels.length === 1 ? "stay" : "stays"} on map
          </span>
        </div>

        {cartoApiKey && (
          <div className="inline-flex items-center rounded-full bg-white/95 p-0.5 text-[11px] font-bold shadow-md backdrop-blur">
            <button
              type="button"
              onClick={() => setMapStyle("osm")}
              className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                mapStyle === "osm"
                  ? "bg-brand-primary text-white"
                  : "text-brand-muted hover:text-brand-ink"
              }`}
            >
              OSM
            </button>
            <button
              type="button"
              onClick={() => setMapStyle("carto")}
              className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                mapStyle === "carto"
                  ? "bg-brand-primary text-white"
                  : "text-brand-muted hover:text-brand-ink"
              }`}
            >
              Carto
            </button>
          </div>
        )}
      </div>

      {/* Floating Selected Stay Preview Card */}
      {activeHotel && (
        <div className="absolute right-3.5 bottom-3.5 left-3.5 z-[400] mx-auto max-w-md">
          <div className="dark-card-surface flex items-center gap-3.5 rounded-2xl border border-brand-border/80 bg-white/95 p-3 shadow-2xl backdrop-blur">
            <Link
              href={`/hotels/${activeHotel.slug}`}
              className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-brand-bg"
            >
              {activeHotel.photos[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeHotel.photos[0]}
                  alt={activeHotel.name}
                  className="h-full w-full object-cover"
                />
              )}
              <span className="absolute top-1 left-1 rounded-full bg-[#17243A]/80 px-1.5 py-0.5 text-[9px] font-bold text-white">
                {formatPropertyType(activeHotel.property_type)}
              </span>
            </Link>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/hotels/${activeHotel.slug}`}
                  className="truncate font-jakarta text-sm font-extrabold text-brand-ink hover:text-brand-primary"
                >
                  {activeHotel.name}
                </Link>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-ink">
                  <StarFilledIcon className="h-3.5 w-3.5 text-[#FFD33C]" />
                  {getHotelDisplayRating(activeHotel.slug)}
                </span>
              </div>

              <p className="mt-0.5 truncate text-[11px] text-brand-muted">
                {activeDistance ? (
                  <span className="font-bold text-brand-primary">
                    {activeDistance} ·{" "}
                  </span>
                ) : null}
                {activeHotel.area} · {formatTimeShort(activeHotel.day_start)}–
                {formatTimeShort(activeHotel.day_end)}
              </p>

              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-jakarta text-sm font-extrabold text-brand-primary">
                  {activePrice ? formatNaira(activePrice) : "—"}
                  <span className="text-[11px] font-normal text-brand-muted">
                    {" "}
                    /day
                  </span>
                </span>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${
                      activeHotel.lat ?? 6.4549
                    },${activeHotel.lng ?? 3.4346}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-brand-border px-2.5 py-1 text-[11px] font-semibold text-brand-ink transition hover:bg-brand-bg"
                  >
                    Directions ↗
                  </a>
                  <Link
                    href={`/hotels/${activeHotel.slug}`}
                    className="rounded-full bg-brand-primary px-3 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-brand-primary-hover"
                  >
                    Book →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
