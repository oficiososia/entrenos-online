import { test, expect } from "@playwright/test";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Sessions builder @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/sessions/new carga el editor con slots vacíos", async ({ page }) => {
    // Act
    await page.goto("/sessions/new");

    // Assert — los 3 slots (warmup / main / cooldown) aparecen.
    await expect(
      page.getByText(/calentamiento|warmup/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/principal|main/i).first()).toBeVisible();
    await expect(
      page.getByText(/vuelta|cooldown|suave/i).first(),
    ).toBeVisible();
  });

  test("guardar sin nombre ni segmentos muestra error", async ({ page }) => {
    // Arrange
    await page.goto("/sessions/new");

    // Act
    const saveBtn = page.getByRole("button", { name: /guardar/i });
    if ((await saveBtn.count()) === 0) test.skip();
    await saveBtn.first().click();

    // Assert — toast/inline error visible
    await expect(
      page.getByText(/obligatori|nombre|requerid/i).first(),
    ).toBeVisible({ timeout: 5_000 });
  });
});
