"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addPartnerMemberAction,
  removePartnerMemberAction,
  togglePartnerMemberAction,
  type PartnerMemberRow,
} from "@/app/actions/partner-team";

export function PartnerTeamTab({
  hotelId,
  companyName,
  members,
}: {
  hotelId: string;
  companyName: string;
  members: PartnerMemberRow[];
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("Host Representative");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await addPartnerMemberAction({
        hotelId,
        fullName,
        email,
        title,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not add representative.");
        return;
      }
      setFullName("");
      setEmail("");
      setTitle("Host Representative");
      setSuccess("Representative added! They can now respond to bookings and chats under your company name.");
      router.refresh();
    });
  }

  function handleToggle(id: string, nextActive: boolean) {
    startTransition(async () => {
      await togglePartnerMemberAction(id, nextActive);
      router.refresh();
    });
  }

  function handleRemove(id: string) {
    startTransition(async () => {
      await removePartnerMemberAction(id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="dark-card-surface rounded-3xl border border-brand-border/80 bg-white p-6 shadow-xs">
        <span className="inline-flex rounded-full bg-night-bg px-3 py-1 text-[10px] font-extrabold tracking-wider text-brand-primary uppercase">
          Partner Team · {companyName}
        </span>
        <h2 className="mt-2 font-jakarta text-xl font-extrabold text-brand-ink">
          Hosts &amp; Front-Desk Representatives
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-brand-muted">
          Add co-hosts, front-desk staff, or property managers who can actively
          reply to guest inquiries, answer StaySide calls, and confirm bookings
          under <strong className="text-brand-ink">{companyName}</strong>.
        </p>

        {/* Add Representative Form */}
        <form
          onSubmit={handleAdd}
          className="mt-5 grid gap-3 sm:grid-cols-4"
        >
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name (e.g. Femi Ade)"
            className="rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-xs text-brand-ink outline-none focus:border-brand-primary"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-xs text-brand-ink outline-none focus:border-brand-primary"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Role (e.g. Front Desk)"
            className="rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-xs text-brand-ink outline-none focus:border-brand-primary"
          />
          <button
            type="submit"
            disabled={pending}
            className="cursor-pointer rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-brand-primary-hover disabled:opacity-50"
          >
            {pending ? "Adding..." : "+ Add Host / Rep"}
          </button>
        </form>

        {error && (
          <p className="mt-3 text-xs font-semibold text-red-600">{error}</p>
        )}
        {success && (
          <p className="mt-3 text-xs font-semibold text-emerald-700">
            {success}
          </p>
        )}
      </div>

      {/* Active Representatives List */}
      <div className="dark-card-surface overflow-hidden rounded-3xl border border-brand-border/80 bg-white shadow-xs">
        <div className="border-b border-brand-border/70 px-6 py-4">
          <h3 className="font-jakarta text-sm font-extrabold text-brand-ink">
            Active Team Members ({members.length})
          </h3>
        </div>

        {members.length === 0 ? (
          <div className="p-8 text-center text-xs text-brand-muted">
            No additional representatives yet. Add your first co-host or
            front-desk rep above so guests get instant replies even when you&apos;re
            away.
          </div>
        ) : (
          <div className="divide-y divide-brand-border/60">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-primary font-jakarta text-xs font-extrabold text-white">
                    {m.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-jakarta text-xs font-bold text-brand-ink">
                        {m.full_name}
                      </p>
                      <span className="rounded-full bg-brand-bg px-2 py-0.5 text-[10px] font-semibold text-brand-muted">
                        {m.title}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          m.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {m.is_active ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="text-[11px] text-brand-muted">{m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleToggle(m.id, !m.is_active)}
                    className="cursor-pointer rounded-lg border border-brand-border px-3 py-1.5 text-[11px] font-semibold text-brand-ink hover:bg-brand-bg disabled:opacity-50"
                  >
                    {m.is_active ? "Pause" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleRemove(m.id)}
                    className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
