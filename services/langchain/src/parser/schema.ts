// services/langchain/src/parser/schema.ts
import { z } from "zod";

export const ConstraintPrioritySchema = z.enum(["HARD", "SOFT"]);
export type ConstraintPriority = z.infer<typeof ConstraintPrioritySchema>;

const DayOfWeekSchema = z.array(z.string()).nullable(); // e.g., ["MON", "FRI"]
export const ScopeSchema = z.object({
  hospitalId: z.uuid(),
  departmentId: z.uuid().nullable(),
  levelId: z.uuid().nullable(),
  staffIds: z.array(z.uuid()).nullable(),
  shiftTemplateIds: z.array(z.string()).nullable(), // shift templates often use CUIDs or short IDs
  dayOfWeek: DayOfWeekSchema,
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(), // ISO 8601 Date (YYYY-MM-DD)
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(), // ISO 8601 Date (YYYY-MM-DD)
});
export type Scope = z.infer<typeof ScopeSchema>;

export const ParamsSchema = z.record(z.string(), z.any()).optional();
export type Params = z.infer<typeof ParamsSchema>;

export const DynamicConstraintSchema = z.object({
  scheduleId: z.uuid(),
  constraintKey: z.string().min(1),
  priority: ConstraintPrioritySchema,
  description: z.string().min(1),
  notes: z.string().nullable(),
  scope: ScopeSchema,
  params: ParamsSchema,
});
export type DynamicConstraint = z.infer<typeof DynamicConstraintSchema>;
