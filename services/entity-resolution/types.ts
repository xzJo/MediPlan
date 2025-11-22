import { z } from "zod";

export type ResolveResult = {
  id: string;
  label: string;
  score?: number;
};

export type ResolutionCandidate = ResolveResult;

export type ResolutionErrorPayload = {
  type: "resolution_error";
  field: string;
  input: string;
  reason: "ambiguous" | "not_found";
  candidates?: Array<{ id: string; label: string; score?: number }>;
  message: string;
};

export type ResolverFn = (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
) => Promise<ResolveResult>;

// Interfaces for Prisma models
export interface Staff {
  id: string;
  hospitalId: string;
  departmentId?: string | null;
  role: "STAFF" | "SCHEDULER";
  staffId?: string | null;
  name?: string | null;
  email: string;
  phone?: string | null;
  experience?: number | null;
  levelId?: string | null;
  createdAt: Date;
}

export interface Department {
  id: string;
  hospitalId: string;
  name: string;
  createdAt: Date;
}

export interface Level {
  id: string;
  hospitalId: string;
  name: string;
  createdAt: Date;
}

export interface ShiftTemplate {
  id: string;
  hospitalId: string;
  departmentId: string;
  code: string;
  startMinute: number;
  endMinute: number;
  isNight: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DayOfWeekSchema = z.enum([
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
]);

const ScopeSchema = z.object({
  hospitalId: z.string(), // or .optional().nullable() if you really allow missing
  departmentId: z.string().nullable().optional(),
  levelId: z.string().nullable().optional(), // you had levelId in the example JSON
  levelIds: z.array(z.string()).nullable().optional(),
  staffIds: z.array(z.string()).nullable().optional(),
  shiftTemplateIds: z.array(z.string()).nullable().optional(),

  // Extra fields used by the optimiser:
  dayOfWeek: z.array(DayOfWeekSchema).nullable().optional(),
  startDate: z.string().nullable().optional(), // or z.coerce.date() if you want Date
  endDate: z.string().nullable().optional(),
});

const ParamsSchema = z.object({
  // Known params used by some constraints:
  staffPairs: z.array(z.array(z.string())).optional(),
  avoidTogether: z.boolean().optional(),
  // add more specific params as needed for other constraint types
});

export const DynamicConstraintSchema = z
  .object({
    // --- core fields used by optimisation ---
    constraintKey: z.string(),

    // Metadata for the algorithm:
    priority: z.enum(["HARD", "SOFT"]).optional(),
    description: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),

    scope: ScopeSchema,

    params: ParamsSchema.optional(),

    // If you want scheduleId inside jsonPayload as well:
    scheduleId: z.string().optional(),
  })
  .strict(); // no unknown top-level keys

export type DynamicConstraint = z.infer<typeof DynamicConstraintSchema>;
