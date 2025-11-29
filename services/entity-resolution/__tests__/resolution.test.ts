// import { describe, it, expect, vi, beforeEach } from "vitest";
// import { resolveStaff } from "../resolvers/staff";
// import { resolveDepartment } from "../resolvers/department";
// import { resolveLevel } from "../resolvers/level";
// import { resolveShiftTemplate } from "../resolvers/shiftTemplate";
// import { resolveAll } from "../resolveAll";
// import { resolveAndValidateConstraint } from "../resolveAndValidate";
// import { mockPrisma } from "../types";

// // Mock the types module to control mockPrisma
// vi.mock("../types", () => ({
//   mockPrisma: {
//     staff: {
//       findMany: vi.fn() as any,
//       findUnique: vi.fn() as any,
//     },
//     department: {
//       findMany: vi.fn() as any,
//       findUnique: vi.fn() as any,
//     },
//     level: {
//       findMany: vi.fn() as any,
//       findUnique: vi.fn() as any,
//     },
//     shiftTemplate: {
//       findMany: vi.fn() as any,
//       findUnique: vi.fn() as any,
//     },
//   },
//   DynamicConstraintSchema: {
//     parse: vi.fn((data: any) => data), // Mock parse to return data as is
//   },
// }));

// describe("Entity Resolution Tests", () => {
//   beforeEach(() => {
//     vi.clearAllMocks();
//   });

//   describe("resolveStaff", () => {
//     const scope = { hospitalId: "hospital-1" };

//     it("should passthrough UUID if valid and exists", async () => {
//       const uuid = "550e8400-e29b-41d4-a716-446655440000";
//       mockPrisma.staff.findUnique.mockResolvedValue({
//         id: uuid,
//         hospitalId: "hospital-1",
//         name: "John Doe",
//         email: "john@example.com",
//       });

//       const result = await resolveStaff(uuid, scope);
//       expect(result).toEqual({ id: uuid, label: "John Doe" });
//       expect(mockPrisma.staff.findUnique).toHaveBeenCalledWith({
//         where: { id: uuid },
//       });
//     });

//     it("should return exact match", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany.mockResolvedValue([
//         {
//           id: "staff-1",
//           hospitalId: "hospital-1",
//           name: "John Doe",
//           email: "john@example.com",
//         },
//       ]);

//       const result = await resolveStaff("John Doe", scope);
//       expect(result).toEqual({ id: "staff-1", label: "John Doe" });
//     });

//     it("should return case-insensitive match", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany
//         .mockResolvedValueOnce([]) // exact match
//         .mockResolvedValueOnce([
//           {
//             id: "staff-1",
//             hospitalId: "hospital-1",
//             name: "john doe",
//             email: "john@example.com",
//           },
//         ]);

//       const result = await resolveStaff("JOHN DOE", scope);
//       expect(result).toEqual({ id: "staff-1", label: "john doe" });
//     });

//     it("should return fuzzy match with similarity > 0.7", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany
//         .mockResolvedValueOnce([]) // exact
//         .mockResolvedValueOnce([]) // insensitive
//         .mockResolvedValueOnce([
//           {
//             id: "staff-1",
//             hospitalId: "hospital-1",
//             name: "John Doe",
//             email: "john@example.com",
//           },
//         ]);

//       const result = await resolveStaff("Jon Doe", scope);
//       expect(result).toEqual({
//         id: "staff-1",
//         label: "John Doe",
//         score: expect.any(Number),
//       });
//     });

//     it("should throw ambiguous error for multiple matches in stage 2", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany.mockResolvedValue([
//         { id: "staff-1", hospitalId: "hospital-1", name: "John Doe" },
//         { id: "staff-2", hospitalId: "hospital-1", name: "John Doe" },
//       ]);

//       await expect(resolveStaff("John Doe", scope)).rejects.toThrow(
//         "Multiple staff matches"
//       );
//     });

//     it("should throw ambiguous error for tied fuzzy scores", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany
//         .mockResolvedValueOnce([]) // exact
//         .mockResolvedValueOnce([]) // insensitive
//         .mockResolvedValueOnce([
//           {
//             id: "staff-1",
//             hospitalId: "hospital-1",
//             name: "John",
//             email: "john@example.com",
//           },
//           {
//             id: "staff-2",
//             hospitalId: "hospital-1",
//             name: "Jon",
//             email: "jon@example.com",
//           },
//         ]);

//       await expect(resolveStaff("Jn", scope)).rejects.toThrow(
//         "Multiple staff matches with same score"
//       );
//     });

//     it("should throw not found error", async () => {
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany.mockResolvedValue([]);

