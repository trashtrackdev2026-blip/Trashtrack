export const STAFF_BARANGAYS = [
  "Alangilan", "Calawit", "Looc", "Magapi", "Makina", "Malabanan", "Paligawan",
  "Palsara", "Poblacion", "Sala", "Sampalocan", "Solis", "San Sebastian",
] as const;
export const STAFF_SESSION_SECONDS = 8 * 60 * 60;
export const STAFF_RECENT_SECONDS = 5 * 60;
export const STAFF_IDLE_MS = 15 * 60 * 1000;
export type StaffRole = "admin" | "semi-admin";
export const STAFF_POSITIONS = ["Barangay Captain", "Secretary"] as const;
export const STAFF_MOBILE_LENGTH = 11;
export const STAFF_MOBILE_PATTERN = "09[0-9]{9}";
export const STAFF_MOBILE_HELP = "Enter an 11-digit Philippine mobile number starting with 09.";

export function staffMobileInput(value: string) {
  return value.replace(/[^0-9]/g, "").slice(0, STAFF_MOBILE_LENGTH);
}

export function validateStaffMobile(contact: string) {
  if (!new RegExp(`^${STAFF_MOBILE_PATTERN}$`).test(contact)) {
    throw new StaffAccessError(STAFF_MOBILE_HELP, 400, "staff/invalid-contact");
  }
}

export function staffPosition(value: unknown): string {
  const raw = String(value || "").trim();
  return STAFF_POSITIONS.find(position => position.toLowerCase() === raw.toLowerCase()) || (raw.toLowerCase() === "barangay secretary" ? "Secretary" : "");
}

export class StaffAccessError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 403, code?: string) { super(message); this.status = status; this.code = code; }
}
export function staffRole(value: unknown): StaffRole | null {
  const role = typeof value === "string" ? value.trim().toLowerCase() : "";
  return role === "admin" || role === "semi-admin" ? role : null;
}
export function barangayStaffLimit(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function occupiesBarangayStaffSlot(profile: Record<string, unknown>, barangay: string) {
  return staffRole(profile.role) === "semi-admin" && profile.barangay === barangay
    && (profile.accessStatus === "active" || profile.accessStatus === "activating");
}

export function validStaffBarangay(value: unknown): value is string {
  return typeof value === "string" && (STAFF_BARANGAYS as readonly string[]).includes(value);
}
// Only the authenticated MENRO management endpoint uses these fields. Public
// registration continues to use requestFields and cannot choose a staff role.
export function staffAssignmentFields(body: Record<string, unknown>) {
  const role = staffRole(body.role === undefined ? "Semi-Admin" : body.role);
  if (role !== "semi-admin") throw new StaffAccessError("Staff management assigns Semi-Admin access only. MENRO Admin roles cannot be granted or changed here.", 400);
  if (body.identityConfirmed !== true) throw new StaffAccessError("Confirm the official's identity and authority for this access.", 400);
  if (role === "semi-admin" && !validStaffBarangay(body.barangay)) throw new StaffAccessError("Assign one of Balete's 13 barangays for Semi-Admin access.", 400);
  return { role: "Semi-Admin" as const, barangay: body.barangay as string };
}
export function staffAccessProblem(profile: Record<string, unknown>, claims: Record<string, unknown>, now = Date.now() / 1000) {
  const role = staffRole(profile.role);
  if (!role || profile.accessStatus !== "active") return "This staff account needs MENRO approval or has been suspended.";
  if (claims.staffRole !== role || (role === "semi-admin" && claims.staffBarangay !== profile.barangay)) return "Refresh your sign-in to load the approved account permissions.";
  if (claims.email_verified !== true) return "Verify your email address before using staff access.";
  if (role === "semi-admin" && !validStaffBarangay(profile.barangay)) return "MENRO must assign this account to one of Balete's 13 barangays.";
  const authTime = typeof claims.auth_time === "number" ? claims.auth_time : 0;
  if (typeof profile.staffValidAfter === "number" && authTime <= profile.staffValidAfter) return "Your access changed. Sign in again.";
  if (!authTime || authTime > now + 60 || now - authTime > STAFF_SESSION_SECONDS) return "Your staff session expired. Sign in again.";
  const firebase = claims.firebase as Record<string, unknown> | undefined;
  if (profile.mfaRequired === true && firebase?.sign_in_second_factor !== "totp") return "Sign in with your authenticator code to use MENRO access.";
  return null;
}
export function requestFields(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const position = staffPosition(body.position);
  const contact = typeof body.contact === "string" ? body.contact.trim() : "";
  if (!name || name.length > 120 || !position || position.length > 120 || !contact || contact.length > 40 || !validStaffBarangay(body.barangay)) {
    throw new StaffAccessError("Enter your name, choose Barangay Captain or Secretary, and provide a contact number and valid Balete barangay.", 400);
  }
  return { name, position, contact, barangay: body.barangay };
}
