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

        const { data: session, error } = await supabase
          .from("game_sessions")
          .select("host_id")
          .eq("game_pin", roomCode)
          .maybeSingle();

        if (error || !session) {
          console.error("useHostGuard: session not found for pin", roomCode, error);
          router.replace("/");
          return;
        }

        const allowedHostIds = new Set<string>([
          ...(urlHostId ? [urlHostId] : []),
          ...(savedHostId ? [savedHostId] : []),
          ...(authUserId ? [authUserId] : []),
          ...(profileId ? [profileId] : []),
        ]);

        if (!allowedHostIds.has(session.host_id)) {
          console.error("useHostGuard: host_id mismatch.", "DB:", session.host_id, "Allowed:", Array.from(allowedHostIds));
          router.replace("/");
        }
      } catch (err) {
        console.error("Host guard error:", err);
        router.replace("/");
      }
    })();
  }, [roomCode, router]);
}
