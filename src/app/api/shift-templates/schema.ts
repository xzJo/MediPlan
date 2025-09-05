import { z } from "zod";

export const ShiftTemplateCreateSchema = z
  .object({
    departmentId: z.string().uuid(),
    code: z.string().trim().min(1).max(12),
    startMinute: z.coerce.number().int().min(0).max(1440),
    endMinute: z.coerce.number().int().min(0).max(1440),
    isNight: z.coerce.boolean().default(false),
  })
  .refine(
    (data) => {
      // For non-night shifts: endMinute > startMinute
      if (!data.isNight) {
        return data.endMinute > data.startMinute;
      }
      // For night shifts: allow wrap-over (no restriction)
      return true;
    },
    {
      message: "For non-night shifts, end time must be after start time",
      path: ["endMinute"],
    }
  );

export const ShiftTemplateUpdateSchema = z
  .object({
    code: z.string().trim().min(1).max(12).optional(),
    startMinute: z.coerce.number().int().min(0).max(1440).optional(),
    endMinute: z.coerce.number().int().min(0).max(1440).optional(),
    isNight: z.coerce.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.startMinute !== undefined && data.endMinute !== undefined) {
        const isNight = data.isNight ?? false;
        if (!isNight) {
          return data.endMinute > data.startMinute;
        }
      }
      return true;
    },
    {
      message: "For non-night shifts, end time must be after start time",
      path: ["endMinute"],
    }
  );

export type ShiftTemplateCreateInput = z.infer<
  typeof ShiftTemplateCreateSchema
>;
export type ShiftTemplateUpdateInput = z.infer<
  typeof ShiftTemplateUpdateSchema
>;
