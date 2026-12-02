"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ConnectionQuality, Room, RoomEvent, Track } from "livekit-client";
import { createClient } from "@/lib/supabase/client";
import {
  MicIcon,
  MicOffIcon,
  PhoneOffIcon,
  VerifiedBadgeIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/Icons";

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playRingTone(isIncoming: boolean) {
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
    osc.frequency.value = isIncoming ? 520 : 440;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Browser autoplay policy may block audio until gesture
  }
}

export function VoipCallWidget({
  peerName,
  companyName,
  conversationId,
  bookingId,
  mode = "outgoing",
  callId: providedCallId,
  callerName,
  recipientUserId,
  onClose,
}: {
  peerName: string;
  companyName?: string;
  conversationId?: string;
  bookingId?: string;
  mode?: "outgoing" | "incoming";
  callId?: string;
  callerName?: string;
  recipientUserId?: string;
  onClose: () => void;
}) {
  const callId = useMemo(
    () =>
      providedCallId ||
      `call-${conversationId || bookingId || "room"}-${Date.now()}`,
    [providedCallId, conversationId, bookingId]
  );

  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement>(null);
  const signalChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const ringChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const loggedEventsRef = useRef<Set<string>>(new Set());
  const elapsedRef = useRef<number>(0);

  const [shouldConnect, setShouldConnect] = useState(mode === "incoming");
  const [status, setStatus] = useState<
    "ringing" | "connecting" | "connected" | "declined" | "no_answer" | "error" | "ended"
  >(mode === "incoming" ? "connecting" : "ringing");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [showConnectedFlash, setShowConnectedFlash] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const speakerOnRef = useRef(true);

  function logCallEvent(
    eventType: "answered" | "ended" | "declined" | "missed",
    durationSeconds = 0
  ) {
    if (mode !== "outgoing" || !conversationId) return;
    if (loggedEventsRef.current.has(eventType)) return;
    loggedEventsRef.current.add(eventType);
    fetch("/api/messages/call-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, eventType, durationSeconds }),
    }).catch(() => {});
  }

  // Connect to LiveKit room ONLY when shouldConnect becomes true (never tear down when status changes to "connected"!)
  useEffect(() => {
    if (!shouldConnect) return;
    let active = true;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    roomRef.current = room;

    const attachAudioTrack = (track: Track) => {
      if (track.kind !== Track.Kind.Audio || !audioContainerRef.current) return;
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      el.volume = 1.0;
      el.setAttribute("playsinline", "true");
      el.muted = !speakerOnRef.current;
      audioContainerRef.current.appendChild(el);
      el.play().catch(() => {
        if (active) setAudioBlocked(true);
      });
    };

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (active) setAudioBlocked(!room.canPlaybackAudio);
    });

    room.on(RoomEvent.Reconnecting, () => {
      if (active) setReconnecting(true);
    });

    room.on(RoomEvent.Reconnected, () => {
      if (active) setReconnecting(false);
    });

    room.on(RoomEvent.ConnectionQualityChanged, (quality) => {
      if (!active) return;
      if (quality === ConnectionQuality.Lost) {
        setReconnecting(true);
      } else if (
        quality === ConnectionQuality.Excellent ||
        quality === ConnectionQuality.Good ||
        quality === ConnectionQuality.Poor
      ) {
        // Clear reconnecting once both sides are no longer Lost
        const anyLost =
          room.localParticipant.connectionQuality === ConnectionQuality.Lost ||
          Array.from(room.remoteParticipants.values()).some(
            (p) => p.connectionQuality === ConnectionQuality.Lost
          );
        setReconnecting(anyLost);
      }
    });

    room.on(RoomEvent.TrackSubscribed, (track) => {
      attachAudioTrack(track);
    });

    room.on(RoomEvent.ParticipantDisconnected, () => {
      if (!active) return;
      if (room.remoteParticipants.size === 0) {
        if (loggedEventsRef.current.has("answered")) {
          logCallEvent("ended", elapsedRef.current);
        }
        room.disconnect();
        setStatus("ended");
      }
    });

    room.on(RoomEvent.Disconnected, () => {
      if (active) setStatus("ended");
    });

    async function connectLiveKit() {
      try {
        const res = await fetch("/api/livekit/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId, bookingId }),
        });
        const data = (await res.json()) as {
          token?: string;
          wsUrl?: string;
          error?: string;
        };

        if (!res.ok || !data.token || !data.wsUrl) {
          throw new Error(data.error || "Could not start VoIP call.");
        }

        await room.connect(data.wsUrl, data.token);

        try {
          await room.startAudio();
          if (active) setAudioBlocked(!room.canPlaybackAudio);
        } catch {
          if (active) setAudioBlocked(true);
        }

        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch (micErr) {
          if (active) {
            setErrorMsg(
              micErr instanceof Error
                ? `Microphone blocked: ${micErr.message}`
                : "Microphone permission denied — allow mic access in browser settings."
            );
          }
        }

        // Attach any remote audio tracks already published before we joined
        room.remoteParticipants.forEach((participant) => {
          participant.audioTrackPublications.forEach((pub) => {
            if (pub.track) attachAudioTrack(pub.track);
          });
        });

        if (active) {
          setStatus("connected");
          setShowConnectedFlash(true);
        }
      } catch (err) {
        if (active) {
          setStatus("error");
          setErrorMsg(
            err instanceof Error ? err.message : "Could not connect audio call."
          );
        }
      }
    }

    connectLiveKit();

    return () => {
      active = false;
      room.disconnect();
      roomRef.current = null;
    };
  }, [shouldConnect, conversationId, bookingId]);

  // Signaling channel for Accept / Decline / End between caller and callee
  useEffect(() => {
    const supabase = createClient();
    const signalChannel = supabase
      .channel(`stayside-call-signal-${callId}`)
      .on("broadcast", { event: "call_accepted" }, () => {
        logCallEvent("answered");
        setShouldConnect(true);
        setStatus((prev) => (prev === "ringing" ? "connecting" : prev));
      })
      .on("broadcast", { event: "call_declined" }, () => {
        logCallEvent("declined");
        setStatus("declined");
      })
      .on("broadcast", { event: "call_ended" }, () => {
        if (loggedEventsRef.current.has("answered")) {
          logCallEvent("ended", elapsedRef.current);
        }
        roomRef.current?.disconnect();
        setStatus("ended");
      })
      .subscribe();

    signalChannelRef.current = signalChannel;

    let ringInterval: ReturnType<typeof setInterval> | null = null;
    let noAnswerTimer: ReturnType<typeof setTimeout> | null = null;
    let ringChannel: ReturnType<typeof supabase.channel> | null = null;

    if (mode === "outgoing" && recipientUserId) {
      ringChannel = supabase.channel(`stayside-calls-${recipientUserId}`);
      ringChannelRef.current = ringChannel;

      const sendRing = () => {
        playRingTone(false);
        ringChannel?.send({
          type: "broadcast",
          event: "call_ring",
          payload: {
            callId,
            conversationId,
            bookingId,
            callerName: callerName || "Stayside User",
            companyName: companyName || peerName,
          },
        });
      };

      ringChannel.subscribe((subStatus) => {
        if (subStatus === "SUBSCRIBED") {
          sendRing();
          ringInterval = setInterval(sendRing, 3000);
        }
      });

      // If callee never answers within 30 seconds, stop ringing — never connect
      noAnswerTimer = setTimeout(() => {
        setStatus((prev) => {
          if (prev === "ringing") {
            logCallEvent("missed");
            ringChannel?.send({
              type: "broadcast",
              event: "call_cancelled",
              payload: { callId },
            });
            return "no_answer";
          }
          return prev;
        });
      }, 30000);
    }

    return () => {
      if (ringInterval) clearInterval(ringInterval);
      if (noAnswerTimer) clearTimeout(noAnswerTimer);
      supabase.removeChannel(signalChannel);
      if (ringChannel) supabase.removeChannel(ringChannel);
      signalChannelRef.current = null;
      ringChannelRef.current = null;
    };
  }, [
    callId,
    mode,
    recipientUserId,
    conversationId,
    bookingId,
    callerName,
    companyName,
    peerName,
  ]);

  // Auto-close dialog when call ends/declines, and auto-end if alone in room for 10s
  useEffect(() => {
    if (status === "ended" || status === "declined") {
      const t = window.setTimeout(() => onClose(), 1800);
      return () => window.clearTimeout(t);
    }
    if (status === "no_answer" || status === "error") {
      const t = window.setTimeout(() => onClose(), 5000);
      return () => window.clearTimeout(t);
    }
    if (status === "connected") {
      // If the remote party never joins or silently drops for 10s, end & close automatically
      const idleCheck = window.setInterval(() => {
        const room = roomRef.current;
        if (room && room.remoteParticipants.size === 0 && elapsedRef.current >= 10) {
          logCallEvent("ended", elapsedRef.current);
          room.disconnect();
          setStatus("ended");
        }
      }, 2000);
      return () => window.clearInterval(idleCheck);
    }
  }, [status, onClose]);

  // Briefly show "Connected" for 2.5s then fade away cleanly
  useEffect(() => {
    if (!showConnectedFlash) return;
    const t = window.setTimeout(() => setShowConnectedFlash(false), 2500);
    return () => window.clearTimeout(t);
  }, [showConnectedFlash]);

  // Call duration timer while connected
  useEffect(() => {
    if (status !== "connected") return;
    const id = window.setInterval(() => {
      setElapsed((s) => {
        elapsedRef.current = s + 1;
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) return;
    const nextMuted = !muted;
    await room.localParticipant.setMicrophoneEnabled(!nextMuted);
    setMuted(nextMuted);
  }

  function toggleSpeaker() {
    const nextSpeaker = !speakerOn;
    speakerOnRef.current = nextSpeaker;
    setSpeakerOn(nextSpeaker);
    roomRef.current?.startAudio().catch(() => {});
    if (audioContainerRef.current) {
      const audios = audioContainerRef.current.querySelectorAll("audio");
      audios.forEach((a) => {
        a.muted = !nextSpeaker;
        if (nextSpeaker) a.play().catch(() => {});
      });
    }
  }

  async function handleEnableAudio() {
    try {
      await roomRef.current?.startAudio();
      if (audioContainerRef.current) {
        const audios = audioContainerRef.current.querySelectorAll("audio");
        audios.forEach((a) => {
          a.muted = false;
          a.volume = 1.0;
          a.play().catch(() => {});
        });
      }
      setAudioBlocked(false);
    } catch {
      // Keep button visible if browser still blocks
    }
  }

  function endCall() {
    if (status === "ringing") {
      logCallEvent("missed");
      ringChannelRef.current?.send({
        type: "broadcast",
        event: "call_cancelled",
        payload: { callId },
      });
    } else {
      if (status === "connected" || loggedEventsRef.current.has("answered")) {
        logCallEvent("ended", elapsedRef.current);
      }
      signalChannelRef.current?.send({
        type: "broadcast",
        event: "call_ended",
        payload: { callId },
      });
    }
    roomRef.current?.disconnect();
    onClose();
  }

  const statusLabel =
    status === "ringing"
      ? "Ringing..."
      : status === "connecting"
      ? "Connecting Secure Audio..."
      : status === "connected"
      ? `In Call · ${formatTimer(elapsed)}`
      : status === "declined"
      ? "Call Declined"
      : status === "no_answer"
      ? "No Answer"
      : status === "error"
      ? "Call Unavailable"
      : "Call Ended";

  return (
    <div className="fixed right-4 bottom-20 z-50 w-[330px] overflow-hidden rounded-3xl border border-white/15 bg-[#0F1A30] text-white shadow-2xl sm:bottom-6">
      {/* Accessible off-screen audio container (NOT display:none, which blocks iOS Safari WebRTC audio) */}
      <div ref={audioContainerRef} className="sr-only" aria-hidden="true" />

      {/* Trust Banner */}
      <div className="flex items-start gap-2 bg-[#1A2B4C] px-4 py-2.5 text-[10px] leading-snug text-white/85">
        <VerifiedBadgeIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF7138]" />
        <span>
          Calls are routed securely through StaySide to protect your booking
          guarantee.
        </span>
      </div>

      <div className="p-5 text-center">
        <p
          className={`text-[11px] font-bold uppercase tracking-wider ${
            status === "ringing"
              ? "animate-pulse text-[#FFD33C]"
              : status === "connected"
              ? "text-emerald-400"
              : "text-white/75"
          }`}
        >
          {statusLabel}
        </p>

        <h4 className="mt-1 truncate font-jakarta text-base font-extrabold">
          {peerName}
        </h4>
        {companyName && companyName !== peerName && (
          <p className="truncate text-[11px] text-white/65">{companyName}</p>
        )}

        {status === "connected" && reconnecting ? (
          <p className="mt-1.5 animate-pulse text-[11px] font-bold text-amber-400">
            Reconnecting...
          </p>
        ) : status === "connected" && showConnectedFlash ? (
          <p className="mt-1.5 text-[11px] font-bold text-emerald-400">
            Connected
          </p>
        ) : null}

        {audioBlocked && status === "connected" && (
          <button
            type="button"
            onClick={handleEnableAudio}
            className="mt-2.5 w-full cursor-pointer rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-[#0F1A30] shadow-sm transition hover:bg-amber-400"
          >
            Tap to Enable Call Audio
          </button>
        )}

        {status === "ringing" && (
          <p className="mt-2 text-[11px] text-white/65">
            Waiting for the other party to pick up...
          </p>
        )}

        {status === "no_answer" && (
          <p className="mt-2 rounded-xl bg-white/10 px-3 py-2 text-[11px] text-white/80">
            They didn&apos;t pick up. Leave a message in chat instead.
          </p>
        )}

        {errorMsg && (
          <p className="mt-2 rounded-xl bg-red-500/15 px-3 py-2 text-[11px] text-red-200">
            {errorMsg}
          </p>
        )}

        {/* Audio Call Controls — Circular Icons + Labels Underneath */}
        <div className="mt-6 flex items-start justify-center gap-6">
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              disabled={status !== "connected"}
              onClick={toggleMute}
              className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full transition disabled:opacity-40 ${
                muted
                  ? "bg-amber-500 text-white shadow-md"
                  : "bg-white/12 text-white hover:bg-white/20"
              }`}
            >
              {muted ? (
                <MicOffIcon className="h-5 w-5" />
              ) : (
                <MicIcon className="h-5 w-5" />
              )}
            </button>
            <span className="text-[11px] font-semibold text-white/80">
              {muted ? "Unmute" : "Mute"}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              aria-label={speakerOn ? "Turn speaker off" : "Turn speaker on"}
              disabled={status !== "connected"}
              onClick={toggleSpeaker}
              className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full transition disabled:opacity-40 ${
                speakerOn
                  ? "bg-brand-primary text-white shadow-md"
                  : "bg-white/12 text-white hover:bg-white/20"
              }`}
            >
              {speakerOn ? (
                <VolumeOnIcon className="h-5 w-5" />
              ) : (
                <VolumeOffIcon className="h-5 w-5" />
              )}
            </button>
            <span className="text-[11px] font-semibold text-white/80">
              Speaker
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              aria-label="End call"
              onClick={endCall}
              className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-red-600 text-white shadow-md transition hover:bg-red-700"
            >
              <PhoneOffIcon className="h-5 w-5" />
            </button>
            <span className="text-[11px] font-semibold text-red-300">End</span>
          </div>
        </div>
      </div>
    </div>
  );
}
