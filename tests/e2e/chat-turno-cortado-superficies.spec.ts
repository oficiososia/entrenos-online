import { test, expect, type Page } from "@playwright/test";

import { mockChatStreamCortado, toolSinRespuestaEvents } from "../helpers/mocks";

/**
 * LAS OTRAS SUPERFICIES DEL MISMO COMPONENTE.
 *
 * `components/chat/chat-message.tsx` lo monta el copiloto de la biblioteca,
 * que desde el 11-oct es el ÚNICO copiloto (el chat general `/chat`, el panel
 * de periodización y su cajón de voz se retiraron). Este spec comprueba en
 * pantalla que el chip cortado sale en sus dos formas: panel y hoja móvil.
 *
 * Con la IA sin crédito todo va con el mismo doble que el spec hermano.
 */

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
});
