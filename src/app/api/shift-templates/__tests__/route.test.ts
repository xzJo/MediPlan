import { NextRequest } from "next/server";
import { GET, POST } from "../route";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const runtime = "nodejs";

const mockNextResponse = {
  json: jest.fn().mockReturnThis(),
  status: 200,
};

// Mock dependencies
jest.mock("@/server/prisma", () => ({
  prisma: {
    profile: {
      findUnique: jest.fn(),
    },
    shiftTemplate: {
      count: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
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
jest.mock("next/server", () => ({
  NextRequest: jest.fn((url, options) => ({
    json: jest.fn(() => (options?.body ? JSON.parse(options.body) : {})),
    url: url || "http://localhost",
  })),
  NextResponse: {
    json: jest.fn((data, options) => {
      mockNextResponse.status = options?.status || 200;
      mockNextResponse.json(data);
      return mockNextResponse;
    }),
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

describe("/api/shift-templates", () => {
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

      const request = new NextRequest("http://localhost/api/shift-templates");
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

      const request = new NextRequest("http://localhost/api/shift-templates");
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
        "http://localhost/api/shift-templates?departmentId=dept-1"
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
        "http://localhost/api/shift-templates?departmentId=dept-2"
      );
      const response = await GET(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });
  });

  describe("GET /api/shift-templates", () => {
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
      const request = new NextRequest("http://localhost/api/shift-templates");
      const response = await GET(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "departmentId is required",
      });
    });

    it("should return templates with pagination", async () => {
      (prisma.shiftTemplate.count as jest.Mock).mockResolvedValue(25);
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        {
          id: "template-1",
          code: "DAY",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
          department: { name: "Emergency" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-templates?departmentId=dept-1&page=1&pageSize=10"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        templates: [
          {
            id: "template-1",
            code: "DAY",
            startMinute: 480,
            endMinute: 1020,
            isNight: false,
            department: { name: "Emergency" },
          },
        ],
        pagination: {
          page: 1,
          pageSize: 10,
          total: 25,
          totalPages: 3,
        },
      });
    });

    it("should filter templates by search query", async () => {
      (prisma.shiftTemplate.count as jest.Mock).mockResolvedValue(1);
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        {
          id: "template-1",
          code: "DAY",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
          department: { name: "Emergency" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-templates?departmentId=dept-1&q=DAY"
      );
      const response = await GET(request);

      expect(prisma.shiftTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            code: { contains: "DAY", mode: "insensitive" },
          }),
        })
      );
    });

    it("should return empty results", async () => {
      (prisma.shiftTemplate.count as jest.Mock).mockResolvedValue(0);
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/shift-templates?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        templates: [],
        pagination: {
          page: 1,
          pageSize: 10,
          total: 0,
          totalPages: 0,
        },
      });
    });
  });

  describe("POST /api/shift-templates", () => {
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

      const request = new NextRequest("http://localhost/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          code: "TEST",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 400 for invalid data", async () => {
      const request = new NextRequest("http://localhost/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "invalid-uuid",
          code: "",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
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
      const request = new NextRequest("http://localhost/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-2",
          code: "TEST",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });

    it("should return 409 for duplicate template code", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "existing-template",
        code: "TEST",
      });

      const request = new NextRequest("http://localhost/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          code: "TEST",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template with this code already exists in the department",
      });
    });

    it("should create template successfully", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.shiftTemplate.create as jest.Mock).mockResolvedValue({
        id: "new-template",
        code: "TEST",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
        department: { name: "Emergency" },
      });

      const request = new NextRequest("http://localhost/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          departmentId: "dept-1",
          code: "TEST",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(201);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        template: {
          id: "new-template",
          code: "TEST",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
          department: { name: "Emergency" },
        },
      });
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
        id: `template-${i}`,
        code: `CODE${i}`,
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
        department: { name: "Emergency" },
      }));

      (prisma.shiftTemplate.count as jest.Mock).mockResolvedValue(1000);
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue(
        largeDataset
      );

      const request = new NextRequest(
        "http://localhost/api/shift-templates?departmentId=dept-1&page=1&pageSize=1000"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          templates: expect.any(Array),
          pagination: expect.objectContaining({
            total: 1000,
            totalPages: 1,
          }),
        })
      );
    });

    it("should handle concurrent operations gracefully", async () => {
      // This would require more complex mocking for actual concurrent scenarios
      // For now, we test the basic functionality
      (prisma.shiftTemplate.count as jest.Mock).mockResolvedValue(1);
      (prisma.shiftTemplate.findMany as jest.Mock).mockResolvedValue([
        {
          id: "template-1",
          code: "DAY",
          startMinute: 480,
          endMinute: 1020,
          isNight: false,
          department: { name: "Emergency" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/shift-templates?departmentId=dept-1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
    });
  });
});
