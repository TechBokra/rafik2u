import type { Role } from '@rafiq/shared-types';

/**
 * Derive roles from verified Firebase ID-token claims ONLY.
 * Profile documents, local storage and UI state are never a source of roles:
 * users cannot self-assign teacher or admin. Claims are set by a trusted backend
 * (Admin SDK script or Cloud Function) after human approval.
 */
export function rolesFromClaims(claims: Record<string, unknown> | null | undefined): Role[] {
  const roles: Role[] = ['student'];
  if (!claims) return roles;
  if (claims.teacher === true) roles.push('teacher');
  if (claims.admin === true) roles.push('admin');
  return roles;
}

export const hasRole = (roles: readonly Role[], role: Role): boolean => roles.includes(role);
export const canUseTeacherPortal = (roles: readonly Role[]) => hasRole(roles, 'teacher') || hasRole(roles, 'admin');
export const canUseAdminPortal = (roles: readonly Role[]) => hasRole(roles, 'admin');

export const ROLE_LABELS_AR: Record<Role, string> = {
  student: 'طالب',
  teacher: 'معلم',
  admin: 'مشرف',
};
