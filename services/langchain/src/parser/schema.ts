// services/langchain/src/parser/schema.ts
import { z } from "zod";

export const ParsedScopeSchema = z
  .object({
    // canonical IDs if the model ever outputs them:
    hospitalId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    levelId: z.string().uuid().nullable().optional(),

    // human-friendly fields
    departmentName: z.string().nullable().optional(),
    humanNames: z.array(z.string()).nullable().optional(),
    staffIds: z.array(z.string()).nullable().optional(), // allow *any* string here
    levelNames: z.array(z.string()).nullable().optional(),
    levelIds: z.array(z.string()).nullable().optional(),

    shiftCodes: z.array(z.string()).nullable().optional(),
    shiftTemplateIds: z.array(z.string()).nullable().optional(),

    // days and dates — allow strings, resolution layer will normalize
    dayOfWeek: z.array(z.string()).nullable().optional(), // could be "MON" or "Monday"
    startDate: z.string().nullable().optional(), // may or may not be strict ISO
    endDate: z.string().nullable().optional(),
  })
  .catchall(z.unknown()); // allow unexpected keys from LLM
export type ParsedScope = z.infer<typeof ParsedScopeSchema>;

export const ParsedConstraintSchema = z
  .object({
    scheduleId: z.string().optional(), // we will override with true id
    constraintKey: z.string().min(1),
    priority: z.enum(["HARD", "SOFT"]).optional(), // we can default later
    description: z.string().min(1),
    notes: z.string().nullable().optional(),
    scope: ParsedScopeSchema,
    params: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown());
export type ParsedConstraint = z.infer<typeof ParsedConstraintSchema>;
