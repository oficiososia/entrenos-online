import { test, expect, type Page } from "@playwright/test";
import { TEST_IDS } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

/**
 * «Periodización» desapareció el 15-oct-2026: la temporada vive en Atletas.
 *   · /periodization → la temporada del equipo (/athletes?vista=temporada);
 *   · /periodization/<id> → la temporada del dueño del plan (atleta: su mapa;
 *     grupo: su pestaña Temporada);
 *   · el menú lateral ya no la lista;
 *   · la semana del plan se edita debajo del mapa del atleta («Añadir» abre el
 *     hueco de ese día).
 */

/** El plan abierto en la temporada del atleta de prueba (lo lee del conmutador «Mapa · Foto»). */
async function planDelAtleta(page: Page): Promise<string | null> {
  await page.goto(`/athletes/${TEST_IDS.athleteId}/temporada`, { waitUntil: "domcontentloaded" });
  const foto = page.getByRole("link", { name: "Foto", exact: true });
  if (!(await foto.isVisible({ timeout: 40_000 }).catch(() => false))) return null;
  const href = (await foto.getAttribute("href")) ?? "";
  return new URL(href, "http://x").searchParams.get("plan");
}

test.describe("Periodización → Atletas @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");
  test.setTimeout(150_000);

  test("el menú lateral no tiene «Periodización»", async ({ page }) => {
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: "Atletas" }).first()).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('a[href="/periodization"]')).toHaveCount(0);
  });

  test("/periodization lleva a la temporada del equipo", async ({ page }) => {
    await page.goto("/periodization", { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/athletes\?vista=temporada/, { timeout: 60_000 });
  });

  test("/periodization/<id> lleva a la temporada del atleta dueño del plan", async ({ page }) => {
    const plan = await planDelAtleta(page);
    test.skip(plan == null, "El atleta de prueba no tiene plan");
    await page.goto(`/periodization/${plan}`, { waitUntil: "commit" });
    await expect(page).toHaveURL(new RegExp(`/athletes/${TEST_IDS.athleteId}/temporada\\?plan=${plan}`), {
      timeout: 60_000,
    });
    await page.goto(`/periodization/${plan}?tab=foto`, { waitUntil: "commit" });
    await expect(page).toHaveURL(new RegExp(`/athletes/${TEST_IDS.athleteId}/temporada\\?vista=foto&plan=${plan}`), {
      timeout: 60_000,
    });
  });

  test("«Añadir» de un día de la semana abierta bajo el mapa abre su hueco", async ({ page }) => {
    const plan = await planDelAtleta(page);
    test.skip(plan == null, "El atleta de prueba no tiene plan");
    await page.goto(`/athletes/${TEST_IDS.athleteId}/temporada?plan=${plan}`, { waitUntil: "domcontentloaded" });
    const anadir = page.getByRole("button", { name: /^Añadir sesión el / }).first();
    if (!(await anadir.isVisible({ timeout: 40_000 }).catch(() => false))) {
      test.skip(true, "Sin «Añadir» visible (semana sin días entrenables)");
      return;
    }
    await expect(async () => {
      await anadir.click();
      await expect(anadir).toHaveAttribute("aria-expanded", "true", { timeout: 3_000 });
    }).toPass({ timeout: 30_000, intervals: [500, 1000, 2000] });
  });
});
