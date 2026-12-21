export type UserRole = "super_admin" | "company_admin" | "manager" | "inspector" | "viewer";

export const ROLE_HIERARCHY: UserRole[] = [
  "viewer",
  "inspector",
  "manager",
  "company_admin",
  "super_admin",
];

/**
 * Checks if a user role meets the minimum required role based on the hierarchy.
 */
export function hasMinimumRole(userRole: UserRole, requiredRole: UserRole): boolean {
  const userIndex = ROLE_HIERARCHY.indexOf(userRole);
  const reqIndex = ROLE_HIERARCHY.indexOf(requiredRole);
  return userIndex >= reqIndex;
}

/**
 * Resolves the effective UserRole from both `company_memberships.role` and
 * `user_roles.role` (system role). Ensures that an explicit "Viewer" role in
 * either source is respected and cannot be escalated by a stale membership role.
 */
export function resolveEffectiveRole(
  membershipRole?: string | null,
  systemRole?: string | null,
  memberships?: Array<{ role?: string | null }>
): UserRole {
  const sysLower = (systemRole || "").toLowerCase().trim();
  const memLower = (membershipRole || "").toLowerCase().trim();

  const isSuperAdmin =
    memLower === "super_admin" ||
    (memberships || []).some((m) => (m.role || "").toLowerCase().trim() === "super_admin") ||
    sysLower === "super admin" ||
    sysLower === "super_admin" ||
    sysLower === "superadmin";

  if (isSuperAdmin) return "super_admin";

  const isCompanyAdmin =
    memLower === "company_admin" ||
    (memberships || []).some((m) => (m.role || "").toLowerCase().trim() === "company_admin") ||
    sysLower === "company admin" ||
    sysLower === "company_admin" ||
    sysLower === "companyadmin" ||
    sysLower === "admin" ||
    sysLower === "administrator";

  if (isCompanyAdmin) return "company_admin";

  if (sysLower === "viewer" || memLower === "viewer") {
    return "viewer";
  }

  if (sysLower === "manager" || memLower === "manager") {
    return "manager";
  }

  if (sysLower === "operator" || sysLower === "inspector" || memLower === "inspector") {
    return "inspector";
  }

  if (ROLE_HIERARCHY.includes(memLower as UserRole)) {
    return memLower as UserRole;
  }

  return "viewer";
}

/**
 * Returns true when the user's effective role is "viewer" (read-only).
 */
export function isViewerRole(
  membershipRole?: string | null,
  systemRole?: string | null,
  memberships?: Array<{ role?: string | null }>
): boolean {
  return resolveEffectiveRole(membershipRole, systemRole, memberships) === "viewer";
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string;
  designation: string;
  is_active: boolean;
  must_change_password?: boolean;
  login_restriction_type?: string;
  allowed_start_time?: string;
  allowed_end_time?: string;
  allowed_days?: number[];
  timezone?: string;
  device_restriction_type?: string;
  allowed_start_date?: string | null;
  allowed_end_date?: string | null;
  last_sign_in: string | null;
  created_at: string;
  updated_at: string;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
  serial_no?: string | null;
  registration_no?: string | null;
  tax_id?: string | null;
  company_email?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  address?: string | null;
  country?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  description?: string | null;
  max_users?: number;
  subscription_plan?: string;
  is_active?: boolean;
  logo_url: string | null;
  settings: any;
  created_at: string;
  updated_at: string;
}

export interface CompanyMembership {
  id: string;
  user_id: string;
  company_id: string;
  role: UserRole;
  is_active: boolean;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
}
