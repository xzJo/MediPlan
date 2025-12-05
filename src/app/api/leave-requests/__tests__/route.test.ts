import { NextRequest } from "next/server";
import { GET, POST } from "../route";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";

export const runtime = "nodejs";

const mockNextResponse = {
  json: jest.fn().mockReturnThis(),
  status: jest.fn().mockReturnThis(),
};

// Mock next/server first
jest.mock("next/server", () => ({
  NextRequest: jest.fn(),
  NextResponse: {
    json: jest.fn().mockReturnValue(mockNextResponse),
  },
}));

// Mock dependencies
jest.mock("@/server/prisma", () => ({
  prisma: {
    profile: {
      findUnique: jest.fn(),
    },
    leaveRequest: {
      findMany: jest.fn(),
      create: jest.fn(),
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

jest.mock("@/lib/supabaseServer", () => ({
  supabaseServer: {
    channel: jest.fn().mockReturnValue({
      send: jest.fn(),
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

describe("/api/leave-requests", () => {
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

      const request = new NextRequest("http://localhost/api/leave-requests");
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
        role: "staff",
        hospitalId: null,
      });

      const request = new NextRequest("http://localhost/api/leave-requests");
      const response = await GET(request);

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Hospital not found",
      });
    });

    it("should return 403 when no staff profile", async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });

      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "staff",
        hospitalId: "hospital-1",
        staff: null,
      });

      const request = new NextRequest("http://localhost/api/leave-requests");
      const response = await GET(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Staff profile required",
      });
    });
  });

  describe("GET /api/leave-requests", () => {
    beforeEach(() => {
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
    });

    it("should return user's leave requests with pagination", async () => {
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
        {
          id: "req-1",
          startDate: new Date("2024-01-15T00:00:00.000Z"),
          endDate: new Date("2024-01-16T00:00:00.000Z"),
          kind: "FULL_DAY",
          status: "PENDING",
          reason: "Vacation",
          staff: { name: "John Doe", email: "john@example.com" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/leave-requests?limit=10"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        requests: [
          {
            id: "req-1",
            startDate: new Date("2024-01-15T00:00:00.000Z"),
            endDate: new Date("2024-01-16T00:00:00.000Z"),
            kind: "FULL_DAY",
            status: "PENDING",
            reason: "Vacation",
            staff: { name: "John Doe", email: "john@example.com" },
          },
        ],
        nextCursor: null,
        hasNextPage: false,
      });
    });

    it("should handle pagination with cursor", async () => {
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
        {
          id: "req-2",
          startDate: new Date("2024-01-17T00:00:00.000Z"),
          endDate: null,
          kind: "PARTIAL",
          status: "APPROVED",
          reason: "Medical",
          staff: { name: "John Doe", email: "john@example.com" },
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/leave-requests?cursor=req-1&limit=1"
      );
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const response = await GET(request);

      expect(prisma.leaveRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { gt: "req-1" },
          }),
          take: 2, // +1 for hasNextPage check
        })
      );
    });
  });

  describe("POST /api/leave-requests", () => {
    beforeEach(() => {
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
    });

    it("should return 403 when no staff profile", async () => {
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "staff",
        hospitalId: "hospital-1",
        staff: null,
      });

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: "2024-01-15",
          endDate: "2024-01-16",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Staff profile required",
      });
    });

    it("should return 400 for invalid kind", async () => {
      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "INVALID",
          startDate: "2024-01-15",
          endDate: "2024-01-16",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Invalid kind",
      });
    });

    it("should return 400 for validation failure", async () => {
      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: "invalid-date",
          endDate: "2024-01-16",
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

    it("should return 400 for past start date", async () => {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 1);
      const dateString = pastDate.toISOString().split("T")[0];

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: dateString,
          endDate: "2024-01-16",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Start date must be today or in the future",
      });
    });

    it("should return 400 for partial without templateId", async () => {
      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "PARTIAL",
          startDate: "2024-01-15",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "templateId required for partial leave",
      });
    });

    it("should return 400 for invalid template", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "PARTIAL",
          startDate: "2024-01-15",
          templateId: "invalid-template",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Invalid template",
      });
    });

    it("should return 409 for overlapping leave request", async () => {
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
        {
          startDate: new Date("2024-01-14T00:00:00.000Z"),
          endDate: new Date("2024-01-16T00:00:00.000Z"),
        },
      ]);

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: "2024-01-15",
          endDate: "2024-01-17",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Overlapping leave request exists",
      });
    });

    it("should create FULL_DAY leave request successfully", async () => {
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.leaveRequest.create as jest.Mock).mockResolvedValue({
        id: "new-request",
        hospitalId: "hospital-1",
        staffId: "staff-1",
        kind: "FULL_DAY",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
        reason: "Vacation",
        status: "PENDING",
        staff: { name: "John Doe", email: "john@example.com" },
      });

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: "2024-01-15",
          endDate: "2024-01-16",
          reason: "Vacation",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(201);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        request: {
          id: "new-request",
          hospitalId: "hospital-1",
          staffId: "staff-1",
          kind: "FULL_DAY",
          startDate: new Date("2024-01-15T00:00:00.000Z"),
          endDate: new Date("2024-01-16T00:00:00.000Z"),
          reason: "Vacation",
          status: "PENDING",
          staff: { name: "John Doe", email: "john@example.com" },
        },
      });
      expect(supabaseServer.channel).toHaveBeenCalledWith(
        "leave-requests:hospital-hospital-1"
      );
    });

    it("should create PARTIAL leave request successfully", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        hospitalId: "hospital-1",
      });
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.leaveRequest.create as jest.Mock).mockResolvedValue({
        id: "new-request",
        hospitalId: "hospital-1",
        staffId: "staff-1",
        kind: "PARTIAL",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: null,
        reason: "Appointment",
        status: "PENDING",
        staff: { name: "John Doe", email: "john@example.com" },
      });

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "PARTIAL",
          startDate: "2024-01-15",
          templateId: "template-1",
          reason: "Appointment",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(201);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        request: {
          id: "new-request",
          hospitalId: "hospital-1",
          staffId: "staff-1",
          kind: "PARTIAL",
          startDate: new Date("2024-01-15T00:00:00.000Z"),
          endDate: null,
          reason: "Appointment",
          status: "PENDING",
          staff: { name: "John Doe", email: "john@example.com" },
        },
      });
    });

    it("should handle no overlap correctly", async () => {
      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
        {
          startDate: new Date("2024-01-10T00:00:00.000Z"),
          endDate: new Date("2024-01-12T00:00:00.000Z"),
        },
      ]);

      (prisma.leaveRequest.create as jest.Mock).mockResolvedValue({
        id: "new-request",
        hospitalId: "hospital-1",
        staffId: "staff-1",
        kind: "FULL_DAY",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
        reason: "Vacation",
        status: "PENDING",
        staff: { name: "John Doe", email: "john@example.com" },
      });

      const request = new NextRequest("http://localhost/api/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          kind: "FULL_DAY",
          startDate: "2024-01-15",
          endDate: "2024-01-16",
          reason: "Vacation",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(201);
    });
  });
});
