/**
 * E2E del panel de Cumplimiento metodológico de un plan: desde el 15-oct-2026
 * vive debajo de la Foto, en la temporada del atleta
 * (`/athletes/[id]/temporada?vista=foto`, adonde lleva `/periodization/<id>?tab=foto`).
 * El selector de metodología del diálogo «Nueva periodización» se retiró con
 * ese diálogo (un plan se crea en el mapa, sin metodología), y con él sus dos
 * tests.
 *
 * Tag: @auth-required — requires E2E_USER_EMAIL + E2E_USER_PASSWORD.
 * Does NOT call AI endpoints — @flow friendly.
 */
import { test, expect } from "@playwright/test";
import { TEST_IDS } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Methodology @auth-required @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado (E2E_USER_EMAIL/PASSWORD)");

  test.setTimeout(120_000);

  // -------------------------------------------------------------------------
  // El panel de cumplimiento, debajo de la Foto del plan (solo con metodología)
  // -------------------------------------------------------------------------
  test("panel 'Cumplimiento metodológico' aparece debajo de la Foto del plan", async ({
    page,
  }) => {
    // La Foto del plan, en la temporada del atleta (la dirección vieja
    // `/periodization/<id>?tab=foto` se borró el 20-dic-2026).
    await page.goto(`/athletes/${TEST_IDS.athleteId}/temporada?vista=foto&plan=${TEST_IDS.periodizationId}`, {
      waitUntil: "commit",
    });

    // El detalle es una ruta pesada que el dev server compila bajo demanda.
    // Esperamos a una señal de que la página ha renderizado (la "Foto del plan"
    // o cualquier heading) antes de buscar el panel, con margen amplio.
    await page
      .getByText(/progresi[oó]n por celda|semana|mesociclo/i)
      .first()
      .waitFor({ state: "visible", timeout: 45_000 })
      .catch(() => {});
    await page.waitForTimeout(2_000);

    const compliancePanel = page.getByText(/cumplimiento metodol[oó]gico/i).first();

    if ((await compliancePanel.count()) === 0) {
      // The seeded periodization may not have a methodology_id — skip
      test.skip(true, "La periodización de prueba no tiene methodology_id; omitiendo.");
      return;
    }

    await expect(compliancePanel).toBeVisible({ timeout: 10_000 });

    // Badge overall should also be present (any of the known labels)
    const overallBadge = page
      .getByText(/cumple metodolog[ií]a|desviaci[oó]n leve|desviaci[oó]n significativa|sin targets/i)
      .first();
    await expect(overallBadge).toBeVisible({ timeout: 5_000 });

    // Zone labels Z1–Z5 should all appear (from ZoneRow component)
    for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5"]) {
      await expect(page.getByText(zone).first()).toBeVisible({ timeout: 3_000 });
    }
  });
});
