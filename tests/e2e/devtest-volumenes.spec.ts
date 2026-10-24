import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * devtest-volumenes — la tabla de volúmenes de la pestaña «Carga» del análisis
 * del atleta, mirada en pantalla y PILOTADA con el dedo (enlaces, no URLs):
 * Semanas, Meses, 90 d, 1 año, Todo y Comparar, en el iPad apaisado
 * (1366×1024) y vertical (1024×1366).
 *
 * Exige (y FALLA si no): que unas «Fechas» absurdas no tumben la ficha, un
 * solo selector de periodo en la página, la tarjeta «Volúmenes» la primera
 * tras él, la cabecera de dos niveles, las filas que tocan a cada periodo
 * (calculadas con aritmética de fechas propia: no caducan), «plan» solo en las
 * filas con algo puesto, «Anterior» y «Δ» solo con «Comparar» (que conserva
 * Semanas | Meses), el Total sin plan cuando no todas las filas lo tienen, el
 * «—» del D+ que TrainingPeaks no trae, que el documento no desborde en
 * horizontal (la tabla desplaza dentro de su caja) y CERO errores de consola.
 * Capturas en `.qa-shots/volumenes-*.png`.
 *
 * No escribe nada: solo navega y lee. Con la sesión pregrabada de la cuenta
 * de PRUEBA (`tests/.auth/coach-prueba.json`, tests/helpers/cuenta.ts) y el
 * servidor en `E2E_BASE_URL`:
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

/** Cuántas líneas pinta cada celda de la fila del pie `etiqueta` (1 = solo lo hecho, 2 = hecho y plan). */
async function lineasDelPie(page: Page, etiqueta: string): Promise<number[]> {
  const fila = (await tabla(page)).locator("tfoot tr").filter({ has: page.locator("th > div:first-child", { hasText: new RegExp(`^${etiqueta}$`) }) });
  await expect(fila).toHaveCount(1);
  return fila.locator("td").evaluateAll((tds) => tds.map((td) => td.querySelectorAll(":scope > div").length));
}

/**
 * El contraste WCAG de un texto contra lo que de verdad tiene detrás: el
 * navegador da los colores en `lab()`/`oklch()`, así que se componen en un
 * canvas (todos los fondos de sus antepasados, con su alfa, y el texto
 * encima) y se lee el píxel en sRGB — el método de la auditoría de contraste
 * de `globals.css`.
 */
async function contraste(page: Page, selector: string): Promise<{ ratio: number; texto: string }> {
  return page.locator(selector).first().evaluate((el) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    const cadena: Element[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) cadena.unshift(e);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1, 1);
    for (const e of cadena) {
      const bg = getComputedStyle(e).backgroundColor;
      if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 1, 1);
      }
    }
    const fondo = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.fillRect(0, 0, 1, 1);
    const tinta = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const [a, b] = [lum(fondo), lum(tinta)].sort((x, y) => y - x);
    return { ratio: Math.round(((a! + 0.05) / (b! + 0.05)) * 100) / 100, texto: (el.textContent ?? "").trim() };
  });
}

/* ---------------------------------------------------------------------------
 * LO ESPERADO, con aritmética de fechas PROPIA del test (no con las funciones
 * de la implementación): así el test no da por bueno lo que ella calcule mal,
 * y no caduca (antes, «14 semanas» fallaba en domingo y las listas de meses
 * dejaban de valer en noviembre). «Hoy» es el de la página: el día UTC.
 * ------------------------------------------------------------------------- */

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIA_MS = 86_400_000;

