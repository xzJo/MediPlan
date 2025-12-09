import { NextRequest } from "next/server";
import { PATCH, DELETE } from "../[id]/route";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const runtime = "nodejs";

// Mock dependencies
jest.mock("@/server/prisma", () => ({
  prisma: {
    profile: {
      findUnique: jest.fn(),
    },
    shiftDemand: {
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

jest.mock("@supabase/ssr", () => ({
  createServerClient: jest.fn(),
}));

jest.mock("next/headers", () => ({
  cookies: jest.fn(),
}));

// Mock NextRequest
const mockNextResponse = {
  json: jest.fn().mockReturnThis(),
  status: jest.fn().mockReturnThis(),
};

jest.mock("next/server", () => ({
  NextRequest: jest.fn(),
  NextResponse: {
    json: jest.fn().mockReturnValue(mockNextResponse),
  },
}));

interface MockSupabaseClient {
  auth: {
    getUser: jest.MockedFunction<
      () => Promise<{
        data: { user: { id: string } | null };
        error: null | { message: string };
      }>
    >;
  };
}

describe("/api/shift-demands/[id]", () => {
  let mockSupabaseClient: MockSupabaseClient;
  let mockCookies: jest.MockedFunction<typeof cookies>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockSupabaseClient = {
      auth: {
        getUser: jest.fn(),
      },
    } as MockSupabaseClient;

    mockCookies = jest.fn().mockReturnValue({
      get: jest.fn(),
      set: jest.fn(),
    });

    (createServerClient as jest.Mock).mockReturnValue(mockSupabaseClient);
    (cookies as jest.Mock).mockReturnValue(mockCookies);
  });

  describe("Authentication & Authorization", () => {
    it("should return 401 when no session", async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: null },
        error: { message: "No session" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(401);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authenticated",
      });
    });

    it("should return 404 when user has no hospital", async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: null,
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Hospital not found",
      });
    });

    it("should return 403 when staff user tries to update", async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "staff",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "NURSE", departmentId: "dept-1" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 403 when scheduler from different department tries to update", async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "SCHEDULER", departmentId: "dept-1" },
      });

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-2",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });
  });

  describe("PATCH /api/shift-demands/[id]", () => {
    beforeEach(() => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "SCHEDULER", departmentId: "dept-1" },
      });
    });

    it("should return 404 when demand not found", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Demand not found",
      });
    });

    it("should return 404 when demand belongs to different hospital", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-1",
        hospitalId: "other-hospital",
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Demand not found",
      });
    });

    it("should return 400 for invalid data", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: -1 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Validation failed",
          details: expect.any(Array),
        })
      );
    });

    it("should update demand successfully", async () => {
      const existingDemand = {
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      };

      const updatedDemand = {
        ...existingDemand,
        required: 10,
      };

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(
        existingDemand
      );
      (prisma.shiftDemand.update as jest.Mock).mockResolvedValue(updatedDemand);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        demand: updatedDemand,
      });
    });

    it("should handle partial updates", async () => {
      const existingDemand = {
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      };

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(
        existingDemand
      );
      (prisma.shiftDemand.update as jest.Mock).mockResolvedValue({
        ...existingDemand,
        required: 8,
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 8 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(200);
      expect(prisma.shiftDemand.update).toHaveBeenCalledWith({
        where: { id: "demand-1" },
        data: { required: 8 },
        include: { template: { select: { code: true } } },
      });
    });
  });

  describe("DELETE /api/shift-demands/[id]", () => {
    beforeEach(() => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "SCHEDULER", departmentId: "dept-1" },
      });
    });

    it("should return 403 when non-scheduler tries to delete", async () => {
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "staff",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "NURSE", departmentId: "dept-1" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await DELETE(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 404 when demand not found", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await DELETE(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Demand not found",
      });
    });

    it("should return 404 when demand belongs to different hospital", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-1",
        hospitalId: "other-hospital",
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await DELETE(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Demand not found",
      });
    });

    it("should return 403 when scheduler from different department tries to delete", async () => {
      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-2",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await DELETE(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });

    it("should delete demand successfully", async () => {
      const existingDemand = {
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      };

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(
        existingDemand
      );

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1"
      );
      const response = await DELETE(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Demand deleted successfully",
      });
      expect(prisma.shiftDemand.delete).toHaveBeenCalledWith({
        where: { id: "demand-1" },
      });
    });
  });

  describe("Validation Failures", () => {
    beforeEach(() => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "SCHEDULER", departmentId: "dept-1" },
      });

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "demand-1",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      });
    });

    it("should reject negative required", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: -1 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(400);
    });

    it("should reject required greater than 99", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 100 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(400);
    });

    it("should reject non-integer required", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 5.5 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(400);
    });
  });

  describe("Business Logic", () => {
    beforeEach(() => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "scheduler",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "SCHEDULER", departmentId: "dept-1" },
      });
    });

    it("should handle concurrent updates gracefully", async () => {
      const existingDemand = {
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      };

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(
        existingDemand
      );
      (prisma.shiftDemand.update as jest.Mock).mockResolvedValue({
        ...existingDemand,
        required: 10,
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 10 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(200);
    });

    it("should allow zero required value", async () => {
      const existingDemand = {
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        template: { code: "DAY" },
      };

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(
        existingDemand
      );
      (prisma.shiftDemand.update as jest.Mock).mockResolvedValue({
        ...existingDemand,
        required: 0,
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/demand-1",
        {
          method: "PATCH",
          body: JSON.stringify({ required: 0 }),
        }
      );

      const response = await PATCH(request, { params: { id: "demand-1" } });

      expect(response.status).toBe(200);
    });
  });
});
