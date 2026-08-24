/**
 * MIRARLO EN PANTALLA: la pasada en seco de la importación por título.
 *
 * Temporal — sirve para ver la pantalla con sus 70 entrenos reales y con los
 * 50 del sufijo sin confirmar. No prueba nada por sí solo: las capturas son el
 * resultado.
 *
 *   npx playwright test tests/e2e/tmp-import-tp-celda-shots.spec.ts --project=chromium
 */
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const BIBLIO = String.raw`C:\Users\migue\Desktop\historico-tp\biblioteca`;
const SHOTS = path.resolve(process.cwd(), "tests", "e2e", "_shots");

async function abrirFicha(page: import("@playwright/test").Page) {
  await page.goto("/library/new");
  await expect(page.getByRole("button", { name: /Traer una celda entera/ })).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * Los 50 de N1..N5 con el título reescrito a Z5, que es una celda VACÍA. Sirve
 * para ver el caso de «llegan 50 y faltan 50», que en sus dos exports reales no
 * se da porque esas dos celdas ya están enteras en la base.
 */
const PARCIAL = path.resolve(
  process.cwd(),
  "..",
  "..",
  "AppData",
  "Local",
  "Temp",
  "claude",
  "C--Users-migue-Desktop-entrenos-online",
  "f5ca59a1-d71c-445f-bbb4-94ad6c5112ed",
  "scratchpad",
  "celda-z5-parcial.csv",
);

async function pegarYMirar(page: import("@playwright/test").Page, ruta: string) {
  const csv = fs.readFileSync(ruta, "utf8");
  await page.locator("#tp-celda-pegado").fill(csv);
  await page.getByRole("button", { name: "Ver qué pasaría" }).click();
  await expect(page.getByText("Qué pasaría si escribes")).toBeVisible({ timeout: 30_000 });
  await page.getByText("Qué pasaría si escribes").scrollIntoViewIfNeeded();
}

test.describe("@auth-required importar una celda por el título", () => {
  test("los 70 reales: todo idéntico, nada que escribir", async ({ page }) => {
    await abrirFicha(page);
    await pegarYMirar(page, path.join(BIBLIO, "2026-08-17_a_23_ciclismo-Z6-D.A_70.csv"));
    await page
      .getByTestId("pasada-en-seco")
      .screenshot({ path: path.join(SHOTS, "tp-celda-70-identicos.png") });
    // El botón de escribir tiene que estar apagado: no hay nada que escribir.
    await expect(page.getByRole("button", { name: "Escribir en la biblioteca" })).toBeDisabled();
  });

  test("los 50 de D.MA: el sufijo se pregunta, no se adivina", async ({ page }) => {
    await abrirFicha(page);
    await pegarYMirar(page, path.join(BIBLIO, "2026-08-17_a_21_ciclismo-Z6-D.MA_50.csv"));
    await page.screenshot({ path: path.join(SHOTS, "tp-celda-sufijo-sin-confirmar.png") });
    await expect(page.getByText(/no sabemos leer/)).toBeVisible();

    // Y en cuanto él dice qué es, la celda aparece con sus cuentas.
    await page.getByLabel(/Objetivo de/).click();
    await page.getByRole("option", { name: "Habilidad de mantener" }).click();
    await expect(page.getByText(/Ciclismo · Z6 · Habilidad de mantener/)).toBeVisible({ timeout: 30_000 });
    await page
      .getByTestId("pasada-en-seco")
      .screenshot({ path: path.join(SHOTS, "tp-celda-sufijo-decidido.png") });

    // Y las que pisan se abren con el texto viejo y el nuevo uno debajo del otro.
    await page.getByText(/casillas tienen ya otro texto/).click();
    await page
      .getByTestId("pasada-en-seco")
      .screenshot({ path: path.join(SHOTS, "tp-celda-pisa-detalle.png") });
  });

  test("una celda a medias: dice cuantas faltan y cuales", async ({ page }) => {
    await abrirFicha(page);
    await pegarYMirar(page, PARCIAL);
    await expect(page.getByText(/Faltan 50/)).toBeVisible();
    await expect(page.getByText(/N6, N7, N8, N9 y N10 enteros/)).toBeVisible();
    await page
      .getByTestId("pasada-en-seco")
      .screenshot({ path: path.join(SHOTS, "tp-celda-faltan-50.png") });
  });
});

test.describe("@auth-required el ZIP de Export Data", () => {
  test("se abre el ZIP tal cual lo baja TrainingPeaks", async ({ page }) => {
    const ZIP = path.resolve(
      process.cwd(),
      "..",
      "..",
      "AppData",
      "Local",
      "Temp",
      "claude",
      "C--Users-migue-Desktop-entrenos-online",
      "f5ca59a1-d71c-445f-bbb4-94ad6c5112ed",
      "scratchpad",
      "WorkoutExport-2026-08-24.zip",
    );
    await abrirFicha(page);
    await page.locator('input[type="file"]').setInputFiles(ZIP);
    // El nombre del ZIP y el del CSV que salió de dentro, los dos.
    await expect(page.getByText(/WorkoutExport-2026-08-24\.zip → workouts\.csv/)).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Ver qué pasaría" }).click();
    await expect(page.getByText("Qué pasaría si escribes")).toBeVisible({ timeout: 30_000 });
    // Mismo resultado que pegando el CSV: sus 70, todos ya guardados igual.
    await expect(page.getByText("La celda queda completa: 100 de 100.")).toBeVisible();
    await page
      .getByTestId("pasada-en-seco")
      .screenshot({ path: path.join(SHOTS, "tp-celda-desde-zip.png") });
  });
});

test.describe("@auth-required el camino viejo sigue entero", () => {
  test("autocompletar desde 3 anclas se abre y avisa si los títulos ya traen coordenada", async ({
    page,
  }) => {
    await abrirFicha(page);
    await page.getByRole("button", { name: /Autocompletar desde 2 o 3/ }).click();
    // Sigue pidiendo la disciplina, que es lo suyo: no hay título del que sacarla.
    await expect(page.getByText(/Elige antes la disciplina/)).toBeVisible();
    await page.getByRole("radio", { name: /Ciclismo/ }).click();

    await page.locator("#tp-paste").fill(
      [
        `2x(2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1`,
        `4x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=5’ en llano`,
      ].join("\n"),
    );
    await page.getByRole("button", { name: "Leer lo pegado" }).click();
    await expect(page.getByText("Dónde va cada uno")).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, "tp-camino-autocompletar.png") });
  });
});
