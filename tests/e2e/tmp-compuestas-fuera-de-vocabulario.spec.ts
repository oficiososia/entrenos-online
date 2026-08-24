import { test, expect } from "@playwright/test";

/**
 * SU CASO, EN PANTALLA — `carrera · Z7 · Progresión a máximo volumen de zona · N10`.
 *
 * *«Para mí no tiene sentido lo de una serie de una cosa y el resto de otras
 * para que cuadren los metros.»* (él, mirando esta rejilla)
 *
 * Aquí se mira lo que hay: cuántas casillas de la rejilla mezclan dos tamaños
 * (`1x500Z7 + 5x400Z7`) en una celda donde sus diez peldaños son TODOS de un
 * solo tamaño. Solo lee y fotografía; no escribe nada.
 *
 *   npx playwright test tests/e2e/tmp-compuestas-fuera-de-vocabulario.spec.ts --project=chromium
 *
 * `MOMENTO=antes|despues` nombra las capturas.
 */

const RUTA = "/library/celda/carrera/Z7/desarrollo_progresion";
const MOMENTO = process.env["MOMENTO"] ?? "antes";

test.describe("@auth-required la celda de carrera·Z7·progresión", () => {
  test(`N10 · compuestas donde él no las escribe (${MOMENTO})`, async ({ page }) => {
    await page.setViewportSize({ width: 2200, height: 1500 });
    await page.goto(RUTA);
    await page.keyboard.press("Escape");
    const overlay = page.locator("nextjs-portal");
    if (await overlay.count()) await overlay.evaluate((n) => n.remove()).catch(() => {});

    await page.getByRole("button", { name: "10", exact: true }).first().click();
    await expect(page.getByText("LA MATRIZ DE N10")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("guardado").first()).toBeVisible({ timeout: 30_000 });

    const limpio = (t: string) => t.replace(/\s+/g, " ").trim();
    const textos = (await page.locator("table code").allInnerTexts()).map(limpio);
    const compuestas = textos.filter((t) => t.includes("+"));
    const huecos = await page.getByText("+ escribe el tuyo").count();
    console.log(`[${MOMENTO}] casillas con forma: ${textos.length} · huecos: ${huecos} · compuestas: ${compuestas.length}`);
    for (const c of compuestas) console.log(`   compuesta: ${c}`);

    const motivos = (await page.getByText(/pediría trozos|no cuadra|dos tamaños|no escribes/).allInnerTexts()).map(limpio);
    console.log(`[${MOMENTO}] motivos de hueco distintos:`);
    for (const m of [...new Set(motivos)]) console.log(`   - ${m}`);

    // La rejilla vive dentro de un contenedor con scroll: se abre para que la
    // foto la coja entera y no solo la esquina de arriba a la izquierda.
    await page.evaluate(() => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
        const s = getComputedStyle(el);
        if (/(auto|scroll|hidden)/.test(s.overflowY) || /(auto|scroll|hidden)/.test(s.overflowX)) {
          el.style.overflow = "visible";
          el.style.maxHeight = "none";
        }
      }
    });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `test-results/compuestas-z7-n10-${MOMENTO}.png`,
      fullPage: true,
    });
  });
});
