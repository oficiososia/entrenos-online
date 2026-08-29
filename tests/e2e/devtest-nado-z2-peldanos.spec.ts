import { test, expect } from "@playwright/test";

/**
 * devtest-nado-z2-peldanos — EN PANTALLA: la casilla de natación · Z2 ·
 * desarrollo genérico enseña SUS series, no diez «continuo» inventados.
 *
 * Los diez peldaños de esta casilla los escribía la máquina: diez
 * `N m continuo Z2` de 2.000 a 4.000 m sacados de una curva. En dos años de
 * histórico el entrenador no prescribe así ni una vez — prescribe SERIES. Se
 * sustituyeron por los diez suyos, cada uno con la fecha de la sesión de la que
 * sale.
 *
 * Esto lo comprueba donde él lo mira: en su celda. Los tests de unidad no lo
 * verían, porque lo que cambió son filas de catálogo, no código.
 *
 * Correr:  npx playwright test tests/e2e/devtest-nado-z2-peldanos.spec.ts --project=chromium
 *
 * La captura se guarda con el sufijo de `SHOT` para poder tener el ANTES y el
 * DESPUÉS uno al lado del otro:
 *   cross-env SHOT=antes  npx playwright test … --grep "captura"
 */

/** La casilla del encargo: sus DIEZ niveles en una pantalla. */
const CASILLA = "/library/celda/natacion/Z2/desarrollo_generico";

const sufijo = process.env["SHOT"] ?? "actual";

test.describe("@auth-required la casilla de natación·Z2 lleva sus series", () => {
  test("captura la casilla entera", async ({ page }) => {
    // La pantalla pinta los diez niveles con su notación: con el viewport por
    // defecto se corta y la captura no probaría nada.
    await page.setViewportSize({ width: 1800, height: 1600 });
    await page.goto(CASILLA, { waitUntil: "domcontentloaded", timeout: 90_000 });

    const tabla = page.getByRole("table").first();
    await expect(tabla, "los diez niveles deben pintarse").toBeAttached({
      timeout: 90_000,
    });
    await page.waitForTimeout(1500); // que asiente el render de las diez filas

    await page.screenshot({
      path: `.qa-shots/nado-z2-peldanos-${sufijo}.png`,
      fullPage: true,
    });

    // Se vuelca a la salida para que quede escrito qué se vio, no solo un png.
    const texto = await tabla.innerText();
    console.log(`\n──── casilla natación·Z2·desarrollo_generico · N10 (${sufijo}) ────`);
    console.log(texto);

    // Y una segunda por un nivel BAJO: la pantalla abre por N10, y es en los
    // niveles de abajo donde se ven sus series cortas con el material.
    await page.getByRole("button", { name: "2", exact: true }).first().click();
    // Cambiar de nivel vuelve a medir la celda: hay que esperar a que el
    // «Midiendo la celda…» se vaya, o la captura sale del cargador y no prueba
    // nada. Un `waitForTimeout` fijo no vale: unas veces llega y otras no.
    await expect(page.getByText("Midiendo la celda")).toHaveCount(0, {
      timeout: 60_000,
    });
    await page.waitForTimeout(800);
    await page.screenshot({
      path: `.qa-shots/nado-z2-peldanos-${sufijo}-N2.png`,
      fullPage: true,
    });
    console.log(`\n──── la misma casilla en N2 (${sufijo}) ────`);
    console.log(await page.getByRole("table").first().innerText());
  });

  test("los diez niveles enseñan sus series, no «continuo»", async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 1600 });
    await page.goto(CASILLA, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await expect(page.getByRole("table").first()).toBeAttached({ timeout: 90_000 });

    // La pantalla enseña UN nivel cada vez, con el conmutador «Nivel 1…10»
    // arriba a la derecha. Así que hay que recorrerlos: mirar solo el que sale
    // por defecto probaría uno de diez.
    const vistos: string[] = [];
    for (let nivel = 1; nivel <= 10; nivel++) {
      await page.getByRole("button", { name: String(nivel), exact: true }).first().click();
      await page.waitForTimeout(600);
      const texto = await page.getByRole("table").first().innerText();
      vistos.push(texto);

      /* ── 1. Ni un «continuo» ──────────────────────────────────────────────
         Era la marca del material inventado: diez niveles idénticos salvo el
         número. Él no escribe «continuo» en ninguna de sus series de Z2. */
      expect(
        texto,
        `N${nivel} no puede seguir enseñando el «continuo» de la máquina`,
      ).not.toMatch(/continuo/i);

      /* ── 2. Su serie, con repeticiones ────────────────────────────────────
         Una serie suya se reconoce por `NxM`. Con el peldaño continuo la
         rejilla se quedaba en UNA casilla y no había ninguna. */
      expect(
        [...texto.matchAll(/\d+x\d+/g)].length,
        `N${nivel} tiene que enseñar series (NxM), que es como él prescribe`,
      ).toBeGreaterThanOrEqual(1);

      /* ── 3. El toque de velocidad no está en el peldaño ───────────────────
         El `4x50 TOPE /40"` es montaje: la misma sesión suya se repite con
         4x50 y con 6x50 mientras las series no se mueven.

         La marca se busca en MAYÚSCULAS y como palabra entera, que es como la
         escribe él. Sin eso el patrón caza el «tope de nivel» de la propia
         rejilla —un tope es un límite, no un esfuerzo a tope— y el test
         fallaría por una palabra de la pantalla. */
      expect(
        texto,
        `N${nivel}: el toque de velocidad lo pone el montaje, no el peldaño`,
      ).not.toMatch(/\bTOPE\b/);
    }

    /* ── 4. Las palas viajan con la serie ───────────────────────────────────
       `BR PA` es variación, no coordenada: tiene que verse en la notación de
       los peldaños y no haberse perdido al guardar. Nueve de los diez la
       llevan; se exige que aparezca al recorrer la casilla entera. */
    expect(
      vistos.join("\n"),
      "el material suyo (BR PA) debe sobrevivir en la notación",
    ).toMatch(/BR\s+PA/);
  });
});
