"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { VoipCallWidget } from "@/components/VoipCallWidget";
import { PhoneIcon, PhoneOffIcon, VerifiedBadgeIcon } from "@/components/Icons";

interface IncomingRingPayload {
  callId: string;
  conversationId?: string;
  bookingId?: string;
  callerName: string;
  companyName?: string;
}

function playIncomingChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay restrictions
  }
}

export function IncomingCallListener() {
  const [userId, setUserId] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<IncomingRingPayload | null>(null);
  const [acceptedCall, setAcceptedCall] = useState<IncomingRingPayload | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
    });
    const { data: authSub } = supabase.auth.onAuthStateChange((_ev, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => {
      authSub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`stayside-calls-${userId}`)
      .on("broadcast", { event: "call_ring" }, ({ payload }) => {
        const ring = payload as IncomingRingPayload;
        if (!ring?.callId) return;
        playIncomingChime();
        setIncoming((prev) => (prev?.callId === ring.callId ? prev : ring));
      })
      .on("broadcast", { event: "call_cancelled" }, ({ payload }) => {
        const cancelledId = (payload as { callId?: string })?.callId;
        setIncoming((prev) =>
          prev && (!cancelledId || prev.callId === cancelledId) ? null : prev
        );
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  function respondToCall(accept: boolean) {
    if (!incoming) return;
    const target = incoming;
    const supabase = createClient();
    const signalChannel = supabase.channel(`stayside-call-signal-${target.callId}`);
    signalChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        signalChannel.send({
          type: "broadcast",
          event: accept ? "call_accepted" : "call_declined",
          payload: { callId: target.callId },
        });
        setTimeout(() => supabase.removeChannel(signalChannel), 500);
      }
    });

    setIncoming(null);
    if (accept) {
      setAcceptedCall(target);
    }
  }

  return (
    <>
      {incoming && !acceptedCall && (
        <div className="fixed right-4 bottom-6 z-50 w-[330px] overflow-hidden rounded-3xl border border-white/15 bg-[#0F1A30] text-white shadow-2xl">
          <div className="flex items-center gap-2 bg-[#1A2B4C] px-4 py-2.5 text-[10px] font-semibold text-white/90">
            <VerifiedBadgeIcon className="h-3.5 w-3.5 shrink-0 text-[#FF7138]" />
            <span>Incoming StaySide Secure Audio Call</span>
          </div>

          <div className="p-5 text-center">
            <p className="animate-pulse text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Ringing...
            </p>
            <h4 className="mt-1 truncate font-jakarta text-base font-extrabold">
              {incoming.callerName}
            </h4>
            {incoming.companyName && (
              <p className="truncate text-xs text-white/70">
                {incoming.companyName}
              </p>
            )}

            <div className="mt-5 flex items-start justify-center gap-10">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decline call"
                  onClick={() => respondToCall(false)}
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-red-600 text-white shadow-md transition hover:bg-red-700"
                >
                  <PhoneOffIcon className="h-5 w-5" />
                </button>
                <span className="text-[11px] font-semibold text-red-300">
                  Decline
                </span>
              </div>

              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Accept call"
                  onClick={() => respondToCall(true)}
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition hover:bg-emerald-600"
                >
                  <PhoneIcon className="h-5 w-5" />
                </button>
                <span className="text-[11px] font-semibold text-emerald-300">
                  Accept
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {acceptedCall && (
        <VoipCallWidget
          mode="incoming"
          callId={acceptedCall.callId}
          conversationId={acceptedCall.conversationId}
          bookingId={acceptedCall.bookingId}
          peerName={acceptedCall.callerName}
          companyName={acceptedCall.companyName}
          onClose={() => setAcceptedCall(null)}
        />
      )}
    </>
  );
}
