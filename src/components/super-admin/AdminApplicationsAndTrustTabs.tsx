"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  approveAndVerifyPartnerAction,
  resolveDepositDisputeAction,
  unmuteUserChatAction,
  updateHotelStatusAction,
} from "@/app/actions/super-admin";
import { VerifiedBadgeIcon } from "@/components/Icons";
import {
  formatNaira,
  formatPropertyType,
  type Hotel,
} from "@/types/database";

export interface AdminFlagRow {
  id: string;
  user_id: string;
  hotel_name: string;
  original_message: string;
  matched_rules: string[];
  strike_number: number;
  created_at: string;
}

export interface AdminDisputeRow {
  id: string;
  booking_id: string;
  hotel_name: string;
  caution_deposit_ngn: number;
  deposit_status: string;
  dispute_notes: string | null;
  updated_at: string;
}

export function AdminApplicationsTab({ hotels }: { hotels: Hotel[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingApps = hotels.filter((h) => h.status === "pending");

  async function handleApprove(hotelId: string, verified: boolean) {
    setFeedback(null);
    setBusyId(hotelId);
    const res = await approveAndVerifyPartnerAction(hotelId, verified);
    setBusyId(null);
    setFeedback(
      res.ok
        ? verified
          ? "Partner approved & marked StaySide Verified (Physically Inspected)!"
          : "Partner approved and live (unverified until physical inspection)."
        : res.error ?? "Failed to approve partner."
    );
    router.refresh();
  }

  async function handleReject(hotelId: string) {
    setFeedback(null);
    setBusyId(hotelId);
    const res = await updateHotelStatusAction(hotelId, "suspended");
    setBusyId(null);
    setFeedback(
      res.ok
        ? "Partner application rejected / suspended."
        : res.error ?? "Could not reject application."
    );
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-jakarta text-base font-extrabold text-brand-ink">
              Partner Applications Queue
            </h2>
            <p className="mt-0.5 text-xs text-brand-muted">
              Review newly submitted Hotels, Shortlets &amp; Serviced Apartments
              before they go live on Stayside.
            </p>
          </div>
          <span className="rounded-full bg-day-bg px-3 py-1 text-xs font-extrabold text-day-text">
            {pendingApps.length} pending review
          </span>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-night-bg px-4 py-2.5 text-xs font-semibold text-brand-primary">
          {feedback}
        </div>
      )}

      {pendingApps.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
          <p className="font-jakarta text-sm font-bold text-brand-ink">
            All caught up!
          </p>
          <p className="mt-1 text-xs text-brand-muted">
            No pending partner applications right now. New submissions from{" "}
            <code className="rounded bg-brand-bg px-1.5 py-0.5">/partner</code>{" "}
            will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingApps.map((app) => (
            <div
              key={app.id}
              className="rounded-2xl border border-brand-border/80 bg-white p-5 shadow-[0_2px_20px_rgba(23,36,58,0.05)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-4">
                  {app.photos?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={app.photos[0]}
                      alt={app.name}
                      className="h-20 w-24 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-xl bg-brand-bg text-xs font-bold text-brand-muted">
                      No Photo
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-jakarta text-base font-extrabold text-brand-ink">
                        {app.name}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          app.property_type === "shortlet" ||
                          app.property_type === "apartment"
                            ? "bg-day-bg text-[#FF7138]"
                            : "bg-night-bg text-brand-primary"
                        }`}
                      >
                        {formatPropertyType(app.property_type)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-brand-ink">
                      {app.area}, Lagos · {app.address}
                    </p>
                    <p className="text-xs text-brand-muted">
                      WhatsApp: <strong>{app.whatsapp}</strong> · Phone:{" "}
                      <strong>{app.phone}</strong> · Submitted{" "}
                      {new Date(app.created_at).toLocaleDateString("en-NG", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                    {app.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-brand-muted">
                        {app.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleApprove(app.id, true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#FF7138] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50"
                  >
                    <VerifiedBadgeIcon className="h-3.5 w-3.5 text-white" />
                    Approve &amp; Verify
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleApprove(app.id, false)}
                    className="cursor-pointer rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-primary-hover disabled:opacity-50"
                  >
                    Approve Only
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleReject(app.id)}
                    className="cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminTrustTab({
  flags,
  disputes,
}: {
  flags: AdminFlagRow[];
  disputes: AdminDisputeRow[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleUnmute(userId: string) {
    setBusyId(userId);
    setMsg(null);
    const res = await unmuteUserChatAction(userId);
    setBusyId(null);
    setMsg(res.ok ? "User unmuted and strikes reset to 0." : res.error ?? "Failed.");
    router.refresh();
  }

  async function handleResolve(ledgerId: string, decision: "RELEASED" | "FORFEITED") {
    setBusyId(ledgerId);
    setMsg(null);
    const res = await resolveDepositDisputeAction(ledgerId, decision);
    setBusyId(null);
    setMsg(
      res.ok
        ? decision === "RELEASED"
          ? "Dispute resolved: Caution deposit refunded to guest."
          : "Dispute resolved: Caution deposit awarded to host."
        : res.error ?? "Failed."
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-xl bg-night-bg px-4 py-2.5 text-xs font-semibold text-brand-primary">
          {msg}
        </div>
      )}

      {/* Caution Deposit Disputes */}
      <div className="rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
        <h2 className="font-jakarta text-sm font-extrabold text-brand-ink">
          Caution Deposit Damage Disputes ({disputes.length})
        </h2>
        {disputes.length === 0 ? (
          <p className="mt-3 text-xs text-brand-muted">
            No open caution deposit disputes right now.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-brand-border/70">
            {disputes.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <p className="font-bold text-brand-ink">
                    {d.hotel_name} · Deposit {formatNaira(d.caution_deposit_ngn)}
                  </p>
                  <p className="mt-0.5 text-brand-muted">
                    {d.dispute_notes || "Damage reported by host"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleResolve(d.id, "RELEASED")}
                    className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Refund Guest
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleResolve(d.id, "FORFEITED")}
                    className="cursor-pointer rounded-lg bg-brand-ink px-3 py-1.5 text-[11px] font-bold text-white hover:bg-brand-primary disabled:opacity-50"
                  >
                    Award to Host
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Anti-Circumvention Flags */}
      <div className="rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
        <h2 className="font-jakarta text-sm font-extrabold text-brand-ink">
          Anti-Circumvention Strike Logs ({flags.length})
        </h2>
        {flags.length === 0 ? (
          <p className="mt-3 text-xs text-brand-muted">
            No blocked off-platform contact attempts logged yet.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-brand-border/70">
            {flags.map((f) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-brand-ink">
                    {f.hotel_name} · Strike {f.strike_number}/3
                  </p>
                  <p className="mt-0.5 truncate text-brand-muted">
                    &ldquo;{f.original_message}&rdquo;
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-red-600">
                    Matched: {f.matched_rules.join(", ")}
                  </p>
                </div>
                {f.strike_number >= 3 && (
                  <button
                    type="button"
                    disabled={busyId === f.user_id}
                    onClick={() => handleUnmute(f.user_id)}
                    className="shrink-0 cursor-pointer rounded-lg border border-brand-border px-3 py-1.5 text-[11px] font-bold text-brand-ink hover:bg-brand-bg disabled:opacity-50"
                  >
                    Unmute User
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