function hoyUtc(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const masDias = (d: Date, n: number) => new Date(d.getTime() + n * DIA_MS);
const lunesDe = (d: Date) => masDias(d, -((d.getUTCDay() + 6) % 7));
const isoDe = (d: Date) => d.toISOString().slice(0, 10);
/** Semanas ISO (de lunes) que tocan `[a, b]`. */
const semanasEntre = (a: Date, b: Date) => Math.round((lunesDe(b).getTime() - lunesDe(a).getTime()) / (7 * DIA_MS)) + 1;
/** «oct 26» de los meses que tocan `[a, b]`, del más reciente al más antiguo. */
function mesesEntre(a: Date, b: Date): string[] {
  const out: string[] = [];
  for (let y = b.getUTCFullYear(), m = b.getUTCMonth(); y > a.getUTCFullYear() || (y === a.getUTCFullYear() && m >= a.getUTCMonth()); ) {
    out.push(`${MES[m]} ${String(y % 100).padStart(2, "0")}`);
    if (--m < 0) {
      m = 11;
      y -= 1;
    }
  }
  return out;
}
/** El primer día de «1 año»: el mismo día de hace un año (o el último de ese mes) más uno. */
function desdeDeUnAno(hoy: Date): Date {
  const y = hoy.getUTCFullYear() - 1;
  const m = hoy.getUTCMonth();
  const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return masDias(new Date(Date.UTC(y, m, Math.min(hoy.getUTCDate(), ultimo))), 1);
}
/** Lo planificado al atleta de pruebas (DATO de la base, no fecha): ocho sesiones del 19-oct al 9-nov de 2026. */
const LUNES_CON_PLAN = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
const MESES_CON_PLAN = ["oct 26", "nov 26"];
/** La primera actividad del atleta de pruebas (DATO): julio de 2024 (TrainingPeaks). */
const PRIMERA_ACTIVIDAD = new Date(Date.UTC(2024, 6, 1));

/** Las filas que llevan «plan» en su etiqueta. */
async function filasConPlan(page: Page): Promise<string[]> {
  return (await tabla(page)).locator("tbody tr th").evaluateAll((ths) =>
    ths.filter((th) => th.children[1]?.textContent === "plan").map((th) => (th.firstElementChild?.textContent ?? "").trim()),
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
      const hoy = hoyUtc();

      await page.setViewportSize({ width: vp.width, height: vp.height });

      // ── Unas «Fechas» con un año absurdo NO tumban la ficha (era un 500) ──
      await page.goto(`/athletes/${ATLETA}/analysis?curva=fechas&desde=1026-10-01&hasta=${isoDe(hoy)}&comparar=1`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NOMBRE, { timeout: 120_000 });
      await expect(page.getByRole("alert").filter({ hasText: "«Desde» es anterior a 2000." })).toBeVisible();
      await expect(page.getByTestId("tabla-volumenes")).toBeVisible();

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
      // 90 d: las semanas ISO que tocan [hoy − 89, hoy], la más reciente arriba.
      const desde90 = masDias(hoy, -89);
      const semanas = await etiquetasDeFila(page);
      expect(semanas).toHaveLength(semanasEntre(desde90, hoy));
      // «12 oct»: el día y el mes corto de las filas de mes (septiembre «sep», nunca «sept»), sin el año de hoy.
      expect(semanas[0]).toBe(`${lunesDe(hoy).getUTCDate()} ${MES[lunesDe(hoy).getUTCMonth()]}`);
      for (const s of semanas) expect(s).toMatch(/^\d{1,2} (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)( \d{2})?$/);
      // Llevan «plan» justo las semanas con algo puesto (y solo esas).
      const lunesFilas: string[] = [];
      for (let l = lunesDe(desde90); l <= hoy; l = masDias(l, 7)) lunesFilas.push(isoDe(l));
      expect((await filasConPlan(page)).length).toBe(lunesFilas.filter((l) => LUNES_CON_PLAN.includes(l)).length);
      expect(await pieDeTabla(page)).toEqual(["Total", "Media", "Anterior", "Δ"]);
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-semanas`) });

      // ── Meses (el mismo periodo) ──────────────────────────────────────────
      await tocar(page, "Agrupación", "Meses", /vol=meses/, "Mes");
      const meses90 = await etiquetasDeFila(page);
      expect(meses90).toEqual(mesesEntre(desde90, hoy));
      expect(await filasConPlan(page)).toEqual(meses90.filter((m) => MESES_CON_PLAN.includes(m)));
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-meses`) });

      // ── Comparar fuera: sin «Anterior» ni «Δ», y SIGUE por meses ──────────
      await page.getByRole("switch", { name: "Comparar" }).click();
      await page.waitForURL(/comparar=no/, { timeout: 180_000 });
      expect(page.url()).toContain("vol=meses");
      await expect.poll(() => pieDeTabla(page), { timeout: 180_000 }).toEqual(["Total", "Media"]);
      await expect((await tabla(page)).locator("thead tr").first().locator("th").first()).toHaveText("Mes");
      await page.mouse.move(1, 1);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-90d-sin-comparar`) });
      await page.getByRole("switch", { name: "Comparar" }).click();
      await page.waitForURL((u) => !u.search.includes("comparar=no"), { timeout: 180_000 });
      expect(page.url()).toContain("vol=meses");
      await expect.poll(() => pieDeTabla(page), { timeout: 180_000 }).toEqual(["Total", "Media", "Anterior", "Δ"]);

      // ── 1 año: por meses (por defecto, > 26 semanas); cambiar de periodo deja caer `vol` ──
      await tocar(page, "Periodo", "1 año", /curva=1a/, "Mes");
      expect(page.url()).not.toContain("vol=");
      const desde1a = desdeDeUnAno(hoy);
      const meses1a = await etiquetasDeFila(page);
      expect(meses1a).toEqual(mesesEntre(desde1a, hoy));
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
      expect(semanas1a).toHaveLength(semanasEntre(desde1a, hoy));
      // La más antigua lleva su año (dos cifras) solo si no es el de hoy.
      const lunesMasAntiguo = lunesDe(desde1a);
      const anoAntiguo = lunesMasAntiguo.getUTCFullYear();
      expect(semanas1a.at(-1)).toBe(
        `${lunesMasAntiguo.getUTCDate()} ${MES[lunesMasAntiguo.getUTCMonth()]}${anoAntiguo === hoy.getUTCFullYear() ? "" : ` ${String(anoAntiguo % 100).padStart(2, "0")}`}`,
      );
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-1a-semanas`) });

      // ── Todo: por meses, desde la primera actividad ───────────────────────
      await tocar(page, "Periodo", "Todo", /curva=todo/, "Mes");
      const todo = await etiquetasDeFila(page);
      expect(todo).toEqual(mesesEntre(PRIMERA_ACTIVIDAD, hoy));
      // En «todo» no hay anterior.
      expect(await pieDeTabla(page)).toEqual(["Total", "Media"]);
      // El plan no está en TODOS los meses: el Total y la Media enseñan solo lo
      // hecho (una línea por celda), nada de un plan de unas filas contra lo
      // hecho de todas, ni «0:00» de plan.
      for (const agregado of ["Total", "Media"]) {
        const n = await lineasDelPie(page, agregado);
        expect(n.slice(0, 3), `${agregado}: Nado solo hecho`).toEqual([1, 1, 1]);
        expect(n.slice(7, 11), `${agregado}: Carrera solo hecho`).toEqual([1, 1, 1, 1]);
        expect(n.slice(11, 13), `${agregado}: Fuerza solo hecho`).toEqual([1, 1]);
        expect(n.slice(13, 16), `${agregado}: Total solo hecho`).toEqual([1, 1, 1]);
      }
      expect(await filasConPlan(page)).toEqual(todo.filter((m) => MESES_CON_PLAN.includes(m)));
      await sinDesborde(page);
      await primeraTarjeta.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-todo`) });
      await page.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-todo-pantalla`) });

      // ── Vuelta a 90 d ─────────────────────────────────────────────────────
      await tocar(page, "Periodo", "90 d", /curva=90d/, "Semana");
      expect(await etiquetasDeFila(page)).toHaveLength(semanasEntre(desde90, hoy));
      // La curva de potencia sigue el periodo y ya no lleva selector dentro.
      const curva = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Curva de potencia" }) });
      await expect(curva).toHaveCount(1);
      await expect(curva.getByRole("navigation")).toHaveCount(0);
      await page.screenshot({ animations: "disabled", path: captura(`${vp.nombre}-pantalla`) });

      expect(errores, `errores de consola:\n${errores.join("\n")}`).toEqual([]);
    });
  }
});

