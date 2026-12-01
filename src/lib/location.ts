"use client";

export type PreferredStayType = "all" | "hotel" | "shortlet" | "apartment";

export interface UserLocationPref {
  area: string; // "All" or Lagos area name e.g. "Lekki"
  stayType: PreferredStayType;
  lat?: number;
  lng?: number;
  label: string; // e.g. "Near You" or "Lekki, Lagos" or "All Lagos"
}

export const LAGOS_AREA_COORDS: Record<string, { lat: number; lng: number }> = {
  Lekki: { lat: 6.4474, lng: 3.4723 },
  "Victoria Island": { lat: 6.4281, lng: 3.4219 },
  Ikoyi: { lat: 6.4549, lng: 3.4346 },
  Ikeja: { lat: 6.5833, lng: 3.3562 },
  Yaba: { lat: 6.5095, lng: 3.3711 },
  Surulere: { lat: 6.4969, lng: 3.3566 },
  Ajah: { lat: 6.4698, lng: 3.5852 },
  "Banana Island": { lat: 6.4652, lng: 3.4573 },
};

const LOCATION_KEY = "stayside_location_v1";
export const LOCATION_CHANGE_EVENT = "stayside:location-change";
export const OPEN_LOCATION_PICKER_EVENT = "stayside:open-location-picker";

export function readUserLocation(): UserLocationPref | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCATION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserLocationPref;
  } catch {
    return null;
  }
}

export function saveUserLocation(pref: UserLocationPref): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCATION_KEY, JSON.stringify(pref));
    window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function openLocationPicker(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_LOCATION_PICKER_EVENT));
}

export function getAnchorCoords(
  pref: UserLocationPref | null
): { lat: number; lng: number; isGps: boolean } | null {
  if (!pref) return null;
  if (pref.lat != null && pref.lng != null) {
    return { lat: pref.lat, lng: pref.lng, isGps: true };
  }
  if (pref.area && pref.area !== "All" && LAGOS_AREA_COORDS[pref.area]) {
    const c = LAGOS_AREA_COORDS[pref.area];
    return { lat: c.lat, lng: c.lng, isGps: false };
  }
  return null;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceKm(km: number | null | undefined): string | null {
  if (km == null || !Number.isFinite(km)) return null;
  if (km < 0.2) return "Right nearby";
  if (km < 1) return `${Math.round(km * 1000)} m away`;
  return `${km.toFixed(1)} km away`;
}
