"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"

interface Profile {
    id: string
    username: string
    email: string
    nickname?: string
    fullname?: string
    avatar_url?: string
    auth_user_id: string
    role?: string
    timezone?: string
    gmt_offset?: number
    country_id?: number | null
    state_id?: number | null
    city_id?: number | null
    language?: string
}

interface AuthContextType {
    user: any | null
    profile: Profile | null
    loading: boolean
}

const AuthContext = createContext<AuthContextType | null>(null)

async function ensureProfileWithRetry(
    currentUser: any,
    onSuccess: (profile: Profile) => void,
    onFallback: (profile: Profile) => void,
    maxRetries = 3
) {
    let retryCount = 0
    const baseDelay = 500

    const attempt = async (): Promise<void> => {
        try {
            const { data: existing, error: selectError } = await supabase
                .from("profiles")
                .select("id, username, email, nickname, fullname, avatar_url, auth_user_id, favorite_quiz, role, timezone, gmt_offset, country_id, state_id, city_id, language")
                .eq("auth_user_id", currentUser.id)
                .single()

            if (selectError && selectError.code !== "PGRST116") throw selectError

            // Detect device timezone & offset
            let deviceTimezone = "UTC";
            try {
                deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
            } catch (_) {}
            const deviceGmtOffset = -(new Date().getTimezoneOffset() / 60);

            if (existing) {
                onSuccess(existing)

                if (!existing.timezone || existing.gmt_offset === null || existing.timezone !== deviceTimezone || Number(existing.gmt_offset) !== deviceGmtOffset) {
                    console.log(`[Timezone Sync] Syncing timezone in background: ${deviceTimezone}, offset: ${deviceGmtOffset}...`);
                    
                    // Execute background timezone synchronization without blocking onSuccess
                    (async () => {
                        try {
                            let matchedCountryId = existing.country_id || null;
                            let stateId = existing.state_id || null;
                            let cityId = existing.city_id || null;

                            const { data: countryData } = await supabase
                                .from('countries')
                                .select('id')
                                .contains('timezones', [{ zoneName: deviceTimezone }])
                                .maybeSingle();

                            if (countryData) {
                                const newCountryId = countryData.id;
                                if (existing.country_id && existing.country_id !== newCountryId) {
                                    stateId = null;
                                    cityId = null;
                                }
                                matchedCountryId = newCountryId;
                            }

                            const { error: updateErr } = await supabase
                                .from("profiles")
                                .update({ 
                                    timezone: deviceTimezone, 
                                    gmt_offset: deviceGmtOffset,
                                    country_id: matchedCountryId,
                                    state_id: stateId,
                                    city_id: cityId
                                } as any)
                                .eq("id", existing.id);
                            
                            if (updateErr) {
                                console.error("[Timezone Sync] Failed to update timezone in background:", updateErr.message);
                            }
                        } catch (bgError) {
                            console.error("[Timezone Sync] Error in background timezone sync:", bgError);
                        }
                    })();
                }
                return
            }

            let matchedCountryId = null;
            const { data: countryData } = await supabase
                .from("countries")
                .select("id")
                .contains("timezones", [{ zoneName: deviceTimezone }])
                .maybeSingle();
            if (countryData) {
                matchedCountryId = countryData.id;
            }

            const profileData = {
                auth_user_id: currentUser.id,
                username: currentUser.user_metadata?.username || currentUser.email?.split("@")[0] || "user",
                email: currentUser.email || "",
                fullname: currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || "",
                avatar_url: currentUser.user_metadata?.avatar_url || currentUser.user_metadata?.picture || "",
                updated_at: new Date().toISOString(),
                timezone: deviceTimezone,
                gmt_offset: deviceGmtOffset,
                country_id: matchedCountryId
            }

            const { data, error: insertError } = await supabase
                .from("profiles")
                .insert(profileData)
                .select("id, username, email, nickname, fullname, avatar_url, auth_user_id, role, timezone, gmt_offset, country_id, state_id, city_id, language")
                .single()

            if (insertError) throw insertError

            onSuccess(data)
        } catch (error: any) {
            retryCount++
            if (retryCount < maxRetries) {
                const delay = baseDelay * Math.pow(2, retryCount - 1)
                console.warn(`[Auth] Retry ${retryCount} in ${delay}ms...`, error.message)
                await new Promise((resolve) => setTimeout(resolve, delay))
                return attempt()
            }
            console.error("[Auth] Profile fetch failed, using fallback:", error)
            onFallback({
                id: "fallback-" + currentUser.id,
                username: currentUser.email?.split("@")[0] || "user",
                email: currentUser.email || "",
                nickname: "",
                fullname: "",
                avatar_url: "",
                auth_user_id: currentUser.id,
            })
        }
    }

    return attempt()
}

