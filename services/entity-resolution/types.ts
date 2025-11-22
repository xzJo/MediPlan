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

export const DynamicConstraintSchema = z.object({
  scope: z.object({
    staffIds: z.array(z.string()).optional().nullable(),
    departmentId: z.string().optional().nullable(),
    levelIds: z.array(z.string()).optional().nullable(),
    shiftTemplateIds: z.array(z.string()).optional().nullable(),
  }),
  params: z.object({
    staffPairs: z.array(z.array(z.string())).optional(),
  }),
  constraintKey: z.string(),
});

// // Mock data
// const mockStaffData: Staff[] = [
//   {
//     id: "mock-staff-1",
//     hospitalId: "mock-hospital",
//     departmentId: "mock-dept",
//     role: "STAFF",
//     staffId: "001",
//     name: "Mock Staff",
//     email: "mock@staff.com",
//     phone: "123-456-7890",
//     experience: 2,
//     levelId: "mock-level",
//     createdAt: new Date(),
//   },
// ];

// const mockDepartmentData: Department[] = [
//   {
//     id: "mock-dept",
//     hospitalId: "mock-hospital",
//     name: "Mock Department",
//     createdAt: new Date(),
//   },
// ];

// const mockLevelData: Level[] = [
//   {
//     id: "mock-level",
//     hospitalId: "mock-hospital",
//     name: "Mock Level",
//     createdAt: new Date(),
//   },
// ];

// const mockShiftTemplateData: ShiftTemplate[] = [
//   {
//     id: "mock-shift",
//     hospitalId: "mock-hospital",
//     departmentId: "mock-dept",
//     code: "DAY",
//     startMinute: 480,
//     endMinute: 1020,
//     isNight: false,
//     createdAt: new Date(),
//     updatedAt: new Date(),
//   },
// ];

// type FindUniqueArgs = { where: { id: string } };

// export const mockPrisma = {
//   staff: {
//     findMany: (args?: unknown): Promise<Staff[]> =>
//       Promise.resolve(mockStaffData),
//     findUnique: (args: FindUniqueArgs): Promise<Staff | null> => {
//       const id = args.where.id;
//       return Promise.resolve(mockStaffData.find((s) => s.id === id) || null);
//     },
//   },
//   department: {
//     findMany: (args?: unknown): Promise<Department[]> =>
//       Promise.resolve(mockDepartmentData),
//     findUnique: (args: FindUniqueArgs): Promise<Department | null> => {
//       const id = args.where.id;
//       return Promise.resolve(
//         mockDepartmentData.find((d) => d.id === id) || null
//       );
//     },
//   },
//   level: {
//     findMany: (args?: unknown): Promise<Level[]> =>
//       Promise.resolve(mockLevelData),
//     findUnique: (args: FindUniqueArgs): Promise<Level | null> => {
//       const id = args.where.id;
//       return Promise.resolve(mockLevelData.find((l) => l.id === id) || null);
//     },
//   },
//   shiftTemplate: {
//     findMany: (args?: unknown): Promise<ShiftTemplate[]> =>
//       Promise.resolve(mockShiftTemplateData),
//     findUnique: (args: FindUniqueArgs): Promise<ShiftTemplate | null> => {
//       const id = args.where.id;
//       return Promise.resolve(
//         mockShiftTemplateData.find((st) => st.id === id) || null
//       );
//     },
//   },
// };
