import { Page } from "@playwright/test";
import { PrismaClient } from "../../src/generated/prisma";

const prisma = new PrismaClient();

export class TestHelpers {
  static async setupTestData() {
    // Create test hospital
    const hospital = await prisma.hospital.upsert({
      where: { id: "test-hospital-id" },
      update: {},
      create: {
        id: "test-hospital-id",
        name: "Test Hospital",
        address: "123 Test St",
      },
    });

    // Create test department
    const department = await prisma.department.upsert({
      where: { id: "test-dept-id" },
      update: {},
      create: {
        id: "test-dept-id",
        hospitalId: hospital.id,
        name: "Emergency Department",
      },
    });

    // Create test staff (scheduler)
    const staff = await prisma.staff.upsert({
      where: { id: "test-staff-scheduler-id" },
      update: {},
      create: {
        id: "test-staff-scheduler-id",
        hospitalId: hospital.id,
        departmentId: department.id,
        role: "SCHEDULER",
        email: "scheduler@test.com",
        name: "Test Scheduler",
      },
    });

    // Create test profile for scheduler
    const profile = await prisma.profile.upsert({
      where: { id: "test-profile-scheduler-id" },
      update: {},
      create: {
        id: "test-profile-scheduler-id",
        hospitalId: hospital.id,
        role: "scheduler",
        name: "Test Scheduler",
        staffId: staff.id,
      },
    });

    // Create test staff (regular staff - should not access)
    const staffRegular = await prisma.staff.upsert({
      where: { id: "test-staff-regular-id" },
      update: {},
      create: {
        id: "test-staff-regular-id",
        hospitalId: hospital.id,
        departmentId: department.id,
        role: "STAFF",
        email: "staff@test.com",
        name: "Test Staff",
      },
    });

    // Create test profile for regular staff
    const profileRegular = await prisma.profile.upsert({
      where: { id: "test-profile-staff-id" },
      update: {},
      create: {
        id: "test-profile-staff-id",
        hospitalId: hospital.id,
        role: "staff",
        name: "Test Staff",
        staffId: staffRegular.id,
      },
    });

    return {
      hospital,
      department,
      staff,
      profile,
      staffRegular,
      profileRegular,
    };
  }

  static async cleanupTestData() {
    // Clean up in reverse order to avoid foreign key constraints
    await prisma.shiftDemand.deleteMany({
      where: { hospitalId: "test-hospital-id" },
    });
    await prisma.shiftTemplate.deleteMany({
      where: { hospitalId: "test-hospital-id" },
    });
    await prisma.profile.deleteMany({
      where: { hospitalId: "test-hospital-id" },
    });
    await prisma.staff.deleteMany({
      where: { hospitalId: "test-hospital-id" },
    });
    await prisma.department.deleteMany({
      where: { hospitalId: "test-hospital-id" },
    });
    await prisma.hospital.deleteMany({
      where: { id: "test-hospital-id" },
    });
  }

  static async authenticateAsScheduler(page: Page) {
    // For E2E tests, we'll set up proper Supabase session cookies
    // This requires creating a real session via Supabase API

    // First, create a JWT token for the test user
    // Note: In production, you'd use Supabase service role to create proper tokens

    const payload = {
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
      sub: "test-profile-scheduler-id",
      email: "scheduler@test.com",
      app_metadata: {},
      user_metadata: {},
      role: "authenticated",
    };

    // Mock JWT (in real scenario, sign with proper key)
    const mockJWT =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
      btoa(JSON.stringify(payload)) +
      ".mock-signature";

    // Set Supabase cookies
    await page.context().addCookies([
      {
        name: "sb-usotyomwyrxjncjocbmd-auth-token",
        value: JSON.stringify({
          access_token: mockJWT,
          refresh_token: "mock-refresh-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: {
            id: "test-profile-scheduler-id",
            email: "scheduler@test.com",
          },
        }),
        domain: "localhost",
        path: "/",
        httpOnly: false,
        secure: false,
      },
    ]);

    // Also set localStorage as backup
    await page.addInitScript(() => {
      localStorage.setItem(
        "supabase.auth.token",
        JSON.stringify({
          access_token: mockJWT,
          refresh_token: "mock-refresh-token",
          user: {
            id: "test-profile-scheduler-id",
            email: "scheduler@test.com",
          },
        })
      );
    });
  }

  static async authenticateAsStaff(page: Page) {
    await page.addInitScript(() => {
      const mockSession = {
        user: {
          id: "test-profile-staff-id",
          email: "staff@test.com",
        },
        access_token: "mock-access-token",
        refresh_token: "mock-refresh-token",
      };

      localStorage.setItem("supabase.auth.token", JSON.stringify(mockSession));
    });
  }

  static async createTestTemplates(departmentId: string) {
    const templates = await Promise.all([
      prisma.shiftTemplate.create({
        data: {
          id: "test-template-day-id",
          hospitalId: "test-hospital-id",
          departmentId,
          code: "DAY",
          startMinute: 480, // 8:00
          endMinute: 1020, // 17:00
          isNight: false,
        },
      }),
      prisma.shiftTemplate.create({
        data: {
          id: "test-template-night-id",
          hospitalId: "test-hospital-id",
          departmentId,
          code: "NIGHT",
          startMinute: 1320, // 22:00
          endMinute: 360, // 6:00 next day
          isNight: true,
        },
      }),
    ]);

    return templates;
  }

  static async createTestDemands(
    templateId: string,
    departmentId: string,
    days: number = 7
  ) {
    const demands = [];
    const today = new Date();

    for (let i = 0; i < days; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);

      const demand = await prisma.shiftDemand.create({
        data: {
          hospitalId: "test-hospital-id",
          departmentId,
          date: new Date(date.toISOString().split("T")[0] + "T00:00:00.000Z"),
          templateId,
          required: 5, // Default 5 staff needed
        },
      });
      demands.push(demand);
    }

    return demands;
  }
}
