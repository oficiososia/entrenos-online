import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * devtest-volumenes — la tabla de volúmenes de la pestaña «Carga» del análisis
 * del atleta, mirada en pantalla y PILOTADA con el dedo (enlaces, no URLs):
 * Semanas, Meses, 90 d, 1 año, Todo y Comparar, en el iPad apaisado
 * (1366×1024) y vertical (1024×1366).
 *
 * Exige (y FALLA si no): un solo selector de periodo en la página, la tarjeta
 * «Volúmenes» la primera tras él, la cabecera de dos niveles, el número de
 * filas que toca a cada periodo, el plan de octubre en «Meses» (su plan empieza
 * el 19-oct, dentro del mes en curso), «Anterior» y «Δ» solo con «Comparar»,
 * el «—» del D+ que TrainingPeaks no trae, que el documento no desborde en
 * horizontal (la tabla desplaza dentro de su caja) y CERO errores de consola.
 * Capturas en `.qa-shots/volumenes-*.png`.
 *
 * No escribe nada: solo navega y lee. Con la sesión pregrabada del entrenador
 * (`tests/.auth/coach.json`) y el servidor en `E2E_BASE_URL`:
 *
 *   npx playwright test tests/e2e/devtest-volumenes.spec.ts --project=chromium
 */

const ATLETA = process.env["E2E_ATLETA_VOLUMENES"] ?? "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const NOMBRE = "Miguel Benito Castellanos";
const OUT_DIR = path.resolve(process.cwd(), ".qa-shots");

const VIEWPORTS = [
  { nombre: "1366x1024", width: 1366, height: 1024 },
  { nombre: "1024x1366", width: 1024, height: 1366 },
];

test.setTimeout(15 * 60_000);
test.use({ navigationTimeout: 180_000, actionTimeout: 60_000 });

function captura(nombre: string): string {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  return path.join(OUT_DIR, `volumenes-${nombre}.png`);
}

/** Meses desde `desde` (AAAA-MM) hasta `hasta` (AAAA-MM), ambos incluidos. */
function mesesEntre(desde: string, hasta: string): number {
  const [a1, m1] = desde.split("-").map(Number);
  const [a2, m2] = hasta.split("-").map(Number);
  return (a2! - a1!) * 12 + (m2! - m1!) + 1;
}

async function tabla(page: Page) {
  const t = page.getByTestId("tabla-volumenes");
  await expect(t).toBeVisible({ timeout: 120_000 });
  return t;
}

/** Toca un enlace y espera a que la URL lo refleje Y la tabla se repinte con su cabecera. */
async function tocar(page: Page, nav: string, texto: string, url: RegExp, cabecera: "Semana" | "Mes") {
  await page.getByRole("navigation", { name: nav, exact: true }).getByRole("link", { name: texto, exact: true }).click();
  await page.waitForURL(url, { timeout: 180_000 });
  await expect((await tabla(page)).locator("thead tr").first().locator("th").first()).toHaveText(cabecera, { timeout: 180_000 });
  // El dedo se levanta: sin el «hover» del ratón en las capturas (en el iPad no lo hay).
  await page.mouse.move(1, 1);
}

async function sinDesborde(page: Page) {
  const { doc, vw } = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    vw: document.documentElement.clientWidth,
  }));
  expect(doc, "el documento no desborda en horizontal").toBeLessThanOrEqual(vw);
}

async function etiquetasDeFila(page: Page): Promise<string[]> {
  return (await tabla(page)).locator("tbody tr th").evaluateAll((ths) =>
    ths.map((th) => (th.firstElementChild?.textContent ?? "").trim()),
  );
}

async function pieDeTabla(page: Page): Promise<string[]> {
  return (await tabla(page)).locator("tfoot tr th").evaluateAll((ths) =>
    ths.map((th) => (th.firstElementChild?.textContent ?? th.textContent ?? "").trim()),
  );
}

