"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

declare global {
  interface Window {
    $crisp?: unknown[];
    CRISP_WEBSITE_ID?: string;
  }
}

export function CrispWidget() {
  const pathname = usePathname();
  const websiteId = process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID?.trim();

  const shouldHide =
    pathname.startsWith("/messages") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup");

  useEffect(() => {
    if (!websiteId || typeof window === "undefined") return;

    const host = window.location.hostname.toLowerCase();
    if (host.startsWith("admin-") || host.startsWith("admin.")) return;

    window.$crisp = window.$crisp || [];
    window.CRISP_WEBSITE_ID = websiteId;

    const scriptId = "stayside-crisp-sdk";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://client.crisp.chat/l.js";
      script.async = true;
      document.head.appendChild(script);
    }

    if (shouldHide) {
      window.$crisp.push(["do", "chat:hide"]);
    } else {
      window.$crisp.push(["do", "chat:show"]);
    }

    const syncUser = async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !window.$crisp) return;

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, role, phone")
        .eq("id", user.id)
        .maybeSingle();

      if (user.email) {
        window.$crisp.push(["set", "user:email", [user.email]]);
      }
      const displayName =
        profile?.full_name || user.email?.split("@")[0] || "Stayside User";
      window.$crisp.push(["set", "user:nickname", [displayName]]);
      if (profile?.phone) {
        window.$crisp.push(["set", "user:phone", [profile.phone]]);
      }
      const roleLabel =
        profile?.role === "hotel_admin"
          ? "Partner"
          : profile?.role === "super_admin"
          ? "Super Admin"
          : "Guest";
      window.$crisp.push([
        "set",
        "session:data",
        [[["role", roleLabel], ["user_id", user.id]]],
      ]);
    };

    syncUser();
  }, [websiteId, shouldHide]);

  return null;
}
