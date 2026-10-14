import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

/**
 * devtest-importar-tp — la pantalla de importación de TrainingPeaks (F1b + F2b),
 * MIRADA en las dos orientaciones del iPad (1366×1024 y 1024×1366, con
 * `hasTouch: true`), en el dev server real.
 *
 * Correr:  npx playwright test tests/e2e/devtest-importar-tp.spec.ts --project=chromium
 *
 * ## ⚠ EL DEV SERVER ESCRIBE EN LA BASE DE PRODUCCIÓN
 *
 * Este spec LEE (roster, grupos, importaciones anteriores) y llega hasta la
 * pasada en seco. **Nunca pulsa «Importar» (ni «Crear atletas») ni «Deshacer»**: aplicar, guardar y
 * deshacer se prueban con el cliente falso del núcleo (`bd-falsa.ts`) en unit,
 * y la prueba en vivo la hace una persona. Como red de seguridad, TODA llamada a
 * una server action queda interceptada y abortada, y cada test termina
 * comprobando que no hubo ninguna.
 *
 * ## Datos
 *
 * Los ficheros son SINTÉTICOS (`tests/fixtures/`, nombres inventados); ningún
 * ZIP real entra aquí. El nombre de un atleta que «ya existe» se LEE de la
 * propia pantalla (el desplegable de un fichero lista el roster), así que el
 * spec no lleva ningún nombre real.
 *
 * Si un control no aparece, el test FALLA: no hay `test.skip` por ausencia.
 *
 * `IMPORTAR_RUTA` solo sirve para apuntar el mismo spec a un arnés temporal sin
 * sesión (verificación de diseño); por defecto es la pantalla real.
 */

const RUTA = process.env.IMPORTAR_RUTA ?? "/athletes/importar";
const CONTRA_ARNES = Boolean(process.env.IMPORTAR_RUTA);

const FIXTURES = path.resolve(process.cwd(), "tests", "fixtures");
const SHOTS = path.resolve(process.cwd(), ".qa-shots", "importar-tp");

const ZIP_1 = "WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip";
const ZIP_2 = "WorkoutExport-Muestra-Ana-2026-07-01-2026-10-01.zip";
const ZIP_COPIA = "WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01 (1).zip";
const CSV_SUELTO = "workouts-suelto.csv";

const ORIENTACIONES = [
  { nombre: "apaisado", viewport: { width: 1366, height: 1024 } },
  { nombre: "vertical", viewport: { width: 1024, height: 1366 } },
] as const;

const leer = (nombre: string) => fs.readFileSync(path.join(FIXTURES, nombre));

/** Cualquier llamada a una server action se aborta y se apunta: no debe haber ninguna. */
async function vigilarLasAcciones(page: Page): Promise<string[]> {
  const llamadas: string[] = [];
  await page.route("**/*", async (route) => {
    if (route.request().headers()["next-action"]) {
      llamadas.push(route.request().url());
      await route.abort();
      return;
    }
    await route.continue();
  });
  return llamadas;
}

async function abrir(page: Page, ruta = RUTA) {
  await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await expect(
    page.locator("#paso-atletas"),
    "la pantalla de importación debe mostrar su paso 1 (si no, no está o la lectura del roster falló)",
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#paso-ficheros")).toBeVisible();
  await expect(page.locator("#paso-pasada")).toBeVisible();
  await expect(page.locator("#importaciones-anteriores")).toBeVisible();
}

/** Los controles tocables de `raiz` que miden menos de 44 px de alto. */
async function dianasPequenas(page: Page, raiz: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const out: string[] = [];
    const base = document.querySelector(sel);
    if (!base) return [`(no existe ${sel})`];
    const candidatos = base.querySelectorAll<HTMLElement>(
      "button, select, textarea, summary, a[href], label:has(input[type=checkbox])",
    );
    for (const el of candidatos) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue; // no visible
      if (r.height < 43.5) {
        out.push(`${el.tagName.toLowerCase()} «${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 40)}» ${Math.round(r.height)}px`);
      }
    }
    return out;
  }, raiz);
}

