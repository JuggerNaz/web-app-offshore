"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

export const PREV_URL_STORAGE_KEY = "app_prev_url";
const CURRENT_URL_STORAGE_KEY = "app_current_url";

function NavigationHistoryTrackerInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const fullUrl = search ? `${pathname}?${search}` : pathname;

  useEffect(() => {
    try {
      const currentStored = sessionStorage.getItem(CURRENT_URL_STORAGE_KEY);
      if (currentStored && currentStored !== fullUrl) {
        sessionStorage.setItem(PREV_URL_STORAGE_KEY, currentStored);
      }
      sessionStorage.setItem(CURRENT_URL_STORAGE_KEY, fullUrl);
    } catch {
      // Ignore storage errors (e.g. private mode restrictions)
    }
  }, [fullUrl]);

  return null;
}

export function NavigationHistoryTracker() {
  return (
    <Suspense fallback={null}>
      <NavigationHistoryTrackerInner />
    </Suspense>
  );
}

interface NavigateBackOptions {
  router: AppRouterInstance;
  searchParams: { get: (name: string) => string | null };
  fallbackUrl: string;
}

function isSafeInternalPath(path: string | null): path is string {
  return Boolean(path && path.startsWith("/") && !path.startsWith("//"));
}

/**
 * Navigates back to the page that opened the current view using explicit return
 * params, tracked in-app previous URL / browser history, or a safe fallback.
 */
export function navigateBackWithFallback({
  router,
  searchParams,
  fallbackUrl,
}: NavigateBackOptions) {
  const returnTo = searchParams.get("returnTo");
  const from = searchParams.get("from");

  if (isSafeInternalPath(returnTo)) {
    router.push(returnTo);
    return;
  }

  if (isSafeInternalPath(from)) {
    router.push(from);
    return;
  }

  try {
    const prevUrl = sessionStorage.getItem(PREV_URL_STORAGE_KEY);
    const currentPath = window.location.pathname;

    if (isSafeInternalPath(prevUrl) && prevUrl.split("?")[0] !== currentPath) {
      if (window.history.length > 1) {
        router.back();
      } else {
        router.push(prevUrl);
      }
      return;
    }
  } catch {
    // Ignore storage errors and fall through to fallbackUrl
  }

  router.push(fallbackUrl);
}
