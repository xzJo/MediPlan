// app/[locale]/staff-management/constants.ts

import { StaffRole } from "./types";

/** Staff roles for dropdowns / select components */
export const STAFF_ROLES: { label: string; value: StaffRole }[] = [
  { label: "Staff", value: "STAFF" },
  { label: "Scheduler", value: "SCHEDULER" },
];

/** Default staff filters */
export const DEFAULT_FILTERS = {
  search: "",
  departmentId: null,
  role: null,
};

/** Table row height (for styling StaffTable / CardList) */
export const ROW_HEIGHT = 48;

/** Maximum bulk actions allowed at once */
export const MAX_BULK_ACTIONS = 50;

export const ALL = "__all__";
export const NONE = "__none__";
