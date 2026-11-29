"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { getStoredOrgId, setStoredOrgId } from "@/services/api/client";
import { fetchOrganizations } from "@/services/api/organizations.api";
import { useAuth } from "@/hooks/use-auth";

type TenantContextValue = {
  orgId: string | null;
  setOrgId: (id: string | null) => void;
  ready: boolean;
  /** True while we still might auto-select a workspace; guards should wait rather than redirect. */
  resolving: boolean;
};

const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({ children }: { children: ReactNode }) {
  const [orgId, setOrgIdState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const { isAuthenticated, ready: authReady } = useAuth();

  useEffect(() => {
    setOrgIdState(getStoredOrgId());
    setReady(true);
  }, []);

  useEffect(() => {
    const handler = () => setOrgIdState(getStoredOrgId());
    window.addEventListener("auth:orgInvalid", handler);
    return () => window.removeEventListener("auth:orgInvalid", handler);
  }, []);

  const setOrgId = useCallback((id: string | null) => {
    setStoredOrgId(id);
    setOrgIdState(id);
  }, []);

  // No workspace selected yet (e.g. first login, or the stored one became
  // invalid): default to the user's first workspace instead of forcing them
  // to pick one manually every time.
  const needsAutoSelect = ready && authReady && isAuthenticated && !orgId;
  const { data: organizations, isLoading: isLoadingOrganizations } = useQuery({
    queryKey: ["organizations"],
    queryFn: fetchOrganizations,
    enabled: needsAutoSelect,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (needsAutoSelect && organizations && organizations.length > 0) {
      setOrgId(organizations[0].id);
    }
  }, [needsAutoSelect, organizations, setOrgId]);

  // Still waiting on auth/org-list resolution, or an org was just found and
  // is about to be applied: treat as "not settled yet" so guards don't
  // redirect to the manual picker prematurely.
  const resolving =
    !ready ||
    !authReady ||
    (needsAutoSelect && (isLoadingOrganizations || (organizations?.length ?? 0) > 0));

  return (
    <TenantContext.Provider value={{ orgId, setOrgId, ready, resolving }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error("useTenant must be used within TenantProvider");
  return ctx;
}

/** Routes that require a tenant workspace (header `X-Organization-Id`) to be set. */
export const TENANT_REQUIRED_PATHS = [
  "/dashboard/projects",
  "/dashboard/tasks",
  "/dashboard/recurring-tasks",
  "/dashboard/billing",
  "/dashboard/activity",
];

export function isTenantRequiredPath(pathname: string): boolean {
  return TENANT_REQUIRED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
