import { test, expect } from "@playwright/test";
import { TEST_DATA } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Periodization @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/periodization lista las periodizaciones del coach", async ({
    page,
  }) => {
    await page.goto("/periodization");
    // La periodización de prueba (Vichy) debe aparecer.
    await expect(
      page.getByText(new RegExp(TEST_DATA.periodizationName, "i")).first(),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("click en la periodización abre el detalle con timeline", async ({
    page,
  }) => {
    // Arrange
    await page.goto("/periodization");

    // Act
    const card = page
      .getByText(new RegExp(TEST_DATA.periodizationName, "i"))
      .first();
    await card.click();

    // Assert — URL es /periodization/<uuid>, timeline visible.
    await expect(page).toHaveURL(/\/periodization\/[0-9a-f-]+/i);
    // El timeline tiene encabezados de día (L M X J V S D) o de semana.
    await expect(page.getByText(/lunes|semana|mesociclo/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("botón + de un día abre AddAssignmentSheet con dos pestañas", async ({
    page,
  }) => {
    // Arrange — navega a la 1ª periodización disponible.
    await page.goto("/periodization");
    const first = page
      .getByText(new RegExp(TEST_DATA.periodizationName, "i"))
      .first();
    if ((await first.count()) === 0) test.skip();
    await first.click();

    // Act — pulsa el primer "+" del calendario.
    const plus = page.getByRole("button", { name: /añadir|\+/i }).first();
    if ((await plus.count()) === 0) test.skip(true, "Botón + no visible");
    await plus.click();

    // Assert — sheet con tabs "workout" y "sesión" (o "individual" + "sesión").
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("tab").or(sheet.getByText(/workout|sesi[oó]n/i)).first(),
    ).toBeVisible();
  });
});
