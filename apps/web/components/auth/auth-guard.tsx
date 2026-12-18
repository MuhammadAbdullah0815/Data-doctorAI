"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { data, error, isLoading } = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [error, pathname, router]);

  if (isLoading || (!data && !(error instanceof ApiError && error.status === 401))) {
    return (
      <div className="flex min-h-screen">
        <div className="hidden w-64 border-r p-5 lg:block">
          <Skeleton className="h-9 w-40" />
          <div className="mt-8 space-y-3">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 lg:p-10">
          <Skeleton className="h-10 w-64" />
          <div className="mt-8 grid gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="mt-6 h-80 w-full" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  return <>{children}</>;
}
