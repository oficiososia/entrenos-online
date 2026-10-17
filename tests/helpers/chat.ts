import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Abre el copiloto anclado de la biblioteca y devuelve su caja de texto, lista
 * para escribir. Mismo camino que tests/e2e/chat-turno-cortado-superficies.spec.ts:
 * el panel puede venir cerrado y el conmutador «Copiloto» lo abre.
 */
export async function openNewChat(page: Page): Promise<Locator> {
  await page.goto("/library", { waitUntil: "domcontentloaded", timeout: 90_000 });

  const hilo = page.getByRole("log");
  const toggle = page.getByRole("button", { name: /copiloto/i }).first();
  if (await toggle.isVisible().catch(() => false)) {
    if ((await hilo.count()) === 0) await toggle.click();
  }
  await expect(hilo.first()).toBeVisible({ timeout: 45_000 });

  const composer = page.getByRole("textbox").last();
  await expect(composer).toBeVisible({ timeout: 30_000 });
  return composer;
}
