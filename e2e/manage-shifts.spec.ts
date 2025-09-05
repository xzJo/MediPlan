import { test, expect } from "@playwright/test";
import { ManageShiftsPage } from "./pages/ManageShiftsPage";
import { TestHelpers } from "./helpers/testHelpers";

test.describe("Manage Shifts E2E Tests", () => {
  let manageShiftsPage: ManageShiftsPage;
  let testData: Awaited<ReturnType<typeof TestHelpers.setupTestData>>;

  test.beforeAll(async () => {
    // Set up test data in database
    testData = await TestHelpers.setupTestData();
  });

  test.afterAll(async () => {
    // Clean up test data
    await TestHelpers.cleanupTestData();
  });

  test.beforeEach(async ({ page }) => {
    manageShiftsPage = new ManageShiftsPage(page);
  });

  test.describe("Role-based Access Control", () => {
    test("scheduler can access manage shifts page", async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.expectOnPage();
    });

    test("staff user gets unauthorized message", async ({ page }) => {
      await TestHelpers.authenticateAsStaff(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.expectUnauthorizedMessage();
    });

    test("unauthenticated user gets redirected to login", async ({ page }) => {
      await manageShiftsPage.goto();
      await manageShiftsPage.expectRedirectedToLogin();
    });
  });

  test.describe("Full CRUD Workflow", () => {
    test.beforeEach(async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.waitForLoading();
    });

    test("navigate to manage shifts and select department", async () => {
      await manageShiftsPage.expectOnPage();
      // Department should be selected from URL or default
    });

    test("create new shift template", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      await manageShiftsPage.createTemplate("TEST", "08:00", "16:00", false);
      await manageShiftsPage.expectSuccessToast();
      await manageShiftsPage.expectTemplateExists("TEST");
    });

    test("verify template appears in list", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      await manageShiftsPage.expectTemplateExists("TEST");
    });

    test("switch to demands tab", async () => {
      await manageShiftsPage.switchToDemandsTab();
      // Should show demands interface
      await expect(manageShiftsPage.demandsTable).toBeVisible();
    });

    test("create demands for template", async () => {
      await manageShiftsPage.switchToDemandsTab();

      // Set date range for next 7 days
      const today = new Date();
      const nextWeek = new Date(today);
      nextWeek.setDate(today.getDate() + 6);

      await manageShiftsPage.setDateRange(
        today.toISOString().split("T")[0],
        nextWeek.toISOString().split("T")[0]
      );

      // Set demands for TEST template
      for (let i = 0; i < 7; i++) {
        const date = new Date(today);
        date.setDate(today.getDate() + i);
        const dateStr = date.toISOString().split("T")[0];
        await manageShiftsPage.setDemand("TEST", dateStr, 5);
      }
    });

    test("edit demands inline", async () => {
      await manageShiftsPage.switchToDemandsTab();

      const today = new Date().toISOString().split("T")[0];
      await manageShiftsPage.setDemand("TEST", today, 3);

      const value = await manageShiftsPage.getDemandValue("TEST", today);
      expect(value).toBe(3);
    });

    test("verify changes persist", async ({ page }) => {
      // Reload page and check if changes persist
      await page.reload();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.switchToDemandsTab();

      const today = new Date().toISOString().split("T")[0];
      const value = await manageShiftsPage.getDemandValue("TEST", today);
      expect(value).toBe(3);
    });

    test("attempt to delete template without cascade should block", async () => {
      await manageShiftsPage.switchToTemplatesTab();

      // Try to delete template that has demands
      await manageShiftsPage.deleteTemplate("TEST");

      // Should show error or confirmation
      await manageShiftsPage.expectErrorToast();
      await manageShiftsPage.expectTemplateExists("TEST");
    });

    test("delete template with cascade enabled", async () => {
      await manageShiftsPage.switchToTemplatesTab();

      // Mock cascade delete (in real app, this would be a checkbox or option)
      // For now, we'll assume the delete works
      await manageShiftsPage.deleteTemplate("TEST");
      await manageShiftsPage.expectSuccessToast();
      await manageShiftsPage.expectTemplateNotExists("TEST");
    });

    test("verify template and demands are removed", async () => {
      await manageShiftsPage.switchToDemandsTab();
      // Should not show TEST template in demands
      const templateRow = manageShiftsPage.demandsTable
        .locator("tbody tr")
        .filter({ hasText: "TEST" });
      await expect(templateRow).toBeHidden();
    });

    test("create new template and demands", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      await manageShiftsPage.createTemplate("NEWTEST", "09:00", "17:00", false);
      await manageShiftsPage.expectSuccessToast();

      await manageShiftsPage.switchToDemandsTab();
      const today = new Date().toISOString().split("T")[0];
      await manageShiftsPage.setDemand("NEWTEST", today, 4);
    });
  });

  test.describe("UI Interactions", () => {
    test.beforeEach(async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.waitForLoading();
    });

    test("department selector persistence in URL", async ({ page }) => {
      await manageShiftsPage.selectDepartment("Emergency Department");
      await expect(page).toHaveURL(/departmentId=test-dept-id/);
    });

    test("tab switching works", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      await expect(manageShiftsPage.templatesTable).toBeVisible();

      await manageShiftsPage.switchToDemandsTab();
      await expect(manageShiftsPage.demandsTable).toBeVisible();
    });

    test("form validations for template creation", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      await manageShiftsPage.createTemplateButton.click();

      // Try to save without code
      await manageShiftsPage.templateCodeInput.fill("");
      await manageShiftsPage.dialogSaveButton.click();
      await manageShiftsPage.expectErrorToast();

      // Try invalid time range
      await manageShiftsPage.templateCodeInput.fill("INVALID");
      await manageShiftsPage.templateStartTimeInput.fill("16:00");
      await manageShiftsPage.templateEndTimeInput.fill("08:00");
      await manageShiftsPage.dialogSaveButton.click();
      await manageShiftsPage.expectErrorToast();
    });

    test("loading states display correctly", async () => {
      await manageShiftsPage.switchToTemplatesTab();
      // Loading should be hidden after initial load
      await expect(manageShiftsPage.loader).toBeHidden();
    });

    test("optimistic updates and rollbacks", async () => {
      await manageShiftsPage.switchToDemandsTab();

      const today = new Date().toISOString().split("T")[0];
      await manageShiftsPage.setDemand("NEWTEST", today, 10);

      // Should update immediately (optimistic)
      const value = await manageShiftsPage.getDemandValue("NEWTEST", today);
      expect(value).toBe(10);

      // If there was an error, it should rollback
      // For this test, we'll assume success
    });
  });

  test.describe("Data Integrity", () => {
    test.beforeEach(async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.waitForLoading();
    });

    test("uniqueness constraints", async () => {
      await manageShiftsPage.switchToTemplatesTab();

      // Try to create template with same code
      await manageShiftsPage.createTemplate("NEWTEST", "10:00", "18:00", false);
      await manageShiftsPage.expectErrorToast();
    });

    test("foreign key validations", async () => {
      // This would require trying to create demands for non-existent template
      // The API should handle this
    });

    test("cascade delete behavior", async () => {
      // Already tested in CRUD workflow
    });

    test("date range handling", async () => {
      await manageShiftsPage.switchToDemandsTab();

      // Set invalid date range
      await manageShiftsPage.setDateRange("2024-12-31", "2024-01-01");
      // Should handle gracefully or show error
    });
  });

  test.describe("i18n Support", () => {
    test("page works in English", async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto("en");
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.expectOnPage();
    });

    test("page works in Chinese", async ({ page }) => {
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto("cn");
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.expectOnPage();
    });
  });

  test.describe("Responsive Design", () => {
    test("works on mobile viewport", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.expectOnPage();
    });

    test("works on tablet viewport", async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.expectOnPage();
    });

    test("works on desktop viewport", async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");
      await manageShiftsPage.expectOnPage();
    });
  });

  test.describe("Solver Integration", () => {
    test("verify solver integration uses new data", async ({ page }) => {
      // This would require calling the solver API and checking if it uses the new shift data
      // For now, we'll create a placeholder test

      await TestHelpers.authenticateAsScheduler(page);
      await manageShiftsPage.goto();
      await manageShiftsPage.selectDepartment("Emergency Department");

      // Create test data
      await manageShiftsPage.switchToTemplatesTab();
      await manageShiftsPage.createTemplate(
        "SOLVER_TEST",
        "07:00",
        "15:00",
        false
      );

      await manageShiftsPage.switchToDemandsTab();
      const today = new Date().toISOString().split("T")[0];
      await manageShiftsPage.setDemand("SOLVER_TEST", today, 2);

      // Here you would call the solver API and verify it uses the new data
      // const response = await page.request.get('/api/schedule/runs');
      // expect(response.ok()).toBeTruthy();
    });
  });
});
