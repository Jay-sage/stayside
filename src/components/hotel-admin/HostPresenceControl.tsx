"use client";

import { useState, useTransition } from "react";
import { updateHostPresenceAction } from "@/app/actions/presence";
import type { PresenceStatus } from "@/types/database";

const STATUS_OPTIONS: {
  value: PresenceStatus;
  label: string;
  dot: string;
  activeBg: string;
}[] = [
  {
    value: "online",
    label: "Online",
    dot: "bg-emerald-500",
    activeBg: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    value: "away",
    label: "Away",
    dot: "bg-amber-400",
    activeBg: "bg-amber-50 text-amber-800 border-amber-200",
  },
  {
    value: "offline",
    label: "Offline",
    dot: "bg-slate-400",
    activeBg: "bg-slate-100 text-slate-700 border-slate-200",
  },
];

export function HostPresenceControl({
  ownerName,
  initialAvatarUrl,
  initialStatus = "online",
}: {
  ownerName: string;
  initialAvatarUrl: string | null;
  initialStatus?: PresenceStatus;
}) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [status, setStatus] = useState<PresenceStatus>(initialStatus);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const initials = ownerName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "H";

  const activeDot =
    STATUS_OPTIONS.find((o) => o.value === status)?.dot ?? "bg-emerald-500";

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFeedback("Image must be under 5 MB.");
      return;
    }

    setFeedback(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload/avatar", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.avatarUrl) {
        setFeedback(data.error || "Upload failed.");
        return;
      }
      setAvatarUrl(data.avatarUrl);
      setFeedback("Profile photo updated!");
    } catch {
      setFeedback("Could not upload photo.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function handleStatusSelect(next: PresenceStatus) {
    setStatus(next);
    setFeedback(null);
    startTransition(async () => {
      const res = await updateHostPresenceAction(next);
      if (!res.ok) {
        setFeedback(res.error ?? "Could not update status.");
      }
    });
  }

  return (
    <div className="mb-5 rounded-2xl border border-brand-border/80 bg-brand-bg/60 p-3">
      <div className="flex items-center gap-3">
        {/* Host Avatar with Live Presence Dot */}
        <label
          className="group relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-brand-primary font-jakarta text-xs font-extrabold text-white ring-2 ring-white transition hover:opacity-90"
          title="Upload host profile picture"
        >
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={ownerName}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{initials}</span>
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[9px] font-bold text-white opacity-0 transition group-hover:opacity-100">
            {uploading ? "..." : "Edit"}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading}
            onChange={handleAvatarChange}
            className="hidden"
          />
        </label>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`h-2 w-2 shrink-0 rounded-full ${activeDot}`} />
            <p className="truncate font-jakarta text-xs font-bold text-brand-ink">
              {ownerName}
            </p>
          </div>
          <label className="mt-0.5 inline-block cursor-pointer text-[11px] font-semibold text-brand-primary hover:underline">
            {uploading ? "Uploading photo..." : "Upload profile photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={handleAvatarChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Online / Away / Offline Switcher */}
      <div className="mt-3 grid grid-cols-3 gap-1">
        {STATUS_OPTIONS.map((opt) => {
          const isActive = status === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={pending}
              onClick={() => handleStatusSelect(opt.value)}
              className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-bold transition ${
                isActive
                  ? opt.activeBg
                  : "border-transparent bg-white text-brand-muted hover:text-brand-ink"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
              {opt.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <p className="mt-1.5 text-[10px] font-semibold text-brand-primary">
          {feedback}
        </p>
      )}
    </div>
  );
}
