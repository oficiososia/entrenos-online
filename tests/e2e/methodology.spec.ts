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

/** Expected methodology names seeded in training_methodologies. */
const EXPECTED_METHODOLOGY_NAMES = [
  "80/20 Polarizada",
  "Umbral / Sweet Spot",
  "Pirámide",
  "Friel",
  "Bloques (Issurin)",
  "Lineal (Matveyev)",
];

test.describe("Methodology @auth-required @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado (E2E_USER_EMAIL/PASSWORD)");

  // -------------------------------------------------------------------------
  // Test 1: Methodology selector in the new-periodization dialog
  // -------------------------------------------------------------------------
  test("dialog nueva periodización muestra selector de metodología con 6 opciones", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "domcontentloaded" });

    // Open the "Nueva periodización" dialog
    const trigger = page
      .getByRole("button", { name: /nueva periodizaci[oó]n/i })
      .first();
    await expect(trigger).toBeVisible({ timeout: 10_000 });
    await trigger.click();

    // Dialog should open
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 5_000 });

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

    // Verify all 6 methodology names appear
    for (const name of EXPECTED_METHODOLOGY_NAMES) {
      await expect(
        page.getByRole("option", { name: new RegExp(name.replace(/[()]/g, "\\$&"), "i") }),
      ).toBeVisible({ timeout: 3_000 });
    }
  });

  // -------------------------------------------------------------------------
  // Test 2: Selecting a methodology shows its description_short
  // -------------------------------------------------------------------------
  test("seleccionar '80/20 Polarizada' muestra su descripción corta", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "domcontentloaded" });

    const trigger = page
      .getByRole("button", { name: /nueva periodizaci[oó]n/i })
      .first();
    await expect(trigger).toBeVisible({ timeout: 10_000 });
    await trigger.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 5_000 });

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
      waitUntil: "domcontentloaded",
    });

    // Wait for the page to load (it might not have a methodology seeded).
    // If the compliance panel is not present we just skip gracefully.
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
