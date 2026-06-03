// lib/host-guard.ts
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./supabase";

export function useHostGuard(roomCode: string) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined" || !roomCode) return;

    const urlParams = new URLSearchParams(window.location.search);
    const urlHostId = urlParams.get("hostId");
    if (urlHostId) {
      sessionStorage.setItem("currentHostId", urlHostId);
      const url = new URL(window.location.href);
      url.searchParams.delete("hostId");
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }

    const savedHostId = sessionStorage.getItem("currentHostId") || localStorage.getItem("currentHostId");

    (async () => {
      try {
        let resolvedHostId = urlHostId || savedHostId;

        const authResult = await supabase.auth.getUser();
        const authUserId = authResult.data?.user?.id;
        
        let profileId = null;
        if (authUserId) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("id")
            .eq("auth_user_id", authUserId)
            .maybeSingle();
          profileId = profile?.id;
        }

        if (!resolvedHostId && (authUserId || profileId)) {
          resolvedHostId = profileId || authUserId;
        }

        if (!resolvedHostId) {
          router.replace("/");
          return;
        }

        let sessionHostId: string | null = null;
        let found = false;

        const { isPlayersSupabaseConfigured, sessionsApi } = await import("./supabase-players");
        if (isPlayersSupabaseConfigured()) {
          try {
            const bSession = await sessionsApi.getSession(roomCode);
            if (bSession) {
              sessionHostId = bSession.host_id;
              found = true;
            }
          } catch (bErr) {
            console.error("useHostGuard: error fetching from Supabase B", bErr);
          }
        }

        if (!found) {
          const { data: aSession, error: aErr } = await supabase
            .from("game_sessions")
            .select("host_id")
            .eq("game_pin", roomCode)
            .maybeSingle();

          if (aSession) {
            sessionHostId = aSession.host_id;
            found = true;
          } else {
            console.error("useHostGuard: session not found for pin", roomCode, aErr);
          }
        }

        if (!found || !sessionHostId) {
          router.replace("/");
          return;
        }

        const allowedHostIds = new Set<string>([
          ...(urlHostId ? [urlHostId] : []),
          ...(savedHostId ? [savedHostId] : []),
          ...(authUserId ? [authUserId] : []),
          ...(profileId ? [profileId] : []),
        ]);

        if (!allowedHostIds.has(sessionHostId)) {
          console.error("useHostGuard: host_id mismatch.", "DB:", sessionHostId, "Allowed:", Array.from(allowedHostIds));
          router.replace("/");
        }
      } catch (err) {
        console.error("Host guard error:", err);
        router.replace("/");
      }
    })();
  }, [roomCode, router]);
}