async function loadProfile(
    currentUser: any,
    setProfile: (p: Profile | null) => void,
    setIsProfileFetching: (v: boolean) => void,
    setLoading?: (v: boolean) => void
) {
    setIsProfileFetching(true)
    await ensureProfileWithRetry(
        currentUser,
        (profile) => {
            setProfile(profile)
            setIsProfileFetching(false)
            if (setLoading) setLoading(false)
        },
        (fallbackProfile) => {
            setProfile(fallbackProfile)
            setIsProfileFetching(false)
            if (setLoading) setLoading(false)
        }
    )
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<any>(null)
    const [profile, setProfile] = useState<Profile | null>(null)
    const [loading, setLoading] = useState(true)
    const lastSyncRef = useRef<number>(0)

    useEffect(() => {
        const { data: listener } = supabase.auth.onAuthStateChange(
            async (event: AuthChangeEvent, session: Session | null) => {
                const currentUser = session?.user ?? null

                // ✅ INITIAL_SESSION — handle pertama kali mount, hapus init()
                if (event === "INITIAL_SESSION") {
                    setUser(currentUser)
                    if (currentUser) {
                        await loadProfile(currentUser, setProfile, () => { }, setLoading)
                    } else {
                        setLoading(false)
                    }
                    return
                }

                if (event === "SIGNED_IN" && currentUser) {
                    setUser(currentUser)
                    loadProfile(currentUser, setProfile, () => { setLoading(false) })
                    return
                }

                if (event === "SIGNED_OUT") {
                    setUser(null)
                    setProfile(null)
                    setLoading(false)
                    try {
                        if (typeof window !== 'undefined') {
                            localStorage.removeItem('mq_language_override')
                        }
                    } catch (e) {
                        console.warn('[Storage] Failed to clear override key on logout:', e)
                    }
                    return
                }

                if (event === "USER_UPDATED" && currentUser) {
                    setUser(currentUser)
                    loadProfile(currentUser, setProfile, () => { })
                    return
                }

                // ✅ TOKEN_REFRESHED — sync token dari middleware ke client memory
                // Karena autoRefreshToken: false, middleware yang refresh
                // event ini fire kalau cookie berubah dan client detect
                if (event === "TOKEN_REFRESHED" && currentUser) {
                    setUser(currentUser)
                    return
                }
            }
        )

        // ✅ Visibility sync — deteksi logout di tab lain
        // Karena autoRefreshToken: false, ini juga jadi satu-satunya
        // cara client tau kalau session sudah berubah
        const handleVisibilityChange = async () => {
            if (document.visibilityState !== "visible") return

            const now = Date.now()
            if (now - lastSyncRef.current < 10_000) return // throttle 10 detik
            lastSyncRef.current = now

            try {
                // ✅ getSession() — tidak hit network, baca cookie lokal
                // Cukup untuk deteksi logout, tidak perlu getUser() di sini
                const { data: { session } } = await supabase.auth.getSession()
                const currentUser = session?.user ?? null

                setUser((prev: any) => {
                    if (currentUser?.id !== prev?.id) {
                        if (currentUser) {
                            loadProfile(currentUser, setProfile, () => { })
                        } else {
                            setProfile(null)
                        }
                        return currentUser
                    }
                    if (currentUser) {
                        loadProfile(currentUser, setProfile, () => { })
                    }
                    return prev
                })
            } catch (err) {
                console.error("[Auth] Visibility sync error:", err)
            }
        }

        window.addEventListener("visibilitychange", handleVisibilityChange)
        window.addEventListener("focus", handleVisibilityChange)

        return () => {
            listener.subscription.unsubscribe()
            window.removeEventListener("visibilitychange", handleVisibilityChange)
            window.removeEventListener("focus", handleVisibilityChange)
        }
    }, [])

    return (
        <AuthContext.Provider value={{ user, profile, loading }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const context = useContext(AuthContext)
    if (context === null) {
        throw new Error("useAuth must be used within an AuthProvider")
    }
    return context
}