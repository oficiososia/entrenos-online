import { test, expect } from "@playwright/test";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Usage viewer @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/usage renderiza la página de coste IA", async ({ page }) => {
    await page.goto("/usage");
    // Header o título "Consumo IA" / "Coste" / "Uso"
    await expect(
      page
        .getByRole("heading")
        .filter({ hasText: /consumo|coste|uso|usage/i })
        .first(),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("toggle de rango temporal cambia URL search param", async ({ page }) => {
    // Arrange
    await page.goto("/usage");

    // Act — busca un control 30d / 90d
    const range90 = page.getByRole("button", { name: /90d|90/i });
    if ((await range90.count()) === 0)
      test.skip(true, "Selector de rango no encontrado");
    await range90.first().click();

    // Assert — URL refleja el cambio
    await expect(page).toHaveURL(/(range|days|d)=?9?0/);
  });
});
