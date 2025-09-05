import { z } from "zod";

export const ShiftDemandCreateSchema = z
  .object({
    departmentId: z.string().uuid(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
    templateId: z.string(),
    required: z.coerce.number().int().min(0).max(99),
  })
  .refine(
    (data) => {
      // Validate date is valid and matches the input
      const [year, month, day] = data.date.split("-").map(Number);
      const date = new Date(year, month - 1, day);
      return (
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day
      );
    },
    {
      message: "Invalid date",
      path: ["date"],
    }
  );

export const ShiftDemandUpdateSchema = z.object({
  required: z.number().int().min(0).max(99).optional(),
});

export const ShiftDemandBulkUpsertSchema = z.object({
  departmentId: z.string().uuid(),
  items: z.array(
    z
      .object({
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
        templateId: z.string(),
        required: z.number().int().min(0).max(99),
      })
      .refine(
        (item) => {
          // Validate date is valid and matches the input
          const [year, month, day] = item.date.split("-").map(Number);
          const date = new Date(year, month - 1, day);
          return (
            date.getFullYear() === year &&
            date.getMonth() === month - 1 &&
            date.getDate() === day
          );
        },
        {
          message: "Invalid date",
          path: ["date"],
        }
      )
  ),
  mode: z.enum(["replace", "merge"]),
});

export type ShiftDemandCreateInput = z.infer<typeof ShiftDemandCreateSchema>;
export type ShiftDemandUpdateInput = z.infer<typeof ShiftDemandUpdateSchema>;
export type ShiftDemandBulkUpsertInput = z.infer<
  typeof ShiftDemandBulkUpsertSchema
>;
