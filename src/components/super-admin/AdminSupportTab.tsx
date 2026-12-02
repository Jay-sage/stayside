"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateSupportTicketStatusAction } from "@/app/actions/super-admin";
import { MessageIcon } from "@/components/Icons";

export interface SupportTicketRow {
  id: string;
  external_id: string | null;
  channel: "web" | "whatsapp" | "email" | "contact_form";
  requester_name: string;
  requester_email: string | null;
  requester_phone: string | null;
  subject: string;
  last_message: string | null;
  status: "open" | "pending" | "resolved";
  chatwoot_url: string | null;
  updated_at: string;
}

function channelStyle(channel: SupportTicketRow["channel"]) {
  if (channel === "whatsapp") {
    return { label: "WhatsApp", cls: "bg-emerald-50 text-emerald-700" };
  }
  if (channel === "email") {
    return { label: "Email", cls: "bg-purple-50 text-purple-700" };
  }
  if (channel === "contact_form") {
    return { label: "Contact Form", cls: "bg-day-bg text-day-text" };
  }
  return { label: "Web Chat", cls: "bg-night-bg text-brand-primary" };
}

export function AdminSupportTab({
  tickets,
  chatwootBaseUrl,
}: {
  tickets: SupportTicketRow[];
  chatwootBaseUrl: string | null;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "open" | "resolved">("open");
  const [busyId, setBusyId] = useState<string | null>(null);

  const visible = tickets.filter((t) => {
    if (filter === "all") return true;
    if (filter === "open") return t.status !== "resolved";
    return t.status === "resolved";
  });

  async function handleStatus(
    ticketId: string,
    next: "open" | "resolved"
  ) {
    setBusyId(ticketId);
    await updateSupportTicketStatusAction(ticketId, next);
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {/* Header + Chatwoot Omnichannel Bridge */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
        <div>
          <div className="flex items-center gap-2">
            <MessageIcon className="h-4 w-4 text-brand-primary" />
            <h2 className="font-jakarta text-base font-extrabold text-brand-ink">
              Support Desk (Chatwoot + WhatsApp + Web)
            </h2>
          </div>
          <p className="mt-1 text-xs text-brand-muted">
            Unified inbox for guest &amp; partner WhatsApp, Web Live Chat, and
            Email tickets synced via Chatwoot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chatwootBaseUrl ? (
            <a
              href={chatwootBaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-brand-primary px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-brand-primary-hover"
            >
              Open Chatwoot Live Inbox ↗
            </a>
          ) : (
            <span className="rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
              Set NEXT_PUBLIC_CHATWOOT_BASE_URL in Vercel to link live inbox
            </span>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-1.5">
        {(["open", "resolved", "all"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === f
                ? "bg-brand-primary text-white"
                : "bg-white text-brand-muted hover:text-brand-ink"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Tickets Feed */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_2px_20px_rgba(23,36,58,0.05)]">
        {visible.length === 0 ? (
          <div className="p-10 text-center text-xs text-brand-muted">
            No {filter === "all" ? "" : filter} support tickets yet. Connect
            your Chatwoot webhook to{" "}
            <code className="rounded bg-brand-bg px-1.5 py-0.5">
              /api/webhooks/chatwoot
            </code>{" "}
            to mirror WhatsApp &amp; Web chats here automatically.
          </div>
        ) : (
          <div className="divide-y divide-brand-border/70">
            {visible.map((t) => {
              const ch = channelStyle(t.channel);
              return (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${ch.cls}`}
                      >
                        {ch.label}
                      </span>
                      <span className="font-bold text-brand-ink">
                        {t.requester_name}
                      </span>
                      <span className="text-brand-muted">· {t.subject}</span>
                    </div>
                    {t.last_message && (
                      <p className="line-clamp-2 text-brand-muted">
                        {t.last_message}
                      </p>
                    )}
                    <p className="text-[11px] text-brand-muted">
                      {[t.requester_phone, t.requester_email]
                        .filter(Boolean)
                        .join(" · ") || "No contact info"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {t.chatwoot_url && (
                      <a
                        href={t.chatwoot_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-brand-border px-3 py-1.5 text-[11px] font-semibold text-brand-ink hover:bg-brand-bg"
                      >
                        Reply in Chatwoot ↗
                      </a>
                    )}
                    {t.status !== "resolved" ? (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => handleStatus(t.id, "resolved")}
                        className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Mark Resolved
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => handleStatus(t.id, "open")}
                        className="cursor-pointer rounded-lg border border-brand-border px-3 py-1.5 text-[11px] font-semibold text-brand-ink hover:bg-brand-bg disabled:opacity-50"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
