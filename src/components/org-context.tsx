"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiClientError } from "./api-client";
import type { MeData, MembershipItem, OrgRole, UserSummary } from "./types";

const ACTIVE_ORG_STORAGE_KEY = "ccmm_active_org_id";

interface OrgContextValue {
  user: UserSummary | null;
  memberships: MembershipItem[];
  activeMembership: MembershipItem | null;
  activeOrgId: string | null;
  activeRole: OrgRole | null;
  loading: boolean;
  error: string | null;
  switchOrg: (orgId: string) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  canWriteFinance: boolean;
  canManageAdmin: boolean;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function OrgProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserSummary | null>(null);
  const [memberships, setMemberships] = useState<MembershipItem[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MeData>("/api/v1/me");
      setUser(data.user);
      const activeMemberships = (data.memberships ?? []).filter((m) => m.status === "ACTIVE");
      setMemberships(activeMemberships);

      const stored =
        typeof window !== "undefined" ? window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) : null;
      const validStored = activeMemberships.find((m) => m.organizationId === stored);
      const nextOrgId = validStored?.organizationId ?? activeMemberships[0]?.organizationId ?? null;
      setActiveOrgId(nextOrgId);
      if (nextOrgId && typeof window !== "undefined") {
        window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, nextOrgId);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setUser(null);
        setMemberships([]);
        setActiveOrgId(null);
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Gagal memuat sesi pengguna.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const switchOrg = useCallback((orgId: string) => {
    setActiveOrgId(orgId);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // proceed to logout Clerk and redirect even if local cookie already expired
    }
    if (typeof window !== "undefined") {
      try {
        const clerkGlobal = (window as unknown as {
          Clerk?: { signOut?: () => Promise<void> };
        }).Clerk;
        if (clerkGlobal?.signOut) {
          await clerkGlobal.signOut();
        }
      } catch {
        // ignore if Clerk is not initialized
      }
      window.localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    }
    setUser(null);
    setMemberships([]);
    setActiveOrgId(null);
    router.replace("/login");
  }, [router]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.organizationId === activeOrgId) ?? null,
    [memberships, activeOrgId]
  );

  const activeRole = activeMembership?.role ?? null;
  const canWriteFinance =
    activeRole === "OWNER" || activeRole === "ADMIN" || activeRole === "TREASURER";
  const canManageAdmin = activeRole === "OWNER" || activeRole === "ADMIN";

  const value = useMemo<OrgContextValue>(
    () => ({
      user,
      memberships,
      activeMembership,
      activeOrgId,
      activeRole,
      loading,
      error,
      switchOrg,
      refreshMe: loadMe,
      logout,
      canWriteFinance,
      canManageAdmin,
    }),
    [
      user,
      memberships,
      activeMembership,
      activeOrgId,
      activeRole,
      loading,
      error,
      switchOrg,
      loadMe,
      logout,
      canWriteFinance,
      canManageAdmin,
    ]
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) {
    throw new Error("useOrg harus digunakan di dalam OrgProvider.");
  }
  return ctx;
}
