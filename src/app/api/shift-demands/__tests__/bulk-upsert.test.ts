import { NextRequest } from "next/server";
import { POST } from "../bulk-upsert/route";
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
    shiftTemplate: {
      findMany: jest.fn(),
    },
    shiftDemand: {
      upsert: jest.fn(),
      updateMany: jest.fn(),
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

describe("/api/shift-demands/bulk-upsert", () => {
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
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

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
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Hospital not found",
      });
    });

    it("should return 403 when staff user tries to bulk upsert", async () => {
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
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 403 when scheduler from different department tries to bulk upsert", async () => {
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
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-2",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });
  });

  describe("POST /api/shift-demands/bulk-upsert", () => {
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

    it("should return 400 for invalid data", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "invalid-uuid",
            items: [],
            mode: "invalid",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Validation failed",
          details: expect.any(Array),
        })
      );
    });

    it("should return 400 when templates not found in department", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        { id: "template-1", code: "DAY" },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [
              {
                date: "2024-01-15",
                templateId: "INVALID",
                required: 5,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Templates not found in department: INVALID",
      });
    });

    it("should handle merge mode successfully", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        { id: "template-1", code: "DAY" },
        { id: "template-2", code: "NIGHT" },
      ]);

      (prisma.shiftDemand.upsert as jest.Mock).mockResolvedValue({
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: 5,
              },
              {
                date: "2024-01-16",
                templateId: "NIGHT",
                required: 0,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Bulk upsert completed with merge mode",
        processed: 1,
        demands: [
          {
            id: "demand-1",
            date: new Date("2024-01-15T00:00:00.000Z"),
            required: 5,
            template: { code: "DAY" },
          },
        ],
      });
    });

    it("should handle replace mode successfully", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        { id: "template-1", code: "DAY" },
        { id: "template-2", code: "NIGHT" },
      ]);

      (prisma.shiftDemand.upsert as jest.Mock).mockResolvedValue({
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: 5,
              },
            ],
            mode: "replace",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Bulk upsert completed with replace mode",
        processed: 1,
        demands: [
          {
            id: "demand-1",
            date: new Date("2024-01-15T00:00:00.000Z"),
            required: 5,
            template: { code: "DAY" },
          },
        ],
      });
    });

    it("should handle empty items array", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Bulk upsert completed with merge mode",
        processed: 0,
        demands: [],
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

    it("should reject invalid departmentId", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "invalid-uuid",
            items: [],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject invalid date format in items", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "123e4567-e89b-12d3-a456-426614174000",
            items: [
              {
                date: "01/15/2024",
                templateId: "DAY",
                required: 5,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject invalid date in items", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "123e4567-e89b-12d3-a456-426614174000",
            items: [
              {
                date: "2024-02-30",
                templateId: "DAY",
                required: 5,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject negative required in items", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "123e4567-e89b-12d3-a456-426614174000",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: -1,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject required greater than 99 in items", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "123e4567-e89b-12d3-a456-426614174000",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: 100,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
    });

    it("should reject invalid mode", async () => {
      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "123e4567-e89b-12d3-a456-426614174000",
            items: [],
            mode: "invalid",
          }),
        }
      );

      const response = await POST(request);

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

    it("should handle merge mode with zero values correctly", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        { id: "template-1", code: "DAY" },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: 0,
              },
            ],
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(prisma.shiftDemand.upsert).not.toHaveBeenCalled();
    });

    it("should handle replace mode with date range correctly", async () => {
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        { id: "template-1", code: "DAY" },
      ]);

      (prisma.shiftDemand.upsert as jest.Mock).mockResolvedValue({
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: [
              {
                date: "2024-01-15",
                templateId: "DAY",
                required: 5,
              },
            ],
            mode: "replace",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(prisma.shiftDemand.updateMany).toHaveBeenCalled();
      expect(prisma.shiftDemand.upsert).toHaveBeenCalled();
    });

    it("should handle large datasets", async () => {
      const largeTemplates = Array.from({ length: 50 }, (_, i) => ({
        id: `template-${i}`,
        code: `CODE${i}`,
      }));

      const largeItems = Array.from({ length: 100 }, (_, i) => ({
        date: `2024-01-${(i % 28) + 1}`,
        templateId: `CODE${i % 50}`,
        required: Math.floor(Math.random() * 10),
      }));

      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue(
        largeTemplates
      );
      (prisma.shiftDemand.upsert as jest.Mock).mockResolvedValue({
        id: "demand-1",
        date: new Date("2024-01-15T00:00:00.000Z"),
        required: 5,
        template: { code: "DAY" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-demands/bulk-upsert",
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: "dept-1",
            items: largeItems,
            mode: "merge",
          }),
        }
      );

      const response = await POST(request);

      expect(response.status).toBe(200);
    });
  });
});
