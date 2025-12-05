import { NextRequest } from "next/server";
import { PATCH, DELETE } from "../[id]/route";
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
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    shiftDemand: {
      deleteMany: jest.fn(),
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

describe("/api/shift-templates/[id]", () => {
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
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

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
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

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
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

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

      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-2",
        hospitalId: "hospital-1",
        department: { name: "Other Department" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });
  });

  describe("PATCH /api/shift-templates/[id]", () => {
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

    it("should return 404 when template not found", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template not found",
      });
    });

    it("should return 404 when template belongs to different hospital", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "other-hospital",
        department: { name: "Emergency" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template not found",
      });
    });

    it("should return 400 for invalid data", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(400);
      expect(mockNextResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Validation failed",
          details: expect.any(Array),
        })
      );
    });

    it("should return 409 for duplicate code in same department", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock)
        .mockResolvedValueOnce({
          id: "template-1",
          code: "DAY",
          departmentId: "dept-1",
          hospitalId: "hospital-1",
          department: { name: "Emergency" },
        })
        .mockResolvedValueOnce({
          id: "template-2",
          code: "UPDATED",
        });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template with this code already exists in the department",
      });
    });

    it("should update template successfully", async () => {
      const existingTemplate = {
        id: "template-1",
        code: "DAY",
        startMinute: 480,
        endMinute: 1020,
        isNight: false,
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
      };

      const updatedTemplate = {
        ...existingTemplate,
        code: "UPDATED",
      };

      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(
        existingTemplate
      );
      (prisma.shiftTemplate.update as jest.Mock).mockResolvedValue(
        updatedTemplate
      );

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "UPDATED" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        template: updatedTemplate,
      });
    });
  });

  describe("DELETE /api/shift-templates/[id]", () => {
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
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Unauthorized: scheduler role required",
      });
    });

    it("should return 404 when template not found", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(null);

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template not found",
      });
    });

    it("should return 404 when template belongs to different hospital", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "other-hospital",
        department: { name: "Emergency" },
        demands: [],
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(404);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template not found",
      });
    });

    it("should return 403 when scheduler from different department tries to delete", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-2",
        hospitalId: "hospital-1",
        department: { name: "Other Department" },
        demands: [],
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(403);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Not authorized for this department",
      });
    });

    it("should return 409 when template has dependent demands and cascadeDemands=false", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue({
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
        demands: [{ id: "demand-1" }, { id: "demand-2" }],
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(409);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        error: "Template has dependent shift demands",
        count: 2,
      });
    });

    it("should delete template successfully when no dependents", async () => {
      const existingTemplate = {
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
        demands: [],
      };

      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(
        existingTemplate
      );

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Template deleted successfully",
      });
    });

    it("should delete template and cascade demands when cascadeDemands=true", async () => {
      const existingTemplate = {
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
        demands: [{ id: "demand-1" }, { id: "demand-2" }],
      };

      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(
        existingTemplate
      );

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1?cascadeDemands=true"
      );
      const response = await DELETE(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(200);
      expect(mockNextResponse.json).toHaveBeenCalledWith({
        message: "Template and related demands deleted successfully",
      });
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

    it("should handle uniqueness violations correctly", async () => {
      (prisma.shiftTemplate.findUnique as jest.Mock)
        .mockResolvedValueOnce({
          id: "template-1",
          code: "DAY",
          departmentId: "dept-1",
          hospitalId: "hospital-1",
          department: { name: "Emergency" },
        })
        .mockResolvedValueOnce({
          id: "template-2",
          code: "NIGHT",
        });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ code: "NIGHT" }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(409);
    });

    it("should allow updates within same department", async () => {
      const existingTemplate = {
        id: "template-1",
        code: "DAY",
        departmentId: "dept-1",
        hospitalId: "hospital-1",
        department: { name: "Emergency" },
      };

      (prisma.shiftTemplate.findUnique as jest.Mock).mockResolvedValue(
        existingTemplate
      );
      (prisma.shiftTemplate.update as jest.Mock).mockResolvedValue({
        ...existingTemplate,
        startMinute: 540,
      });

      const request = new NextRequest(
        "http://localhost/api/shift-templates/template-1",
        {
          method: "PATCH",
          body: JSON.stringify({ startMinute: 540 }),
        }
      );

      const response = await PATCH(request, {
        params: Promise.resolve({ id: "template-1" }),
      });

      expect(response.status).toBe(200);
    });
  });
});
