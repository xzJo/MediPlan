// /mediplan/mediplan/src/types/schedule.ts
export type JobStatus =
  | "QUEUED"
  | "RUNNING"
  | "SUCCESS"
  | "FAILED"
  | "CANCELLED";

export type ConstraintStatus =
  | "INTERPRETING"
  | "UPDATING"
  | "PENDING"
  | "VERIFIED"
  | "APPLIED"
  | "ERROR";

export type ConstraintFulfillmentStatus =
  | "FULFILLED"
  | "PARTIALLY_FULFILLED"
  | "INFEASIBLE"
  | "UNFULFILLED"
  | "UNKNOWN";

export interface ConstraintFulfillment {
  status: ConstraintFulfillmentStatus;
  details?: string;
  checkedAt: string;
}

export interface Job {
  id: string;
  scheduleId?: string | null;
  type: string;
  status: JobStatus;
  payload?: Record<string, unknown>;
  resultPath?: string | null;
  error?: string | null;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface ConstraintVerification {
  id: string;
  dynamicConstraintId: string;
  scheduleVersionId?: string | null;
  feasible: boolean;
  reason?: string | null;
  details?: Record<string, unknown>;
  checkedAt: string;
}

export interface DynamicConstraint {
  id: string;
  scheduleId: string;
  constraintKey?: string | null;
  type?: string | null;
  jsonPayload?:
    | (Record<string, unknown> & { fulfillment?: ConstraintFulfillment })
    | null;
  priority?: "HARD" | "SOFT";
  description?: string | null;
  notes?: string | null;
  scope?: {
    hospitalId?: string | null;
    departmentId?: string | null;
    levelId?: string | null;
    levelIds?: string[] | null;
    staffIds?: string[] | null;
    shiftTemplateIds?: string[] | null;
    dayOfWeek?: string[] | null;
    startDate?: string | null;
    endDate?: string | null;
  } | null;
  status: ConstraintStatus;
  parsedAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  verifications?: ConstraintVerification[] | null;
}

export interface Assignment {
  id: string;
  hospitalId: string;
  staffId: string;
  staffName?: string | null;
  date: string; // ISO date string (day)
  templateId: string;
  templateCode?: string | null;
  departmentId: string;
  scheduleVersionId?: string | null;
  locked?: boolean;
  note?: string | null;
  code?: string | null;
  startMinute?: number;
  endMinute?: number;
}

export interface ScheduleVersion {
  id: string;
  scheduleId: string;
  name?: string | null;
  createdBy?: string | null;
  createdAt: string;
  snapshotPath?: string | null;
  isPublished: boolean;
  objectiveValue?: number | null;
  solverLogs?: string | null;
  assignments?: Assignment[] | null;
  constraintResults?: ConstraintVerification[] | null;
}

export interface Schedule {
  id: string;
  hospitalId: string;
  departmentId: string;
  name?: string | null;
  startDate: string;
  endDate: string;
  status: string;
  locked: boolean;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  latestUnavailabilityUpdatedAt?: string;
  latestVersionCreatedAt?: string;
  hasChangesDetected?: boolean;
  latestStaffUpdatedAt?: string;
  latestShiftTemplateUpdatedAt?: string;
  latestShiftDemandUpdatedAt?: string;
  constraints?: DynamicConstraint[] | null;
  jobs?: Job[] | null;
  versions?: ScheduleVersion[] | null;
  shiftTemplates?: Array<{
    id: string;
    code?: string | null;
    startMinute?: number;
    endMinute?: number;
  }> | null;
  assignments?: Assignment[];
}

export interface UserContext {
  hospitalId: string;
  departmentId?: string;
  userId: string;
}

export interface ShiftTemplate {
  id: string;
  departmentId: string;
  code: string;
  startMinute: number;
  endMinute: number;
  isNight: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftDemand {
  id: string;
  departmentId: string;
  date: string;
  templateId: string;
  required: number;
  createdAt: string;
  updatedAt: string;
}
