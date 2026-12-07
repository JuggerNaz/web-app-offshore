import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { apiUnauthorized, apiForbidden } from "@/utils/api-response";
import { AuthUser, getAuthUser } from "@/utils/auth/server-user";
import {
  UserRole,
  ROLE_HIERARCHY,
  hasMinimumRole,
  resolveEffectiveRole,
  isViewerRole,
  Profile,
  Company,
  CompanyMembership,
} from "./role-auth-base";
import { getUserMembership } from "./role-auth";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const READ_ONLY_POST_PATHS = new Set([
  "/api/smart-query/execute",
  "/api/reports/generate",
  "/api/interface/export",
  "/api/ai/analyze-image",
]);

function isViewerBlockedRequest(request: NextRequest): boolean {
  const method = (request.method || "GET").toUpperCase();
  if (!MUTATING_METHODS.has(method)) return false;
  if (method === "POST") {
    const pathname = request.nextUrl?.pathname || new URL(request.url).pathname;
    if (READ_ONLY_POST_PATHS.has(pathname)) return false;
  }
  return true;
}

export interface TenantContext {
  params: Promise<any>;
  user: AuthUser;
  profile: Profile;
  membership: CompanyMembership;
  company: Company;
  memberships: CompanyMembership[];
  companyId: string;
  effectiveRole: UserRole;
  canEdit: boolean;
}

type TenantHandler = (
  request: NextRequest,
  context: TenantContext
) => Promise<NextResponse> | NextResponse;

export interface TenantContextPartial {
  params: Promise<any>;
  user: AuthUser;
  companyId: string;
}

type TenantPartialHandler = (
  request: NextRequest,
  context: TenantContextPartial
) => Promise<NextResponse> | NextResponse;

/**
 * Full tenant-aware HOF: authenticates user, resolves active company,
 * and provides companyId for data filtering.
 * Super admins get their active company context. Regular users are scoped to their company.
 */
export function withTenant(handler: TenantHandler) {
  return async (request: NextRequest, context: { params: Promise<any> }) => {
    try {
      const supabase = createClient();

      const user = await getAuthUser(supabase);
      if (!user) {
        return apiUnauthorized("Authentication required");
      }

      const url = new URL(request.url);
      const queryCompanyId = url.searchParams.get("company_id");
      const companyId = queryCompanyId || request.headers.get("x-company-id") || request.cookies.get("active_company_id")?.value;

      const result = await getUserMembership(supabase, user.id, companyId);
      if ("error" in result) {
        return apiForbidden(result.error);
      }

      const { profile, membership, company, memberships, userRole } = result as any;
      const effectiveRole = resolveEffectiveRole(membership?.role, userRole?.role, memberships);

      if (effectiveRole === "viewer" && isViewerBlockedRequest(request)) {
        return apiForbidden("View-only access: Viewers cannot create, edit, or delete data.");
      }

      return await handler(request, {
        params: context.params,
        user,
        profile,
        membership,
        company,
        memberships,
        companyId: company.id,
        effectiveRole,
        canEdit: effectiveRole !== "viewer",
      });
    } catch (error) {
      console.error("[withTenant] Error:", error);
      return apiForbidden("Tenant resolution failed");
    }
  };
}

/**
 * Lightweight tenant HOF: authenticates user and resolves companyId only.
 * Use when you don't need full profile/membership data.
 */
