import type { Metadata } from "next";
import Link from "next/link";
import { PartnerSignupForm } from "@/components/PartnerSignupForm";
import { CheckCircleIcon, SunIcon, VerifiedBadgeIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Partner With Stayside — List Your Hotel, Shortlet or Apartment",
  description:
    "Turn empty 10am–4pm daytime hours and open nights into predictable Naira revenue on Stayside. List your Lagos hotel, shortlet, or serviced apartment.",
};

export default function PartnerSignupPage() {
  return (
    <div className="bg-brand-bg/50 py-10 sm:py-14">
      <div className="mx-auto grid max-w-6xl items-start gap-8 px-5 md:px-6 lg:grid-cols-12 lg:gap-10">
        {/* Left Value Proposition Rail */}
        <div className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-day-bg px-3.5 py-1.5 text-xs font-bold text-day-text">
            <SunIcon className="h-4 w-4" />
            Stayside Partner Program
          </span>

          <h1 className="font-jakarta text-3xl font-extrabold tracking-tight text-brand-ink sm:text-4xl">
            Earn more from your hotels, shortlets &amp; apartments.
          </h1>

          <p className="text-sm leading-relaxed text-brand-muted">
            Stays, On Your Terms. Monetize empty <strong>10am–4pm</strong>{" "}
            daytime hours alongside full-night bookings, manage unlimited
            branches with custom pricing, and get a free one-page website.
          </p>

          <ul className="space-y-3 text-sm text-brand-ink">
            <li className="flex items-start gap-2.5">
              <VerifiedBadgeIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#FF7138]" />
              <span>
                <strong>Manual Quality Review:</strong> Your listing starts{" "}
                <em>In Review</em>—upload photos and set rates while our Lagos
                team verifies you to go <em>Live</em>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" />
              <span>
                <strong>Unlimited Branches &amp; Units:</strong> Run hotels,
                shortlets, and apartments across Ikoyi, VI, Lekki, and Ikeja
                from one dashboard.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" />
              <span>
                <strong>Direct Naira Payouts:</strong> Instant Paystack checkout
                and WhatsApp booking alerts—zero foreign-card friction.
              </span>
            </li>
          </ul>

          <div className="dark-card-surface rounded-2xl bg-white p-4 text-xs text-brand-muted shadow-xs">
            Need help onboarding multiple properties?{" "}
            <Link
              href="/contact"
              className="font-bold text-brand-primary hover:underline"
            >
              Talk to our Lagos partner team →
            </Link>
          </div>
        </div>

        {/* Right Self-Serve Partner Form */}
        <div className="lg:col-span-7">
          <PartnerSignupForm />
        </div>
      </div>
    </div>
  );
}
