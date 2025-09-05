import {
  ShiftTemplateCreateSchema,
  ShiftTemplateUpdateSchema,
} from "../schema";

describe("ShiftTemplateCreateSchema", () => {
  describe("valid inputs", () => {
    it("should accept valid create data", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "DAY",
        startMinute: 480, // 8:00 AM
        endMinute: 1020, // 5:00 PM
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual(validData);
      }
    });

    it("should accept valid night shift with wrap-over", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "NIGHT",
        startMinute: 1320, // 10:00 PM
        endMinute: 360, // 6:00 AM next day
        isNight: true,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should default isNight to false", () => {
      const dataWithoutIsNight = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "MORNING",
        startMinute: 360,
        endMinute: 720,
      };

      const result = ShiftTemplateCreateSchema.safeParse(dataWithoutIsNight);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.isNight).toBe(false);
      }
    });
  });

  describe("code validation", () => {
    it("should reject empty code", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("code");
      }
    });

    it("should reject code longer than 12 characters", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "VERY_LONG_CODE_EXCEEDING_LIMIT",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("code");
      }
    });

    it("should accept code exactly 12 characters", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "123456789012",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe("time validation", () => {
    it("should reject negative startMinute", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: -1,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("startMinute");
      }
    });

    it("should reject startMinute greater than 1440", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 1441,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("startMinute");
      }
    });

    it("should reject negative endMinute", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 480,
        endMinute: -1,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("endMinute");
      }
    });

    it("should reject endMinute greater than 1440", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 480,
        endMinute: 1441,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("endMinute");
      }
    });

    it("should accept boundary values (0 and 1440)", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 0,
        endMinute: 1440,
        isNight: true,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe("shift logic validation", () => {
    it("should reject non-night shift where endMinute <= startMinute", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 1020,
        endMinute: 480,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain(
          "For non-night shifts, end time must be after start time"
        );
        expect(result.error.issues[0].path).toContain("endMinute");
      }
    });

    it("should accept non-night shift where endMinute > startMinute", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should accept night shift where endMinute <= startMinute", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        code: "TEST",
        startMinute: 1320,
        endMinute: 360,
        isNight: true,
      };

      const result = ShiftTemplateCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe("departmentId validation", () => {
    it("should reject invalid UUID", () => {
      const invalidData = {
        departmentId: "invalid-uuid",
        code: "TEST",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("departmentId");
      }
    });
  });
});

describe("ShiftTemplateUpdateSchema", () => {
  describe("valid inputs", () => {
    it("should accept partial update data", () => {
      const validData = {
        code: "UPDATED",
      };

      const result = ShiftTemplateUpdateSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.code).toBe("UPDATED");
      }
    });

    it("should accept empty object", () => {
      const result = ShiftTemplateUpdateSchema.safeParse({});
      expect(result.success).toBe(true);
    });
  });

  describe("shift logic validation", () => {
    it("should reject update when both times provided and endMinute <= startMinute for non-night shift", () => {
      const invalidData = {
        startMinute: 1020,
        endMinute: 480,
        isNight: false,
      };

      const result = ShiftTemplateUpdateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain(
          "For non-night shifts, end time must be after start time"
        );
      }
    });

    it("should accept update when both times provided and endMinute > startMinute for non-night shift", () => {
      const validData = {
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
      };

      const result = ShiftTemplateUpdateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should accept update when only one time is provided", () => {
      const validData = {
        startMinute: 480,
      };

      const result = ShiftTemplateUpdateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should accept night shift update with wrap-over", () => {
      const validData = {
        startMinute: 1320,
        endMinute: 360,
        isNight: true,
      };

      const result = ShiftTemplateUpdateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });
});
