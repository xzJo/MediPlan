// app/[locale]/staff-management/import-file/action.ts

export type Option = { id: string; name: string };

export const ALLOWED_ROLES = ["STAFF", "SCHEDULER"] as const;
export type AllowedRole = (typeof ALLOWED_ROLES)[number];

export const TARGET_FIELDS = [
  "name",
  "department",
  "departmentId",
  "role",
  "staffId",
  "email",
  "phone",
  "experience",
  "level",
  "levelId",
  "__skip__",
] as const;
export type TargetField = (typeof TARGET_FIELDS)[number];

export type Column = {
  index: number; // 0-based file column index
  sample: string[]; // preview values
};

export type ResolvePayload = {
  department?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  level?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  role?: Record<string, AllowedRole>;
};

// ---------- Helpers ----------
export const safeString = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  try {
    return String(v);
  } catch {
    return "";
  }
};

export const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export const indexByNorm = (opts: Option[]) => {
  const map = new Map<string, Option>();
  opts.forEach((o) => map.set(norm(o.name), o));
  return map;
};

export const colLabel = (i: number) => {
  // Excel-like: A, B, ..., Z, AA, AB...
  let n = i;
  let s = "";
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return `Column ${s}`;
};

// ---------- Reason translations ----------
export type ReasonKey =
  | "missing_required"
  | "duplicate_in_file_email"
  | "duplicate_in_file_staffId"
  | "duplicate_in_file_phone"
  | "existing_email"
  | "existing_staffId"
  | "existing_phone";

export const KNOWN_REASONS: Record<ReasonKey, true> = {
  missing_required: true,
  duplicate_in_file_email: true,
  duplicate_in_file_staffId: true,
  duplicate_in_file_phone: true,
  existing_email: true,
  existing_staffId: true,
  existing_phone: true,
};

type TranslateFn = (key: string, ...args: unknown[]) => string;

export const reasonTextWith = (t: TranslateFn) => (reasons: string[]) =>
  reasons
    .map((r) => (r in KNOWN_REASONS ? t(`reasons.${r as ReasonKey}`) : r))
    .join("; ");
