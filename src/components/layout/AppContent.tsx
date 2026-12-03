"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/hooks/useAuth";

export function AppContent({ children }: { children: ReactNode }) {
  const { currentUser, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading) {
      if (pathname === "/login") {
        if (currentUser && currentUser.isActive) {
          router.replace("/dashboard");
        }
      } else {
        if (!currentUser || !currentUser.isActive) {
          router.replace("/login");
        }
      }
    }
  }, [currentUser, loading, router, pathname]);

  if (loading && currentUser === undefined) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="sr-only">Loading application...</p>
      </div>
    );
  }

  if (pathname === "/login") {
    return <>{children}</>;
  }

  if (loading && !currentUser && pathname !== "/login") {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="sr-only">Verifying session...</p>
      </div>
    );
  }

  if (!currentUser && !loading && pathname !== "/login") {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="sr-only">Redirecting...</p>
      </div>
    );
  }

  if (currentUser && currentUser.isActive && pathname !== "/login") {
    return <AppShell>{children}</AppShell>;
  }

  return <>{children}</>;
}
