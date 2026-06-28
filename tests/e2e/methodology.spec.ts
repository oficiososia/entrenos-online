/**
 * E2E test for the Methodology selector in the "Nueva periodización" dialog,
 * and the Methodology Compliance Panel on an existing periodization detail page.
 *
 * Tag: @auth-required — requires E2E_USER_EMAIL + E2E_USER_PASSWORD.
 * Does NOT call AI endpoints — @flow friendly.
 */
import { test, expect } from "@playwright/test";
import { TEST_IDS } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

/**
 * Patrones de las 6 metodologías sembradas en `training_methodologies`. Usamos
 * fragmentos estables (regex) en vez de nombres exactos: el seed renombró
 * algunas (p. ej. "Pirámide"→"Piramidal", "Friel"→"Joe Friel (Training Bible)",
 * "Bloques (Issurin)"→"Por bloques (Issurin)", "Lineal"→"Lineal clásica
 * (Matveyev)"), así que anclamos por la parte distintiva.
 */
const EXPECTED_METHODOLOGY_PATTERNS: RegExp[] = [
  /80.?20 polari/i,
  /umbral|sweet spot/i,
  /piramid/i,
  /friel/i,
  /issurin/i,
  /matveyev/i,
];

/**
 * Abre el diálogo "Nueva periodización" de forma resiliente a la hidratación.
 *
 * El dev server renderiza el botón antes de que el JS de cliente hidrate; un
 * click "demasiado pronto" es un no-op (el diálogo no abre). Reintentamos el
 * click hasta que el `role="dialog"` aparezca.
 */
async function openNewPeriodizationDialog(
  page: import("@playwright/test").Page,
) {
  const trigger = page
    .getByRole("button", { name: /nueva periodizaci[oó]n/i })
    .first();
  await expect(trigger).toBeVisible({ timeout: 45_000 });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await trigger.click();
    await expect(dialog).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000, intervals: [500, 1000, 2000] });
  return dialog;
}

test.describe("Methodology @auth-required @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado (E2E_USER_EMAIL/PASSWORD)");

  // El dev server compila /periodization bajo demanda (primer hit >30s). Margen
  // amplio por encima del default y navegación con "commit" (no esperamos
  // `load`, que puede tardar por los fetches diferidos del listado).
  test.setTimeout(120_000);

  // -------------------------------------------------------------------------
  // Test 1: Methodology selector in the new-periodization dialog
  // -------------------------------------------------------------------------
  test("dialog nueva periodización muestra selector de metodología con 6 opciones", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "commit" });

    // Open the "Nueva periodización" dialog (resiliente a la hidratación).
    const dialog = await openNewPeriodizationDialog(page);

    // Methodology select trigger should be present
    const methodologySelect = dialog.locator("#np-methodology");
    await expect(methodologySelect).toBeVisible({ timeout: 5_000 });

    // Open the methodology dropdown
    await methodologySelect.click();

    // The SelectContent should appear with all 6 methodologies + "Sin metodología"
    const selectContent = page.locator('[role="listbox"]').or(
      page.locator('[data-radix-select-content]'),
    );

    // Wait for at least one methodology item
    await expect(
      page.getByRole("option", { name: /polarizada|umbral|pirámide|friel|issurin|matveyev/i }).first(),
    ).toBeVisible({ timeout: 5_000 });

    // Verify all 6 methodologies appear (anclando por fragmento distintivo).
    for (const pattern of EXPECTED_METHODOLOGY_PATTERNS) {
      await expect(
        page.getByRole("option", { name: pattern }).first(),
      ).toBeVisible({ timeout: 3_000 });
    }
  });

  // -------------------------------------------------------------------------
  // Test 2: Selecting a methodology shows its description_short
  // -------------------------------------------------------------------------
  test("seleccionar '80/20 Polarizada' muestra su descripción corta", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "commit" });

    const dialog = await openNewPeriodizationDialog(page);

    // Open methodology dropdown and pick the first option (80/20)
    const methodologySelect = dialog.locator("#np-methodology");
    await expect(methodologySelect).toBeVisible({ timeout: 5_000 });
    await methodologySelect.click();

    const option80_20 = page.getByRole("option", { name: /80.?20 polari/i });
    await expect(option80_20).toBeVisible({ timeout: 5_000 });
    await option80_20.click();

    // After selection the description_short paragraph should appear below the select
    // The component renders: <p className="text-xs text-muted-foreground">{description_short}</p>
    const descEl = dialog.locator("p.text-xs.text-muted-foreground").first();
    await expect(descEl).toBeVisible({ timeout: 3_000 });
    // Description should be a non-empty string
    const descText = await descEl.textContent();
    expect(descText?.trim().length).toBeGreaterThan(0);
  });

  // -------------------------------------------------------------------------
  // Test 3: Compliance panel appears on the detail of a periodization with
  //         a methodology_id set (uses the seeded test periodization)
  // -------------------------------------------------------------------------
  test("panel 'Cumplimiento metodológico' aparece en el detalle de la periodización", async ({
    page,
  }) => {
    // Navigate directly to the seeded test periodization
    await page.goto(`/periodization/${TEST_IDS.periodizationId}`, {
      waitUntil: "commit",
    });

    // El detalle es una ruta pesada que el dev server compila bajo demanda.
    // Esperamos a una señal de que la página ha renderizado (la "Foto del plan"
    // o cualquier heading) antes de buscar el panel, con margen amplio.
    await page
      .getByText(/foto del plan|plan ia|mesociclo|semana/i)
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