test.describe("@devtest @auth-required tabla de volúmenes", () => {
  for (const vp of VIEWPORTS) {
    test(`Semanas, Meses, 90 d, 1 año, Todo y Comparar a ${vp.nombre}`, async ({ page }) => {
      const errores: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errores.push(m.text());
      });
      page.on("pageerror", (e) => errores.push(String(e)));

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`/athletes/${ATLETA}/analysis?curva=90d`, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NOMBRE, { timeout: 120_000 });
      // (Hay otra pestaña que contiene «carga»: «Análisis y carga», la de la ficha.)
      await expect(page.getByRole("tab", { name: "Carga", exact: true })).toHaveAttribute("aria-selected", "true");

      // UN selector de periodo en toda la página, y antes de la tarjeta «Volúmenes».
      await expect(page.getByRole("navigation", { name: "Periodo", exact: true })).toHaveCount(1);
      await expect(page.getByRole("navigation", { name: "Periodo de la curva" })).toHaveCount(0);
      // El panel VISIBLE (getByRole deja fuera los ocultos): «Carga».
      await expect(page.getByRole("tabpanel")).toHaveCount(1);
      const primeraTarjeta = page.getByRole("tabpanel", { name: "Carga", exact: true }).locator('[data-slot="card"]').first();
      await expect(primeraTarjeta.locator('[data-slot="card-title"]')).toHaveText("Volúmenes");
      // Sin descripción bajo el título.
      await expect(primeraTarjeta.locator('[data-slot="card-description"]')).toHaveCount(0);

      // ── 90 d por semanas (por defecto), comparando (por defecto) ──────────
      const t = await tabla(page);
      await expect(t.locator("thead tr").first().locator("th")).toHaveText([
        "Semana",
        "Nado",
        "Bici",
        "Carrera",
        "Fuerza",
        "Total",
      ]);
      await expect(t.locator("thead tr").nth(1).locator("th")).toHaveText([
        "h:mm", "m", "ses",
        "h:mm", "km", "D+", "ses",
        "h:mm", "km", "D+", "ses",
        "ses", "h:mm",
        "h:mm", "ses", "TSS",
      ]);
      // 90 d desde el viernes 16-oct-2026: del lunes 13-jul al lunes 12-oct, 14 semanas.
      const semanas = await etiquetasDeFila(page);
      expect(semanas).toHaveLength(14);
      expect(semanas[0]).toMatch(/^\d{1,2} [a-z]{3,4}$/);
      expect(await pieDeTabla(page)).toEqual(["Total", "Media", "Anterior", "Δ"]);
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-semanas`) });

      // ── Meses (el mismo periodo): octubre trae el plan que empieza el 19 ──
      await tocar(page, "Agrupación", "Meses", /vol=meses/, "Mes");
      const meses90 = await etiquetasDeFila(page);
      expect(meses90).toEqual(["oct 26", "sep 26", "ago 26", "jul 26"]);
      const octubre = (await tabla(page)).locator("tbody tr").first().locator("th");
      await expect(octubre).toContainText("plan");
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-meses`) });

      // ── Comparar fuera: sin «Anterior» ni «Δ» ─────────────────────────────
      await page.getByRole("switch", { name: "Comparar" }).click();
      await page.waitForURL(/comparar=no/, { timeout: 180_000 });
      await expect.poll(() => pieDeTabla(page), { timeout: 180_000 }).toEqual(["Total", "Media"]);
      await page.mouse.move(1, 1);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-sin-comparar`) });
      await page.getByRole("switch", { name: "Comparar" }).click();
      await page.waitForURL((u) => !u.search.includes("comparar=no"), { timeout: 180_000 });
      await expect.poll(() => pieDeTabla(page), { timeout: 180_000 }).toEqual(["Total", "Media", "Anterior", "Δ"]);

      // ── 1 año: por meses (por defecto, > 26 semanas) ──────────────────────
      await tocar(page, "Periodo", "1 año", /curva=1a/, "Mes");
      expect(page.url()).not.toContain("vol=");
      const meses1a = await etiquetasDeFila(page);
      expect(meses1a).toHaveLength(13); // oct 25 … oct 26
      expect(meses1a[0]).toBe("oct 26");
      expect(meses1a.at(-1)).toBe("oct 25");
      // El D+ de las salidas de TrainingPeaks no existe: «—», no 0.
      const dPlus = await (await tabla(page)).locator("tbody tr").evaluateAll((trs) =>
        trs.map((tr) => (tr.querySelectorAll("td")[5]?.firstElementChild?.textContent ?? "").trim()),
      );
      expect(dPlus).toContain("—");
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-1a-meses`) });

      // 1 año por semanas, pedido a mano: la URL manda.
      await tocar(page, "Agrupación", "Semanas", /vol=semanas/, "Semana");
      const semanas1a = await etiquetasDeFila(page);
      expect(semanas1a.length).toBeGreaterThanOrEqual(53);
      // Las del año pasado llevan su año: «20 oct 25».
      expect(semanas1a.at(-1)).toMatch(/ 25$/);
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-1a-semanas`) });

      // ── Todo: por meses, desde la primera actividad (jul 24, TrainingPeaks) ─
      await tocar(page, "Periodo", "Todo", /curva=todo/, "Mes");
      const todo = await etiquetasDeFila(page);
      expect(todo[0]).toBe("oct 26");
      expect(todo.at(-1)).toBe("jul 24");
      expect(todo).toHaveLength(mesesEntre("2024-07", "2026-10"));
      // En «todo» no hay anterior.
      expect(await pieDeTabla(page)).toEqual(["Total", "Media"]);
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-todo`) });
      await page.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-todo-pantalla`) });

      // ── Vuelta a 90 d ─────────────────────────────────────────────────────
      await tocar(page, "Periodo", "90 d", /curva=90d/, "Semana");
      expect(await etiquetasDeFila(page)).toHaveLength(14);
      // La curva de potencia sigue el periodo y ya no lleva selector dentro.
      const curva = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Curva de potencia" }) });
      await expect(curva).toHaveCount(1);
      await expect(curva.getByRole("navigation")).toHaveCount(0);
      await page.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-pantalla`) });

      expect(errores, `errores de consola:\n${errores.join("\n")}`).toEqual([]);
    });
  }
});
