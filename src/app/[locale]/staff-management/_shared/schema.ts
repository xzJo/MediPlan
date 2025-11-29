// src/app/[locale]/staff-management/schema.ts
import { z } from "zod";

export const StaffRowSchema = z.object({
  name: z.string().trim().min(1, { message: "validation.nameRequired" }),
  departmentId: z.union([z.uuid(), z.literal("")]).optional(),
  role: z.enum(["STAFF", "SCHEDULER"]),
  staffId: z.string().trim().optional().or(z.literal("")),
  email: z.email({ message: "validation.emailInvalid" }),
  phone: z.string().trim().optional().or(z.literal("")),
  experience: z.coerce
    .number()
    .min(0, { message: "validation.experienceMin" })
    .optional()
    .or(z.nan()),
  levelId: z.union([z.uuid(), z.literal("")]).optional(),
});

export const StaffBulkSchema = z
  .array(StaffRowSchema)
  .min(1, { message: "validation.noRows" });
export type StaffRowInput = z.infer<typeof StaffRowSchema>;
