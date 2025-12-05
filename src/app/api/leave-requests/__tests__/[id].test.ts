import { NextRequest } from "next/server";
import { PATCH, DELETE } from "../[id]/route";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";

export const runtime = "nodejs";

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
      delete: jest.fn(),
      findMany: jest.fn(),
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

describe("/api/leave-requests/[id]", () => {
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
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(401);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authenticated",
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

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Staff profile required",
      });
    });
  });

  describe("PATCH /api/leave-requests/[id]", () => {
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

    it("should return 404 when leave request not found", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ reason: "Updated reason" }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Leave request not found",
      });
    });

    it("should return 403 when not owner", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-2", // Different staff
        status: "PENDING",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ reason: "Updated reason" }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized",
      });
    });

    it("should return 400 when status is not pending", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "APPROVED",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ reason: "Updated reason" }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Can only edit pending requests",
      });
    });

    it("should return 400 for validation failure", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "PENDING",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ reason: 123 }), // Invalid type
        }
      );
      const response = await PATCH(request, {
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

    it("should return 400 for past start date", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "PENDING",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
      });

      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 1);
      const dateString = pastDate.toISOString().split("T")[0];

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ startDate: dateString }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Start date must be today or in the future",
      });
    });

    it("should return 409 for overlapping dates", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "PENDING",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
      });

      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
        {
          startDate: new Date("2024-01-17T00:00:00.000Z"),
          endDate: new Date("2024-01-18T00:00:00.000Z"),
        },
      ]);

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({
            startDate: "2024-01-17",
            endDate: "2024-01-18",
          }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Overlapping leave request exists",
      });
    });

    it("should update leave request successfully", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "PENDING",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
      });

      (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.leaveRequest.update as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        kind: "FULL_DAY",
        startDate: new Date("2024-01-15T00:00:00.000Z"),
        endDate: new Date("2024-01-16T00:00:00.000Z"),
        reason: "Updated reason",
        status: "PENDING",
        staff: { name: "John Doe", email: "john@example.com" },
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "PATCH",
          body: JSON.stringify({ reason: "Updated reason" }),
        }
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        request: {
          id: "req-1",
          staffId: "staff-1",
          kind: "FULL_DAY",
          startDate: new Date("2024-01-15T00:00:00.000Z"),
          endDate: new Date("2024-01-16T00:00:00.000Z"),
          reason: "Updated reason",
          status: "PENDING",
          staff: { name: "John Doe", email: "john@example.com" },
        },
      });
      expect(supabaseServer.channel).toHaveBeenCalledWith(
        "leave-requests:hospital-hospital-1"
      );
    });
  });

  describe("DELETE /api/leave-requests/[id]", () => {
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

    it("should return 404 when leave request not found", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "DELETE",
        }
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Leave request not found",
      });
    });

    it("should return 403 when not owner", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-2",
        status: "PENDING",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "DELETE",
        }
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized",
      });
    });

    it("should return 400 when status is not pending", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "APPROVED",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "DELETE",
        }
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Can only delete pending requests",
      });
    });

    it("should delete leave request successfully", async () => {
      (prisma.leaveRequest.findUnique as jest.Mock).mockResolvedValue({
        id: "req-1",
        staffId: "staff-1",
        status: "PENDING",
      });

      const request = new NextRequest(
        "http://localhost/api/leave-requests/req-1",
        {
          method: "DELETE",
        }
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "req-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Leave request deleted",
      });
      expect(prisma.leaveRequest.delete).toHaveBeenCalledWith({
        where: { id: "req-1" },
      });
      expect(supabaseServer.channel).toHaveBeenCalledWith(
        "leave-requests:hospital-hospital-1"
      );
    });
  });
});
