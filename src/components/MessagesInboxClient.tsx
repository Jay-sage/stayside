"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { VoipCallWidget } from "@/components/VoipCallWidget";
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  MessageIcon,
  PhoneIcon,
  PhoneOffIcon,
  PinIcon,
  VerifiedBadgeIcon,
} from "@/components/Icons";
import type { PresenceStatus } from "@/types/database";

export interface InboxConversationSummary {
  id: string;
  hotelId: string;
  hotelName: string;
  hotelSlug: string;
  hotelArea: string;
  hotelPhoto: string;
  peerUserId: string;
  peerName: string;
  peerAvatarUrl: string | null;
  peerStatus: PresenceStatus;
  hostUserId: string;
  updatedAt: string;
  isHost: boolean;
}

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  media_url: string | null;
  was_redacted: boolean;
  created_at: string;
}

function presenceMeta(status: PresenceStatus) {
  if (status === "online") {
    return {
      label: "Online",
      dot: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-700",
    };
  }
  if (status === "away") {
    return {
      label: "Away",
      dot: "bg-amber-400",
      pill: "bg-amber-50 text-amber-800",
    };
  }
  return {
    label: "Offline",
    dot: "bg-slate-400",
    pill: "bg-slate-100 text-slate-600",
  };
}

function playMessagePop() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // Ignore autoplay restriction
  }
}

