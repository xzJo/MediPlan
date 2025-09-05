import {
  ShiftDemandCreateSchema,
  ShiftDemandUpdateSchema,
  ShiftDemandBulkUpsertSchema,
} from "../schema";

describe("ShiftDemandCreateSchema", () => {
  describe("valid inputs", () => {
    it("should accept valid create data", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-01-15",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual(validData);
      }
    });

    it("should accept boundary values for required", () => {
      const testCases = [{ required: 0 }, { required: 99 }];

      testCases.forEach(({ required }) => {
        const validData = {
          departmentId: "123e4567-e89b-12d3-a456-426614174000",
          date: "2024-01-15",
          templateId: "template-123",
          required,
        };

        const result = ShiftDemandCreateSchema.safeParse(validData);
        expect(result.success).toBe(true);
      });
    });
  });

  describe("departmentId validation", () => {
    it("should reject invalid UUID", () => {
      const invalidData = {
        departmentId: "invalid-uuid",
        date: "2024-01-15",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("departmentId");
      }
    });
  });

  describe("date validation", () => {
    it("should reject invalid date format", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "01-15-2024",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain(
          "Date must be in YYYY-MM-DD format"
        );
      }
    });

    it("should reject invalid date", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-02-30",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain("Invalid date");
      }
    });

    it("should accept valid leap year date", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-02-29",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should accept valid date", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-12-31",
        templateId: "template-123",
        required: 5,
      };

      const result = ShiftDemandCreateSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe("required validation", () => {
    it("should reject negative required", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-01-15",
        templateId: "template-123",
        required: -1,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject required greater than 99", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-01-15",
        templateId: "template-123",
        required: 100,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject non-integer required", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        date: "2024-01-15",
        templateId: "template-123",
        required: 5.5,
      };

      const result = ShiftDemandCreateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });
  });
});

describe("ShiftDemandUpdateSchema", () => {
  describe("valid inputs", () => {
    it("should accept valid update data", () => {
      const validData = {
        required: 10,
      };

      const result = ShiftDemandUpdateSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.required).toBe(10);
      }
    });

    it("should accept boundary values for required", () => {
      const testCases = [{ required: 0 }, { required: 99 }];

      testCases.forEach(({ required }) => {
        const validData = { required };
        const result = ShiftDemandUpdateSchema.safeParse(validData);
        expect(result.success).toBe(true);
      });
    });

    it("should accept undefined required", () => {
      const result = ShiftDemandUpdateSchema.safeParse({});
      expect(result.success).toBe(true);
    });
  });

  describe("required validation", () => {
    it("should reject negative required", () => {
      const invalidData = {
        required: -1,
      };

      const result = ShiftDemandUpdateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject required greater than 99", () => {
      const invalidData = {
        required: 100,
      };

      const result = ShiftDemandUpdateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject non-integer required", () => {
      const invalidData = {
        required: 5.5,
      };

      const result = ShiftDemandUpdateSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });
  });
});

describe("ShiftDemandBulkUpsertSchema", () => {
  describe("valid inputs", () => {
    it("should accept valid bulk upsert data", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 5,
          },
          {
            date: "2024-01-16",
            templateId: "template-2",
            required: 3,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.items).toHaveLength(2);
      }
    });

    it("should accept empty items array", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [],
        mode: "merge" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe("departmentId validation", () => {
    it("should reject invalid UUID", () => {
      const invalidData = {
        departmentId: "invalid-uuid",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("departmentId");
      }
    });
  });

  describe("items validation", () => {
    it("should reject items with invalid date format", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "01-15-2024",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain(
          "Date must be in YYYY-MM-DD format"
        );
      }
    });

    it("should reject items with invalid date", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-02-30",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain("Invalid date");
      }
    });

    it("should reject items with negative required", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: -1,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject items with required greater than 99", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 100,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });

    it("should reject items missing required fields", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            // missing required
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("required");
      }
    });
  });

  describe("mode validation", () => {
    it("should accept 'replace' mode", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "replace" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should accept 'merge' mode", () => {
      const validData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "merge" as const,
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it("should reject invalid mode", () => {
      const invalidData = {
        departmentId: "123e4567-e89b-12d3-a456-426614174000",
        items: [
          {
            date: "2024-01-15",
            templateId: "template-1",
            required: 5,
          },
        ],
        mode: "invalid" as "replace" | "merge",
      };

      const result = ShiftDemandBulkUpsertSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain("mode");
      }
    });
  });
});
