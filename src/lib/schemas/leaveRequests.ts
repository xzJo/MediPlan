import { z } from "zod";

export const LeaveKindEnum = z.enum(["FULL_DAY", "PARTIAL"]);

export const LeaveStatusEnum = z.enum([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELED",
]);

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine(
    (date) => {
      const [year, month, day] = date.split("-").map(Number);
      const d = new Date(year, month - 1, day);
      return (
        d.getFullYear() === year &&
        d.getMonth() === month - 1 &&
        d.getDate() === day
      );
    },
    {
      message: "Invalid date",
    }
  );

export const CreateLeaveRequestBaseSchema = z.object({
  kind: LeaveKindEnum,
  startDate: dateStringSchema,
  reason: z.string().optional(),
});

export const CreateFullDaySchema = CreateLeaveRequestBaseSchema.extend({
  kind: z.literal("FULL_DAY"),
  endDate: dateStringSchema,
}).refine((data) => new Date(data.endDate) >= new Date(data.startDate), {
  message: "End date must be on or after start date",
  path: ["endDate"],
});

export const CreatePartialSchema = CreateLeaveRequestBaseSchema.extend({
  kind: z.literal("PARTIAL"),
  endDate: dateStringSchema.optional(),
  templateId: z.string().min(1, "templateId is required"),
}).refine(
  (data) => !data.endDate || new Date(data.endDate) >= new Date(data.startDate),
  {
    message: "End date must be on or after start date",
    path: ["endDate"],
  }
);

export const UpdateLeaveRequestSchema = z.object({
  status: LeaveStatusEnum.optional(),
  reason: z.string().optional(),
});

export const LeaveRequestDecisionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().optional(),
});

export type LeaveKind = z.infer<typeof LeaveKindEnum>;
export type LeaveStatus = z.infer<typeof LeaveStatusEnum>;
export type CreateFullDayInput = z.infer<typeof CreateFullDaySchema>;
export type CreatePartialInput = z.infer<typeof CreatePartialSchema>;
export type UpdateLeaveRequestInput = z.infer<typeof UpdateLeaveRequestSchema>;
export type LeaveRequestDecisionInput = z.infer<
  typeof LeaveRequestDecisionSchema
>;