export function MessagesInboxClient({
  currentUserId,
  currentUserName,
  initialConversations,
  initialHotelId,
  initialConversationId,
  autoStartCall,
}: {
  currentUserId: string;
  currentUserName: string;
  initialConversations: InboxConversationSummary[];
  initialHotelId: string | null;
  initialConversationId: string | null;
  autoStartCall: boolean;
}) {
  const [conversations, setConversations] = useState<InboxConversationSummary[]>(
    initialConversations
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (initialConversationId) return initialConversationId;
    if (initialHotelId) {
      const match = initialConversations.find(
        (c) => c.hotelId === initialHotelId
      );
      if (match) return match.id;
    }
    return initialConversations[0]?.id ?? null;
  });

  // On mobile (< md), toggle cleanly between Conversation List and Full-Screen Chat View
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(
    Boolean(initialConversationId || initialHotelId)
  );
  const [unreadByConv, setUnreadByConv] = useState<Record<string, number>>({});
  const [lastPreviewByConv, setLastPreviewByConv] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{
    conversationId: string;
    senderLabel: string;
    preview: string;
  } | null>(null);

  const [loadingThread, setLoadingThread] = useState(false);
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
  const [peerTypingName, setPeerTypingName] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<{
    conversationId: string;
    peerName: string;
    companyName: string;
    recipientUserId: string;
  } | null>(null);

  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;
  const conversationsRef = useRef<InboxConversationSummary[]>(conversations);
  conversationsRef.current = conversations;

  const autoCallTriggeredRef = useRef(false);
  const listEndRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  );

  function openConversation(convId: string) {
    setSelectedId(convId);
    setMobileShowChat(true);
    setUnreadByConv((prev) => {
      if (!prev[convId]) return prev;
      const next = { ...prev };
      delete next[convId];
      return next;
    });
    if (toast?.conversationId === convId) setToast(null);
  }

  // Global inbox Realtime subscription: moves active chats to TOP, increments unread badge & shows live popup toast!
  useEffect(() => {
    const supabase = createClient();
    const inboxChannel = supabase
      .channel(`stayside-inbox-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const next = payload.new as ChatMessage;
          const convId = next.conversation_id;
          const isMine = next.sender_id === currentUserId;
          const cleanPreview = next.body.replace(/^\[CALL_EVENT:[A-Z]+\]\s*/, "");

          // 1. Move conversation to the TOP of the inbox immediately
          setConversations((prev) => {
            const idx = prev.findIndex((c) => c.id === convId);
            if (idx === -1) return prev;
            const updated = { ...prev[idx], updatedAt: next.created_at };
            return [updated, ...prev.filter((c) => c.id !== convId)];
          });

          setLastPreviewByConv((prev) => ({ ...prev, [convId]: cleanPreview }));

          // 2. If this message is for the currently open thread, append it live
          if (selectedIdRef.current === convId) {
            setPeerTypingName(null);
            setMessages((prev) =>
              prev.some((m) => m.id === next.id) ? prev : [...prev, next]
            );
          } else if (!isMine) {
            // 3. Otherwise increment unread badge, play chime, and pop up a clickable notification banner!
            setUnreadByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? 0) + 1,
            }));
            playMessagePop();
            const conv = conversationsRef.current.find((c) => c.id === convId);
            const senderLabel = conv
              ? conv.isHost
                ? conv.peerName
                : conv.hotelName
              : "New Message";
            setToast({
              conversationId: convId,
              senderLabel,
              preview: cleanPreview,
            });
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            toastTimerRef.current = setTimeout(() => setToast(null), 6000);
          }
        }
      )
      .subscribe();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      supabase.removeChannel(inboxChannel);
    };
  }, [currentUserId]);

  // If opened via /messages?hotelId=... without an existing conversation, create/fetch it
  useEffect(() => {
    if (!initialHotelId || selectedId) return;
    let active = true;
    setLoadingThread(true);
    fetch(`/api/messages?hotelId=${encodeURIComponent(initialHotelId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data.conversation?.id) return;
        const convId = data.conversation.id as string;
        setSelectedId(convId);
        setMobileShowChat(true);
        setMessages(data.messages ?? []);
        setIsConfirmed(Boolean(data.isConfirmed));
        setStrikes(data.strikes ?? 0);
        setChatMuted(Boolean(data.chatMuted));
        setPrivateDetails(data.privateDetails ?? null);
        setConversations((prev) => {
          if (prev.some((c) => c.id === convId)) return prev;
          return [
            {
              id: convId,
              hotelId: initialHotelId,
              hotelName: data.hostPresence?.displayName || "StaySide Host",
              hotelSlug: "",
              hotelArea: "Lagos",
              hotelPhoto: "",
              peerUserId:
                data.conversation.host_user_id === currentUserId
                  ? data.conversation.guest_user_id
                  : data.conversation.host_user_id,
              peerName: data.hostPresence?.displayName || "Host Representative",
              peerAvatarUrl: data.hostPresence?.avatarUrl ?? null,
              peerStatus: data.hostPresence?.status ?? "online",
              hostUserId: data.conversation.host_user_id,
              updatedAt: new Date().toISOString(),
              isHost: data.conversation.host_user_id === currentUserId,
            },
            ...prev,
          ];
        });
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });

    return () => {
      active = false;
    };
  }, [initialHotelId, selectedId, currentUserId]);

  // Load selected conversation thread
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoadingThread(true);
    setWarning(null);
    setPeerTypingName(null);

    fetch(`/api/messages?conversationId=${encodeURIComponent(selectedId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setMessages(data.messages ?? []);
        setIsConfirmed(Boolean(data.isConfirmed));
        setStrikes(data.strikes ?? 0);
        setChatMuted(Boolean(data.chatMuted));
        setPrivateDetails(data.privateDetails ?? null);
        if (data.hostPresence) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === selectedId && !c.isHost
                ? {
                    ...c,
                    peerName: data.hostPresence.displayName || c.peerName,
                    peerAvatarUrl:
                      data.hostPresence.avatarUrl ?? c.peerAvatarUrl,
                    peerStatus: data.hostPresence.status || c.peerStatus,
                  }
                : c
            )
          );
        }

        if (autoStartCall && !autoCallTriggeredRef.current && data.conversation) {
          autoCallTriggeredRef.current = true;
          const isHostUser = data.conversation.host_user_id === currentUserId;
          const targetUserId = isHostUser
            ? data.conversation.guest_user_id
            : data.conversation.host_user_id;
          setActiveCall({
            conversationId: selectedId,
            peerName:
              selectedConv?.peerName ||
              data.hostPresence?.displayName ||
              "Host Representative",
            companyName: selectedConv?.hotelName || "StaySide",
            recipientUserId: targetUserId,
          });
        }
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });

    return () => {
      active = false;
    };
  }, [selectedId, autoStartCall, selectedConv?.hotelName, selectedConv?.peerName, currentUserId]);

  // Realtime typing broadcast for active conversation
  useEffect(() => {
    if (!selectedId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`stayside-chat-${selectedId}`)
      .on("broadcast", { event: "typing" }, (payload) => {
        const senderId = payload.payload?.userId as string | undefined;
        const senderName = (payload.payload?.name as string | undefined) || "Host";
        if (!senderId || senderId === currentUserId) return;
        setPeerTypingName(senderName);
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          setPeerTypingName(null);
        }, 2600);
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [selectedId, currentUserId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, peerTypingName, mobileShowChat]);

  function handleInputChange(val: string) {
    setInput(val);
    const now = Date.now();
    if (
      channelRef.current &&
      val.trim().length > 0 &&
      now - lastTypingSentRef.current > 1200
    ) {
      lastTypingSentRef.current = now;
      channelRef.current.send({
        type: "broadcast",
        event: "typing",
        payload: {
          userId: currentUserId,
          name: selectedConv?.isHost ? currentUserName : currentUserName || "Guest",
        },
      });
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !input.trim() || sending || chatMuted) return;

    setWarning(null);
    setSending(true);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: selectedId, body: input.trim() }),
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
        // Also float this conversation to the top immediately
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === selectedId);
          if (idx <= 0) return prev;
          const updated = { ...prev[idx], updatedAt: data.message.created_at };
          return [updated, ...prev.filter((c) => c.id !== selectedId)];
        });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-hidden md:px-6 md:py-6">
      {/* Live In-App Incoming Message Popup Toast */}
      {toast && (
        <button
          type="button"
          onClick={() => openConversation(toast.conversationId)}
          className="fixed top-4 right-4 left-4 z-50 mx-auto flex max-w-sm cursor-pointer items-center gap-3 rounded-2xl border border-brand-primary/30 bg-[#0F1A30] px-4 py-3 text-left text-white shadow-2xl transition hover:scale-[1.01] sm:left-auto"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-primary text-white">
            <MessageIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-jakarta text-xs font-extrabold text-[#FFD33C]">
              New message · {toast.senderLabel}
            </p>
            <p className="truncate text-xs text-white/90">{toast.preview}</p>
          </div>
          <span className="shrink-0 text-[10px] font-bold text-white/70">
            Open →
          </span>
        </button>
      )}

      <div className="dark-card-surface flex h-[100dvh] w-full flex-col overflow-hidden bg-white md:h-[calc(100vh-116px)] md:flex-row md:rounded-3xl md:border md:border-brand-border md:shadow-[0_8px_40px_rgba(23,36,58,0.08)]">
        {/* LEFT PANE: Conversations List (Full-screen on mobile when list view is active) */}
        <aside
          className={`${
            mobileShowChat ? "hidden md:flex" : "flex"
          } h-full w-full shrink-0 flex-col border-brand-border/80 bg-brand-bg/40 md:w-80 md:border-r`}
        >
          <div className="flex items-center justify-between border-b border-brand-border/80 px-5 py-4">
            <div className="flex items-center gap-2">
              <MessageIcon className="h-5 w-5 text-brand-primary" />
              <h1 className="font-jakarta text-base font-extrabold text-brand-ink">
                Messages
              </h1>
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-brand-muted">
              {conversations.length}
            </span>
          </div>

          {conversations.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-xs font-semibold text-brand-ink">
                No conversations yet
              </p>
              <p className="mt-1 text-[11px] text-brand-muted">
                Open any Lagos hotel or shortlet and tap Message Host to start a
                protected chat.
              </p>
              <Link
                href="/hotels"
                className="mt-4 inline-flex rounded-full bg-brand-primary px-4 py-2 text-xs font-bold text-white"
              >
                Browse Stays
              </Link>
            </div>
          ) : (
            <div className="flex-1 divide-y divide-brand-border/60 overflow-y-auto">
              {conversations.map((c) => {
                const isSelected = c.id === selectedId;
                const pm = presenceMeta(c.peerStatus);
                const unread = unreadByConv[c.id] ?? 0;
                const preview = lastPreviewByConv[c.id];
                const displayTitle = c.isHost ? c.peerName : c.hotelName;
                const initials = displayTitle
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() ?? "")
                  .join("") || "S";

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className={`flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition ${
                      isSelected ? "bg-white shadow-xs" : "hover:bg-white/60"
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0">
                      <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-brand-primary font-jakarta text-xs font-extrabold text-white">
                        {c.peerAvatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={c.peerAvatarUrl}
                            alt={displayTitle}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </div>
                      <span
                        className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${pm.dot}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate font-jakarta text-sm font-bold text-brand-ink md:text-xs">
                          {displayTitle}
                        </p>
                        {unread > 0 ? (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#FF7138] px-1.5 text-[10px] font-extrabold text-white">
                            {unread}
                          </span>
                        ) : (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${pm.pill}`}
                          >
                            {pm.label}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-brand-muted md:text-[11px]">
                        {preview
                          ? preview
                          : c.isHost
                          ? `${c.hotelName} · ${c.hotelArea}`
                          : `Rep: ${c.peerName} · ${c.hotelArea}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* RIGHT PANE: Full Chat & VoIP Interface (Full-screen on mobile when a chat is open) */}
        <section
          className={`${
            mobileShowChat ? "flex" : "hidden md:flex"
          } h-full min-w-0 flex-1 flex-col overflow-hidden`}
        >
          {!selectedConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
              <MessageIcon className="h-10 w-10 text-brand-muted/50" />
              <h2 className="mt-3 font-jakarta text-base font-bold text-brand-ink">
                Select a conversation
              </h2>
              <p className="mt-1 max-w-xs text-xs text-brand-muted">
                All messages and in-app calls are protected by StaySide Escrow
                Shield.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="flex items-center justify-between gap-2 border-b border-brand-border/80 bg-white px-3 py-3 sm:px-5 sm:py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Back to messages"
                    onClick={() => setMobileShowChat(false)}
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border text-brand-ink md:hidden"
                  >
                    <ChevronLeftIcon className="h-5 w-5" />
                  </button>

                  <div className="relative h-9 w-9 shrink-0 sm:h-10 sm:w-10">
                    <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-brand-primary font-jakarta text-xs font-extrabold text-white">
                      {selectedConv.peerAvatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selectedConv.peerAvatarUrl}
                          alt={selectedConv.peerName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>
                          {(selectedConv.isHost
                            ? selectedConv.peerName
                            : selectedConv.hotelName
                          )
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                      )}
                    </div>
                    <span
                      className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                        presenceMeta(selectedConv.peerStatus).dot
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <h2 className="truncate font-jakarta text-sm font-extrabold text-brand-ink">
                      {selectedConv.isHost
                        ? selectedConv.peerName
                        : selectedConv.hotelName}
                    </h2>
                    <p className="truncate text-[11px] text-brand-muted">
                      {selectedConv.isHost
                        ? `${selectedConv.hotelName} · `
                        : `Rep: ${selectedConv.peerName} · `}
                      {presenceMeta(selectedConv.peerStatus).label}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCall({
                        conversationId: selectedConv.id,
                        peerName: selectedConv.peerName,
                        companyName: selectedConv.hotelName,
                        recipientUserId: selectedConv.peerUserId,
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF7138] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-90 sm:px-4"
                  >
                    <PhoneIcon className="h-3.5 w-3.5" />
                    <span>Call</span>
                  </button>
                  {selectedConv.hotelSlug && (
                    <Link
                      href={`/hotels/${selectedConv.hotelSlug}`}
                      className="hidden rounded-full border border-brand-border px-3.5 py-2 text-xs font-semibold text-brand-ink transition hover:bg-brand-bg sm:inline-flex"
                    >
                      View Stay
                    </Link>
                  )}
                </div>
              </div>

              {/* Anti-Circumvention Trust Banner */}
              <div className="flex items-center gap-2 border-b border-brand-border/60 bg-brand-bg/50 px-3.5 py-2 text-[11px] text-brand-muted sm:px-5">
                <VerifiedBadgeIcon className="h-3.5 w-3.5 shrink-0 text-[#FF7138]" />
                <span className="line-clamp-2">
                  {isConfirmed
                    ? "Booking confirmed — exact address, gate code & media sharing unlocked."
                    : "Phone numbers, bank accounts & off-app links are blocked pre-booking to protect your StaySide Escrow guarantee."}
                </span>
              </div>

              {/* Post-Booking Unlocked Private Details */}
              {isConfirmed && privateDetails && (
                <div className="border-b border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 sm:px-5">
                  <p className="flex items-center gap-1.5 font-bold">
                    <CheckCircleIcon className="h-4 w-4 text-emerald-600" />
                    Exact Address &amp; Gate Details Unlocked
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                    <PinIcon className="h-3.5 w-3.5 shrink-0" />
                    {privateDetails.exact_address}
                  </p>
                  {privateDetails.gate_code && (
                    <p className="mt-0.5 text-[11px]">
                      <strong>Gate / Access:</strong> {privateDetails.gate_code}
                    </p>
                  )}
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-3.5 py-4 sm:px-5">
                {loadingThread ? (
                  <p className="py-10 text-center text-xs text-brand-muted">
                    Loading secure conversation...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-brand-muted">
                    Say hello! Ask about check-in, amenities, or parking.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isCallEvent = m.body.startsWith("[CALL_EVENT:");
                    if (isCallEvent) {
                      const isDeclinedOrMissed =
                        m.body.startsWith("[CALL_EVENT:DECLINED]") ||
                        m.body.startsWith("[CALL_EVENT:MISSED]");
                      const cleanLabel = m.body.replace(
                        /^\[CALL_EVENT:[A-Z]+\]\s*/,
                        ""
                      );
                      const timeLabel = new Date(m.created_at).toLocaleTimeString(
                        "en-NG",
                        { hour: "2-digit", minute: "2-digit" }
                      );

                      return (
                        <div key={m.id} className="flex justify-center py-1">
                          <div
                            className={`inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-3.5 py-1.5 text-center text-[11px] font-extrabold shadow-xs sm:rounded-full sm:px-4 sm:py-2 sm:text-xs ${
                              isDeclinedOrMissed
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-emerald-200 bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            {isDeclinedOrMissed ? (
                              <PhoneOffIcon className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <PhoneIcon className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{cleanLabel}</span>
                            <span className="text-[10px] font-semibold opacity-70">
                              · {timeLabel}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    const isMine = m.sender_id === currentUserId;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[82%] break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[75%] sm:text-xs ${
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

                {peerTypingName && (
                  <div className="flex items-center gap-2 text-xs font-medium text-brand-muted">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-bg px-3 py-1.5">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-primary [animation-delay:300ms]" />
                    </span>
                    <span>{peerTypingName} is typing...</span>
                  </div>
                )}

                <div ref={listEndRef} />
              </div>

              {warning && (
                <div className="mx-3.5 mb-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 sm:mx-5">
                  {warning}
                </div>
              )}

              {/* Composer — text-base (16px) prevents iOS Safari auto-zoom! */}
              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-brand-border/80 bg-white px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-2.5 sm:p-4"
              >
                <input
                  type="text"
                  value={input}
                  disabled={chatMuted || sending}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder={
                    chatMuted
                      ? "Chat muted (3/3 strikes)"
                      : "Write a message..."
                  }
                  className="min-w-0 flex-1 rounded-full bg-brand-bg px-4 py-2.5 text-base text-brand-ink outline-none placeholder:text-brand-muted disabled:opacity-60 sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={chatMuted || sending || !input.trim()}
                  className="shrink-0 cursor-pointer rounded-full bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-primary-hover disabled:opacity-50 sm:px-5 sm:text-xs"
                >
                  {sending ? "..." : "Send"}
                </button>
              </form>

              {strikes > 0 && !chatMuted && (
                <p className="px-4 pb-2.5 text-[11px] font-semibold text-brand-accent sm:px-5">
                  Safety notice: {strikes}/3 off-app contact strikes. At 3
                  strikes, chat is automatically muted.
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {/* Floating VoIP Call Widget with Ringing + Circular Icons & Labels */}
      {activeCall && (
        <VoipCallWidget
          mode="outgoing"
          conversationId={activeCall.conversationId}
          peerName={activeCall.peerName}
          companyName={activeCall.companyName}
          callerName={currentUserName}
          recipientUserId={activeCall.recipientUserId}
          onClose={() => setActiveCall(null)}
        />
      )}
    </div>
  );
}
