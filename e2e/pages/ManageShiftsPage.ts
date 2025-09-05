import { Page, Locator, expect } from "@playwright/test";

export class ManageShiftsPage {
  readonly page: Page;

  // Main elements
  readonly title: Locator;
  readonly departmentSelect: Locator;
  readonly templatesTab: Locator;
  readonly demandsTab: Locator;

  // Templates tab
  readonly templatesTable: Locator;
  readonly createTemplateButton: Locator;
  readonly templateSearchInput: Locator;
  readonly templateRows: Locator;

  // Create template dialog
  readonly createDialog: Locator;
  readonly templateCodeInput: Locator;
  readonly templateStartTimeInput: Locator;
  readonly templateEndTimeInput: Locator;
  readonly templateIsNightCheckbox: Locator;
  readonly dialogSaveButton: Locator;
  readonly dialogCancelButton: Locator;

  // Demands tab
  readonly demandsTable: Locator;
  readonly startDateInput: Locator;
  readonly endDateInput: Locator;
  readonly templateFilterSelect: Locator;
  readonly demandInputs: Locator;

  // Loading and error states
  readonly loader: Locator;
  readonly errorToast: Locator;
  readonly successToast: Locator;

  constructor(page: Page) {
    this.page = page;

    // Main elements
    this.title = page.getByRole("heading", { name: /manage shifts/i });
    this.departmentSelect = page.getByRole("combobox", {
      name: /select department/i,
    });
    this.templatesTab = page.getByRole("tab", { name: /templates/i });
    this.demandsTab = page.getByRole("tab", { name: /demands/i });

    // Templates tab
    this.templatesTable = page.locator("table").first();
    this.createTemplateButton = page.getByRole("button", { name: /create/i });
    this.templateSearchInput = page.getByPlaceholder(/search/i);
    this.templateRows = page.locator("tbody tr");

    // Create template dialog
    this.createDialog = page.locator('[role="dialog"]');
    this.templateCodeInput = this.createDialog
      .locator('input[type="text"]')
      .first();
    this.templateStartTimeInput = this.createDialog
      .locator('input[type="time"]')
      .first();
    this.templateEndTimeInput = this.createDialog
      .locator('input[type="time"]')
      .last();
    this.templateIsNightCheckbox = this.createDialog.locator(
      'input[type="checkbox"]'
    );
    this.dialogSaveButton = this.createDialog.getByRole("button", {
      name: /save/i,
    });
    this.dialogCancelButton = this.createDialog.getByRole("button", {
      name: /cancel/i,
    });

    // Demands tab
    this.demandsTable = page.locator("table").last();
    this.startDateInput = page.locator('input[type="date"]').first();
    this.endDateInput = page.locator('input[type="date"]').last();
    this.templateFilterSelect = page.locator("select").last();
    this.demandInputs = page.locator('input[type="number"]');

    // Loading and states
    this.loader = page.locator('[data-testid="loader"], .loader');
    this.errorToast = page.locator('[data-testid="toast-error"]');
    this.successToast = page.locator('[data-testid="toast-success"]');
  }

  async goto(locale: string = "en") {
    await this.page.goto(`/${locale}/scheduler/manage-shifts`);
  }

  async selectDepartment(departmentName: string) {
    await this.departmentSelect.click();
    await this.page.getByRole("option", { name: departmentName }).click();
  }

  async switchToTemplatesTab() {
    await this.templatesTab.click();
  }

  async switchToDemandsTab() {
    await this.demandsTab.click();
  }

  async createTemplate(
    code: string,
    startTime: string,
    endTime: string,
    isNight: boolean = false
  ) {
    await this.createTemplateButton.click();
    await this.templateCodeInput.fill(code);
    await this.templateStartTimeInput.fill(startTime);
    await this.templateEndTimeInput.fill(endTime);
    if (isNight) {
      await this.templateIsNightCheckbox.check();
    } else {
      await this.templateIsNightCheckbox.uncheck();
    }
    await this.dialogSaveButton.click();
  }