//       await expect(resolveStaff("Nonexistent", scope)).rejects.toThrow(
//         "No staff found"
//       );
//     });
//   });

//   describe("resolveDepartment", () => {
//     const scope = { hospitalId: "hospital-1" };

//     it("should passthrough UUID if valid and exists", async () => {
//       const uuid = "550e8400-e29b-41d4-a716-446655440000";
//       mockPrisma.department.findUnique.mockResolvedValue({
//         id: uuid,
//         hospitalId: "hospital-1",
//         name: "Cardiology",
//       });

//       const result = await resolveDepartment(uuid, scope);
//       expect(result).toEqual({ id: uuid, label: "Cardiology" });
//     });

//     it("should return exact match", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "Cardiology" },
//       ]);

//       const result = await resolveDepartment("Cardiology", scope);
//       expect(result).toEqual({ id: "dept-1", label: "Cardiology" });
//     });

//     it("should return case-insensitive match", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "cardiology" },
//       ]);

//       const result = await resolveDepartment("CARDIOLOGY", scope);
//       expect(result).toEqual({ id: "dept-1", label: "cardiology" });
//     });

//     it("should return fuzzy match", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "Cardiology" },
//       ]);

//       const result = await resolveDepartment("Cardiolgy", scope);
//       expect(result).toEqual({
//         id: "dept-1",
//         label: "Cardiology",
//         score: expect.any(Number),
//       });
//     });

//     it("should throw ambiguous error", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "Cardiology" },
//         { id: "dept-2", hospitalId: "hospital-1", name: "Cardiology" },
//       ]);

//       await expect(resolveDepartment("Cardiology", scope)).rejects.toThrow(
//         "Multiple department matches"
//       );
//     });

//     it("should throw not found error", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([]);

//       await expect(resolveDepartment("Nonexistent", scope)).rejects.toThrow(
//         "No department found"
//       );
//     });
//   });

//   describe("resolveLevel", () => {
//     const scope = { hospitalId: "hospital-1" };

//     it("should passthrough UUID if valid and exists", async () => {
//       const uuid = "550e8400-e29b-41d4-a716-446655440000";
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: uuid, hospitalId: "hospital-1", name: "Senior" },
//       ]);

//       const result = await resolveLevel(uuid, scope);
//       expect(result).toEqual({ id: uuid, label: "Senior" });
//     });

//     it("should return exact match", async () => {
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "Senior" },
//       ]);

//       const result = await resolveLevel("Senior", scope);
//       expect(result).toEqual({ id: "level-1", label: "Senior" });
//     });

//     it("should return case-insensitive match", async () => {
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "senior" },
//       ]);

//       const result = await resolveLevel("SENIOR", scope);
//       expect(result).toEqual({ id: "level-1", label: "senior" });
//     });

//     it("should return fuzzy match", async () => {
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "Senior" },
//       ]);

//       const result = await resolveLevel("Senor", scope);
//       expect(result).toEqual({
//         id: "level-1",
//         label: "Senior",
//         score: expect.any(Number),
//       });
//     });

//     it("should throw ambiguous error", async () => {
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "Senior" },
//         { id: "level-2", hospitalId: "hospital-1", name: "Senior" },
//       ]);

//       await expect(resolveLevel("Senior", scope)).rejects.toThrow(
//         "Multiple level matches"
//       );
//     });

//     it("should throw not found error", async () => {
//       mockPrisma.level.findMany.mockResolvedValue([]);

//       await expect(resolveLevel("Nonexistent", scope)).rejects.toThrow(
//         "No level found"
//       );
//     });
//   });

//   describe("resolveShiftTemplate", () => {
//     const scope = { hospitalId: "hospital-1", departmentId: "dept-1" };

//     it("should fail if departmentId is missing", async () => {
//       await expect(
//         resolveShiftTemplate("DAY", { hospitalId: "hospital-1" })
//       ).rejects.toThrow("departmentId is required");
//     });

