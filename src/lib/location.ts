"use client";

export type PreferredStayType = "all" | "hotel" | "shortlet" | "apartment";

export interface UserLocationPref {
  area: string; // "All" or Lagos area name e.g. "Lekki"
  stayType: PreferredStayType;
  lat?: number;
  lng?: number;
  label: string; // e.g. "Near You" or "Lekki, Lagos" or "All Lagos"
}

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
