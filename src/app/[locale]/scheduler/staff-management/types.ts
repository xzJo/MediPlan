// app/[locale]/staff-management/types.ts

/** Staff roles */
export type StaffRole = "STAFF" | "SCHEDULER";

/** Staff item used throughout the UI */
export type StaffItem = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  staffId: string | null;
  role: StaffRole;
  experience: number | null;
  departmentId: string | null;
  departmentName: string | null;
  levelId: string | null;
  levelName: string | null;
  latestInviteStatus?: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED" | null;
};

/** Tab value */
export type TabValue = "JOINED" | "INVITED" | "NOT_INVITED";

/** Option for selects (departments, levels, etc.) */
export type Option = {
  id: string;
  name: string;
};

/** Bulk update/delete results */
export type BulkActionResult = {
  ok: boolean;
  error?: string;
  detail?: string;
  count?: number; // for delete
  created?: number; // for invite
  failed?: Array<{ id: string; reason: string; code?: string }>; // for invite
};

/** Viewer permissions */
export type ViewerPerms = {
  canInvite: boolean;
};

/** Filters applied to the staff list */
export type StaffFilters = {
  search: string; // search by name/email/staffId
  departmentId: string | null;
  role: StaffRole | null;
};

/** ====== Row in edit mode ====== */
export type EditRow = {
  id: string;
  name: string;
  departmentId: string; // empty string means no department
  role: "STAFF" | "SCHEDULER";
  staffId: string;
  email: string;
  phone: string;
  experience: number | string; // string temporarily while editing
  levelId: string; // empty string means no level
};
