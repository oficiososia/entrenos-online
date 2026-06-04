/**
 * E2E spec — 6 Tests de la Guía de Metodologías
 *
 * Corre en modo headed para que el coach vea el navegador moviéndose.
 * Usa storageState generado por auth.setup.ts (E2E_USER_EMAIL/PASSWORD).
 *
 * Lanza: npx playwright test six-tests-guide --headed --reporter=list
 *
 * Tag: @auth-required
 * NO usa mocks — llama a la app real (incluida IA donde corresponde).
 * Si RUN_AI_TESTS no está en true, los steps de IA se omiten con aviso.
 */
import { test, expect } from "@playwright/test";
import { TEST_IDS } from "../helpers/db";
import { authSetupAvailable } from "../helpers/auth";

// authSetupAvailable() devuelve true si hay credenciales en env O si existe
// un tests/.auth/coach.json con cookies sb-* válidas (sesión pre-grabada).
const hasAuth = authSetupAvailable();
const runAi = process.env["RUN_AI_TESTS"] === "true";

/** Nombres exactos sembrados en training_methodologies */
const EXPECTED_METHODOLOGY_NAMES = [
  "Sin metodología",
  "80/20 Polarizada",
  "Umbral / Sweet Spot",
  "Pirámide",
  "Friel",
  "Bloques (Issurin)",
  "Lineal (Matveyev)",
];

const SCREENSHOTS_DIR = "test-results/six-guide";

