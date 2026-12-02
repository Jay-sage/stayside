"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  HotelCardFeatured,
  getHotelDisplayRating,
  getHotelPriceSummary,
  type HotelWithRooms,
} from "@/components/HotelCard";
import {
  CheckCircleIcon,
  ClockIcon,
  PinIcon,
  SearchIcon,
  StarFilledIcon,
} from "@/components/Icons";
import { AMENITY_CATALOG } from "@/lib/amenities";
import {
  formatDistanceKm,
  getAnchorCoords,
  haversineKm,
  LAGOS_AREA_COORDS,
  readUserLocation,
} from "@/lib/location";
import {
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
} from "@/lib/wishlist";
import {
  computeListingRankScore,
  formatNaira,
  formatPropertyType,
  formatTimeShort,
  type PropertyType,
} from "@/types/database";

const InteractiveLagosMap = dynamic(
  () =>
    import("@/components/InteractiveLagosMap").then(
      (m) => m.InteractiveLagosMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[520px] w-full animate-pulse rounded-[24px] bg-brand-bg lg:h-[calc(100vh-148px)]" />
    ),
  }
);

const RECOMMENDED_AMENITIES = [
  { name: "Pool Access", emoji: "🏊" },
  { name: "Free Wi-Fi", emoji: "📶" },
  { name: "24/7 Power", emoji: "⚡" },
  { name: "Free Parking", emoji: "🅿️" },
] as const;

const HISTOGRAM_BUCKETS = [
  { min: 0, max: 6000 },
  { min: 6000, max: 8000 },
  { min: 8000, max: 10000 },
  { min: 10000, max: 12000 },
  { min: 12000, max: 15000 },
  { min: 15000, max: 20000 },
  { min: 20000, max: 30000 },
  { min: 30000, max: 100000 },
];

