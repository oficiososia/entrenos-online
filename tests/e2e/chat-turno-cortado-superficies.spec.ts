import { test, expect, type Page } from "@playwright/test";

import { mockChatStreamCortado, toolSinRespuestaEvents } from "../helpers/mocks";

/**
 * LAS OTRAS SUPERFICIES DEL MISMO COMPONENTE.
 *
 * `components/chat/chat-message.tsx` no lo usa solo el chat: el copiloto de la
 * biblioteca y el de la periodización montan el MISMO `ChatThread`, así que un
 * arreglo ahí se ve —o se rompe— en todas. Este spec comprueba en pantalla que
 * el chip cortado sale igual en las tres y que ninguna se ha roto.
 *
 * La cuarta (el cajón de voz de periodización, `periodization-voice-drawer`)
 * NO comparte este componente: tiene su propio `ToolChip` y su propio reducer,
 * y sigue teniendo el defecto. Aquí se documenta, no se arregla — vive en
 * `components/periodization/`, zona vedada en este encargo.
 *
 * Con la IA sin crédito todo va con el mismo doble que el spec hermano.
 */

const PERIODIZACION_ID = "8a36927d-755a-4f19-95ba-45e133690fff";
const PROMPT = "hazme una propuesta";

function hilo(page: Page) {
  return page.getByRole("log");
}

async function capturar(page: Page, nombre: string) {
  await page
    .getByTestId("tool-cortada")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.screenshot({ path: `tests/e2e/_shots/${nombre}.png` });
}

/** Escribe en el composer del copiloto que esté montado y envía. */
async function enviarEnElPanel(page: Page) {
  const composer = page.getByRole("textbox").last();
  await expect(composer).toBeVisible({ timeout: 30_000 });
  await composer.fill(PROMPT);
  await composer.press("Enter");
}

/** El chip cortado, con su texto, esté en la superficie que esté. */
async function esperarChipCortado(page: Page) {
  const cortada = page.getByTestId("tool-cortada").first();
  await expect(cortada).toBeVisible({ timeout: 30_000 });
  await expect(cortada).toHaveAttribute("data-estado", "sin-respuesta");
  await expect(cortada).toContainText(/se cort[oó] sin respuesta/i);
  // Y ningún spinner sobrevive.
  await expect(page.getByText(/^Ejecutando/)).toHaveCount(0);
}

test.describe("Superficies del chip @flow @auth-required", () => {
  test.skip(
    !process.env["E2E_USER_EMAIL"] || !process.env["E2E_USER_PASSWORD"],
    "Requiere usuario test autenticado",
  );
  test.setTimeout(180_000);

  test("biblioteca · panel anclado (desktop)", async ({ page }) => {
    await mockChatStreamCortado(page, toolSinRespuestaEvents("search_workouts"));
    await page.goto("/library", {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    // El panel puede venir cerrado: el conmutador «Copiloto» lo abre.
    const toggle = page.getByRole("button", { name: /copiloto/i }).first();
    if (await toggle.isVisible().catch(() => false)) {
      if ((await hilo(page).count()) === 0) await toggle.click();
    }
    await expect(hilo(page).first()).toBeVisible({ timeout: 45_000 });

    await enviarEnElPanel(page);
    await esperarChipCortado(page);
    await capturar(page, "turno-cortado-7-biblioteca-desktop");
  });

  test("biblioteca · sheet (móvil)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockChatStreamCortado(page, toolSinRespuestaEvents("search_workouts"));
    await page.goto("/library", {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    const fab = page.getByRole("button", { name: /copiloto/i }).first();
    await expect(fab).toBeVisible({ timeout: 45_000 });
    await fab.click();
    await expect(hilo(page).first()).toBeVisible({ timeout: 30_000 });

    await enviarEnElPanel(page);
    await esperarChipCortado(page);
    await capturar(page, "turno-cortado-8-biblioteca-movil");
  });

  test("periodización · panel de planificación (desktop)", async ({ page }) => {
    await mockChatStreamCortado(
      page,
      toolSinRespuestaEvents("propose_microcycle_plan"),
    );
    await page.goto(`/periodization/${PERIODIZACION_ID}`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });

    const toggle = page.getByRole("button", { name: /copiloto/i }).first();
    if (await toggle.isVisible().catch(() => false)) {
      if ((await hilo(page).count()) === 0) await toggle.click();
    }
    await expect(hilo(page).first()).toBeVisible({ timeout: 60_000 });

    await enviarEnElPanel(page);
    await esperarChipCortado(page);
    await capturar(page, "turno-cortado-9-periodizacion-desktop");
  });

  /**
   * LA QUE NO SE ARREGLA, y por qué.
   *
   * El cajón de voz de periodización consume el stream por su cuenta
   * (`lib/chat/sse-client.ts` → su propio reducer) y pinta su propio
   * `ToolChip`. Su evento `finish` solo mueve el `step`, nunca toca
   * `toolEvents`: un chip en `running` se queda girando igual que el del chat
   * antes de este arreglo. Este test CAPTURA ese estado para que quede medido,
   * y NO afirma que esté bien — está en zona vedada.
   */
  test("periodización · cajón de voz (móvil) — sigue con el defecto", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockChatStreamCortado(
      page,
      toolSinRespuestaEvents("propose_microcycle_plan"),
    );
    await page.goto(`/periodization/${PERIODIZACION_ID}`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });
    const fabVoz = page.getByRole("button", {
      name: /asistente de planificaci[oó]n por voz/i,
    });
    await expect(fabVoz).toBeVisible({ timeout: 60_000 });
    await fabVoz.click();

    // El cajón se abre y NO monta `ChatThread`: no hay `role="log"`, porque
    // es otro árbol con su propio `ToolChip`. Esa es la prueba de que el
    // arreglo del componente compartido NO llega hasta aquí.
    await page.waitForTimeout(2_000);
    expect(await hilo(page).count()).toBe(0);

    await page.screenshot({
      path: "tests/e2e/_shots/turno-cortado-10-periodizacion-cajon-voz.png",
    });
  });
});