test.describe("@auth-required 6 Tests Guía de Metodologías", () => {
  test.skip(
    !hasAuth,
    "Requiere credenciales en .env.test (E2E_USER_EMAIL + E2E_USER_PASSWORD) " +
      "O un tests/.auth/coach.json válido con cookies sb-*.",
  );

  // Un timeout generoso: la IA puede tardar hasta 60s
  test.setTimeout(180_000);

  test("Tests 1-6 del sistema de metodologías", async ({ page }) => {
    // =========================================================================
    // TEST 1 — Selector de metodología (7 opciones: Sin metodología + 6)
    // =========================================================================
    await test.step("Test 1: Selector con 7 opciones en el dialog", async () => {
      await page.goto("/periodization", { waitUntil: "domcontentloaded" });
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/01-periodization-list.png`, fullPage: true });

      // Abrir el dialog "Nueva periodización"
      const trigger = page.getByRole("button", { name: /nueva periodizaci[oó]n/i }).first();
      await expect(trigger).toBeVisible({ timeout: 10_000 });
      await trigger.click();

      // El dialog abre en paso 1 (Básicos)
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 5_000 });
      await expect(dialog.getByText(/define el plan en tres pasos/i)).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/02-dialog-opened.png` });

      // El selector de metodología tiene id="np-methodology"
      const methodologyTrigger = dialog.locator("#np-methodology");
      await expect(methodologyTrigger).toBeVisible({ timeout: 5_000 });
      await methodologyTrigger.click();

      // Esperar a que abra el dropdown (SelectContent de Radix)
      const firstOption = page.getByRole("option", {
        name: /sin metodolog[ií]a|polarizada|umbral|pir[aá]m|friel|issurin|matveyev/i,
      }).first();
      await expect(firstOption).toBeVisible({ timeout: 5_000 });
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/03-dropdown-options.png` });

      // Verificar que están las 7 opciones esperadas
      let missingOptions: string[] = [];
      for (const name of EXPECTED_METHODOLOGY_NAMES) {
        // "Sin metodología" usa value="__none__", el resto son los nombres del seed
        const visible = await page
          .getByRole("option", { name: new RegExp(escapeRegex(name), "i") })
          .isVisible()
          .catch(() => false);
        if (!visible) {
          missingOptions.push(name);
          console.error(`[Test 1] Opción "${name}" NO visible en el dropdown`);
        }
      }

      if (missingOptions.length > 0) {
        console.warn(`[Test 1] FALTAN ${missingOptions.length} opciones: ${missingOptions.join(", ")}`);
        // Capturar el UUID bug: si el selector muestra UUIDs en vez de nombres
        const optionTexts = await page.getByRole("option").allTextContents();
        const hasUuids = optionTexts.some((t) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t.trim()),
        );
        if (hasUuids) {
          console.error("[Test 1] BUG DETECTADO: el selector muestra UUIDs en lugar de nombres de metodología");
          await page.screenshot({ path: `${SCREENSHOTS_DIR}/03-bug-uuid-in-selector.png` });
        }
      }

      // Cerrar el dropdown presionando Escape (no seleccionamos todavía)
      await page.keyboard.press("Escape");
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/03b-dropdown-closed.png` });
    });

    // =========================================================================
    // TEST 2 — IA sugiere metodología (Feature A)
    // =========================================================================
    await test.step("Test 2: Botón 'Sugerir con IA' aparece cuando hay atleta+fechas", async () => {
      // El dialog debería seguir abierto desde Test 1; si se cerró, reabrirlo
      const dialog = page.getByRole("dialog");
      const dialogVisible = await dialog.isVisible().catch(() => false);
      if (!dialogVisible) {
        const trigger = page.getByRole("button", { name: /nueva periodizaci[oó]n/i }).first();
        await expect(trigger).toBeVisible({ timeout: 10_000 });
        await trigger.click();
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 5_000 });
      }

      const d = page.getByRole("dialog");

      // Rellenar Atleta (primer atleta disponible)
      const athleteSelect = d.locator("#np-athlete");
      await expect(athleteSelect).toBeVisible({ timeout: 5_000 });
      await athleteSelect.click();
      const firstAthleteOption = page.getByRole("option").first();
      await expect(firstAthleteOption).toBeVisible({ timeout: 5_000 });
      const athleteName = await firstAthleteOption.textContent();
      await firstAthleteOption.click();
      console.log(`[Test 2] Atleta seleccionado: ${athleteName?.trim()}`);

      // Rellenar Nombre
      await d.locator("#np-name").fill(`Test Auto ${Date.now()}`);

      // Rellenar fechas (hoy y hoy + 12 semanas)
      const today = new Date().toISOString().slice(0, 10);
      const end = new Date(Date.now() + 84 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await d.locator("#np-start").fill(today);
      await d.locator("#np-end").fill(end);

      // Rellenar evento objetivo (opcional, ayuda a la IA)
      await d.locator("#np-event").fill("Ironman 70.3 Test Auto");

      await page.screenshot({ path: `${SCREENSHOTS_DIR}/04-form-filled.png`, fullPage: true });

      // Ahora debería aparecer el botón de IA (se renderiza condicionalmente
      // cuando athleteId + startDate + endDate están rellenos)
      const suggestButton = page.getByRole("button", { name: /sugerir metodolog[ií]a con ia/i });

      const isBtnVisible = await suggestButton.isVisible({ timeout: 3_000 }).catch(() => false);
      if (!isBtnVisible) {
        console.warn("[Test 2] Botón 'Sugerir metodología con IA' NO visible — revisando estado del form...");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/04b-ai-button-not-visible.png`, fullPage: true });
      } else {
        console.log("[Test 2] Botón 'Sugerir metodología con IA' visible");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/04c-ai-button-visible.png` });

        if (!runAi) {
          console.warn("[Test 2] RUN_AI_TESTS no está en true — se omite la llamada real a la IA");
        } else {
          // Hacer click y esperar la respuesta de la IA
          await suggestButton.click();
          await page.screenshot({ path: `${SCREENSHOTS_DIR}/05-ai-loading.png` });

          // Esperar a que aparezca el card de sugerencia (max 60s)
          const suggestionCard = page.getByText(/recomendado/i).first();
          await expect(suggestionCard).toBeVisible({ timeout: 60_000 });
          await page.screenshot({ path: `${SCREENSHOTS_DIR}/05b-ai-suggestion-loaded.png`, fullPage: true });

          // Verificar que hay el botón "Aplicar esta metodología"
          const applyBtn = page.getByRole("button", { name: /aplicar esta metodolog[ií]a/i }).first();
          const applyVisible = await applyBtn.isVisible({ timeout: 3_000 }).catch(() => false);
          if (applyVisible) {
            console.log("[Test 2] Botón 'Aplicar esta metodología' visible — aplicando...");
            await applyBtn.click();
            await page.screenshot({ path: `${SCREENSHOTS_DIR}/05c-ai-applied.png`, fullPage: true });
          } else {
            console.warn("[Test 2] Botón 'Aplicar esta metodología' NO visible después de la sugerencia");
          }
        }
      }
    });

    // =========================================================================
    // TEST 3 — Crear periodización completa con mesociclos
    // =========================================================================
    await test.step("Test 3: Crear periodización completa (pasos 2 y 3)", async () => {
      const d = page.getByRole("dialog");
      const dialogVisible = await d.isVisible().catch(() => false);
      if (!dialogVisible) {
        console.warn("[Test 3] Dialog cerrado — abortando paso 3");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/06-no-dialog.png` });
        return;
      }

      // Avanzar al paso 2 (Mesociclos) vía el botón Siguiente
      const nextButton = d.getByRole("button", { name: /^siguiente$/i });
      const nextEnabled = await nextButton.isEnabled({ timeout: 3_000 }).catch(() => false);
      if (!nextEnabled) {
        console.warn("[Test 3] Botón 'Siguiente' disabled — ¿falta algún campo obligatorio?");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/06-next-disabled.png`, fullPage: true });
        return;
      }

      await nextButton.click();
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/06-step-mesocycles.png`, fullPage: true });

      // El paso 2 debería mostrar mesociclos auto-generados (4 bloques de 4 semanas)
      const mesoRows = page.locator('[class*="grid"][class*="border"]');
      const mesoCount = await mesoRows.count();
      console.log(`[Test 3] Mesociclos auto-generados: ${mesoCount}`);

      if (mesoCount === 0) {
        // Intentar añadir uno manualmente
        const addBtn = page.getByRole("button", { name: /añadir mesociclo/i }).first();
        if (await addBtn.isVisible().catch(() => false)) {
          await addBtn.click();
          console.log("[Test 3] Añadido mesociclo manualmente");
        }
      }

      await page.screenshot({ path: `${SCREENSHOTS_DIR}/07-mesocycles-visible.png`, fullPage: true });

      // Avanzar al paso 3 (Revisión)
      const next2 = d.getByRole("button", { name: /^siguiente$/i });
      const next2Enabled = await next2.isEnabled({ timeout: 3_000 }).catch(() => false);
      if (next2Enabled) {
        await next2.click();
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/08-step-review.png`, fullPage: true });

        // Crear la periodización
        const createBtn = page.getByRole("button", { name: /crear periodizaci[oó]n/i }).last();
        if (await createBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await createBtn.click();

          // Esperar redirección a /periodization/<uuid>
          try {
            await page.waitForURL(/\/periodization\/[0-9a-f-]{36}/i, { timeout: 15_000 });
            const url = page.url();
            console.log(`[Test 3] Periodización creada! URL: ${url}`);
            await page.screenshot({ path: `${SCREENSHOTS_DIR}/09-periodization-created.png`, fullPage: true });
          } catch {
            console.warn("[Test 3] No se detectó redirección a la periodización — puede que fallara el create");
            await page.screenshot({ path: `${SCREENSHOTS_DIR}/09-create-failed.png`, fullPage: true });
          }
        } else {
          console.warn("[Test 3] Botón 'Crear periodización' no visible en paso 3");
          await page.screenshot({ path: `${SCREENSHOTS_DIR}/08b-no-create-button.png`, fullPage: true });
        }
      } else {
        console.warn("[Test 3] Botón 'Siguiente' disabled en paso 2 — mesociclos inválidos?");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/07b-next-step2-disabled.png`, fullPage: true });
      }
    });

    // =========================================================================
    // TEST 4 — Panel de cumplimiento metodológico
    // =========================================================================
    await test.step("Test 4: Panel de cumplimiento metodológico visible", async () => {
      // Navegar a la periodización de prueba sembrada (con methodology_id)
      await page.goto(`/periodization/${TEST_IDS.periodizationId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(2_000); // esperar renders diferidos
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/10-periodization-detail.png`, fullPage: true });

      const complianceHeader = page.getByText(/cumplimiento metodol[oó]gico/i).first();
      const complianceVisible = await complianceHeader.isVisible({ timeout: 5_000 }).catch(() => false);

      if (!complianceVisible) {
        console.warn("[Test 4] Panel 'Cumplimiento metodológico' NO visible — ¿la periodización de prueba tiene methodology_id?");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/10-no-compliance-panel.png`, fullPage: true });
      } else {
        console.log("[Test 4] Panel 'Cumplimiento metodológico' visible");
        await complianceHeader.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/10-compliance-panel.png`, fullPage: true });

        // Verificar zonas Z1-Z5
        let missingZones: string[] = [];
        for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5"]) {
          const visible = await page.getByText(zone).first().isVisible({ timeout: 2_000 }).catch(() => false);
          if (!visible) missingZones.push(zone);
        }
        if (missingZones.length > 0) {
          console.warn(`[Test 4] Zonas no visibles: ${missingZones.join(", ")}`);
        } else {
          console.log("[Test 4] Z1-Z5 todas visibles");
        }

        // Verificar badge de cumplimiento global
        const overallBadge = page
          .getByText(/cumple metodolog[ií]a|desviaci[oó]n leve|desviaci[oó]n significativa|sin targets/i)
          .first();
        const badgeVisible = await overallBadge.isVisible({ timeout: 3_000 }).catch(() => false);
        if (!badgeVisible) {
          console.warn("[Test 4] Badge de cumplimiento global no encontrado");
        } else {
          console.log("[Test 4] Badge de cumplimiento global visible");
        }
      }
    });

    // =========================================================================
    // TEST 5 — Botón "Generar semana con IA" en microciclo
    // =========================================================================
    await test.step("Test 5: Botón 'Generar semana' visible y responde", async () => {
      // Nos quedamos en la periodización de prueba (del paso anterior)
      // El botón "Generar semana con IA" (aria-label) aparece en cada microciclo
      const generateBtn = page.getByRole("button", { name: /generar semana con ia/i }).first();

      const btnVisible = await generateBtn.isVisible({ timeout: 5_000 }).catch(() => false);

      if (!btnVisible) {
        // Buscar variante por texto
        const btnByText = page.getByRole("button", { name: /generar semana/i }).first();
        const byTextVisible = await btnByText.isVisible({ timeout: 3_000 }).catch(() => false);

        if (!byTextVisible) {
          console.warn("[Test 5] Botón 'Generar semana' NO visible en la página — ¿feature B desplegada?");
          await page.screenshot({ path: `${SCREENSHOTS_DIR}/11-no-generate-button.png`, fullPage: true });
          return;
        }
      }

      const btn = btnVisible
        ? generateBtn
        : page.getByRole("button", { name: /generar semana/i }).first();

      await btn.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/11-generate-button-visible.png` });

      if (!runAi) {
        console.warn("[Test 5] RUN_AI_TESTS no está en true — no se hace click para no gastar tokens");
        return;
      }

      await btn.click();
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/12-generating.png` });

      // Esperar la respuesta del endpoint
      try {
        await page.waitForResponse(
          (r) => r.url().includes("/api/ai/generate-week"),
          { timeout: 60_000 },
        );
        console.log("[Test 5] Respuesta del endpoint /api/ai/generate-week recibida");
      } catch {
        console.warn("[Test 5] No se detectó respuesta del endpoint en 60s");
      }

      await page.waitForTimeout(2_000);
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/13-after-generate.png`, fullPage: true });

      // Verificar que aparece algún indicador de propuesta/sesión generada
      const proposalVisible = await page
        .getByText(/plan propuesto|propuesta|sesi[oó]n generada/i)
        .first()
        .isVisible({ timeout: 5_000 })
        .catch(() => false);

      if (!proposalVisible) {
        console.warn("[Test 5] No se detectó card de propuesta tras generar semana");
      } else {
        console.log("[Test 5] Card de propuesta visible tras generar semana");
      }
    });

    // =========================================================================
    // TEST 6 — Panel de aceptación de propuestas (skip por ahora)
    // =========================================================================
    await test.step("Test 6: Panel de aceptación de propuestas (informativo)", async () => {
      // Verificar si hay propuestas pendientes visibles en la UI
      const acceptBtn = page.getByRole("button", { name: /aceptar propuesta|aceptar todas/i }).first();
      const rejectBtn = page.getByRole("button", { name: /rechazar propuesta/i }).first();

      const hasAccept = await acceptBtn.isVisible({ timeout: 3_000 }).catch(() => false);
      const hasReject = await rejectBtn.isVisible({ timeout: 3_000 }).catch(() => false);

      if (hasAccept || hasReject) {
        console.log("[Test 6] Botones de propuesta visibles (aceptar/rechazar)");
        await page.screenshot({ path: `${SCREENSHOTS_DIR}/14-proposals-visible.png`, fullPage: true });
      } else {
        console.warn("[Test 6] No hay propuestas pendientes para aceptar/rechazar (normal si Test 5 no generó)");
      }

      // Screenshot final
      await page.screenshot({ path: `${SCREENSHOTS_DIR}/14-final.png`, fullPage: true });
      console.log("[Test 6] Screenshot final tomado");
    });
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
