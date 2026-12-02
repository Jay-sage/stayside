"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateHostPricingAndRulesAction } from "@/app/actions/hotel-admin";
import {
  BookingsInboxTab,
  type HotelAdminBooking,
} from "@/components/hotel-admin/BookingsInboxTab";
import { HostPresenceControl } from "@/components/hotel-admin/HostPresenceControl";
import { PartnerCalendarTab } from "@/components/hotel-admin/PartnerCalendarTab";
import { PartnerTeamTab } from "@/components/hotel-admin/PartnerTeamTab";
import { RoomsManagerTab } from "@/components/hotel-admin/RoomsManagerTab";
import type { PartnerMemberRow } from "@/app/actions/partner-team";
import { HotelProfileTab } from "@/components/hotel-admin/SettingsAndBlackoutsTabs";
import {
  BuildingIcon,
  CalendarIcon,
  ClockIcon,
  HomeIcon,
  UserIcon,
  VerifiedBadgeIcon,
} from "@/components/Icons";
import {
  formatNaira,
  formatPropertyType,
  type DatePriceOverride,
  type Hotel,
  type PresenceStatus,
  type RoomType,
} from "@/types/database";

type HostTab = "today" | "calendar" | "bookings" | "units" | "team" | "profile";

const HOST_NAV: { id: HostTab; label: string; icon: typeof HomeIcon }[] = [
  { id: "today", label: "Host Today", icon: HomeIcon },
  { id: "calendar", label: "Pricing Calendar", icon: CalendarIcon },
  { id: "bookings", label: "Guests & Deposits", icon: ClockIcon },
  { id: "units", label: "My Units", icon: BuildingIcon },
  { id: "team", label: "Team / Hosts", icon: UserIcon },
  { id: "profile", label: "Listing & Photos", icon: UserIcon },
];

