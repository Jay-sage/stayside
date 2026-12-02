"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  CheckCircleIcon,
  MessageIcon,
  PhoneIcon,
  PinIcon,
  VerifiedBadgeIcon,
} from "@/components/Icons";
import type { PresenceStatus } from "@/types/database";

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  media_url: string | null;
  was_redacted: boolean;
  created_at: string;
}

export interface HostPresenceView {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  status: PresenceStatus;
}

function presenceMeta(status: PresenceStatus) {
  switch (status) {
    case "online":
      return {
        label: "Online",
        dot: "bg-emerald-500",
        pill: "bg-emerald-50 text-emerald-700",
      };
    case "away":
      return {
        label: "Away",
        dot: "bg-amber-400",
        pill: "bg-amber-50 text-amber-800",
      };
    default:
      return {
        label: "Offline",
        dot: "bg-slate-400",
        pill: "bg-slate-100 text-slate-600",
      };
  }
}

export function BookingChatWidget({
  hotelId,
  hotelName,
  isSignedIn,
  initialHostPresence,
  onStartVoipCall,
}: {
  hotelId: string;
  hotelName: string;
  isSignedIn: boolean;
  initialHostPresence?: HostPresenceView | null;
  onStartVoipCall?: (conversationId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [strikes, setStrikes] = useState(0);
  const [chatMuted, setChatMuted] = useState(false);
  const [privateDetails, setPrivateDetails] = useState<{
    exact_address: string;
    gate_code: string | null;
    host_direct_phone: string | null;
  } | null>(null);

  const [hostPresence, setHostPresence] = useState<HostPresenceView>(
    initialHostPresence ?? {
      userId: "",
      displayName: hotelName,
      avatarUrl: null,
      status: "online",
    }
  );

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [peerTypingName, setPeerTypingName] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);
  const chatChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Subscribe to live host Online / Away / Offline status updates
  useEffect(() => {
    if (!hostPresence.userId) return;
    const supabase = createClient();
    const presenceChannel = supabase
      .channel(`host-presence-${hostPresence.userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "host_presence",
          filter: `user_id=eq.${hostPresence.userId}`,
        },
        (payload) => {
          const row = payload.new as {
            display_name?: string;
            avatar_url?: string | null;
            status?: PresenceStatus;
          };
          if (row) {
            setHostPresence((prev) => ({
              ...prev,
              displayName: row.display_name ?? prev.displayName,
              avatarUrl: row.avatar_url !== undefined ? row.avatar_url : prev.avatarUrl,
              status: row.status ?? prev.status,
            }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
    };
  }, [hostPresence.userId]);

  useEffect(() => {
    if (!open || !isSignedIn) return;
    let active = true;
    setLoading(true);

    fetch(`/api/messages?hotelId=${encodeURIComponent(hotelId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.conversation?.id) {
          setConversationId(data.conversation.id);
          setMessages(data.messages ?? []);
          setIsConfirmed(Boolean(data.isConfirmed));
          setStrikes(data.strikes ?? 0);
          setChatMuted(Boolean(data.chatMuted));
          setPrivateDetails(data.privateDetails ?? null);
          setCurrentUserId(data.currentUserId ?? null);
          if (data.hostPresence) {
            setHostPresence(data.hostPresence);
          }
        } else if (data.error) {
          setWarning(data.error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, isSignedIn, hotelId]);

  // Subscribe to Supabase Realtime for instant new messages + live typing broadcast
  useEffect(() => {
    if (!conversationId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`stayside-chat-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const next = payload.new as ChatMessage;
          setPeerTypingName(null);
          setMessages((prev) =>
            prev.some((m) => m.id === next.id) ? prev : [...prev, next]
          );
        }
      )
      .on("broadcast", { event: "typing" }, (payload) => {
        const senderId = payload.payload?.userId as string | undefined;
        const senderName = (payload.payload?.name as string | undefined) || hotelName;
        if (!senderId || senderId === currentUserId) return;

        setPeerTypingName(senderName);
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          setPeerTypingName(null);
        }, 2600);
      })
      .subscribe();

    chatChannelRef.current = channel;

    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      chatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [conversationId, currentUserId, hotelName]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, peerTypingName, open]);

  function handleInputChange(value: string) {
    setInput(value);
    const now = Date.now();
    if (
      chatChannelRef.current &&
      currentUserId &&
      value.trim().length > 0 &&
      now - lastTypingSentRef.current > 1200
    ) {
      lastTypingSentRef.current = now;
      chatChannelRef.current.send({
        type: "broadcast",
        event: "typing",
        payload: {
          userId: currentUserId,
          name:
            currentUserId === hostPresence.userId
              ? hostPresence.displayName || hotelName
              : "Guest",
        },
      });
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationId || !input.trim() || sending || chatMuted) return;

    setWarning(null);
    setSending(true);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, body: input.trim() }),
      });
      const data = await res.json();

      if (!res.ok) {
        setWarning(data.error ?? "Could not send message.");
        if (typeof data.strikes === "number") setStrikes(data.strikes);
        if (data.muted) setChatMuted(true);
        return;
      }

      setInput("");
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id)
            ? prev
            : [...prev, data.message]
        );
      }
    } finally {
      setSending(false);
    }
  }

  const pm = presenceMeta(hostPresence.status);
  const hostInitials =
    (hostPresence.displayName || hotelName)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "H";

  return (
    <div className="mt-4 w-full">
      {/* Host Mini Profile Bar (Avatar + Live Online/Away/Offline Status) */}
      <div className="mb-2.5 flex items-center justify-between gap-2.5 rounded-xl border border-brand-border/80 bg-brand-bg/50 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative h-8 w-8 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-brand-primary font-jakarta text-[11px] font-extrabold text-white">
              {hostPresence.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={hostPresence.avatarUrl}
                  alt={hostPresence.displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{hostInitials}</span>
              )}
            </div>
            <span
              className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${pm.dot}`}
              title={`Host is ${pm.label}`}
            />
          </div>
          <div className="min-w-0">
            <p className="truncate font-jakarta text-xs font-bold text-brand-ink">
              {hostPresence.displayName || hotelName}
            </p>
            <p className="text-[10px] text-brand-muted">
              Verified Host
            </p>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${pm.pill}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${pm.dot}`} />
          {pm.label}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <a
          href={`/messages?hotelId=${encodeURIComponent(hotelId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-brand-primary/30 bg-night-bg px-3.5 py-2.5 text-xs font-bold text-brand-primary transition hover:bg-brand-primary hover:text-white"
        >
          <MessageIcon className="h-3.5 w-3.5" />
          <span>Message Host</span>
        </a>

        <a
          href={`/messages?hotelId=${encodeURIComponent(hotelId)}&call=1`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-accent px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:opacity-90"
          title="Open secure in-app audio call in new tab"
        >
          <PhoneIcon className="h-3.5 w-3.5" />
          <span>Call Host</span>
        </a>
      </div>

      {open && (
        <div className="dark-card-surface mt-3 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-md">
          {/* Header & Anti-Circumvention Trust Shield Banner */}
          <div className="border-b border-brand-border/80 bg-brand-bg/60 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${pm.dot}`} />
                <p className="truncate font-jakarta text-xs font-extrabold text-brand-ink">
                  {hotelName} · {pm.label}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  isConfirmed
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-day-bg text-day-text"
                }`}
              >
                {isConfirmed ? "Confirmed · Unlocked" : "Pre-Booking Protected"}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1 text-[10px] leading-snug text-brand-muted">
              <VerifiedBadgeIcon className="h-3.5 w-3.5 shrink-0 text-[#FF7138]" />
              {isConfirmed
                ? "Exact address, gate code & media sharing are unlocked."
                : "Phone numbers, bank accounts & off-app links are blocked until confirmed to protect your escrow guarantee."}
            </p>
          </div>

          {!isSignedIn ? (
            <div className="p-5 text-center">
              <p className="text-xs font-semibold text-brand-ink">
                Sign in to message or call this host securely
              </p>
              <Link
                href="/login"
                className="mt-3 inline-flex rounded-full bg-brand-primary px-5 py-2 text-xs font-bold text-white"
              >
                Sign in to Chat
              </Link>
            </div>
          ) : (
            <>
              {/* Post-Booking Unlocked Private Details */}
              {isConfirmed && privateDetails && (
                <div className="border-b border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-[11px] text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <p className="flex items-center gap-1 font-bold">
                    <CheckCircleIcon className="h-3.5 w-3.5 text-emerald-600" />
                    Exact Address &amp; Gate Details Unlocked
                  </p>
                  <p className="mt-0.5 flex items-center gap-1">
                    <PinIcon className="h-3 w-3 shrink-0" />
                    {privateDetails.exact_address}
                  </p>
                  {privateDetails.gate_code && (
                    <p className="mt-0.5">
                      <strong>Gate / Access:</strong> {privateDetails.gate_code}
                    </p>
                  )}
                </div>
              )}

              {/* Messages Feed */}
              <div className="max-h-56 space-y-2.5 overflow-y-auto p-3.5">
                {loading ? (
                  <p className="py-6 text-center text-xs text-brand-muted">
                    Loading secure chat...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="py-6 text-center text-xs text-brand-muted">
                    Ask about check-in times, pool access, or Wi-Fi speed before
                    booking.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_id === currentUserId;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            isMine
                              ? "bg-brand-primary text-white"
                              : "bg-brand-bg text-brand-ink"
                          }`}
                        >
                          <p>{m.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Real-Time Typing Indicator */}
                {peerTypingName && (
                  <div className="flex items-center gap-2 text-[11px] font-medium text-brand-muted">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-bg px-2.5 py-1.5">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:300ms]" />
                    </span>
                    <span>{peerTypingName} is typing...</span>
                  </div>
                )}

                <div ref={listEndRef} />
              </div>

              {/* Anti-Circumvention Strike Warning */}
              {warning && (
                <div className="mx-3 mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
                  {warning}
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-brand-border/80 p-2.5"
              >
                <input
                  type="text"
                  value={input}
                  disabled={chatMuted || sending}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder={
                    chatMuted
                      ? "Chat muted (3/3 strikes)"
                      : "Type a message..."
                  }
                  className="min-w-0 flex-1 rounded-full bg-brand-bg px-3.5 py-2 text-xs text-brand-ink outline-none placeholder:text-brand-muted disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={chatMuted || sending || !input.trim()}
                  className="shrink-0 cursor-pointer rounded-full bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-primary-hover disabled:opacity-50"
                >
                  {sending ? "..." : "Send"}
                </button>
              </form>

              {strikes > 0 && !chatMuted && (
                <p className="px-3.5 pb-2.5 text-[10px] font-semibold text-brand-accent">
                  Safety notice: {strikes}/3 off-app contact strikes. At 3
                  strikes, chat is automatically muted.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
