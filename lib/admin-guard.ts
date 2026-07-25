"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export const ADMIN_ROLES = [
    "admin",
    "superadmin",
    "super_admin",
    "billing",
    "support",
    "billing_support",
    "billing support",
];

export function isAdminRole(role?: string | null): boolean {
    if (!role) return false;
    const normalized = role.toLowerCase().trim();
    return (
        ADMIN_ROLES.includes(normalized) ||
        normalized.includes("admin") ||
        normalized.includes("billing") ||
        normalized.includes("support")
    );
}

export function useAdminGuard() {
    const router = useRouter();
    const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const checkAdmin = async () => {
            const { data: { session } } = await supabase.auth.getSession();

            if (!session?.user) {
                console.warn("[useAdminGuard] No active session found.");
                router.replace("/");
                return;
            }

            const { data: profile, error } = await supabase
                .from("profiles")
                .select("role")
                .eq("auth_user_id", session.user.id)
                .maybeSingle();

            if (error) {
                console.error("[useAdminGuard] Error fetching profile role:", error);
            }

            const role = profile?.role;
            const allowed = isAdminRole(role);

            if (!allowed) {
                console.warn(`[useAdminGuard] Access denied. User role: "${role}"`);
                router.replace("/");
                return;
            }

            setIsAdmin(true);
            setLoading(false);
        };

        checkAdmin();
    }, [router]);

    return { isAdmin, loading };
}

