import { NextRequest } from "next/server";
import { POST } from "../../[id]/decision/route";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";

const mockNextResponse = {
  json: jest.fn().mockReturnThis(),
  status: jest.fn().mockReturnThis(),
};

// Mock dependencies
jest.mock("@/server/prisma", () => ({
  prisma: {
    profile: {
      findUnique: jest.fn(),
    },
    leaveRequest: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    department: {
      findMany: jest.fn(),
    },
    unavailability: {
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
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

jest.doMock("next/server", () => ({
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

describe("/api/schedule/leave-requests/[id]/decision", () => {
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
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(401);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authenticated",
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
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Access denied",
      });
    });
  });

  describe("POST /api/schedule/leave-requests/[id]/decision", () => {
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

    it("should return 400 for validation failure", async () => {
      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "INVALID" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Validation failed",
          details: expect.any(Array),
        })
      );
    });

    it("should return 403 when scheduler from different department", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staff: { departmentId: "dept-2" },
      });

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Access denied",
      });
    });

    it("should return 403 when admin but no managed departments", async () => {
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "admin",
        hospitalId: "hospital-1",
        staff: null,
      });

      (prisma.department.findMany as jest.Mock).mockResolvedValue([]);

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "No managed departments",
      });
    });

    it("should return 404 when leave request not found", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Leave request not found",
      });
    });

    it("should return 409 for idempotency when already decided", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        status: "APPROVED",
        staff: { departmentId: "dept-1" },
      });

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "REJECTED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Request is already approved",
      });
    });

    it("should reject leave request successfully", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        status: "PENDING",
        staff: { departmentId: "dept-1" },
      });

      (prisma.$transaction as jest.Mock).mockImplementation(
        async (callback) => {
          return await callback({
            leaveRequest: {
              update: jest.fn(),
            },
            unavailability: {
              createMany: jest.fn(),
            },
          });
        }
      );

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "REJECTED", reason: "Not approved" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Decision processed",
      });
      expect(supabaseServer.channel).toHaveBeenCalledWith(
        "leave-requests:hospital-hospital-1"
      );
    });

    it("should approve leave request and create unavailabilities", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        status: "PENDING",
        staff: { departmentId: "dept-1" },
        staffId: "staff-1",
        hospitalId: "hospital-1",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
        kind: "FULL_DAY",
      });

      const mockTx = {
        leaveRequest: {
          update: jest.fn(),
        },
        unavailability: {
          createMany: jest.fn(),
        },
      };

      (prisma.$transaction as jest.Mock).mockImplementation(
        async (callback) => {
          return await callback(mockTx);
        }
      );

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED", reason: "Approved" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockTx.leaveRequest.update).toHaveBeenCalledWith({
        where: { id: "req-1" },
        data: {
          status: "APPROVED",
          reason: "Approved",
        },
      });
      expect(mockTx.unavailability.createMany).toHaveBeenCalledWith({
        data: [
          {
            hospitalId: "hospital-1",
            staffId: "staff-1",
            date: new Date("2024-01-15T00:00:00.000Z"),
            templateId: null,
            type: "LEAVE",
            reason: "Approved",
            leaveRequestId: "req-1",
          },
          {
            hospitalId: "hospital-1",
            staffId: "staff-1",
            date: new Date("2024-01-16T00:00:00.000Z"),
            templateId: null,
            type: "LEAVE",
            reason: "Approved",
            leaveRequestId: "req-1",
          },
        ],
      });
    });

    it("should handle admin with all departments", async () => {
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        role: "admin",
        hospitalId: "hospital-1",
        staff: null,
      });

      (prisma.department.findMany as jest.Mock).mockResolvedValue([
        { id: "dept-1" },
        { id: "dept-2" },
      ]);

      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        status: "PENDING",
        staff: { departmentId: "dept-2" },
      });

      (prisma.$transaction as jest.Mock).mockImplementation(
        async (callback) => {
          return await callback({
            leaveRequest: {
              update: jest.fn(),
            },
            unavailability: {
              createMany: jest.fn(),
            },
          });
        }
      );

      const request = new NextRequest(
        "http://localhost/api/schedule/leave-requests/req-1/decision",
        {
          method: "POST",
          body: JSON.stringify({ status: "APPROVED" }),
        }
      );
      const response = await POST(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(200);
    });
  });
});
