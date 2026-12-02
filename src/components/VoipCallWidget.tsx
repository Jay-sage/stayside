"use client";

import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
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

export function VoipCallWidget({
  peerName,
  conversationId,
  bookingId,
  onClose,
}: {
  peerName: string;
  conversationId?: string;
  bookingId?: string;
  onClose: () => void;
}) {
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<
    "connecting" | "connected" | "error" | "ended"
  >("connecting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    let active = true;
    const room = new Room();
    roomRef.current = room;

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
        const el = track.attach();
        el.autoplay = true;
        audioContainerRef.current.appendChild(el);
      }
    });

    room.on(RoomEvent.Disconnected, () => {
      if (active) setStatus("ended");
    });

    async function connect() {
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
        await room.localParticipant.setMicrophoneEnabled(true);
        if (active) setStatus("connected");
      } catch (err) {
        if (active) {
          setStatus("error");
          setErrorMsg(
            err instanceof Error ? err.message : "Could not connect audio call."
          );
        }
      }
    }

    connect();

    return () => {
      active = false;
      room.disconnect();
      roomRef.current = null;
    };
  }, [conversationId, bookingId]);

  useEffect(() => {
    if (status !== "connected") return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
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
    setSpeakerOn(nextSpeaker);
    if (audioContainerRef.current) {
      const audios = audioContainerRef.current.querySelectorAll("audio");
      audios.forEach((a) => {
        a.muted = !nextSpeaker;
      });
    }
  }

  function endCall() {
    roomRef.current?.disconnect();
    onClose();
  }

  return (
    <div className="fixed right-4 bottom-20 z-50 w-[320px] overflow-hidden rounded-3xl border border-white/15 bg-[#0F1A30] text-white shadow-2xl sm:bottom-6">
      {/* Hidden container for LiveKit remote audio tracks */}
      <div ref={audioContainerRef} className="hidden" />

      {/* Trust Banner */}
      <div className="flex items-start gap-2 bg-[#1A2B4C] px-4 py-2.5 text-[10px] leading-snug text-white/85">
        <VerifiedBadgeIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF7138]" />
        <span>
          Calls are routed securely through StaySide to protect your booking
          guarantee.
        </span>
      </div>

      <div className="p-5 text-center">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFD33C]">
          {status === "connecting"
            ? "Connecting Secure Audio..."
            : status === "connected"
            ? `In Call · ${formatTimer(elapsed)}`
            : status === "error"
            ? "Call Unavailable"
            : "Call Ended"}
        </p>

        <h4 className="mt-1 truncate font-jakarta text-base font-extrabold">
          {peerName}
        </h4>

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
            <span className="text-[11px] font-semibold text-red-300">
              End
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
