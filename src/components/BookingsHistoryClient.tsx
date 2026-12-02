"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmGuestCheckinAction } from "@/app/actions/escrow";
import { ChevronLeftIcon, CalendarIcon, ClockIcon, PinIcon } from "@/components/Icons";
import { buildWhatsAppUrl } from "@/lib/phone";
import { formatNaira, formatTimeShort } from "@/types/database";

export interface BookingOrderItem {
  id: string;
  booking_type: string;
  check_in_date: string;
  check_out_date: string | null;
  amount_ngn: number;
  status: string;
  created_at: string;
  notes: string | null;
  hotel_name: string;
  hotel_slug: string;
  hotel_area: string;
  hotel_address?: string;
  hotel_lat?: number | null;
  hotel_lng?: number | null;
  hotel_photo: string;
  hotel_whatsapp: string;
  checkin_instructions?: string | null;
  day_start: string;
  day_end: string;
  room_name: string;
  payment_status: string | null;
  payment_reference: string | null;
  escrow_status?: string | null;
  deposit_status?: string | null;
  caution_deposit_ngn?: number;
  checkin_confirmed_at?: string | null;
}

function getCountdownBadge(dateIso: string): string {
  const today = new Date();
  const target = new Date(`${dateIso}T00:00:00`);
  const diffDays = Math.ceil(
    (target.getTime() - new Date(today.toDateString()).getTime()) /
      (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays > 1 && diffDays < 30) return `In ${diffDays} days`;
  if (diffDays >= 30) return `In ${Math.round(diffDays / 30)} mo`;
  return "Upcoming";
}

type TabKey = "all" | "active" | "completed" | "closed";

function statusStyle(status: string): { label: string; cls: string } {
  switch (status) {
    case "confirmed":
      return { label: "Confirmed", cls: "bg-emerald-50 text-emerald-700" };
    case "requested":
      return { label: "Requested", cls: "bg-night-bg text-brand-primary" };
    case "pending_payment":
      return { label: "Pending Payment", cls: "bg-day-bg text-day-text" };
    case "completed":
      return { label: "Completed", cls: "bg-brand-ink text-white" };
    case "declined":
      return { label: "Declined", cls: "bg-red-50 text-red-700" };
    case "cancelled":
      return { label: "Cancelled", cls: "bg-red-50 text-red-700" };
    case "expired":
      return { label: "Expired", cls: "bg-brand-bg text-brand-muted" };
    default:
      return { label: status, cls: "bg-brand-bg text-brand-ink" };
  }
}

export function BookingsHistoryClient({
  orders,
}: {
  orders: BookingOrderItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("all");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [escrowMsg, setEscrowMsg] = useState<string | null>(null);

  async function handleConfirmCheckin(bookingId: string) {
    setConfirmingId(bookingId);
    setEscrowMsg(null);
    const res = await confirmGuestCheckinAction(bookingId);
    setConfirmingId(null);
    if (!res.ok) {
      setEscrowMsg(res.error ?? "Could not confirm check-in.");
      return;
    }
    setEscrowMsg(
      "Check-in confirmed! Escrow payout will auto-release to the host in 24 hours if no issue is reported."
    );
    router.refresh();
  }

  const filtered = useMemo(() => {
    if (tab === "all") return orders;
    if (tab === "active") {
      return orders.filter((o) =>
        ["pending_payment", "requested", "confirmed"].includes(o.status)
      );
    }
    if (tab === "completed") {
      return orders.filter((o) => o.status === "completed");
    }
    return orders.filter((o) =>
      ["declined", "cancelled", "expired"].includes(o.status)
    );
  }, [orders, tab]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      active: orders.filter((o) =>
        ["pending_payment", "requested", "confirmed"].includes(o.status)
      ).length,
      completed: orders.filter((o) => o.status === "completed").length,
      closed: orders.filter((o) =>
        ["declined", "cancelled", "expired"].includes(o.status)
      ).length,
    }),
    [orders]
  );

  const nextTrip = useMemo(() => {
    const active = orders.filter((o) =>
      ["confirmed", "requested", "pending_payment"].includes(o.status)
    );
    return active[0] ?? null;
  }, [orders]);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-5 pb-16 md:py-10">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/account"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-border bg-white text-brand-ink transition hover:bg-brand-bg"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </Link>
        <h1 className="font-jakarta text-xl font-extrabold text-brand-ink">
          Trips &amp; Bookings
        </h1>
        <span className="w-10 text-right text-xs font-semibold text-brand-muted">
          {orders.length}
        </span>
      </div>

      {/* Airbnb-style Featured Upcoming Trip Hero + Check-in Timeline */}
      {nextTrip && (
        <div className="mb-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-jakarta text-base font-extrabold text-brand-ink">
              {nextTrip.hotel_area}
            </h2>
            <span className="rounded-full bg-night-bg px-3 py-1 text-[11px] font-bold text-brand-primary">
              Next Stay
            </span>
          </div>

          {/* Big Rounded Trip Hero Card */}
          <div className="dark-card-surface flex flex-col overflow-hidden rounded-3xl border border-brand-border/80 bg-white shadow-[0_8px_36px_rgba(23,36,58,0.08)] sm:flex-row">
            <div className="relative h-48 w-full shrink-0 overflow-hidden bg-brand-bg sm:h-auto sm:w-64">
              {nextTrip.hotel_photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={nextTrip.hotel_photo}
                  alt={nextTrip.hotel_name}
                  className="h-full w-full object-cover"
                />
              )}
              <span className="absolute top-3 left-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-extrabold text-[#17243A] shadow-sm">
                {getCountdownBadge(nextTrip.check_in_date)}
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <Link
                  href={`/hotels/${nextTrip.hotel_slug}`}
                  className="font-jakarta text-xl font-extrabold text-brand-ink hover:text-brand-primary"
                >
                  {nextTrip.hotel_name}
                </Link>
                <p className="mt-1 text-xs font-medium text-brand-muted">
                  {nextTrip.check_in_date}
                  {nextTrip.check_out_date ? ` – ${nextTrip.check_out_date}` : ""}{" "}
                  · {nextTrip.room_name}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border/70 pt-4">
                <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-brand-muted">
                  <PinIcon className="h-3.5 w-3.5 shrink-0 text-brand-primary" />
                  <span className="truncate">
                    {nextTrip.hotel_address || `${nextTrip.hotel_area}, Lagos`}
                  </span>
                </p>

                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${
                    nextTrip.hotel_lat && nextTrip.hotel_lng
                      ? `${nextTrip.hotel_lat},${nextTrip.hotel_lng}`
                      : encodeURIComponent(
                          `${nextTrip.hotel_name}, ${nextTrip.hotel_area}, Lagos`
                        )
                  }`}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 rounded-full bg-brand-bg px-4 py-2 text-xs font-bold text-brand-ink transition hover:bg-brand-primary hover:text-white"
                >
                  Getting there ↗
                </a>
              </div>
            </div>
          </div>

          {/* Vertical Check-In Timeline Row */}
          <div className="flex items-stretch gap-4 pl-2">
            <div className="flex flex-col items-center">
              <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-full bg-brand-bg font-jakarta text-[10px] font-extrabold text-brand-ink ring-1 ring-brand-border">
                <span>
                  {new Date(`${nextTrip.check_in_date}T00:00:00`).toLocaleDateString(
                    "en-NG",
                    { weekday: "short" }
                  )}
                </span>
                <span className="text-xs leading-none text-brand-primary">
                  {new Date(`${nextTrip.check_in_date}T00:00:00`).getDate()}
                </span>
              </div>
              <div className="mt-1.5 w-0.5 flex-1 rounded-full bg-brand-border" />
            </div>

            <div className="dark-card-surface flex-1 rounded-2xl border border-brand-border/80 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-day-bg text-day-text">
                    <ClockIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-jakarta text-sm font-bold text-brand-ink">
                      Check in from {formatTimeShort(nextTrip.day_start)}
                      {nextTrip.booking_type === "day"
                        ? ` – ${formatTimeShort(nextTrip.day_end)}`
                        : ""}
                    </p>
                    <p className="text-xs text-brand-muted">
                      {nextTrip.checkin_instructions ||
                        "Present your booking reference at reception or message the host on WhatsApp."}
                    </p>
                  </div>
                </div>
                {nextTrip.hotel_whatsapp && (
                  <a
                    href={buildWhatsAppUrl(
                      nextTrip.hotel_whatsapp,
                      `Hi ${nextTrip.hotel_name}, I have a Stayside booking (#${nextTrip.id.slice(0, 8).toUpperCase()}) for ${nextTrip.check_in_date}.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700"
                  >
                    WhatsApp Host
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Order Status Tabs */}
      <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { key: "all", label: `All (${counts.all})` },
            { key: "active", label: `Active (${counts.active})` },
            { key: "completed", label: `Completed (${counts.completed})` },
            { key: "closed", label: `Cancelled (${counts.closed})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`shrink-0 cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === item.key
                ? "bg-brand-primary text-white shadow-xs"
                : "bg-brand-bg text-brand-muted hover:text-brand-ink"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-brand-bg p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-primary shadow-xs">
            <CalendarIcon className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-sm font-bold text-brand-ink">
            No bookings in this tab yet
          </h2>
          <p className="mt-1 text-xs text-brand-muted">
            Your Lagos night and day stays will appear here like orders so you can track every reservation.
          </p>
          <Link
            href="/hotels"
            className="mt-5 inline-flex rounded-full bg-brand-primary px-6 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-primary-hover"
          >
            Explore Hotels
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const st = statusStyle(order.status);
            const shortRef = order.id.slice(0, 8).toUpperCase();
            const bookedOn = new Date(order.created_at).toLocaleDateString("en-NG", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
            const stayText =
              order.booking_type === "day"
                ? `Day Stay (${formatTimeShort(order.day_start)}–${formatTimeShort(order.day_end)}) · ${order.check_in_date}`
                : `Night Stay · ${order.check_in_date} → ${order.check_out_date}`;

            const waUrl = buildWhatsAppUrl(
              order.hotel_whatsapp,
              `Hello ${order.hotel_name}, following up on my Stayside booking #${shortRef} (${order.room_name}, ${stayText}).`
            );

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl bg-white p-4 shadow-[0_4px_26px_rgba(23,36,58,0.07)]"
              >
                {/* Order Meta Row */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/70 pb-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-brand-ink">
                      #{shortRef}
                    </span>
                    <span className="text-brand-muted">· Booked {bookedOn}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {order.payment_status && (
                      <span className="rounded-full bg-brand-bg px-2.5 py-0.5 text-[11px] font-medium capitalize text-brand-muted">
                        Pay: {order.payment_status}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.cls}`}
                    >
                      {st.label}
                    </span>
                  </div>
                </div>

                {/* Hotel & Room Details */}
                <div className="flex items-center gap-3.5">
                  {order.hotel_photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={order.hotel_photo}
                      alt={order.hotel_name}
                      className="h-20 w-24 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/hotels/${order.hotel_slug}`}
                        className="truncate text-sm font-bold text-brand-ink hover:text-brand-primary"
                      >
                        {order.hotel_name}
                      </Link>
                      <span className="shrink-0 text-sm font-bold text-brand-primary">
                        {formatNaira(order.amount_ngn)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-brand-ink">
                      {order.room_name} · {order.hotel_area}
                    </p>
                    <p className="text-xs text-brand-muted">{stayText}</p>
                  </div>
                </div>

                {/* Escrow & Caution Deposit Trust Bar */}
                {(order.status === "confirmed" ||
                  order.status === "completed" ||
                  order.escrow_status) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-bg/70 px-3 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-brand-ink">
                        🛡️ Escrow:{" "}
                        <span className="text-brand-primary">
                          {order.escrow_status ?? "HELD"}
                        </span>
                      </span>
                      {(order.caution_deposit_ngn ?? 0) > 0 && (
                        <span className="text-brand-muted">
                          · Caution Deposit ({formatNaira(order.caution_deposit_ngn ?? 0)}):{" "}
                          <strong className="text-brand-ink">
                            {order.deposit_status ?? "HELD"}
                          </strong>
                        </span>
                      )}
                    </div>
                    {order.status === "confirmed" && !order.checkin_confirmed_at && (
                      <button
                        type="button"
                        disabled={confirmingId === order.id}
                        onClick={() => handleConfirmCheckin(order.id)}
                        className="cursor-pointer rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {confirmingId === order.id
                          ? "Confirming..."
                          : "Confirm Check-in"}
                      </button>
                    )}
                    {order.checkin_confirmed_at && (
                      <span className="font-semibold text-emerald-700">
                        ✓ Check-in confirmed (24h payout window)
                      </span>
                    )}
                  </div>
                )}

                {escrowMsg && confirmingId === null && (
                  <p className="mt-2 text-[11px] font-medium text-emerald-700">
                    {escrowMsg}
                  </p>
                )}

                {/* Order Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-brand-border/70 pt-3">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-brand-border px-3.5 py-1.5 text-xs font-semibold text-brand-ink transition hover:bg-brand-bg"
                  >
                    WhatsApp Hotel
                  </a>
                  <Link
                    href={`/hotels/${order.hotel_slug}`}
                    className="rounded-full bg-brand-primary px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-primary-hover"
                  >
                    Book Again
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
