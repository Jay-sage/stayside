export type UserRole = "guest" | "hotel_admin" | "super_admin";
export type PresenceStatus = "online" | "away" | "offline";
export type PropertyType = "hotel" | "shortlet" | "apartment";
export type HotelStatus = "pending" | "approved" | "suspended";
export type HotelPlan = "free" | "paid";
export type BookingType = "night" | "day";
export type BookingStatus =
  | "pending_payment"
  | "requested"
  | "confirmed"
  | "declined"
  | "cancelled"
  | "completed"
  | "expired";

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  created_at: string;
}

export interface Hotel {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  area: string;
  address: string;
  description: string;
  photos: string[];
  phone: string;
  whatsapp: string;
  check_in_time: string;
  check_out_time: string;
  day_start: string;
  day_end: string;
  status: HotelStatus;
  plan: HotelPlan;
  commission_rate: number;
  amenities?: string[];
  lat?: number | null;
  lng?: number | null;
  parent_hotel_id?: string | null;
  branch_label?: string | null;
  property_type?: PropertyType;
  house_rules?: string | null;
  checkin_instructions?: string | null;
  weekend_day_price_ngn?: number | null;
  weekly_discount_pct?: number | null;
  is_verified?: boolean;
  verification_date?: string | null;
  caution_deposit_ngn?: number;
  response_time_minutes?: number | null;
  inquiry_to_booking_conversion_rate?: number | null;
  created_at: string;
}

export type EscrowStatus = "HELD" | "RELEASED" | "DISPUTED" | "REFUNDED";
export type DepositStatus = "NONE" | "HELD" | "RELEASED" | "DISPUTED" | "FORFEITED";

export interface EscrowLedgerRow {
  id: string;
  booking_id: string;
  hotel_id: string;
  guest_user_id: string | null;
  booking_amount_ngn: number;
  caution_deposit_ngn: number;
  escrow_status: EscrowStatus;
  deposit_status: DepositStatus;
  checkin_confirmed_at: string | null;
  auto_release_at: string | null;
  payout_released_at: string | null;
  deposit_window_ends_at: string | null;
  damage_evidence_urls: string[];
  dispute_notes: string | null;
}

/**
 * Conversion-weighted search ranking score.
 * Rewards physically inspected listings, high ratings, fast host response times,
 * and strong inquiry-to-booking conversion (pushing down hosts with high message
 * volume but zero on-platform bookings).
 */
export function computeListingRankScore(
  hotel: Pick<
    Hotel,
    | "is_verified"
    | "response_time_minutes"
    | "inquiry_to_booking_conversion_rate"
  >,
  avgRating = 4.7
): number {
  const verifiedBoost = hotel.is_verified !== false ? 25 : 0;
  const ratingScore = Math.max(0, Math.min(5, avgRating)) * 8; // up to 40
  const respMins = hotel.response_time_minutes ?? 30;
  const speedScore = Math.max(0, 15 - Math.min(15, respMins / 10)); // up to 15
  const convRate = hotel.inquiry_to_booking_conversion_rate ?? 0.35;
  const conversionScore = Math.max(0, Math.min(1, convRate)) * 20; // up to 20
  return verifiedBoost + ratingScore + speedScore + conversionScore;
}

export interface DatePriceOverride {
  id: string;
  hotel_id: string;
  date: string;
  day_price_ngn: number | null;
  is_blocked: boolean;
}

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  exp_month: string;
  exp_year: string;
  bank: string;
  cardholder_name: string;
  created_at: string;
}

export interface RoomType {
  id: string;
  hotel_id: string;
  name: string;
  description: string;
  night_price_ngn: number;
  day_price_ngn: number | null;
  capacity: number;
  total_rooms: number;
  day_rooms_per_day: number;
  photos: string[];
  amenities?: string[];
  created_at: string;
}

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface HotelReview {
  id: string;
  hotel_id: string;
  booking_id: string;
  guest_user_id: string;
  guest_name: string;
  rating: number;
  comment: string;
  stay_type: BookingType;
  status: ReviewStatus;
  created_at: string;
}

export interface EligibleReviewBooking {
  id: string;
  booking_type: BookingType;
  check_in_date: string;
}

export function formatPropertyType(type?: PropertyType | null): string {
  if (type === "shortlet") return "Shortlet";
  if (type === "apartment") return "Apartment";
  return "Hotel";
}

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

export function formatTimeShort(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = Number(mStr ?? "0");
  const period = h >= 12 ? "pm" : "am";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour12}${period}` : `${hour12}:${String(m).padStart(2, "0")}${period}`;
}