//     it("should passthrough UUID if valid and exists", async () => {
//       const uuid = "550e8400-e29b-41d4-a716-446655440000";
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue({
//         id: uuid,
//         hospitalId: "hospital-1",
//         departmentId: "dept-1",
//         code: "DAY",
//       });

//       const result = await resolveShiftTemplate(uuid, scope);
//       expect(result).toEqual({ id: uuid, label: "DAY" });
//     });

//     it("should return exact match", async () => {
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//       ]);

//       const result = await resolveShiftTemplate("DAY", scope);
//       expect(result).toEqual({ id: "shift-1", label: "DAY" });
//     });

//     it("should return case-insensitive match", async () => {
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "day",
//         },
//       ]);

//       const result = await resolveShiftTemplate("DAY", scope);
//       expect(result).toEqual({ id: "shift-1", label: "day" });
//     });

//     it("should return fuzzy match", async () => {
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//       ]);

//       const result = await resolveShiftTemplate("DY", scope);
//       expect(result).toEqual({
//         id: "shift-1",
//         label: "DAY",
//         score: expect.any(Number),
//       });
//     });

//     it("should throw ambiguous error", async () => {
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//         {
//           id: "shift-2",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//       ]);

//       await expect(resolveShiftTemplate("DAY", scope)).rejects.toThrow(
//         "Multiple shiftTemplate matches"
//       );
//     });

//     it("should throw not found error", async () => {
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([]);

//       await expect(resolveShiftTemplate("NIGHT", scope)).rejects.toThrow(
//         "No shiftTemplate found"
//       );
//     });
//   });

//   describe("resolveAll", () => {
//     beforeEach(() => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "Cardiology" },
//       ]);
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//       ]);
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany.mockResolvedValue([
//         { id: "staff-1", hospitalId: "hospital-1", name: "John Doe" },
//         { id: "staff-2", hospitalId: "hospital-1", name: "Jane Smith" },
//       ]);
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "Senior" },
//       ]);
//     });

//     it("should resolve sequentially and clean up input fields", async () => {
//       const input = {
//         scope: {
//           hospitalId: "hospital-1",
//           departmentName: "Cardiology",
//           shiftCodes: ["DAY"],
//           humanNames: ["John Doe"],
//           levelNames: ["Senior"],
//         },
//         constraintKey: "SOME_CONSTRAINT",
//       };

//       const result = await resolveAll(input);

//       expect(result.scope).toHaveProperty("departmentId", "dept-1");
//       expect(result.scope).toHaveProperty("shiftTemplateIds", ["shift-1"]);
//       expect(result.scope).toHaveProperty("staffIds", ["staff-1"]);
//       expect(result.scope).toHaveProperty("levelIds", ["level-1"]);
//       expect(result.scope).not.toHaveProperty("departmentName");
//       expect(result.scope).not.toHaveProperty("shiftCodes");
//       expect(result.scope).not.toHaveProperty("humanNames");
//       expect(result.scope).not.toHaveProperty("levelNames");
//     });

//     it("should apply AVOID_STAFF_COMBINATION transformation when staffIds.length === 2", async () => {
//       const input = {
//         scope: {
//           hospitalId: "hospital-1",
//           departmentName: "Cardiology",
//           shiftCodes: ["DAY"],
//           humanNames: ["John Doe", "Jane Smith"],
//           levelNames: ["Senior"],
//         },
//         constraintKey: "AVOID_STAFF_COMBINATION",
//       };

//       const result = await resolveAll(input);

//       expect(result.params).toEqual({ staffPairs: [["staff-1", "staff-2"]] });
//     });
//   });

//   describe("resolveAndValidate", () => {
//     it("should clone input, resolve, and validate with Zod", async () => {
//       mockPrisma.department.findUnique.mockResolvedValue(null);
//       mockPrisma.department.findMany.mockResolvedValue([
//         { id: "dept-1", hospitalId: "hospital-1", name: "Cardiology" },
//       ]);
//       mockPrisma.shiftTemplate.findUnique.mockResolvedValue(null);
//       mockPrisma.shiftTemplate.findMany.mockResolvedValue([
//         {
//           id: "shift-1",
//           hospitalId: "hospital-1",
//           departmentId: "dept-1",
//           code: "DAY",
//         },
//       ]);
//       mockPrisma.staff.findUnique.mockResolvedValue(null);
//       mockPrisma.staff.findMany.mockResolvedValue([
//         { id: "staff-1", hospitalId: "hospital-1", name: "John Doe" },
//       ]);
//       mockPrisma.level.findMany.mockResolvedValue([
//         { id: "level-1", hospitalId: "hospital-1", name: "Senior" },
//       ]);

//       const input = {
//         scope: {
//           hospitalId: "hospital-1",
//           departmentName: "Cardiology",
//           shiftCodes: ["DAY"],
//           humanNames: ["John Doe"],
//           levelNames: ["Senior"],
//         },
//         constraintKey: "SOME_CONSTRAINT",
//       };

//       const result = await resolveAndValidateConstraint(input);

//       expect(result.scope).toHaveProperty("departmentId");
//       expect(result.scope).toHaveProperty("shiftTemplateIds");
//       expect(result.scope).toHaveProperty("staffIds");
//       expect(result.scope).toHaveProperty("levelIds");
//       expect(result.constraintKey).toBe("SOME_CONSTRAINT");
//     });
//   });
// });
