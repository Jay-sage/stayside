export const AMENITY_CATALOG = [
  "Free Wi-Fi",
  "Pool Access",
  "Free Breakfast",
  "Coffee & Tea",
  "Workspace",
  "24/7 Power",
  "Inverter / Solar",
  "Full Kitchen",
  "Washing Machine",
  "Balcony View",
  "Estate Security",
  "PS5 / Game Lounge",
  "Free Parking",
  "Air Conditioning",
  "Gym Access",
  "Restaurant & Bar",
] as const;

export type AmenityName = (typeof AMENITY_CATALOG)[number];