/**
 * EN CLARO, el tema con el que trabaja el entrenador (next-themes lo guarda en
 * `localStorage.theme`; sin él, la app arranca en oscuro). Exige que la línea
 * atenuada del plan, su etiqueta, el «≥», las dos filas de cabecera y la
 * fecha del anterior lleguen a 4,5:1 (WCAG AA, texto pequeño) contra lo que
 * tienen detrás. Capturas en `.qa-shots/volumenes-claro-*.png` y, para
 * compararlas, la Foto en claro (`.qa-shots/foto-claro-*.png`).
 */
test.describe("@devtest @auth-required tabla de volúmenes en claro", () => {
  for (const vp of VIEWPORTS) {
    test(`tema claro a ${vp.nombre}`, async ({ page }) => {
      const errores: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errores.push(m.text());
      });
      page.on("pageerror", (e) => errores.push(String(e)));
      await page.addInitScript(() => window.localStorage.setItem("theme", "light"));
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto(`/athletes/${ATLETA}/analysis?curva=90d`, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NOMBRE, { timeout: 120_000 });
      await expect(page.locator("html")).toHaveClass(/\blight\b/);
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      const tarjeta = page.getByRole("tabpanel", { name: "Carga", exact: true }).locator('[data-slot="card"]').first();
      const t = await tabla(page);

      // 90 d por semanas, comparando: cabeceras, «≥» y la fecha del anterior.
      const medidas: Array<{ que: string; ratio: number; texto: string }> = [];
      const medir = async (que: string, selector: string) => medidas.push({ que, ...(await contraste(page, selector)) });
      await medir("cabecera de grupo", '[data-testid="tabla-volumenes"] thead tr:first-child th[scope="colgroup"]');
      await medir("cabecera de columna", '[data-testid="tabla-volumenes"] thead tr:nth-child(2) th');
      await medir("fecha del anterior", '[data-testid="tabla-volumenes"] tfoot tr th > div:nth-child(2)');
      await expect(t.locator("td > div", { hasText: /^≥/ }).first()).toBeVisible();
      await medir("suma parcial «≥»", '[data-testid="tabla-volumenes"] td > div:text-matches("^≥")');
      await page.mouse.move(1, 1);
      await tarjeta.screenshot({ animations: "disabled", path: captura(`claro-${vp.nombre}-90d-semanas`) });

      // Meses.
      await tocar(page, "Agrupación", "Meses", /vol=meses/, "Mes");
      await tarjeta.screenshot({ animations: "disabled", path: captura(`claro-${vp.nombre}-90d-meses`) });

      // Todo por meses: siempre incluye los meses con plan del atleta de pruebas (oct y nov 26).
      await tocar(page, "Periodo", "Todo", /curva=todo/, "Mes");
      await medir("línea del plan", '[data-testid="tabla-volumenes"] tbody td > div:nth-child(2)');
      await medir("etiqueta «plan»", '[data-testid="tabla-volumenes"] tbody th > div:nth-child(2)');
      await sinDesborde(page);
      await tarjeta.screenshot({ animations: "disabled", path: captura(`claro-${vp.nombre}-todo`) });

      console.log(`[claro ${vp.nombre}] contraste: ${medidas.map((m) => `${m.que} ${m.ratio}:1 («${m.texto}»)`).join(" · ")}`);
      for (const m of medidas) expect(m.ratio, `${m.que} («${m.texto}»)`).toBeGreaterThanOrEqual(4.5);
      expect(errores, `errores de consola:\n${errores.join("\n")}`).toEqual([]);

      // La referencia: la Foto del mismo atleta en claro (solo se mira).
      await page.goto(`/athletes/${ATLETA}/temporada?vista=foto`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 120_000 }).catch(() => {});
      await page.screenshot({ animations: "disabled", path: path.join(OUT_DIR, `foto-claro-${vp.nombre}.png`) });
    });
  }
});