export function ShortletHostDashboardClient({
  listing,
  allListings,
  hasHotelListings,
  ownerName,
  ownerAvatarUrl,
  ownerPresence,
  rooms,
  bookings,
  priceOverrides,
  teamMembers = [],
  privateGateCode,
  todayIso,
}: {
  listing: Hotel;
  allListings: Hotel[];
  hasHotelListings: boolean;
  ownerName: string;
  ownerAvatarUrl: string | null;
  ownerPresence: PresenceStatus;
  rooms: RoomType[];
  bookings: HotelAdminBooking[];
  priceOverrides: DatePriceOverride[];
  teamMembers?: PartnerMemberRow[];
  privateGateCode: string | null;
  todayIso: string;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<HostTab>("today");
  const [houseRules, setHouseRules] = useState(listing.house_rules ?? "");
  const [checkinInstructions, setCheckinInstructions] = useState(
    listing.checkin_instructions ?? ""
  );
  const [savingRules, startSavingRules] = useTransition();
  const [rulesSaved, setRulesSaved] = useState(false);

  const firstName = ownerName.trim().split(/\s+/)[0] || "Host";

  const metrics = useMemo(() => {
    const arrivalsToday = bookings.filter(
      (b) => b.check_in_date === todayIso && b.status === "confirmed"
    ).length;
    const pendingRequests = bookings.filter((b) => b.status === "requested").length;
    const depositsHeldCount = bookings.filter(
      (b) => b.deposit_status === "HELD" || (b.status === "completed" && b.deposit_status !== "RELEASED")
    ).length;
    const escrowHeldTotal = bookings
      .filter((b) => b.status === "confirmed")
      .reduce((sum, b) => sum + b.amount_ngn, 0);

    return {
      arrivalsToday,
      pendingRequests,
      depositsHeldCount,
      escrowHeldTotal,
    };
  }, [bookings, todayIso]);

  function handleSaveRules(e: React.FormEvent) {
    e.preventDefault();
    setRulesSaved(false);
    startSavingRules(async () => {
      const res = await updateHostPricingAndRulesAction({
        hotelId: listing.id,
        houseRules,
        checkinInstructions,
      });
      if (res.ok) {
        setRulesSaved(true);
        router.refresh();
      }
    });
  }

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#FDF8F4] dark:bg-[#090E1A]">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        {/* Left Studio Rail — Warm Tangerine Identity for Shortlet / Apartment Hosts */}
        <aside className="hidden w-64 shrink-0 border-r border-brand-border/80 bg-white p-5 lg:block">
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-day-bg px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-[#FF7138] uppercase">
                Shortlet Host Studio
              </span>
              <span className="text-[10px] font-semibold text-brand-muted">
                {formatPropertyType(listing.property_type)}
              </span>
            </div>

            {allListings.length > 1 ? (
              <select
                aria-label="Switch shortlet listing"
                value={listing.id}
                onChange={(e) => router.push(`/host?unit=${e.target.value}`)}
                className="mt-2.5 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-bg/70 px-3 py-2 font-jakarta text-xs font-bold text-brand-ink outline-none focus:border-[#FF7138]"
              >
                {allListings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.area}
                  </option>
                ))}
              </select>
            ) : (
              <h2 className="mt-2 truncate font-jakarta text-sm font-extrabold text-brand-ink">
                {listing.name}
              </h2>
            )}
          </div>

          <HostPresenceControl
            ownerName={ownerName}
            initialAvatarUrl={ownerAvatarUrl}
            initialStatus={ownerPresence}
          />

          <nav className="space-y-1">
            {HOST_NAV.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                    active
                      ? "bg-[#FF7138]/12 text-[#FF7138]"
                      : "text-brand-muted hover:bg-brand-bg hover:text-brand-ink"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.id === "bookings" && metrics.pendingRequests > 0 && (
                    <span className="rounded-full bg-[#FF7138] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {metrics.pendingRequests}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 space-y-2 border-t border-brand-border/70 pt-4 text-xs">
            <Link
              href={`/hotels/${listing.slug}`}
              className="block rounded-xl bg-brand-bg px-3 py-2 font-semibold text-brand-ink transition hover:bg-[#FF7138]/10 hover:text-[#FF7138]"
            >
              View Live Listing ↗
            </Link>
            {hasHotelListings && (
              <Link
                href="/hotel"
                className="block rounded-xl border border-brand-primary/30 bg-night-bg px-3 py-2 font-semibold text-brand-primary transition hover:bg-brand-primary hover:text-white"
              >
                Switch to Hotel Portal →
              </Link>
            )}
            <Link
              href="/messages"
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-xl bg-brand-bg px-3 py-2 font-semibold text-brand-ink transition hover:bg-[#FF7138]/10 hover:text-[#FF7138]"
            >
              Messages &amp; Calls ↗
            </Link>
          </div>
        </aside>

        {/* Main Host Studio Workspace */}
        <div className="min-w-0 flex-1 p-5 sm:p-8">
          {/* Mobile Tab Strip */}
          <div className="mb-5 flex items-center gap-2 overflow-x-auto pb-1 lg:hidden">
            {HOST_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`shrink-0 cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  activeTab === item.id
                    ? "bg-[#FF7138] text-white"
                    : "bg-white text-brand-muted"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {activeTab === "today" && (
            <div className="space-y-6">
              {/* Studio Welcome Banner */}
              <div className="dark-card-surface rounded-3xl border border-[#FF7138]/20 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-day-bg px-2.5 py-0.5 text-[11px] font-bold text-[#FF7138]">
                        <VerifiedBadgeIcon className="h-3.5 w-3.5" />
                        Shortlet &amp; Apartment Host
                      </span>
                      <span className="text-xs text-brand-muted">
                        {listing.area}, Lagos
                      </span>
                    </div>
                    <h1 className="mt-2 font-jakarta text-2xl font-extrabold text-brand-ink">
                      {listing.name}
                    </h1>
                    <p className="mt-0.5 text-xs font-semibold text-brand-muted">
                      Representative: <span className="text-brand-ink">{ownerName}</span> ({firstName}) · {listing.area}, Lagos
                    </p>
                    <p className="mt-1 text-xs text-brand-muted">
                      Manage your entire-place bookings, automated{" "}
                      {formatNaira(listing.caution_deposit_ngn ?? 50000)} caution
                      deposits, and post-booking gate codes in one place.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("calendar")}
                    className="cursor-pointer rounded-full bg-[#FF7138] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-90"
                  >
                    Open Pricing Calendar
                  </button>
                </div>

                {/* 4 Host-Centric KPI Tiles */}
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl bg-brand-bg/70 p-3.5">
                    <p className="text-[11px] font-semibold text-brand-muted">
                      Arrivals Today
                    </p>
                    <p className="mt-1 font-jakarta text-2xl font-extrabold text-brand-ink">
                      {metrics.arrivalsToday}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-brand-bg/70 p-3.5">
                    <p className="text-[11px] font-semibold text-brand-muted">
                      Pending Requests
                    </p>
                    <p className="mt-1 font-jakarta text-2xl font-extrabold text-[#FF7138]">
                      {metrics.pendingRequests}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-brand-bg/70 p-3.5">
                    <p className="text-[11px] font-semibold text-brand-muted">
                      Escrow Payouts Held
                    </p>
                    <p className="mt-1 font-jakarta text-xl font-extrabold text-brand-primary">
                      {formatNaira(metrics.escrowHeldTotal)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-brand-bg/70 p-3.5">
                    <p className="text-[11px] font-semibold text-brand-muted">
                      Caution Deposits Active
                    </p>
                    <p className="mt-1 font-jakarta text-2xl font-extrabold text-emerald-700">
                      {metrics.depositsHeldCount}
                    </p>
                  </div>
                </div>
              </div>

              {/* Caution Deposit & Gate Access Quick Controls */}
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Shield Card */}
                <div className="dark-card-surface rounded-3xl border border-brand-border/80 bg-white p-5 shadow-xs">
                  <h2 className="font-jakarta text-base font-extrabold text-brand-ink">
                    🛡️ Caution Deposit &amp; Damage Shield
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                    Every guest pays a refundable{" "}
                    <strong className="text-brand-ink">
                      {formatNaira(listing.caution_deposit_ngn ?? 50000)}
                    </strong>{" "}
                    caution deposit held by StaySide Escrow. After checkout, tap{" "}
                    <strong>No Damage</strong> to trigger an instant refund or{" "}
                    <strong>Report Damage</strong> within 48 hrs.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("bookings")}
                      className="cursor-pointer rounded-full bg-brand-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-primary"
                    >
                      Inspect Checkouts &amp; Deposits →
                    </button>
                  </div>
                  {privateGateCode && (
                    <div className="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[11px] text-emerald-900">
                      <strong>Protected Gate / Wi-Fi Access:</strong>{" "}
                      {privateGateCode}
                      <p className="mt-0.5 text-[10px] text-emerald-700">
                        Hidden publicly — auto-unlocked only for guests with a
                        confirmed booking.
                      </p>
                    </div>
                  )}
                </div>

                {/* House Rules & Check-in Instructions Editor */}
                <form
                  onSubmit={handleSaveRules}
                  className="dark-card-surface space-y-3 rounded-3xl border border-brand-border/80 bg-white p-5 shadow-xs"
                >
                  <h2 className="font-jakarta text-base font-extrabold text-brand-ink">
                    House Rules &amp; Check-In Instructions
                  </h2>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-brand-muted">
                      House Rules (no smoking, visitor policy, quiet hours)
                    </label>
                    <textarea
                      rows={2}
                      value={houseRules}
                      onChange={(e) => setHouseRules(e.target.value)}
                      placeholder="No parties or loud music after 10pm. Valid ID required at gate."
                      className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 text-xs text-brand-ink outline-none focus:border-[#FF7138]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-brand-muted">
                      Check-in Instructions (shown after booking confirmation)
                    </label>
                    <textarea
                      rows={2}
                      value={checkinInstructions}
                      onChange={(e) => setCheckinInstructions(e.target.value)}
                      placeholder="Show booking code at estate gate; smart lock PIN sent 1 hour before arrival."
                      className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 text-xs text-brand-ink outline-none focus:border-[#FF7138]"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    {rulesSaved ? (
                      <span className="text-xs font-semibold text-emerald-700">
                        Saved ✓
                      </span>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      disabled={savingRules}
                      className="cursor-pointer rounded-full bg-[#FF7138] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      {savingRules ? "Saving..." : "Save Rules"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {activeTab === "calendar" && (
            <PartnerCalendarTab
              hotel={listing}
              rooms={rooms}
              initialOverrides={priceOverrides}
              todayIso={todayIso}
            />
          )}

          {activeTab === "bookings" && <BookingsInboxTab bookings={bookings} />}

          {activeTab === "units" && (
            <RoomsManagerTab hotelId={listing.id} rooms={rooms} />
          )}

          {activeTab === "team" && (
            <PartnerTeamTab
              hotelId={listing.id}
              companyName={listing.name}
              members={teamMembers}
            />
          )}

          {activeTab === "profile" && (
            <HotelProfileTab
              hotel={listing}
              site={null}
              rootDomain={
                process.env.NEXT_PUBLIC_ROOT_DOMAIN || "stayside.ng"
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
