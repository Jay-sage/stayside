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

const LAGOS_LANDMARKS: { name: string; lat: number; lng: number; kind: "area" | "landmark" | "water" }[] = [
  { name: "Ikoyi", lat: 6.4585, lng: 3.4346, kind: "area" },
  { name: "Victoria Island", lat: 6.4281, lng: 3.4219, kind: "area" },
  { name: "Lekki Phase 1", lat: 6.4495, lng: 3.4765, kind: "area" },
  { name: "Ikeja GRA", lat: 6.5833, lng: 3.3562, kind: "area" },
  { name: "Yaba", lat: 6.5125, lng: 3.3685, kind: "area" },
  { name: "Surulere", lat: 6.4955, lng: 3.3505, kind: "area" },
  { name: "Eko Atlantic", lat: 6.4105, lng: 3.409, kind: "landmark" },
  { name: "MMIA Airport", lat: 6.5774, lng: 3.3212, kind: "landmark" },
  { name: "Lekki-Ikoyi Bridge", lat: 6.4512, lng: 3.4535, kind: "landmark" },
  { name: "Third Mainland Bridge", lat: 6.4985, lng: 3.4065, kind: "landmark" },
  { name: "National Theatre", lat: 6.4735, lng: 3.3675, kind: "landmark" },
  { name: "Lagos Lagoon", lat: 6.492, lng: 3.448, kind: "water" },
];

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
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const [internalSelectedId, setInternalSelectedId] = useState<string>(
    hotels[0]?.id ?? ""
  );
  const [isDark, setIsDark] = useState(false);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(12);
  const hasFittedHotelsRef = useRef<string>("");

  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim() || "";

  const activeId = controlledSelectedId ?? internalSelectedId;
  const activeHotel = useMemo(
    () => hotels.find((h) => h.id === activeId) ?? hotels[0] ?? null,
    [hotels, activeId]
  );

  // Track dark mode so map switches cleanly between light_nolabels & dark_nolabels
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

    // Dedicated low-z pane (350) so landmark labels sit strictly BELOW both the traced route (400) and price pins (600)
    const landmarksPane = map.createPane("landmarksPane");
    landmarksPane.style.zIndex = "350";
    landmarksPane.style.pointerEvents = "none";

    const landmarksGroup = L.layerGroup().addTo(map);
    for (const lm of LAGOS_LANDMARKS) {
      const icon = L.divIcon({
        className: "stayside-landmark-wrapper",
        html: `<span class="stayside-landmark stayside-landmark--${lm.kind}">${lm.name}</span>`,
        iconSize: [140, 18],
        iconAnchor: [70, 9],
      });
      L.marker([lm.lat, lm.lng], {
        icon,
        pane: "landmarksPane",
        interactive: false,
        keyboard: false,
      }).addTo(landmarksGroup);
    }

    const routeGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    routeLayerRef.current = routeGroup;
    markersLayerRef.current = markersGroup;

    const onZoomEnd = () => setZoomLevel(map.getZoom());
    map.on("zoomend", onZoomEnd);

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.off("zoomend", onZoomEnd);
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      markersLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Ultra-clean Carto Positron No-Labels basemap (zero noisy town/POI text, pure clean roads & water)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    if (cartoApiKey) {
      const style = isDark ? "dark_nolabels" : "light_nolabels";
      tileLayerRef.current = L.tileLayer(
        `https://basemaps.cartocdn.com/${style}/{z}/{x}/{y}.png?key=${encodeURIComponent(
          cartoApiKey
        )}`,
        {
          maxZoom: 19,
          attribution: "&copy; CARTO",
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
  }, [cartoApiKey, isDark]);

  // Fit map bounds once whenever the filtered hotels list or anchor changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const listKey = `${hotels.map((h) => h.id).join(",")}|${anchor?.lat ?? ""},${anchor?.lng ?? ""}`;
    if (hasFittedHotelsRef.current === listKey) return;
    hasFittedHotelsRef.current = listKey;

    const boundsPoints: [number, number][] = [];
    if (anchor) boundsPoints.push([anchor.lat, anchor.lng]);
    for (const h of hotels) {
      boundsPoints.push([h.lat ?? 6.4549, h.lng ?? 3.4346]);
    }

    if (boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, {
        paddingTopLeft: [48, 64],
        paddingBottomRight: [48, 170],
        maxZoom: 14,
      });
    } else if (boundsPoints.length === 1) {
      map.setView([boundsPoints[0][0] - 0.008, boundsPoints[0][1]], 13);
    }
  }, [hotels, anchor]);

  // Render smart clustered pins (zooms into cluster on click) + individual Naira price pins + user dot
  useEffect(() => {
    const map = mapRef.current;
    const group = markersLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (anchor) {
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
        .bindTooltip(anchor.isGps ? "You" : "Your area", {
          direction: "top",
          offset: [0, -10],
        })
        .addTo(group);
    }

    // Group stays whose screen coordinates are within 62px at current zoom (skip clustering at zoom >= 15)
    type Cluster = { items: HotelWithRooms[]; sumLat: number; sumLng: number };
    const clusters: Cluster[] = [];
    const clusterRadiusPx = zoomLevel >= 15 ? 0 : 62;

    for (const hotel of hotels) {
      const lat = hotel.lat ?? 6.4549;
      const lng = hotel.lng ?? 3.4346;
      const pt = map.latLngToLayerPoint([lat, lng]);

      let placed = false;
      if (clusterRadiusPx > 0) {
        for (const c of clusters) {
          const cLat = c.sumLat / c.items.length;
          const cLng = c.sumLng / c.items.length;
          const cPt = map.latLngToLayerPoint([cLat, cLng]);
          if (pt.distanceTo(cPt) < clusterRadiusPx) {
            c.items.push(hotel);
            c.sumLat += lat;
            c.sumLng += lng;
            placed = true;
            break;
          }
        }
      }

      if (!placed) {
        clusters.push({ items: [hotel], sumLat: lat, sumLng: lng });
      }
    }

    for (const cluster of clusters) {
      if (cluster.items.length > 1) {
        const cLat = cluster.sumLat / cluster.items.length;
        const cLng = cluster.sumLng / cluster.items.length;
        const containsSelected = cluster.items.some(
          (h) => h.id === activeHotel?.id
        );
        const minPrice = cluster.items.reduce((best, h) => {
          const p = getHotelPriceSummary(h);
          const val = p.lowestDay ?? p.lowestNight ?? Infinity;
          return Math.min(best, val);
        }, Infinity);

        const clusterLabel =
          Number.isFinite(minPrice)
            ? `${cluster.items.length} stays · ${formatNaira(minPrice)}+`
            : `${cluster.items.length} stays`;

        const clusterIcon = L.divIcon({
          className: "stayside-price-pin-wrapper",
          html: `<div class="stayside-cluster-pin ${
            containsSelected ? "stayside-cluster-pin--active" : ""
          }">${clusterLabel}</div>`,
          iconSize: [128, 34],
          iconAnchor: [64, 17],
        });

        const marker = L.marker([cLat, cLng], {
          icon: clusterIcon,
          zIndexOffset: containsSelected ? 450 : 300,
        }).addTo(group);

        marker.on("click", () => {
          const clusterBounds = L.latLngBounds(
            cluster.items.map((h) => [h.lat ?? 6.4549, h.lng ?? 3.4346] as [number, number])
          );
          // Smoothly zoom right into the cluster so individual price pins fan out cleanly
          map.fitBounds(clusterBounds, {
            paddingTopLeft: [64, 72],
            paddingBottomRight: [64, 185],
            maxZoom: Math.min(16, Math.max(map.getZoom() + 2, 14)),
            animate: true,
          });
        });
      } else {
        const hotel = cluster.items[0];
        const lat = hotel.lat ?? 6.4549;
        const lng = hotel.lng ?? 3.4346;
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
          zIndexOffset: isSelected ? 500 : 150,
        }).addTo(group);

        // Approximate neighborhood privacy circle (exact address unlocks post-booking)
        if (isSelected) {
          L.circle([lat, lng], {
            radius: 420,
            color: "#2457D6",
            weight: 1.5,
            opacity: 0.45,
            fillColor: "#2457D6",
            fillOpacity: 0.1,
            interactive: false,
          }).addTo(group);
        }

        marker.on("click", () => {
          setInternalSelectedId(hotel.id);
          onSelect?.(hotel.id);
          map.flyTo([lat - 0.004, lng], Math.max(map.getZoom(), 14), {
            duration: 0.45,
          });
        });
      }
    }
  }, [hotels, anchor, activeHotel?.id, onSelect, zoomLevel]);

  // Trace real Lagos road route from user anchor -> selected stay using free OSRM routing
  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    if (!map || !routeGroup) return;

    routeGroup.clearLayers();
    setRouteDistanceKm(null);

    if (!anchor || !activeHotel || activeHotel.lat == null || activeHotel.lng == null) {
      return;
    }

    const startLat = anchor.lat;
    const startLng = anchor.lng;
    const endLat = activeHotel.lat;
    const endLng = activeHotel.lng;

    // Skip route line if user is already right on top of the selected area center
    const straightKm = haversineKm(startLat, startLng, endLat, endLng);
    if (straightKm < 0.25) return;

    const controller = new AbortController();

    async function drawRoute() {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("OSRM failed");
        const data = (await res.json()) as {
          routes?: {
            distance?: number;
            geometry?: { coordinates: [number, number][] };
          }[];
        };

        const route = data.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (!coords || coords.length < 2) throw new Error("No route geometry");

        const latLngs: [number, number][] = coords.map(([lng, lat]) => [lat, lng]);

        if (route?.distance) {
          setRouteDistanceKm(Math.round((route.distance / 1000) * 10) / 10);
        }

        // Crisp white outer casing + vibrant Cobalt Blue traced road line
        L.polyline(latLngs, {
          color: isDark ? "#090E1A" : "#FFFFFF",
          weight: 8,
          opacity: 0.9,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routeGroup!);

        L.polyline(latLngs, {
          color: "#2457D6",
          weight: 4.5,
          opacity: 0.95,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routeGroup!);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        // Clean dashed fallback line if OSRM is temporarily unavailable
        L.polyline(
          [
            [startLat, startLng],
            [endLat, endLng],
          ],
          {
            color: "#2457D6",
            weight: 3.5,
            opacity: 0.75,
            dashArray: "7, 7",
          }
        ).addTo(routeGroup!);
      }
    }

    drawRoute();
    return () => controller.abort();
  }, [anchor, activeHotel, isDark]);

  const fallbackDistanceKm =
    activeHotel && anchor && activeHotel.lat != null && activeHotel.lng != null
      ? haversineKm(anchor.lat, anchor.lng, activeHotel.lat, activeHotel.lng)
      : null;

  const activeDistance = formatDistanceKm(routeDistanceKm ?? fallbackDistanceKm);

  const activePrices = activeHotel ? getHotelPriceSummary(activeHotel) : null;
  const activePrice =
    activePrices?.lowestDay ?? activePrices?.lowestNight ?? null;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[24px] border border-brand-border/80 bg-brand-bg shadow-[0_12px_40px_rgba(23,36,58,0.12)] ${heightClass} ${
        cartoApiKey ? "stayside-carto-map" : "stayside-osm-map"
      }`}
    >
      {/* Leaflet Map Canvas — static className so React never strips .leaflet-container */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Left Minimal Live Count Pill */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-[400] inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-bold text-brand-ink shadow-md backdrop-blur">
        <PinIcon className="h-3.5 w-3.5 text-brand-primary" />
        <span>
          {hotels.length} {hotels.length === 1 ? "stay" : "stays"} on map
        </span>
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
