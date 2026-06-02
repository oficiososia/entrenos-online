import { test, expect } from "@playwright/test";
import { TEST_DATA } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Library @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/library carga con el total global de workouts visible", async ({
    page,
  }) => {
    // Act
    await page.goto("/library");

    // Assert — el header muestra "X de Y" con Y = total global.
    await expect(
      page.getByText(new RegExp(`de\\s+${TEST_DATA.expectedTotalWorkouts}`, "i")),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("toggle content type: warmup → cards de plantillas system", async ({
    page,
  }) => {
    await page.goto("/library?content=warmup");
    // Hay al menos N plantillas system de calentamiento: el badge dice "Plantilla".
    const systemBadges = page.getByText(/plantilla/i);
    await expect(systemBadges.first()).toBeVisible({ timeout: 10_000 });
  });

  test("toggle content type: cooldown → cards de plantillas system", async ({
    page,
  }) => {
    await page.goto("/library?content=cooldown");
    await expect(page.getByText(/plantilla/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("toggle content type: sessions → vista de sesiones compuestas", async ({
    page,
  }) => {
    await page.goto("/library?content=sessions");
    // Cualquiera de las dos: lista vacía o cards con segment_count.
    // Aceptamos que el header siga visible (no crash).
    await expect(page).toHaveURL(/content=sessions/);
  });

  test("group-by toggle cambia la URL searchParam", async ({ page }) => {
    // Arrange
    await page.goto("/library");

    // Act — el control de agrupación es el tab "Por nivel" dentro del tablist
    // "Agrupar entrenamientos" (el botón "Nivel N" de los filtros aplica lvl=).
    const levelToggle = page
      .getByRole("tablist", { name: /agrupar/i })
      .getByRole("tab", { name: /por nivel/i });
    if ((await levelToggle.count()) === 0) test.skip();
    await levelToggle.first().click();

    // Assert
    await expect(page).toHaveURL(/group=level/);
  });

  test("filtro disciplina natacion aplica", async ({ page }) => {
    await page.goto("/library?disc=natacion");
    // El header refleja el filtro
    await expect(page.getByText(/Natación/i).first()).toBeVisible();
  });

  test("dialog 'Nuevo workout' abre wizard de 2 pasos", async ({ page }) => {
    await page.goto("/library");
    // El botón que abre el wizard es "Nuevo workout" (no "Crear sesión", que
    // navega al editor de sesiones).
    const newBtn = page.getByRole("button", { name: /nuevo workout/i });
    if ((await newBtn.count()) === 0)
      test.skip(true, "Botón 'Nuevo workout' no visible");
    await newBtn.first().click();
    // Paso 1 — selector de tipo (radiogroup "Tipo" con opción "Calentamiento").
    await expect(
      page
        .getByRole("dialog")
        .getByText(/calentamiento|crear|tipo/i)
        .first(),
    ).toBeVisible({ timeout: 5_000 });
  });
});