async function sinDesbordeHorizontal(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function elegirLosFicheros(page: Page) {
  await page.getByTestId("entrada-de-ficheros").setInputFiles([
    { name: ZIP_1, mimeType: "application/zip", buffer: leer(ZIP_1) },
    { name: ZIP_2, mimeType: "application/zip", buffer: leer(ZIP_2) },
    { name: ZIP_COPIA, mimeType: "application/zip", buffer: leer(ZIP_1) },
    { name: CSV_SUELTO, mimeType: "text/csv", buffer: leer(CSV_SUELTO) },
  ]);
  await expect(
    page.locator("#paso-ficheros").getByTestId("fichero"),
    "los cuatro ficheros (3 ZIP y un CSV suelto) deben aparecer en el paso 2",
  ).toHaveCount(4, { timeout: 30_000 });
}

for (const o of ORIENTACIONES) {
  test.describe(`@devtest @auth-required importar de TrainingPeaks · iPad ${o.nombre} ${o.viewport.width}×${o.viewport.height}`, () => {
    test.use({ viewport: o.viewport, hasTouch: true });

    test("los tres pasos y las importaciones anteriores se ven, sin desbordar y con dianas de 44 px", async ({ page }) => {
      const acciones = await vigilarLasAcciones(page);
      await abrir(page);

      // Con la lista vacía y ningún fichero, todo el material táctil ya está en pantalla.
      for (const seccion of ["#paso-atletas", "#paso-ficheros", "#paso-pasada", "#importaciones-anteriores"]) {
        const pequenas = await dianasPequenas(page, seccion);
        expect(pequenas, `dianas de menos de 44 px en ${seccion}`).toEqual([]);
      }
      expect(await sinDesbordeHorizontal(page), "no debe haber scroll horizontal").toBeLessThanOrEqual(1);

      // El botón «Elegir ZIP…» es grande.
      const elegir = page.locator("#paso-ficheros").getByRole("button", { name: "Elegir ZIP…" });
      await expect(elegir).toBeVisible();
      expect((await elegir.boundingBox())!.height).toBeGreaterThanOrEqual(48);

      // Las importaciones anteriores dicen UNA de sus tres respuestas, nunca nada.
      const anteriores = page.locator("#importaciones-anteriores");
      await expect(
        anteriores.getByText(/Todavía no has importado nada|Falta aplicar una migración|No he podido leer tus importaciones|Creó \d/).first(),
      ).toBeVisible();

      await page.screenshot({ path: path.join(SHOTS, `${o.nombre}-1-vacia.png`), fullPage: true });
      expect(acciones, "esta prueba no debe llamar a ninguna server action").toEqual([]);
    });

    test("pegar líneas, elegir ZIP y CSV, ver el emparejado y la pasada en seco; el botón de crear sigue apagado sin consentimiento", async ({ page }) => {
      const acciones = await vigilarLasAcciones(page);
      await abrir(page);
      const paso1 = page.locator("#paso-atletas");
      const paso2 = page.locator("#paso-ficheros");
      const paso3 = page.locator("#paso-pasada");

      /* ---- Paso 2 primero: los ficheros, para leer del desplegable a alguien que YA existe ---- */
      await elegirLosFicheros(page);
      const selectorDelCsv = paso2.getByTestId("fichero").filter({ hasText: "CSV suelto" }).getByRole("combobox");
      const nombresDelRoster = await selectorDelCsv.locator("optgroup").last().locator("option").allTextContents();
      expect(
        nombresDelRoster.length,
        "el desplegable debe listar el roster: sin ningún atleta no se puede comprobar «ya existe»",
      ).toBeGreaterThan(0);
      const quienYaExiste = nombresDelRoster[0].replace(/\s*\(nuevo\)\s*$/, "");

      /* ---- Paso 1: una nueva, una que ya existe y una con error ---- */
      const cuadro = paso1.getByLabel(/Nombre · Apellidos · Email · Grupo/);
      await cuadro.fill(
        [
          "Ana;Muestra;;Grupo de ejemplo",
          `${quienYaExiste.split(" ")[0]};${quienYaExiste.split(" ").slice(1).join(" ")}`,
          "Bea;Inventada;esto-no-es-un-email",
        ].join("\n"),
      );
      const filas = paso1.getByTestId("linea-alta");
      await expect(filas).toHaveCount(3);
      await expect(filas.nth(0)).toHaveAttribute("data-estado", "nueva");
      await expect(filas.nth(1)).toHaveAttribute("data-estado", "ya_existe");
      await expect(filas.nth(2)).toHaveAttribute("data-estado", "error");
      await expect(filas.nth(2)).toContainText("no es un email válido");

      // «Crear el grupo X», marcado.
      const nuevoGrupo = paso1.getByTestId("grupos-nuevos");
      await expect(nuevoGrupo).toContainText("Grupo de ejemplo");
      await expect(nuevoGrupo.getByRole("checkbox")).toBeChecked();

      // Se arregla la línea con error para seguir.
      await cuadro.fill(["Ana;Muestra;;Grupo de ejemplo", `${quienYaExiste.split(" ")[0]};${quienYaExiste.split(" ").slice(1).join(" ")}`].join("\n"));
      await expect(paso1.getByTestId("linea-alta")).toHaveCount(2);

      /* ---- Paso 2: emparejado ---- */
      // Los ZIP de Ana Muestra se agrupan bajo ella (línea nueva del paso 1), con el porqué.
      const deAna = paso2.getByRole("region", { name: "Ana Muestra" });
      await expect(deAna).toBeVisible();
      await expect(deAna.getByTestId("fichero")).toHaveCount(3);
      await expect(deAna.getByTestId("porque-del-emparejado").first()).toContainText("Propuesto por el nombre del fichero");
      await expect(deAna).toContainText("Copia de otra descarga");
      // El CSV suelto, sin atleta y con el aviso del iPad.
      const sinAtleta = paso2.getByRole("region", { name: /Sin atleta/ });
      await expect(sinAtleta.getByTestId("fichero")).toHaveCount(1);
      await expect(sinAtleta.getByTestId("fichero")).toContainText(CSV_SUELTO);
      await expect(sinAtleta.getByTestId("porque-del-emparejado")).toContainText("Archivos se descomprime");
      await expect(sinAtleta.getByRole("combobox")).toHaveValue("");

      /* ---- Paso 3: la pasada en seco ---- */
      // F2b: el botón YA guarda las sesiones hechas; los días planificados, todavía no.
      await expect(paso3.getByTestId("que-hace-esto")).toContainText("guarda las sesiones HECHAS de los ficheros como actividades");
      await expect(paso3.getByTestId("que-hace-esto")).toContainText("Los días planificados todavía no se guardan");
      await expect(paso3).not.toContainText("fase de carga");
      await expect(paso3.getByTestId("sin-asignar")).toContainText(CSV_SUELTO);
      const tarjeta = paso3.getByTestId("tarjeta-de-atleta");
      await expect(tarjeta).toHaveCount(1);
      await expect(tarjeta).toContainText("Ana Muestra");
      await expect(tarjeta).toContainText("Se creará");
      // 10 + 5 + 10 (la copia) = 25 leídas; 14 distintas; 11 repetidas (la copia entera y el día frontera).
      const cifra = async (titulo: string) =>
        (await tarjeta.locator("dt", { hasText: titulo }).locator("xpath=following-sibling::dd[1]").textContent())?.trim();
      expect(await cifra("Filas distintas")).toBe("14");
      expect(await cifra("Repetidas entre ZIP")).toBe("11");
      expect(await cifra("Sesiones hechas")).toBe("12");
      await expect(tarjeta).toContainText("Temporada 25/26");
      await expect(tarjeta).toContainText("Temporada 26/27");

      // El cruce de un atleta que aún no existe: nada vivo que fundir, y sin carga hasta tener umbrales.
      const cruce = tarjeta.getByTestId("cruce");
      await expect(cruce).toContainText("Entran solas");
      await expect(cruce.getByTestId("sin-carga")).toContainText("Sin carga hasta que tenga umbrales");

      /* ---- Consentimiento: el botón no se enciende sin la casilla ---- */
      const crear = paso3.getByTestId("boton-crear");
      // El botón dice las cifras: 1 atleta nuevo y las 12 sesiones hechas distintas de sus ficheros.
      await expect(crear).toHaveText("Crear 1 atleta e importar 12 sesiones");
      await expect(crear).toBeDisabled();
      await expect(paso3).toContainText("Tengo el consentimiento de estos atletas para importar su histórico de TrainingPeaks");

      // Los estados de la base son válidos y cada uno tiene su motivo. Con ficheros
      // que traen sesiones, el botón NO se enciende sin la migración de la tabla de
      // importaciones ni sin la de las sesiones, y nombra la que falta; con las dos,
      // solo falta la casilla. Se marca y se desmarca; NO se pulsa «Importar».
      const motivo = paso3.getByTestId("motivo-de-crear");
      const casilla = paso3.getByTestId("casilla-consentimiento");
      const sinMigracion = (await page.getByTestId("falta-migracion").count()) > 0;
      const textoDelMotivo = (await motivo.textContent()) ?? "";
      if (sinMigracion) {
        await expect(motivo).toContainText("Falta aplicar la migración 20261014130100_importaciones_tp.sql");
        await casilla.check();
        await expect(crear).toBeDisabled();
      } else if (textoDelMotivo.includes("20261014140000_actividades_trainingpeaks.sql")) {
        await expect(motivo).toContainText("sin ella no puedo guardar las sesiones de TrainingPeaks");
        await casilla.check();
        await expect(crear).toBeDisabled();
      } else {
        await expect(motivo).toContainText("Marca la casilla del consentimiento");
        await casilla.check();
        await expect(crear).toBeEnabled();
      }
      await casilla.uncheck();
      await expect(crear).toBeDisabled();

      /* ---- iPad: dianas y desborde con la pantalla llena ---- */
      for (const seccion of ["#paso-atletas", "#paso-ficheros", "#paso-pasada"]) {
        expect(await dianasPequenas(page, seccion), `dianas de menos de 44 px en ${seccion}`).toEqual([]);
      }
      expect(await sinDesbordeHorizontal(page), "no debe haber scroll horizontal").toBeLessThanOrEqual(1);

      await paso1.screenshot({ path: path.join(SHOTS, `${o.nombre}-2-paso1.png`) });
      await paso2.screenshot({ path: path.join(SHOTS, `${o.nombre}-3-paso2.png`) });
      await paso3.screenshot({ path: path.join(SHOTS, `${o.nombre}-4-paso3.png`) });
      await page.screenshot({ path: path.join(SHOTS, `${o.nombre}-5-completa.png`), fullPage: true });

      expect(acciones, "esta prueba no debe llamar a ninguna server action (ni aplicar ni deshacer)").toEqual([]);
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Las entradas a la pantalla — solo contra la app real (el arnés no las tiene) */
/* -------------------------------------------------------------------------- */

if (!CONTRA_ARNES) {
  test.describe("@devtest @auth-required importar de TrainingPeaks · las entradas", () => {
    test.use({ viewport: { width: 1366, height: 1024 }, hasTouch: true });

    test("«Importar de TrainingPeaks» en /athletes lleva a la pantalla", async ({ page }) => {
      const acciones = await vigilarLasAcciones(page);
      await page.goto("/athletes", { waitUntil: "domcontentloaded", timeout: 90_000 });
      const entrada = page.getByRole("button", { name: /Importar de TrainingPeaks/ });
      await expect(entrada, "/athletes debe llevar el botón «Importar de TrainingPeaks»").toBeVisible({ timeout: 60_000 });
      expect((await entrada.boundingBox())!.height, "diana táctil").toBeGreaterThanOrEqual(43.5);
      await entrada.click();
      await expect(page).toHaveURL(/\/athletes\/importar$/);
      await expect(page.locator("#paso-atletas")).toBeVisible({ timeout: 60_000 });
      expect(acciones).toEqual([]);
    });

    test("«Importar atletas a este grupo» lleva a la pantalla con ese grupo ya puesto", async ({ page }) => {
      const acciones = await vigilarLasAcciones(page);
      await page.goto("/athletes", { waitUntil: "domcontentloaded", timeout: 90_000 });
      // En /athletes cada grupo enlaza a su FILTRO (`/athletes?grupo=<id>`); su
      // página se abre desde el menú de acciones. De ese filtro sale el id.
      const filtroDelGrupo = page.locator('a[href^="/athletes?grupo="]').first();
      await expect(
        filtroDelGrupo,
        "hace falta al menos un grupo en /athletes para comprobar el enlace del grupo",
      ).toBeVisible({ timeout: 60_000 });
      const grupoId = new URL((await filtroDelGrupo.getAttribute("href"))!, "http://x").searchParams.get("grupo")!;
      await page.goto(`/athletes/grupos/${grupoId}`, { waitUntil: "domcontentloaded", timeout: 90_000 });

      const importar = page.getByRole("button", { name: "Importar atletas a este grupo" });
      await expect(importar).toBeVisible({ timeout: 60_000 });
      expect((await importar.boundingBox())!.height, "diana táctil").toBeGreaterThanOrEqual(43.5);
      await importar.click();
      await expect(page).toHaveURL(new RegExp(`/athletes/importar\\?grupo=${grupoId}$`));

      const paso1 = page.locator("#paso-atletas");
      await expect(paso1).toBeVisible({ timeout: 60_000 });
      const selectorDeGrupo = paso1.getByLabel("Grupo de las líneas que no traen uno");
      await expect(selectorDeGrupo).toHaveValue(grupoId);
      const nombreDelGrupo = (await selectorDeGrupo.locator("option:checked").textContent())!.trim();

      await paso1.getByLabel(/Nombre · Apellidos · Email · Grupo/).fill("Ana;Muestra");
      await expect(paso1.getByTestId("linea-alta")).toContainText(`grupo ${nombreDelGrupo}`);
      await expect(page.locator("#paso-pasada").getByTestId("boton-crear")).toBeDisabled();
      expect(acciones).toEqual([]);
    });
  });
}
