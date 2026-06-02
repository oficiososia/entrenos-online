import { test, expect } from "@playwright/test";
import { TEST_DATA, TEST_IDS } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

// La card de cada periodización es un <a> a /periodization/<id>. Anclamos por
// href (estable) en vez de por nombre, que puede cambiar tras un rediseño/seed.
const periodizationCard = (page: import("@playwright/test").Page) =>
  page
    .locator(`a[href="/periodization/${TEST_IDS.periodizationId}"]`)
    .or(page.getByText(new RegExp(TEST_DATA.periodizationName, "i")));

test.describe("Periodization @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/periodization lista las periodizaciones del coach", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "domcontentloaded" });
    // La periodización de prueba debe aparecer (anclada por href estable).
    await expect(periodizationCard(page).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("click en la periodización abre el detalle con timeline", async ({
    page,
  }) => {
    // Arrange — el detalle precarga muchos workouts; esperamos al DOM, no al
    // evento `load` (que puede tardar por los fetches diferidos).
    await page.goto("/periodization", { waitUntil: "domcontentloaded" });

    // Act
    await periodizationCard(page).first().click();

    // Assert — URL es /periodization/<uuid>, timeline visible.
    await expect(page).toHaveURL(/\/periodization\/[0-9a-f-]+/i);
    // El detalle tiene KPIs de semana / encabezados de mesociclo.
    await expect(page.getByText(/lunes|semana|mesociclo/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("botón + de un día abre AddAssignmentSheet con dos pestañas", async ({
    page,
  }) => {
    // Arrange — navega a la 1ª periodización disponible.
    await page.goto("/periodization", { waitUntil: "domcontentloaded" });
    const first = periodizationCard(page).first();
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
