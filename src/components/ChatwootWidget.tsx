"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

declare global {
  interface Window {
    chatwootSettings?: {
      hideMessageBubble?: boolean;
      position?: "left" | "right";
      locale?: string;
      type?: "standard" | "expanded_bubble";
    };
    chatwootSDK?: {
      run: (config: { websiteToken: string; baseUrl: string }) => void;
    };
    $chatwoot?: {
      setUser: (
        identifier: string,
        user: { email?: string; name?: string; phone_number?: string }
      ) => void;
      setCustomAttributes: (attrs: Record<string, string>) => void;
      toggleBubbleVisibility: (visibility: "show" | "hide") => void;
    };
  }
}

export function ChatwootWidget() {
  const pathname = usePathname();
  const baseUrl = process.env.NEXT_PUBLIC_CHATWOOT_BASE_URL?.trim();
  const websiteToken = process.env.NEXT_PUBLIC_CHATWOOT_WEBSITE_TOKEN?.trim();

  const shouldHide =
    pathname.startsWith("/messages") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup");

  useEffect(() => {
    if (!baseUrl || !websiteToken) return;
    if (typeof window === "undefined") return;

    const host = window.location.hostname.toLowerCase();
    if (host.startsWith("admin-") || host.startsWith("admin.")) return;

    window.chatwootSettings = {
      position: "right",
      type: "standard",
      locale: "en",
      hideMessageBubble: shouldHide,
    };

    const scriptId = "stayside-chatwoot-sdk";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = `${baseUrl.replace(/\/$/, "")}/packs/js/sdk.js`;
      script.defer = true;
      script.async = true;
      script.onload = () => {
        window.chatwootSDK?.run({
          websiteToken,
          baseUrl: baseUrl.replace(/\/$/, ""),
        });
      };
      document.body.appendChild(script);
    }

    const onReady = async () => {
      window.$chatwoot?.toggleBubbleVisibility(shouldHide ? "hide" : "show");
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, role, phone")
        .eq("id", user.id)
        .maybeSingle();

      window.$chatwoot?.setUser(user.id, {
        email: user.email ?? undefined,
        name: profile?.full_name || user.email?.split("@")[0] || "Stayside User",
        phone_number: profile?.phone || undefined,
      });
      window.$chatwoot?.setCustomAttributes({
        role:
          profile?.role === "hotel_admin"
            ? "Partner"
            : profile?.role === "super_admin"
            ? "Super Admin"
            : "Guest",
      });
    };

    window.addEventListener("chatwoot:ready", onReady);
    if (window.$chatwoot) {
      window.$chatwoot.toggleBubbleVisibility(shouldHide ? "hide" : "show");
    }

    return () => {
      window.removeEventListener("chatwoot:ready", onReady);
    };
  }, [baseUrl, websiteToken, shouldHide]);

  return null;
}
