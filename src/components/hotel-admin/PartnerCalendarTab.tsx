"use client";

import { useMemo, useState, useTransition } from "react";
import {
  updateHostPricingAndRulesAction,
  upsertDatePriceOverrideAction,
} from "@/app/actions/hotel-admin";
import {
  formatNaira,
  type DatePriceOverride,
  type Hotel,
  type RoomType,
} from "@/types/database";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function toIsoDate(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function PartnerCalendarTab({
  hotel,
  rooms,
  initialOverrides,
  todayIso,
}: {
  hotel: Hotel;
  rooms: RoomType[];
  initialOverrides: DatePriceOverride[];
  todayIso: string;
}) {
  const initialBaseDay = useMemo(() => {
    const prices = rooms
      .map((r) => r.day_price_ngn ?? r.night_price_ngn)
      .filter((p) => p > 0);
    return prices.length > 0 ? Math.min(...prices) : 5000;
  }, [rooms]);

  const now = new Date(`${todayIso}T00:00:00`);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [settingsTab, setSettingsTab] = useState<"pricing" | "availability">(
    "pricing"
  );

  const [overridesMap, setOverridesMap] = useState<
    Record<string, { day_price_ngn: number | null; is_blocked: boolean }>
  >(() => {
    const map: Record<
      string,
      { day_price_ngn: number | null; is_blocked: boolean }
    > = {};
    for (const o of initialOverrides) {
      map[o.date] = {
        day_price_ngn: o.day_price_ngn,
        is_blocked: o.is_blocked,
      };
    }
    return map;
  });

  const [weekendPrice, setWeekendPrice] = useState<string>(
    hotel.weekend_day_price_ngn ? String(hotel.weekend_day_price_ngn) : ""
  );
  const [weeklyDiscount, setWeeklyDiscount] = useState<string>(
    String(hotel.weekly_discount_pct ?? 0)
  );
  const [customDatePrice, setCustomDatePrice] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    "en-NG",
    { month: "long", year: "numeric" }
  );

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  function getEffectivePrice(iso: string): number {
    const ov = overridesMap[iso];
    if (ov?.day_price_ngn) return ov.day_price_ngn;
    const dow = new Date(`${iso}T00:00:00`).getDay();
    const isWeekend = dow === 5 || dow === 6; // Fri / Sat
    if (isWeekend && Number(weekendPrice) > 0) {
      return Number(weekendPrice);
    }
    return initialBaseDay;
  }

  function handleSelectDate(iso: string) {
    setSelectedIso(iso);
    const ov = overridesMap[iso];
    setCustomDatePrice(ov?.day_price_ngn ? String(ov.day_price_ngn) : "");
    setStatusMsg(null);
  }

  function handleSaveDateOverride(nextBlocked?: boolean) {
    const current = overridesMap[selectedIso];
    const isBlocked =
      nextBlocked !== undefined ? nextBlocked : Boolean(current?.is_blocked);
    const parsedPrice = customDatePrice.trim() ? Number(customDatePrice) : null;

    startTransition(async () => {
      const res = await upsertDatePriceOverrideAction({
        hotelId: hotel.id,
        date: selectedIso,
        dayPriceNgn: parsedPrice,
        isBlocked,
      });
      if (res.ok) {
        setOverridesMap((prev) => ({
          ...prev,
          [selectedIso]: { day_price_ngn: parsedPrice, is_blocked: isBlocked },
        }));
        setStatusMsg(`Saved settings for ${selectedIso}.`);
      } else {
        setStatusMsg(res.error ?? "Could not save date override.");
      }
    });
  }

  function handleSaveGlobalPricing(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateHostPricingAndRulesAction({
        hotelId: hotel.id,
        weekendDayPriceNgn: weekendPrice.trim() ? Number(weekendPrice) : null,
        weeklyDiscountPct: Number(weeklyDiscount) || 0,
      });
      setStatusMsg(
        res.ok
          ? "Base weekend pricing & discounts saved."
          : res.error ?? "Could not update pricing."
      );
    });
  }

  const selectedOverride = overridesMap[selectedIso];
  const selectedIsBlocked = Boolean(selectedOverride?.is_blocked);

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-12">
      {/* LEFT: Full-Month Interactive Pricing Calendar (Airbnb Screen 1) */}
      <div className="dark-card-surface rounded-3xl border border-brand-border/80 bg-white p-5 shadow-xs xl:col-span-8 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-jakarta text-xl font-extrabold text-brand-ink">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-brand-border text-xs font-bold text-brand-ink hover:bg-brand-bg"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                setViewYear(now.getFullYear());
                setViewMonth(now.getMonth());
              }}
              className="cursor-pointer rounded-full border border-brand-border px-3.5 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-bg"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-brand-border text-xs font-bold text-brand-ink hover:bg-brand-bg"
            >
              ›
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-bold uppercase tracking-wider text-brand-muted">
          {WEEKDAYS.map((w, i) => (
            <div key={i} className="py-1">
              {w}
            </div>
          ))}
        </div>

        {/* Month Grid */}
        <div className="grid grid-cols-7 overflow-hidden rounded-2xl border border-brand-border/80">
          {cells.map((day, idx) => {
            if (!day) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="h-20 border-r border-b border-brand-border/60 bg-brand-bg/30 sm:h-24"
                />
              );
            }

            const iso = toIsoDate(viewYear, viewMonth, day);
            const isPast = iso < todayIso;
            const isSelected = iso === selectedIso;
            const ov = overridesMap[iso];
            const isBlocked = Boolean(ov?.is_blocked);
            const effectivePrice = getEffectivePrice(iso);

            return (
              <button
                key={iso}
                type="button"
                onClick={() => handleSelectDate(iso)}
                className={`relative flex h-20 cursor-pointer flex-col justify-between border-r border-b border-brand-border/60 p-2 text-left transition sm:h-24 sm:p-2.5 ${
                  isSelected
                    ? "z-10 bg-night-bg/60 ring-2 ring-brand-primary ring-inset"
                    : isBlocked
                    ? "bg-red-50/60 dark:bg-red-950/30"
                    : isPast
                    ? "bg-brand-bg/50 opacity-65"
                    : "bg-white hover:bg-brand-bg/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-jakarta text-xs font-bold ${
                      iso === todayIso
                        ? "flex h-6 w-6 items-center justify-center rounded-full bg-brand-primary text-white"
                        : "text-brand-ink"
                    }`}
                  >
                    {day}
                  </span>
                  {ov?.day_price_ngn && !isBlocked && (
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                  )}
                </div>

                <span
                  className={`truncate font-jakarta text-[11px] font-bold sm:text-xs ${
                    isBlocked
                      ? "text-red-600 line-through"
                      : "text-brand-ink/85"
                  }`}
                >
                  {isBlocked ? "Blocked" : formatNaira(effectivePrice)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: Settings Panel (Pricing & Availability — Airbnb Screen 1) */}
      <div className="dark-card-surface space-y-5 rounded-3xl border border-brand-border/80 bg-white p-5 shadow-xs xl:col-span-4 sm:p-6">
        <div>
          <h3 className="font-jakarta text-lg font-extrabold text-brand-ink">
            Settings
          </h3>
          <p className="mt-0.5 text-xs text-brand-muted">
            Apply to all 10am–4pm day stays, or click any date on the left to
            customize it.
          </p>
        </div>

        {/* Pricing | Availability Sub-Tabs */}
        <div className="flex items-center gap-5 border-b border-brand-border/80">
          {(["pricing", "availability"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSettingsTab(t)}
              className={`relative cursor-pointer pb-2.5 text-xs font-bold capitalize transition ${
                settingsTab === t
                  ? "text-brand-ink"
                  : "text-brand-muted hover:text-brand-ink"
              }`}
            >
              {t}
              {settingsTab === t && (
                <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-brand-primary" />
              )}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-night-bg px-3.5 py-2.5 text-xs font-semibold text-brand-primary">
            {statusMsg}
          </div>
        )}

        {settingsTab === "pricing" ? (
          <div className="space-y-4">
            {/* Selected Date Override Box */}
            <div className="rounded-2xl border border-brand-primary/30 bg-night-bg/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  Selected Date · {selectedIso}
                </span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSaveDateOverride(!selectedIsBlocked)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    selectedIsBlocked
                      ? "bg-emerald-600 text-white"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {selectedIsBlocked ? "Unblock date" : "Block date"}
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <input
                  type="number"
                  min={1000}
                  step={500}
                  value={customDatePrice}
                  onChange={(e) => setCustomDatePrice(e.target.value)}
                  placeholder={`Default (${formatNaira(getEffectivePrice(selectedIso))})`}
                  className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-bold text-brand-ink outline-none focus:border-brand-primary"
                />
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSaveDateOverride()}
                  className="shrink-0 cursor-pointer rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-primary-hover disabled:opacity-60"
                >
                  Save
                </button>
              </div>
            </div>

            {/* Global Base & Weekend Pricing */}
            <form onSubmit={handleSaveGlobalPricing} className="space-y-3">
              <div className="rounded-2xl border border-brand-border p-4">
                <p className="text-[11px] font-semibold text-brand-muted">
                  Base Day Rate (from Rooms)
                </p>
                <p className="mt-1 font-jakarta text-2xl font-extrabold text-brand-ink">
                  {formatNaira(initialBaseDay)}
                </p>
              </div>

              <div className="rounded-2xl border border-brand-border p-4">
                <label className="block text-[11px] font-semibold text-brand-muted">
                  Custom Weekend Price (Fri–Sat) ₦
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={weekendPrice}
                  onChange={(e) => setWeekendPrice(e.target.value)}
                  placeholder="Optional e.g. 12000"
                  className="mt-1.5 w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 font-jakarta text-lg font-extrabold text-brand-ink outline-none focus:border-brand-primary"
                />
              </div>

              <div className="rounded-2xl border border-brand-border p-4">
                <label className="block text-[11px] font-semibold text-brand-muted">
                  Multi-Day / Weekly Discount (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={weeklyDiscount}
                  onChange={(e) => setWeeklyDiscount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3 py-2 font-jakarta text-lg font-extrabold text-brand-ink outline-none focus:border-brand-primary"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full cursor-pointer rounded-full bg-brand-ink py-3 text-xs font-bold text-white transition hover:bg-brand-primary disabled:opacity-60"
              >
                {isPending ? "Saving..." : "Save Pricing Settings"}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-brand-border p-4">
              <p className="text-xs font-bold text-brand-ink">
                Selected Date: {selectedIso}
              </p>
              <p className="mt-1 text-xs text-brand-muted">
                Status:{" "}
                <strong
                  className={
                    selectedIsBlocked ? "text-red-600" : "text-emerald-600"
                  }
                >
                  {selectedIsBlocked
                    ? "Blocked for Day Stays"
                    : "Available (10am–4pm)"}
                </strong>
              </p>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleSaveDateOverride(!selectedIsBlocked)}
                className={`mt-3 w-full cursor-pointer rounded-full py-2.5 text-xs font-bold text-white transition ${
                  selectedIsBlocked
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {selectedIsBlocked
                  ? "Re-open This Date"
                  : "Block This Date"}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-brand-muted">
              Tip: Click any date on the calendar grid to toggle availability or
              set surge pricing for festive Lagos weekends.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
