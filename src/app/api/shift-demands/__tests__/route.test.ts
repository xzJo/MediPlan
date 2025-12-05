import { NextRequest } from "next/server";
import { GET, POST } from "../route";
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
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    shiftTemplate: {
      findUnique: jest.fn(),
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

describe("/api/shift-demands", () => {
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

      const request = new NextRequest("http://localhost/api/shift-demands");
      const response = await GET(request);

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

      const request = new NextRequest("http://localhost/api/shift-demands");
      const response = await GET(request);

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Hospital not found",
      });
    });

    it("should return 403 when staff user tries to access", async () => {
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
        "http://localhost/api/shift-demands?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });

    it("should return 403 when scheduler from different department tries to access", async () => {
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

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-2"
      );
      const response = await GET(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });
  });

  describe("GET /api/shift-demands", () => {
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

    it("should return 400 when departmentId is missing", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands");
      const response = await GET(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "departmentId is required",
      });
    });

    it("should return demands with filters", async () => {
      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue([
        {
          id: "demand-1",
          date: new Date("2024-01-15T00:00:00.000Z"),
          required: 5,
          template: { code: "DAY" },
        },
        {
          id: "demand-2",
          date: new Date("2024-01-16T00:00:00.000Z"),
          required: 3,
          template: { code: "NIGHT" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1&dateFrom=2024-01-15&dateTo=2024-01-20&templateId=DAY"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        demands: [
          {
            id: "demand-1",
            date: new Date("2024-01-15T00:00:00.000Z"),
            required: 5,
            template: { code: "DAY" },
          },
          {
            id: "demand-2",
            date: new Date("2024-01-16T00:00:00.000Z"),
            required: 3,
            template: { code: "NIGHT" },
          },
        ],
      });
    });

    it("should filter by date range", async () => {
      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue([
        {
          id: "demand-1",
          date: new Date("2024-01-15T00:00:00.000Z"),
          required: 5,
          template: { code: "DAY" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1&dateFrom=2024-01-10&dateTo=2024-01-20"
      );
      const response = await GET(request);

      expect(prisma.shiftDemand.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            date: {
              gte: new Date("2024-01-10T00:00:00.000Z"),
              lte: new Date("2024-01-20T23:59:59.999Z"),
            },
          }),
        })
      );
    });

    it("should filter by templateId", async () => {
      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1&templateId=NIGHT"
      );
      const response = await GET(request);

      expect(prisma.shiftDemand.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            templateId: "NIGHT",
          }),
        })
      );
    });

    it("should return empty results", async () => {
      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({ demands: [] });
    });
  });

  describe("POST /api/shift-demands", () => {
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

    it("should return 403 when non-scheduler tries to create", async () => {
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "staff",
        hospitalId: "hospital-1",
        staff: { id: "staff-1", role: "NURSE", departmentId: "dept-1" },
      });

      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          date: "2024-01-15",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 400 for invalid data", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "invalid-uuid",
          date: "01-15-2024",
          templateId: "",
          required: -1,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Validation failed",
          details: expect.any(Array),
        })
      );
    });

    it("should return 403 when scheduler tries to create in unauthorized department", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-2",
          date: "2024-01-15",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });

    it("should return 400 when template not found in department", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          date: "2024-01-15",
          templateId: "INVALID",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template not found in department",
      });
    });

    it("should return 409 for duplicate demand", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
      });

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue({
        id: "existing-demand",
        date: new Date("2024-01-15T00:00:00.000Z"),
        templateId: "template-1",
      });

      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          date: "2024-01-15",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Demand already exists for this date and template",
      });
    });

    it("should create demand successfully", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
      });

      (prisma.shiftDemand.findUnique as jest.Mock).mockResolvedValue(null);

      (prisma.shiftDemand.create as jest.Mock).mockResolvedValue({
        id: "new-demand",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        template: { code: "DAY" },
      });

      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          date: "2024-01-15",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(201);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        demand: {
          id: "new-demand",
          date: new Date("2024-01-15T00:00:00.000Z"),
          required: 5,
          template: { code: "DAY" },
        },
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
    });

    it("should reject invalid date format", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "123e4567-e89b-12d3-a456-426614174000",
          date: "01/15/2024",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject invalid date", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "123e4567-e89b-12d3-a456-426614174000",
          date: "2024-02-30",
          templateId: "DAY",
          required: 5,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject negative required", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "123e4567-e89b-12d3-a456-426614174000",
          date: "2024-01-15",
          templateId: "DAY",
          required: -1,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject required greater than 99", async () => {
      const request = new NextRequest("http://localhost/api/shift-demands", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "123e4567-e89b-12d3-a456-426614174000",
          date: "2024-01-15",
          templateId: "DAY",
          required: 100,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
    });
  });

  describe("Edge Cases", () => {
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

    it("should handle large datasets", async () => {
      const largeDataset = Array.from({ length: 1000 }, (_, i) => ({
        id: `demand-${i}`,
        date: new Date(`2024-01-${(i % 28) + 1}T00:00:00.000Z`),
        required: Math.floor(Math.random() * 10) + 1,
        template: { code: i % 2 === 0 ? "DAY" : "NIGHT" },
      }));

      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue(
        largeDataset
      );

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          demands: expect.any(Array),
        })
      );
    });

    it("should handle empty results gracefully", async () => {
      (prisma.shiftDemand.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({ demands: [] });
    });
  });
});
