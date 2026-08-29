import { test, expect } from "@playwright/test";

/**
 * devtest-recuperacion-z1 — EN PANTALLA: la rejilla escribe la recuperación
 * como él la escribe.
 *
 * Su queja del 2026-08-29, mirando la rejilla de carrera·Z3·N10: *«las
 * recuperaciones no están muy bien sacadas […] la recuperación de los escalones
 * es en zona uno, y además los tiempos no cuadran»*. Y tenía las dos razones:
 * la casilla escribía `r=4’53"`, `r=1’07"`, `r=2’09"` — restos despejados, sin
 * zona y con segundos rotos.
 *
 * Esto lo comprueba donde él lo vio: en su celda. No basta con los tests de
 * unidad —pasaban también antes— porque lo que él mira es la tabla.
 *
 * Correr:  npx playwright test tests/e2e/devtest-recuperacion-z1.spec.ts --project=chromium
 */

/** carrera · Z3 · mantenimiento · N10 — la celda de su queja. */
const BLOQUE_CARRERA_Z3_N10 = 20;

test.describe("@auth-required la recuperación de la rejilla es la suya", () => {
  test("carrera·Z3·N10: toda recuperación lleva Z1 y ningún tiempo roto", async ({
    page,
  }) => {
    // La rejilla son cinco columnas de dosis por diez filas de densidad: con el
    // viewport por defecto sale recortada y la captura no serviría de prueba.
    await page.setViewportSize({ width: 1800, height: 1400 });
    await page.goto(`/library/blocks/${BLOQUE_CARRERA_Z3_N10}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    // LA REJILLA, no la lista de peldaños. La página pinta VARIAS tablas y la
    // primera es la de sus diez peldaños —que ya trae su notación escrita por
    // él y pasaría el test sin que la rejilla estuviera arreglada—. La rejilla
    // se identifica por su `<caption>`, que es su único anclaje estable (no
    // tiene rótulo visible: él pidió quitar la columna de etiquetas).
    const tabla = page
      .getByRole("table")
      .filter({ has: page.getByText(/Rejilla de la celda/) })
      .first();
    await expect(tabla, "la rejilla de la celda debe pintarse").toBeAttached({
      timeout: 90_000,
    });

    const texto = (await tabla.innerText()).replace(/’/g, "'");

    /* ── 1. LA ZONA ────────────────────────────────────────────────────────
       Toda recuperación que la casilla escriba va en Z1. Ver
       `ZONA_DE_RECUPERACION`: 1.735 de 1.735 marcas suyas con zona. */
    const recuperaciones = [...texto.matchAll(/[rR][=≈≥]\s*[^\s]+/g)].map((m) => m[0]);
    expect(
      recuperaciones.length,
      "esta celda tiene que escribir alguna recuperación",
    ).toBeGreaterThan(0);
    const sinZona = recuperaciones.filter((r) => !r.includes("Z1"));
    expect(sinZona, `recuperaciones sin zona: ${sinZona.join(" · ")}`).toEqual([]);

    /* ── 2. LOS TIEMPOS ────────────────────────────────────────────────────
       Su rejilla: múltiplo de 5" por debajo de 2', de 30" por encima. Ver
       `GRANO_DE_DESCANSO_S`. `4'53"` y `1'07"` no la cumplen; `5'` y `1'05"` sí. */
    const rotos: string[] = [];
    for (const r of recuperaciones) {
      const m = /(\d+)'(?:(\d+)")?|(\d+)"/.exec(r);
      if (!m) continue;
      const s = m[1] ? Number(m[1]) * 60 + Number(m[2] ?? 0) : Number(m[3]);
      if (s % (s >= 120 ? 30 : 5) !== 0) rotos.push(r);
    }
    expect(rotos, `tiempos fuera de su rejilla: ${rotos.join(" · ")}`).toEqual([]);

    /* ── 3. SUS PROPIOS PELDAÑOS ───────────────────────────────────────────
       Sus `4x(6'Z3+4'Z1)`, `4x(7'Z3+3'Z1)` y `4x(8'Z3+2'Z1)` tienen casilla en
       esta rejilla, y la casilla escribe SU misma recuperación. */
    expect(texto).toContain("r=4'Z1");
    expect(texto).toContain("r=3'Z1");
    expect(texto).toContain("r=2'Z1");

    // La rejilla sola: en pantalla completa queda debajo del pliegue y de sus
    // diez peldaños, y lo que hay que poder LEER es la tabla.
    await tabla.scrollIntoViewIfNeeded();
    await tabla.screenshot({ path: ".qa-shots/recuperacion-z1-carrera-z3-n10.png" });
  });
});
