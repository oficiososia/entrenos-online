import { test, expect } from "@playwright/test";

/**
 * devtest-z1-tope-continuidad — EN PANTALLA: la Z1 ya tiene ley de continuidad,
 * y solo donde él la tiene.
 *
 * Decisión del entrenador (2026-08-29): *«el techo de continuidad depende de la
 * función — un rodaje suave admite más continuo que una sesión con intención»*.
 * `CONTINUOUS_CAP` empezaba en Z4, así que `continuousCapFor(...,"Z1",...)`
 * devolvía null y la rejilla leía ese hueco como «sin tope». Por ahí entró el
 * `4800m continuo Z1` del N10: CUATRO VECES su tirón más largo en dos
 * temporadas (1.200 m). Las 20 filas de natación·Z1 del catálogo son
 * `machine_generated` — ninguna es suya.
 *
 * Esto se comprueba donde él lo ve: en la celda. Los tests de unidad no bastan
 * (pasaban también antes de que la Z1 entrara en la tabla).
 *
 * Correr:  npx playwright test tests/e2e/devtest-z1-tope-continuidad.spec.ts --project=chromium
 */

/** natacion · Z1 · desarrollo_progresion · N10 — el bloque del `4800m continuo Z1`. */
const BLOQUE_NADO_Z1_N10 = 505;
/** ciclismo · Z1 · desarrollo_activar · N10 — la disciplina que NO lleva tope. */
const BLOQUE_BICI_Z1_N10 = 506;

test.describe("@auth-required la Z1 tiene tope de continuidad en nado y no en bici", () => {
  test("natación·Z1·N10: la rejilla nombra el tope de 1.200 m y de dónde sale", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 1400 });
    await page.goto(`/library/blocks/${BLOQUE_NADO_Z1_N10}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    const tabla = page
      .getByRole("table")
      .filter({ has: page.getByText(/Rejilla de la celda/) })
      .first();
    await expect(tabla, "la rejilla de la celda debe pintarse").toBeAttached({
      timeout: 90_000,
    });

    // La procedencia vive en desplegables ANIDADOS y cerrados («De dónde sale
    // esta rejilla» → «N avisos de la rejilla»). Sin abrirlos, `innerText` trae
    // el pliegue y no el contenido: el test mediría la tapa.
    await page.evaluate(() => {
      for (const d of Array.from(document.querySelectorAll("details"))) d.open = true;
    });
    await expect(page.getByText(/avisos de la rejilla/).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate(() => {
      for (const d of Array.from(document.querySelectorAll("details"))) d.open = true;
    });

    await page.screenshot({
      path: "tests/e2e/_shots/z1-nado-n10-tope-continuidad.png",
      fullPage: true,
    });

    // La procedencia del techo de continuidad tiene que estar ESCRITA en la
    // página: el número sin su fuente no es doctrina, es una constante.
    const texto = await page.locator("body").innerText();
    expect(
      texto,
      "la pantalla debe nombrar el tope doctrinal de continuidad de la Z1",
    ).toMatch(/tope doctrinal de Z1 \(1200/);
    expect(
      texto,
      "y debe decir de dónde sale (su tirón más largo medido), no solo el número",
    ).toMatch(/tir[oó]n m[aá]s largo en dos temporadas|3x1200/i);
    expect(
      texto,
      "y la población que lo sostiene, para que él pueda contradecirla",
    ).toMatch(/n=46 sesiones/);
  });

  test("bici·Z1·N10: NO hay tope doctrinal — el continuo largo es su forma normal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 1400 });
    await page.goto(`/library/blocks/${BLOQUE_BICI_Z1_N10}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    const tabla = page
      .getByRole("table")
      .filter({ has: page.getByText(/Rejilla de la celda/) })
      .first();
    await expect(tabla).toBeAttached({ timeout: 90_000 });

    // La procedencia vive en desplegables ANIDADOS y cerrados («De dónde sale
    // esta rejilla» → «N avisos de la rejilla»). Sin abrirlos, `innerText` trae
    // el pliegue y no el contenido: el test mediría la tapa.
    await page.evaluate(() => {
      for (const d of Array.from(document.querySelectorAll("details"))) d.open = true;
    });
    await expect(page.getByText(/avisos de la rejilla/).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate(() => {
      for (const d of Array.from(document.querySelectorAll("details"))) d.open = true;
    });

    await page.screenshot({
      path: "tests/e2e/_shots/z1-bici-n10-sin-tope.png",
      fullPage: true,
    });

    // 83 de sus 87 sesiones de Z1 de bici son un número de minutos y nada más,
    // así que aquí NO puede aparecer tope doctrinal ninguno: el techo de la
    // rejilla lo sigue poniendo su propia repetición más larga (85').
    const texto = await page.locator("body").innerText();
    expect(
      texto,
      "en bici la Z1 no puede traer tope doctrinal: sería el tope de volumen con otro nombre",
    ).not.toMatch(/tope doctrinal de Z1/);
    expect(texto, "y el techo lo sigue poniendo su peldaño").toMatch(
      /repetici[oó]n m[aá]x\.\s*85/,
    );
  });
});
