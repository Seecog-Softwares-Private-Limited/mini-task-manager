"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTenant, isTenantRequiredPath } from "@/context/tenant-context";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface TenantGuardProps {
  children: ReactNode;
}

/** Redirects to workspaces when current path requires tenant but none is set. */
export function TenantGuard({ children }: TenantGuardProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { orgId, ready, resolving } = useTenant();

  useEffect(() => {
    if (!ready || resolving) return;
    if (isTenantRequiredPath(pathname) && !orgId) {
      router.replace("/dashboard/workspaces?required=1");
    }
  }, [ready, resolving, orgId, pathname, router]);

  if (!ready || (resolving && isTenantRequiredPath(pathname) && !orgId)) return null;
  if (isTenantRequiredPath(pathname) && !orgId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <p className="text-muted-foreground">Select or create a workspace to continue.</p>
        <Button asChild className="mt-4">
          <Link href="/dashboard/workspaces">Go to workspaces</Link>
        </Button>
      </div>
    );
  }
  return <div className="flex min-h-0 flex-1 basis-0 flex-col">{children}</div>;
}