export function withTenantLight(handler: TenantPartialHandler) {
  return async (request: NextRequest, context: { params: Promise<any> }) => {
    try {
      const supabase = createClient();

      const user = await getAuthUser(supabase);
      if (!user) {
        return apiUnauthorized("Authentication required");
      }

      const url = new URL(request.url);
      const queryCompanyId = url.searchParams.get("company_id");
      const companyId = queryCompanyId || request.headers.get("x-company-id") || request.cookies.get("active_company_id")?.value;

      let resolvedCompanyId = companyId;

      if (!resolvedCompanyId) {
        const { data: memberships } = await (supabase as any)
          .from("company_memberships")
          .select("company_id, role, company:companies!company_id(is_active)")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .order("updated_at", { ascending: false });

        const activeMembership = (memberships || []).find(
          (m: any) => m.is_active && m.company && m.company.is_active !== false && m.company.is_active !== 0
        );

        resolvedCompanyId = activeMembership?.company_id || undefined;
      } else {
        // Verify that the requested companyId is actually active
        const { data: comp } = await (supabase as any)
          .from("companies")
          .select("id, is_active")
          .eq("id", resolvedCompanyId)
          .maybeSingle();

        if (comp && (comp.is_active === false || comp.is_active === 0)) {
          return apiForbidden("Organization is inactive");
        }

        // Verify that the user is an active member of this requested company, or is a super admin
        const { data: userMembership } = await (supabase as any)
          .from("company_memberships")
          .select("company_id, role, is_active")
          .eq("user_id", user.id)
          .eq("company_id", resolvedCompanyId)
          .eq("is_active", true)
          .maybeSingle();

        if (!userMembership) {
          // Check if user is a global super admin
          const { data: superAdminMembership } = await (supabase as any)
            .from("company_memberships")
            .select("role")
            .eq("user_id", user.id)
            .eq("role", "super_admin")
            .eq("is_active", true)
            .maybeSingle();

          const { data: userRole } = await (supabase as any)
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .maybeSingle();

          const roleStr = (userRole?.role || "").toLowerCase().trim();
          const isSuper = !!superAdminMembership || roleStr === "super admin" || roleStr === "super_admin" || roleStr === "superadmin";

          if (!isSuper) {
            return apiForbidden("You do not have access to this organization");
          }
        }
      }

      if (!resolvedCompanyId) {
        return apiForbidden("No active company membership found");
      }

      if (isViewerBlockedRequest(request)) {
        const [{ data: memRow }, { data: roleRow }] = await Promise.all([
          (supabase as any)
            .from("company_memberships")
            .select("role")
            .eq("user_id", user.id)
            .eq("company_id", resolvedCompanyId)
            .eq("is_active", true)
            .maybeSingle(),
          (supabase as any)
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

        if (isViewerRole(memRow?.role, roleRow?.role)) {
          return apiForbidden("View-only access: Viewers cannot create, edit, or delete data.");
        }
      }

      return await handler(request, {
        params: context.params,
        user,
        companyId: resolvedCompanyId,
      });
    } catch (error) {
      console.error("[withTenantLight] Error:", error);
      return apiForbidden("Tenant resolution failed");
    }
  };
}

/**
 * Helper for standalone route handlers (not wrapped in withTenant/withRole)
 * to block mutating requests from Viewer users.
 */
export async function rejectViewerWrite(request: NextRequest | Request): Promise<NextResponse | null> {
  const method = (request.method || "GET").toUpperCase();
  if (!MUTATING_METHODS.has(method)) return null;

  const url = new URL(request.url);
  if (method === "POST" && READ_ONLY_POST_PATHS.has(url.pathname)) {
    return null;
  }

  try {
    const supabase = createClient();
    const user = await getAuthUser(supabase);
    if (!user) {
      return apiUnauthorized("Authentication required");
    }

    const companyId =
      url.searchParams.get("company_id") ||
      request.headers.get("x-company-id") ||
      ("cookies" in request ? request.cookies.get("active_company_id")?.value : undefined);

    let memQuery = (supabase as any)
      .from("company_memberships")
      .select("role, company_id")
      .eq("user_id", user.id)
      .eq("is_active", true);

    if (companyId) {
      memQuery = memQuery.eq("company_id", companyId);
    }

    const [{ data: memRows }, { data: roleRow }] = await Promise.all([
      memQuery,
      (supabase as any)
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const memberships = Array.isArray(memRows) ? memRows : memRows ? [memRows] : [];
    const primaryRole = memberships[0]?.role;

    if (isViewerRole(primaryRole, roleRow?.role, memberships)) {
      return apiForbidden("View-only access: Viewers cannot create, edit, or delete data.");
    }

    return null;
  } catch (err) {
    console.error("[rejectViewerWrite] Error:", err);
    return apiForbidden("Permission verification failed");
  }
}
