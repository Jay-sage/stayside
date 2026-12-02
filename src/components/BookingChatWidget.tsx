"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { CheckCircleIcon, PinIcon, VerifiedBadgeIcon } from "@/components/Icons";

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  media_url: string | null;
  was_redacted: boolean;
  created_at: string;
}

export function BookingChatWidget({
  hotelId,
  hotelName,
  isSignedIn,
  onStartVoipCall,
}: {
  hotelId: string;
  hotelName: string;
  isSignedIn: boolean;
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

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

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

  // Subscribe to Supabase Realtime for instant new messages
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
          setMessages((prev) =>
            prev.some((m) => m.id === next.id) ? prev : [...prev, next]
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, open]);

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

  return (
    <div className="mt-4 w-full">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 cursor-pointer rounded-xl border border-brand-primary/30 bg-night-bg px-3.5 py-2.5 text-xs font-bold text-brand-primary transition hover:bg-brand-primary hover:text-white"
        >
          {open ? "Hide Host Chat" : "Message Host"}
        </button>

        {isSignedIn && onStartVoipCall && (
          <button
            type="button"
            onClick={() => {
              if (conversationId) {
                onStartVoipCall(conversationId);
              } else {
                setOpen(true);
              }
            }}
            className="cursor-pointer rounded-xl bg-brand-accent px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:opacity-90"
            title="Secure in-app audio call via StaySide"
          >
            Call Host
          </button>
        )}
      </div>

      {open && (
        <div className="dark-card-surface mt-3 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-md">
          {/* Header & Anti-Circumvention Trust Shield Banner */}
          <div className="border-b border-brand-border/80 bg-brand-bg/60 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-jakarta text-xs font-extrabold text-brand-ink">
                Chat with {hotelName}
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  isConfirmed
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-day-bg text-day-text"
                }`}
              >
                {isConfirmed ? "Booking Confirmed · Unlocked" : "Pre-Booking Protected"}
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
                  onChange={(e) => setInput(e.target.value)}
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
