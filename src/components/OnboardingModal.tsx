"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { PinIcon, SunIcon } from "@/components/Icons";
import {
  OPEN_LOCATION_PICKER_EVENT,
  readUserLocation,
  saveUserLocation,
  type PreferredStayType,
} from "@/lib/location";

const ONBOARD_KEY = "stayside_onboarded_v2";

const LAGOS_AREAS = ["Lekki", "Victoria Island", "Ikoyi", "Ikeja", "All"];

const STAY_OPTIONS: { id: PreferredStayType; label: string }[] = [
  { id: "all", label: "All Stays" },
  { id: "shortlet", label: "Shortlets" },
  { id: "hotel", label: "Hotels" },
  { id: "apartment", label: "Apartments" },
];

export function OnboardingModal() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [selectedArea, setSelectedArea] = useState<string>("All");
  const [stayType, setStayType] = useState<PreferredStayType>("all");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const host = window.location.hostname.toLowerCase();
      const isInternalOrAdmin =
        host.startsWith("admin-") ||
        host.startsWith("admin.") ||
        pathname.startsWith("/admin") ||
        pathname.startsWith("/host") ||
        pathname.startsWith("/hotel") ||
        pathname.startsWith("/messages") ||
        pathname.startsWith("/login") ||
        pathname.startsWith("/signup");

      const existing = readUserLocation();
      if (existing) {
        setSelectedArea(existing.area);
        setStayType(existing.stayType);
      }
      const seen = window.localStorage.getItem(ONBOARD_KEY);
      if (!seen && !isInternalOrAdmin) setOpen(true);
    } catch {
      // ignore
    }

    const onOpenPicker = () => {
      const existing = readUserLocation();
      if (existing) {
        setSelectedArea(existing.area);
        setStayType(existing.stayType);
      }
      setGeoError(null);
      setOpen(true);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        markSeen();
        setOpen(false);
      }
    };

    window.addEventListener(OPEN_LOCATION_PICKER_EVENT, onOpenPicker);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_LOCATION_PICKER_EVENT, onOpenPicker);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pathname]);

  function markSeen() {
    try {
      window.localStorage.setItem(ONBOARD_KEY, "1");
    } catch {
      // ignore
    }
  }

  function handleConfirmArea() {
    markSeen();
    saveUserLocation({
      area: selectedArea,
      stayType,
      label: selectedArea === "All" ? "All Lagos" : `${selectedArea}, Lagos`,
    });
    setOpen(false);
  }

  function handleUseGps() {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError("Location isn't supported on this browser—pick a Lagos area below.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        markSeen();
        saveUserLocation({
          area: "All",
          stayType,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "Near You",
        });
        setLocating(false);
        setOpen(false);
      },
      () => {
        setLocating(false);
        setGeoError("Location permission denied—just pick your Lagos area below.");
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  function handleSkip() {
    markSeen();
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-location-title"
      onClick={handleSkip}
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="dark-card-surface relative w-full max-w-md overflow-hidden rounded-[28px] bg-white p-6 shadow-2xl sm:p-7"
      >
        <button
          type="button"
          aria-label="Close location picker"
          onClick={handleSkip}
          className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-brand-bg text-brand-muted transition hover:bg-brand-border/60 hover:text-brand-ink"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Top Badge & Headline */}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-day-bg px-3 py-1 text-[11px] font-bold text-day-text">
            <SunIcon className="h-3.5 w-3.5" />
            Stays, On Your Terms.
          </span>
          <h2
            id="onboarding-location-title"
            className="mt-3 font-jakarta text-xl font-extrabold tracking-tight text-brand-ink sm:text-2xl"
          >
            Where in Lagos do you need a stay?
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-brand-muted">
            Pick your area or use GPS to see the closest hotels, shortlets &amp;
            apartments (10am–4pm).
          </p>
        </div>

        {/* 1-Tap GPS Button */}
        <button
          type="button"
          disabled={locating}
          onClick={handleUseGps}
          className="mt-5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-brand-primary/30 bg-night-bg px-4 py-3 text-xs font-bold text-brand-primary transition hover:bg-brand-primary hover:text-white disabled:opacity-60"
        >
          <PinIcon className="h-4 w-4" />
          <span>
            {locating ? "Finding your location..." : "Use My Current Location"}
          </span>
        </button>

        {geoError && (
          <p className="mt-2 text-center text-[11px] font-medium text-brand-accent">
            {geoError}
          </p>
        )}

        {/* Lagos Area Quick Picker */}
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Or choose a Lagos area
          </p>
          <div className="flex flex-wrap gap-2">
            {LAGOS_AREAS.map((area) => {
              const active = selectedArea === area;
              return (
                <button
                  key={area}
                  type="button"
                  onClick={() => setSelectedArea(area)}
                  className={`cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    active
                      ? "bg-brand-primary text-white shadow-xs"
                      : "border border-brand-border bg-brand-bg/60 text-brand-ink hover:border-brand-primary/40"
                  }`}
                >
                  {area === "All" ? "All Lagos" : area}
                </button>
              );
            })}
          </div>
        </div>

        {/* What are you looking for? */}
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            What are you looking for?
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STAY_OPTIONS.map((opt) => {
              const active = stayType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStayType(opt.id)}
                  className={`cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                    active
                      ? "bg-brand-ink text-white"
                      : "border border-brand-border bg-brand-bg/50 text-brand-ink hover:border-brand-primary/40"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={handleConfirmArea}
          className="mt-6 w-full cursor-pointer rounded-full bg-brand-primary py-3.5 text-sm font-bold text-white shadow-[0_8px_24px_rgba(36,87,214,0.28)] transition hover:bg-brand-primary-hover"
        >
          Show Stays Near Me →
        </button>

        <button
          type="button"
          onClick={handleSkip}
          className="mt-3 block w-full cursor-pointer text-center text-xs font-medium text-brand-muted hover:text-brand-ink"
        >
          Browse all of Lagos
        </button>
      </div>
    </div>
  );
}
