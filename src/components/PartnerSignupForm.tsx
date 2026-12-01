"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { partnerSignupAction } from "@/app/actions/partner-signup";
import { AMENITY_CATALOG } from "@/lib/amenities";
import { CheckCircleIcon, EyeIcon, EyeOffIcon } from "@/components/Icons";
import type { PropertyType } from "@/types/database";

const PROPERTY_TYPES: {
  id: PropertyType;
  label: string;
  sub: string;
}[] = [
  { id: "hotel", label: "Hotel", sub: "Boutique & luxury rooms" },
  { id: "shortlet", label: "Shortlet", sub: "Studios & loft spaces" },
  { id: "apartment", label: "Apartment", sub: "1BR–3BR serviced units" },
];

const LAGOS_AREAS = [
  "Ikoyi",
  "Victoria Island",
  "Lekki",
  "Ikeja",
  "Yaba",
  "Surulere",
  "Ajah",
  "Banana Island",
];

export function PartnerSignupForm() {
  const router = useRouter();
  const [propertyType, setPropertyType] = useState<PropertyType>("hotel");
  const [propertyName, setPropertyName] = useState("");
  const [area, setArea] = useState("Lekki");
  const [address, setAddress] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [description, setDescription] = useState("");
  const [firstUnitName, setFirstUnitName] = useState("");
  const [dayPriceNgn, setDayPriceNgn] = useState("10000");
  const [nightPriceNgn, setNightPriceNgn] = useState("35000");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([
    "Free Wi-Fi",
    "24/7 Power",
    "Air Conditioning",
  ]);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [confirmNotice, setConfirmNotice] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggleAmenity(amenity: string) {
    setSelectedAmenities((prev) =>
      prev.includes(amenity)
        ? prev.filter((a) => a !== amenity)
        : [...prev, amenity]
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const res = await partnerSignupAction({
        fullName,
        email,
        password,
        propertyType,
        propertyName,
        area,
        address,
        whatsapp,
        description,
        firstUnitName,
        dayPriceNgn: Number(dayPriceNgn),
        nightPriceNgn: Number(nightPriceNgn),
        amenities: selectedAmenities,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      if (res.needsEmailConfirm) {
        setConfirmNotice(true);
        return;
      }

      router.push("/hotel");
      router.refresh();
    });
  }

  if (confirmNotice) {
    return (
      <div className="dark-card-surface rounded-3xl bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-day-bg text-brand-accent">
          <CheckCircleIcon className="h-8 w-8" />
        </div>
        <h2 className="mt-4 font-jakarta text-xl font-extrabold text-brand-ink">
          Application Submitted — In Review
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-brand-muted">
          Check your email (<strong>{email}</strong>) to confirm your partner
          account, then sign in to your Partner Portal. You can upload photos
          and add more rooms/branches while our team reviews your listing before
          it goes live.
        </p>
        <Link
          href="/login?next=/hotel"
          className="mt-6 inline-flex rounded-full bg-brand-primary px-6 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-brand-primary-hover"
        >
          Sign In to Partner Portal →
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="dark-card-surface space-y-6 rounded-3xl bg-white p-6 shadow-[0_8px_40px_rgba(23,36,58,0.08)] sm:p-8"
    >
      <div>
        <h2 className="font-jakarta text-xl font-extrabold text-brand-ink">
          List Your Property on Stayside
        </h2>
        <p className="mt-1 text-xs text-brand-muted">
          Your listing starts as <strong>In Review</strong> so you can add
          photos and rooms before our team approves it to go <strong>Live</strong>.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700"
        >
          {error}
        </div>
      )}

      {/* 1. Property Type Selector */}
      <div>
        <label className="mb-2 block text-xs font-bold text-brand-ink">
          1. What type of property are you listing?
        </label>
        <div className="grid grid-cols-3 gap-2.5">
          {PROPERTY_TYPES.map((pt) => {
            const active = propertyType === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                onClick={() => setPropertyType(pt.id)}
                className={`cursor-pointer rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-brand-primary bg-night-bg ring-2 ring-brand-primary/20"
                    : "border-brand-border bg-brand-bg/50 hover:border-brand-primary/40"
                }`}
              >
                <p
                  className={`font-jakarta text-xs font-extrabold ${
                    active ? "text-brand-primary" : "text-brand-ink"
                  }`}
                >
                  {pt.label}
                </p>
                <p className="mt-0.5 text-[10px] leading-tight text-brand-muted">
                  {pt.sub}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Property Details */}
      <div className="space-y-3.5 border-t border-brand-border/70 pt-5">
        <p className="text-xs font-bold text-brand-ink">2. Property Details</p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Property Name
            </label>
            <input
              type="text"
              required
              value={propertyName}
              onChange={(e) => setPropertyName(e.target.value)}
              placeholder={
                propertyType === "shortlet"
                  ? "e.g. Lekki Loft Shortlets"
                  : propertyType === "apartment"
                  ? "e.g. Victoria Crest Apartments"
                  : "e.g. The Palms Boutique Hotel"
              }
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Lagos Area
            </label>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            >
              {LAGOS_AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Street Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 14 Admiralty Way, Lekki Phase 1"
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Booking WhatsApp Number
            </label>
            <input
              type="tel"
              required
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="0803 123 4567"
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-brand-ink">
            Short Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Highlight what makes your rooms or apartments great for 10am–4pm day stays..."
            className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
          />
        </div>
      </div>

      {/* 3. First Room / Unit & Pricing */}
      <div className="space-y-3.5 border-t border-brand-border/70 pt-5">
        <p className="text-xs font-bold text-brand-ink">
          3. Starter Room / Unit &amp; Pricing
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Room / Unit Name
            </label>
            <input
              type="text"
              value={firstUnitName}
              onChange={(e) => setFirstUnitName(e.target.value)}
              placeholder={
                propertyType === "shortlet"
                  ? "Studio Loft"
                  : propertyType === "apartment"
                  ? "1BR Executive"
                  : "Deluxe King"
              }
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Day Rate (10am–4pm) ₦
            </label>
            <input
              type="number"
              required
              min={1000}
              step={500}
              value={dayPriceNgn}
              onChange={(e) => setDayPriceNgn(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm font-semibold text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Full Night Rate ₦
            </label>
            <input
              type="number"
              required
              min={1000}
              step={500}
              value={nightPriceNgn}
              onChange={(e) => setNightPriceNgn(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm font-semibold text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>
        </div>

        {/* Amenities Quick-Pick */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-brand-ink">
            Key Amenities Included
          </label>
          <div className="flex flex-wrap gap-1.5">
            {AMENITY_CATALOG.map((amenity) => {
              const active = selectedAmenities.includes(amenity);
              return (
                <button
                  key={amenity}
                  type="button"
                  onClick={() => toggleAmenity(amenity)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? "bg-brand-primary text-white shadow-xs"
                      : "border border-brand-border bg-brand-bg/60 text-brand-ink hover:border-brand-primary/40"
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {amenity}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Partner Account Login Details */}
      <div className="space-y-3.5 border-t border-brand-border/70 pt-5">
        <p className="text-xs font-bold text-brand-ink">
          4. Your Partner Portal Account
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Host / Manager Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Chidi Okafor"
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-brand-ink">
              Work Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="manager@yourstay.ng"
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-brand-ink">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-xl border border-brand-border bg-brand-bg/50 py-2.5 pr-12 pl-3.5 text-sm text-brand-ink outline-none focus:border-brand-primary"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute top-1/2 right-3.5 -translate-y-1/2 cursor-pointer text-brand-muted hover:text-brand-ink"
            >
              {showPassword ? (
                <EyeIcon className="h-4 w-4" />
              ) : (
                <EyeOffIcon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full cursor-pointer rounded-full bg-brand-primary py-3.5 text-sm font-bold text-white shadow-[0_8px_24px_rgba(36,87,214,0.28)] transition hover:bg-brand-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending
          ? "Creating your Partner Portal..."
          : "Create Partner Account & Submit for Review"}
      </button>

      <p className="text-center text-xs text-brand-muted">
        Already a Stayside partner?{" "}
        <Link
          href="/login?next=/hotel"
          className="font-bold text-brand-primary hover:underline"
        >
          Sign in to Partner Portal
        </Link>
      </p>
    </form>
  );
}