  async searchTemplates(query: string) {
    await this.templateSearchInput.fill(query);
  }

  async getTemplateRows() {
    return this.templateRows;
  }

  async getTemplateByCode(code: string) {
    return this.page.locator("tbody tr").filter({ hasText: code });
  }

  async editTemplate(
    code: string,
    newCode?: string,
    newStartTime?: string,
    newEndTime?: string,
    newIsNight?: boolean
  ) {
    const row = await this.getTemplateByCode(code);
    await row.getByRole("button", { name: /edit/i }).click();

    if (newCode) {
      await row.locator('input[type="text"]').fill(newCode);
    }
    if (newStartTime) {
      await row.locator('input[type="time"]').first().fill(newStartTime);
    }
    if (newEndTime) {
      await row.locator('input[type="time"]').last().fill(newEndTime);
    }
    if (newIsNight !== undefined) {
      const checkbox = row.locator('input[type="checkbox"]');
      if (newIsNight) {
        await checkbox.check();
      } else {
        await checkbox.uncheck();
      }
    }

    await row.getByRole("button", { name: /save/i }).click();
  }

  async deleteTemplate(code: string) {
    const row = await this.getTemplateByCode(code);
    await row.getByRole("button", { name: /delete/i }).click();

    // Handle confirmation dialog
    await this.page.getByRole("button", { name: /confirm/i }).click();
  }

  async setDemand(templateCode: string, date: string, required: number) {
    // Find the cell for the specific template and date
    const templateRow = this.demandsTable
      .locator("tbody tr")
      .filter({ hasText: templateCode });
    const dateHeader = this.demandsTable
      .locator("thead th")
      .filter({
        hasText: new Date(date).toLocaleDateString("en-US", {
          weekday: "short",
        }),
      });

    // Get column index
    const columnIndex = await dateHeader.evaluate((el) =>
      Array.from(el.parentElement!.children).indexOf(el)
    );

    // Set the value in the corresponding cell
    const input = templateRow
      .locator("td")
      .nth(columnIndex - 1)
      .locator('input[type="number"]');
    await input.fill(required.toString());
  }

  async getDemandValue(templateCode: string, date: string): Promise<number> {
    const templateRow = this.demandsTable
      .locator("tbody tr")
      .filter({ hasText: templateCode });
    const dateHeader = this.demandsTable
      .locator("thead th")
      .filter({
        hasText: new Date(date).toLocaleDateString("en-US", {
          weekday: "short",
        }),
      });

    const columnIndex = await dateHeader.evaluate((el) =>
      Array.from(el.parentElement!.children).indexOf(el)
    );
    const input = templateRow
      .locator("td")
      .nth(columnIndex - 1)
      .locator('input[type="number"]');

    const value = await input.inputValue();
    return parseInt(value) || 0;
  }

  async setDateRange(startDate: string, endDate: string) {
    await this.startDateInput.fill(startDate);
    await this.endDateInput.fill(endDate);
  }

  async filterDemandsByTemplate(templateCode: string) {
    await this.templateFilterSelect.selectOption({ label: templateCode });
  }

  async waitForLoading() {
    await this.loader.waitFor({ state: "hidden" });
  }

  async expectSuccessToast() {
    await expect(this.successToast).toBeVisible();
  }

  async expectErrorToast() {
    await expect(this.errorToast).toBeVisible();
  }

  async expectTemplateExists(code: string) {
    const template = await this.getTemplateByCode(code);
    await expect(template).toBeVisible();
  }

  async expectTemplateNotExists(code: string) {
    const template = await this.getTemplateByCode(code);
    await expect(template).toBeHidden();
  }

  async expectOnPage() {
    await expect(this.title).toBeVisible();
  }

  async expectRedirectedToLogin() {
    await expect(this.page).toHaveURL(/\/login/);
  }

  async expectUnauthorizedMessage() {
    await expect(this.page.getByText(/unauthorized/i)).toBeVisible();
  }
}
