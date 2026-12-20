"use client";

import { Eye } from "lucide-react";
import { useUserProfile } from "@/components/user-profile-provider";

/**
 * Displays a compact read-only notice across all dashboard modules when the
 * signed-in user has the "viewer" role.
 */
export function ViewerModeBanner() {
  const { isLoading, canEdit } = useUserProfile();

  if (isLoading || canEdit) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-4 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 shrink-0"
    >
      <Eye className="h-3.5 w-3.5 shrink-0" />
      <span>View-Only Mode: Your role is Viewer. Creating, editing, and deleting data is disabled.</span>
    </div>
  );
}