export function HotelListClient({
  hotels,
  areas,
  initialQuery = "",
  initialArea = "All",
  initialStay = "all",
}: {
  hotels: HotelWithRooms[];
  areas: string[];
  initialQuery?: string;
  initialArea?: string;
  initialStay?: "all" | "day" | "night";
}) {
  const [query, setQuery] = useState(initialQuery);
  const [area, setArea] = useState(initialArea);
  const [stay, setStay] = useState<"all" | "day" | "night">(initialStay);
  const [propertyType, setPropertyType] = useState<"all" | PropertyType>("all");
  const [minPrice, setMinPrice] = useState<number>(0);
  const [maxPrice, setMaxPrice] = useState<number>(50000);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [selectedMapHotelId, setSelectedMapHotelId] = useState<string>("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<{
    lat: number;
    lng: number;
    isGps: boolean;
  } | null>(null);

  // Draft filter states inside the Airbnb-style Filters Modal
  const [draftType, setDraftType] = useState<"all" | PropertyType>(propertyType);
  const [draftArea, setDraftArea] = useState(area);
  const [draftMinPrice, setDraftMinPrice] = useState(minPrice);
  const [draftMaxPrice, setDraftMaxPrice] = useState(maxPrice);
  const [draftAmenities, setDraftAmenities] = useState<string[]>(amenities);

  useEffect(() => {
    setRecentSearches(readRecentSearches());
    setAnchor(getAnchorCoords(readUserLocation()));
  }, []);

  const effectiveAnchor = useMemo(() => {
    if (anchor) return anchor;
    if (area !== "All" && LAGOS_AREA_COORDS[area]) {
      return { ...LAGOS_AREA_COORDS[area], isGps: false };
    }
    return null;
  }, [anchor, area]);

  function openFilters() {
    setDraftType(propertyType);
    setDraftArea(area);
    setDraftMinPrice(minPrice);
    setDraftMaxPrice(maxPrice);
    setDraftAmenities(amenities);
    setFilterOpen(true);
  }

  function applyFilters() {
    setPropertyType(draftType);
    setArea(draftArea);
    setMinPrice(draftMinPrice);
    setMaxPrice(draftMaxPrice);
    setAmenities(draftAmenities);
    setFilterOpen(false);
  }

  function clearAllFilters() {
    setDraftType("all");
    setDraftArea("All");
    setDraftMinPrice(0);
    setDraftMaxPrice(50000);
    setDraftAmenities([]);
  }

  function handleSearchCommit(val: string) {
    setQuery(val);
    if (val.trim().length >= 2) {
      setRecentSearches(addRecentSearch(val));
    }
  }

  function filterList(opts: {
    q: string;
    ar: string;
    st: "all" | "day" | "night";
    pt: "all" | PropertyType;
    minP: number;
    maxP: number;
    am: string[];
  }) {
    return hotels.filter((h) => {
      if (
        opts.ar !== "All" &&
        !h.area.toLowerCase().includes(opts.ar.toLowerCase())
      ) {
        return false;
      }
      if (opts.pt !== "all" && (h.property_type ?? "hotel") !== opts.pt) {
        return false;
      }
      const { lowestDay, lowestNight } = getHotelPriceSummary(h);
      const price =
        opts.st === "night"
          ? lowestNight ?? 0
          : lowestDay ?? lowestNight ?? 0;

      if (price < opts.minP) return false;
      if (opts.maxP < 50000 && price > opts.maxP) return false;

      if (opts.am.length > 0) {
        const hotelPerks = new Set([
          ...(h.amenities ?? []),
          ...h.room_types.flatMap((r) => r.amenities ?? []),
        ]);
        for (const req of opts.am) {
          if (!hotelPerks.has(req)) return false;
        }
      }

      if (opts.q.trim()) {
        const ql = opts.q.trim().toLowerCase();
        const hit =
          h.name.toLowerCase().includes(ql) ||
          h.area.toLowerCase().includes(ql) ||
          h.address.toLowerCase().includes(ql) ||
          h.description.toLowerCase().includes(ql);
        if (!hit) return false;
      }

      return true;
    });
  }

  const filtered = useMemo(() => {
    const list = filterList({
      q: query,
      ar: area,
      st: stay,
      pt: propertyType,
      minP: minPrice,
      maxP: maxPrice,
      am: amenities,
    });
    return [...list].sort((a, b) => {
      const rankA = computeListingRankScore(a);
      const rankB = computeListingRankScore(b);
      if (effectiveAnchor) {
        const dA =
          a.lat != null && a.lng != null
            ? haversineKm(effectiveAnchor.lat, effectiveAnchor.lng, a.lat, a.lng)
            : 999;
        const dB =
          b.lat != null && b.lng != null
            ? haversineKm(effectiveAnchor.lat, effectiveAnchor.lng, b.lat, b.lng)
            : 999;
        // Blend proximity with verified & conversion-weighted trust score
        return dA - rankA * 0.08 - (dB - rankB * 0.08);
      }
      return rankB - rankA;
    });
  }, [hotels, query, area, stay, propertyType, minPrice, maxPrice, amenities, effectiveAnchor]);

  const draftPreviewCount = useMemo(
    () =>
      filterList({
        q: query,
        ar: draftArea,
        st: stay,
        pt: draftType,
        minP: draftMinPrice,
        maxP: draftMaxPrice,
        am: draftAmenities,
      }).length,
    [hotels, query, draftArea, stay, draftType, draftMinPrice, draftMaxPrice, draftAmenities]
  );

  // Price histogram bar heights for the Filters modal
  const histogramBars = useMemo(() => {
    const counts = HISTOGRAM_BUCKETS.map((b) => {
      return hotels.filter((h) => {
        const { lowestDay, lowestNight } = getHotelPriceSummary(h);
        const p = lowestDay ?? lowestNight ?? 0;
        return p >= b.min && p < b.max;
      }).length;
    });
    const maxCount = Math.max(1, ...counts);
    return HISTOGRAM_BUCKETS.map((b, idx) => ({
      ...b,
      count: counts[idx],
      heightPct: Math.max(18, Math.round((counts[idx] / maxCount) * 100)),
      inRange: b.max > draftMinPrice && b.min <= draftMaxPrice,
    }));
  }, [hotels, draftMinPrice, draftMaxPrice]);

  const activeFilterCount =
    (area !== "All" ? 1 : 0) +
    (propertyType !== "all" ? 1 : 0) +
    (minPrice > 0 || maxPrice < 50000 ? 1 : 0) +
    amenities.length;

  function getDistKm(h: HotelWithRooms): number | null {
    if (!effectiveAnchor || h.lat == null || h.lng == null) return null;
    return haversineKm(effectiveAnchor.lat, effectiveAnchor.lng, h.lat, h.lng);
  }

  const leadHotel = filtered[0] ?? null;
  const remainingHotels = filtered.slice(1);

  return (
    <div className="mx-auto max-w-[1440px] px-5 pt-5 pb-20 lg:px-8">
      {/* =================================================================
          TOP SEARCH & FILTER BAR (Airbnb Split-Search Aesthetic)
         ================================================================= */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative min-w-[240px] flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-brand-primary" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearchCommit(query);
              }}
              placeholder="Search hotels, shortlets, apartments in Lagos..."
              className="dark-card-surface w-full rounded-full border border-brand-border bg-white py-3 pr-4 pl-11 text-sm font-medium text-brand-ink shadow-xs outline-none placeholder:text-brand-muted focus:border-brand-primary"
            />
          </div>

          {/* Compact Filter Pills */}
          <button
            type="button"
            onClick={openFilters}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition ${
              activeFilterCount > 0
                ? "border-brand-primary bg-night-bg text-brand-primary"
                : "border-brand-border bg-white text-brand-ink hover:border-brand-primary/40"
            }`}
          >
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-[10px] font-extrabold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Quick Property Type Pills */}
          <div className="no-scrollbar hidden items-center gap-1.5 overflow-x-auto sm:flex">
            {(
              [
                { id: "all", label: "Any type" },
                { id: "hotel", label: "Hotels" },
                { id: "shortlet", label: "Shortlets" },
                { id: "apartment", label: "Apartments" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPropertyType(t.id)}
                className={`cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  propertyType === t.id
                    ? "bg-brand-primary text-white shadow-xs"
                    : "border border-brand-border bg-white text-brand-ink hover:border-brand-primary/40"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Mobile List / Map Toggle */}
          <div className="inline-flex items-center rounded-full border border-brand-border bg-brand-bg p-1 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileView("list")}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold ${
                mobileView === "list"
                  ? "bg-white text-brand-ink shadow-xs"
                  : "text-brand-muted"
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setMobileView("map")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                mobileView === "map"
                  ? "bg-brand-primary text-white shadow-xs"
                  : "text-brand-muted"
              }`}
            >
              <PinIcon className="h-3 w-3" />
              Map
            </button>
          </div>
        </div>

        {/* Recent Searches Strip */}
        {recentSearches.length > 0 && !query && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-brand-muted">
              <ClockIcon className="h-3.5 w-3.5" />
              Recent:
            </span>
            {recentSearches.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setQuery(item)}
                className="cursor-pointer rounded-full bg-brand-bg px-3 py-1 text-xs font-medium text-brand-ink hover:bg-night-bg hover:text-brand-primary"
              >
                {item}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                clearRecentSearches();
                setRecentSearches([]);
              }}
              className="cursor-pointer text-[11px] font-semibold text-brand-muted hover:text-brand-ink"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* =================================================================
          MAIN SPLIT BODY: Left Listings (7 cols) + Right Sticky Map (5 cols)
         ================================================================= */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* LEFT LISTINGS COLUMN */}
        <div
          className={`space-y-5 lg:col-span-7 ${
            mobileView === "map" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-jakarta text-lg font-extrabold text-brand-ink sm:text-xl">
              {filtered.length}{" "}
              {filtered.length === 1 ? "stay" : "stays"}{" "}
              {area === "All" ? "in Lagos" : `in ${area}`}
            </h1>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setArea("All");
                  setPropertyType("all");
                  setMinPrice(0);
                  setMaxPrice(50000);
                  setAmenities([]);
                  setQuery("");
                }}
                className="cursor-pointer text-xs font-bold text-brand-primary hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-3xl bg-brand-bg p-12 text-center">
              <p className="font-jakarta text-base font-bold text-brand-ink">
                No stays match your filters
              </p>
              <p className="mt-1 text-xs text-brand-muted">
                Try widening your Naira price range or switching area.
              </p>
              <button
                type="button"
                onClick={() => {
                  setArea("All");
                  setPropertyType("all");
                  setMinPrice(0);
                  setMaxPrice(50000);
                  setAmenities([]);
                  setQuery("");
                }}
                className="mt-4 cursor-pointer rounded-full bg-brand-primary px-5 py-2.5 text-xs font-bold text-white"
              >
                Show all stays
              </button>
            </div>
          ) : (
            <>
              {/* Lead Featured Horizontal Card (Airbnb Split-Search Signature) */}
              {leadHotel && (
                <Link
                  href={`/hotels/${leadHotel.slug}`}
                  onMouseEnter={() => setSelectedMapHotelId(leadHotel.id)}
                  className="dark-card-surface group flex flex-col overflow-hidden rounded-2xl border border-brand-border/80 bg-white shadow-sm transition hover:shadow-md sm:flex-row"
                >
                  <div className="relative h-48 w-full shrink-0 overflow-hidden bg-brand-bg sm:h-auto sm:w-56">
                    {leadHotel.photos[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={leadHotel.photos[0]}
                        alt={leadHotel.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    )}
                    <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-extrabold text-[#17243A] shadow-xs">
                      Guest favorite · {formatPropertyType(leadHotel.property_type)}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-jakarta text-base font-extrabold text-brand-ink group-hover:text-brand-primary">
                          {leadHotel.name}
                        </h2>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-ink">
                          <StarFilledIcon className="h-4 w-4 text-[#FFD33C]" />
                          {getHotelDisplayRating(leadHotel.slug)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-brand-muted">
                        {leadHotel.description}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-brand-muted">
                        <PinIcon className="h-3.5 w-3.5 text-brand-primary" />
                        {formatDistanceKm(getDistKm(leadHotel)) ? (
                          <strong className="text-brand-primary">
                            {formatDistanceKm(getDistKm(leadHotel))} ·
                          </strong>
                        ) : null}
                        {leadHotel.area}, Lagos
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-brand-border/60 pt-3">
                      <p className="font-jakarta text-base font-extrabold text-brand-primary">
                        {formatNaira(
                          getHotelPriceSummary(leadHotel).lowestDay ??
                            getHotelPriceSummary(leadHotel).lowestNight ??
                            0
                        )}
                        <span className="text-xs font-normal text-brand-muted">
                          {" "}
                          / day
                        </span>
                      </p>
                      <span className="rounded-full bg-day-bg px-2.5 py-1 text-[11px] font-bold text-day-text">
                        {formatTimeShort(leadHotel.day_start)}–
                        {formatTimeShort(leadHotel.day_end)}
                      </span>
                    </div>
                  </div>
                </Link>
              )}

              {/* 2-Column Remaining Stays Grid */}
              {remainingHotels.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {remainingHotels.map((hotel) => (
                    <div
                      key={hotel.id}
                      onMouseEnter={() => setSelectedMapHotelId(hotel.id)}
                    >
                      <HotelCardFeatured
                        hotel={hotel}
                        preferStay={stay}
                        distanceKm={getDistKm(hotel)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT STICKY INTERACTIVE CARTO ROUTE MAP */}
        <div
          className={`lg:sticky lg:top-[84px] lg:col-span-5 ${
            mobileView === "map" ? "block" : "hidden lg:block"
          }`}
        >
          <InteractiveLagosMap
            hotels={filtered}
            anchor={effectiveAnchor}
            selectedId={selectedMapHotelId || filtered[0]?.id}
            onSelect={setSelectedMapHotelId}
            heightClass="h-[520px] lg:h-[calc(100vh-148px)]"
          />
        </div>
      </div>

      {/* =================================================================
          AIRBNB-STYLE FILTERS MODAL (Icon Tiles + Price Histogram + Type)
         ================================================================= */}
      {filterOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="filters-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-brand-ink/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setFilterOpen(false)}
        >
          <div
            className="dark-card-surface flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-brand-border/80 px-6 py-4">
              <h2
                id="filters-modal-title"
                className="font-jakarta text-base font-extrabold text-brand-ink"
              >
                Filters
              </h2>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setFilterOpen(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-brand-bg text-xs font-bold text-brand-ink"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Filter Sections */}
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Recommended for you — Visual Icon Tiles */}
              <div>
                <h3 className="font-jakarta text-sm font-bold text-brand-ink">
                  Recommended for you
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {RECOMMENDED_AMENITIES.map((item) => {
                    const active = draftAmenities.includes(item.name);
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() =>
                          setDraftAmenities((prev) =>
                            prev.includes(item.name)
                              ? prev.filter((a) => a !== item.name)
                              : [...prev, item.name]
                          )
                        }
                        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border p-3.5 text-center transition ${
                          active
                            ? "border-brand-primary bg-night-bg ring-2 ring-brand-primary/20"
                            : "border-brand-border bg-brand-bg/40 hover:border-brand-primary/40"
                        }`}
                      >
                        <span className="text-2xl" aria-hidden="true">
                          {item.emoji}
                        </span>
                        <span className="text-[11px] font-bold text-brand-ink">
                          {item.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Type of place — Segmented Control */}
              <div className="border-t border-brand-border/70 pt-5">
                <h3 className="font-jakarta text-sm font-bold text-brand-ink">
                  Type of place
                </h3>
                <div className="mt-3 grid grid-cols-4 rounded-2xl border border-brand-border bg-brand-bg/50 p-1">
                  {(
                    [
                      { id: "all", label: "Any" },
                      { id: "hotel", label: "Hotel" },
                      { id: "shortlet", label: "Shortlet" },
                      { id: "apartment", label: "Apartment" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraftType(opt.id)}
                      className={`cursor-pointer rounded-xl py-2.5 text-xs font-bold transition ${
                        draftType === opt.id
                          ? "bg-white text-brand-ink shadow-xs ring-1 ring-brand-primary/30"
                          : "text-brand-muted hover:text-brand-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price Range Histogram */}
              <div className="border-t border-brand-border/70 pt-5">
                <h3 className="font-jakarta text-sm font-bold text-brand-ink">
                  Price range (10am–4pm Day Stay)
                </h3>
                <p className="mt-0.5 text-xs text-brand-muted">
                  Transparent Naira rates, no hidden fees.
                </p>

                {/* Live Histogram Bars */}
                <div className="mt-4 flex h-16 items-end gap-1.5 px-2">
                  {histogramBars.map((bar, idx) => (
                    <div
                      key={idx}
                      className={`flex-1 rounded-t-md transition-all ${
                        bar.inRange ? "bg-brand-primary" : "bg-brand-border/70"
                      }`}
                      style={{ height: `${bar.heightPct}%` }}
                    />
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-brand-muted">
                      Minimum (₦)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      step={1000}
                      value={draftMinPrice}
                      onChange={(e) =>
                        setDraftMinPrice(Math.max(0, Number(e.target.value)))
                      }
                      className="mt-1 w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 text-sm font-bold text-brand-ink outline-none focus:border-brand-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-brand-muted">
                      Maximum (₦)
                    </label>
                    <input
                      type="number"
                      min={5000}
                      max={100000}
                      step={1000}
                      value={draftMaxPrice}
                      onChange={(e) =>
                        setDraftMaxPrice(Math.max(5000, Number(e.target.value)))
                      }
                      className="mt-1 w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 text-sm font-bold text-brand-ink outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Lagos Area */}
              <div className="border-t border-brand-border/70 pt-5">
                <h3 className="font-jakarta text-sm font-bold text-brand-ink">
                  Lagos Area
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {["All", ...areas].map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setDraftArea(a)}
                      className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        draftArea === a
                          ? "bg-brand-primary text-white"
                          : "border border-brand-border bg-brand-bg/50 text-brand-ink"
                      }`}
                    >
                      {a === "All" ? "All Lagos" : a}
                    </button>
                  ))}
                </div>
              </div>

              {/* All Amenities */}
              <div className="border-t border-brand-border/70 pt-5">
                <h3 className="font-jakarta text-sm font-bold text-brand-ink">
                  All Amenities
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {AMENITY_CATALOG.map((am) => {
                    const active = draftAmenities.includes(am);
                    return (
                      <button
                        key={am}
                        type="button"
                        onClick={() =>
                          setDraftAmenities((prev) =>
                            prev.includes(am)
                              ? prev.filter((x) => x !== am)
                              : [...prev, am]
                          )
                        }
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "bg-brand-primary text-white"
                            : "border border-brand-border bg-brand-bg/50 text-brand-ink"
                        }`}
                      >
                        {active && <CheckCircleIcon className="h-3.5 w-3.5" />}
                        {am}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-brand-border/80 px-6 py-4">
              <button
                type="button"
                onClick={clearAllFilters}
                className="cursor-pointer text-xs font-bold text-brand-ink underline underline-offset-2"
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={applyFilters}
                className="cursor-pointer rounded-full bg-brand-ink px-6 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-brand-primary"
              >
                Show {draftPreviewCount}{" "}
                {draftPreviewCount === 1 ? "stay" : "stays"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
