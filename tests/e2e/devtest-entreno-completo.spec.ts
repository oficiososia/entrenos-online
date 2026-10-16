import { test, expect } from "@playwright/test";

/**
 * devtest-entreno-completo — EN PANTALLA: «este bloque es el entreno completo».
 *
 * Su encargo: *«Hay que hacer que los entrenos de zona 1 y zona 2 puedan NO
 * TENER calentamiento ni enfriamiento y el bloque sea el entrenamiento
 * completo.»*
 *
 * Lo que hay que ver aquí no es que la app no se caiga: es que los DOS estados
 * que antes eran el mismo hueco (`default_warmup_session_id IS NULL`) ahora se
 * distinguen a simple vista, y que se puede pasar de uno al otro y volver.
 *
 * NO DEJA NADA MARCADO. El barrido de qué bloques son el entreno completo es
 * doctrina suya y va aparte, sin aplicar
 * (`supabase/migrations/PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`).
 * Este test enciende el interruptor, lo fotografía y lo vuelve a apagar.
 *
 * Correr:  npx playwright test tests/e2e/devtest-entreno-completo.spec.ts --project=chromium
 */

/** natación · Z1 · desarrollo_activar · N1 — «1500m continuo Z1». */
const NADO_Z1_N1 = 395;
/** carrera · Z1 · mantenimiento · N1 — SUYO, y hoy con la rampa de 15' colgada. */
const CARRERA_Z1_MANT_N1 = 594;

const SHOTS = ".qa-shots";

test.describe("@auth-required el bloque puede ser el entreno completo", () => {
  test("nado Z1 N1: el hueco, la marca, y la vuelta atrás", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1100 });
    await page.goto(`/library/blocks/${NADO_Z1_N1}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    // El PANEL entero (interruptor + los dos desplegables), no solo el párrafo:
    // la captura tiene que enseñar de qué se está hablando. Se ancla en el
    // rótulo del pane, que es el único texto estable de su cabecera.
    const panel = page
      .getByText("Calentamiento y vuelta a la calma", { exact: true })
      .locator("xpath=../..");
    const marca = page.getByRole("switch", {
      name: "Este bloque es el entreno completo",
    });
    await expect(marca, "el interruptor tiene que estar en la ficha").toBeVisible({
      timeout: 90_000,
    });

    /* ── ANTES ──────────────────────────────────────────────────────────────
       Sin marcar y sin piezas: EL HUECO. La frase no puede afirmar que no lleve
       calentamiento, porque nadie lo ha dicho — es justo la confusión que se
       viene a quitar. */
    await expect(marca).not.toBeChecked();
    await expect(page.getByText("Sin calentamiento").first()).toBeVisible();
    await expect(
      page.getByText(/pero eso puede ser que aún no se los hayas puesto/),
      "el hueco se dice como hueco, no como decisión",
    ).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    await panel.screenshot({ path: `${SHOTS}/entreno-completo-ANTES-nado-z1-n1.png` });

    /* ── LA MARCA ───────────────────────────────────────────────────────────
       Este bloque no tiene piezas colgadas, así que no hay nada que soltar y no
       debe aparecer ninguna confirmación: se marca de un clic.

       Con reintento por lo mismo que en el otro test: la ficha se pinta en el
       servidor y el clic puede llegar antes de que React enganche. */
    await expect(async () => {
      await marca.click();
      await expect(marca).toBeChecked({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await expect(
      page.getByText(/al atleta le llega lo que ves, tal cual/),
      "marcado, la ficha AFIRMA que es la sesión entera",
    ).toBeVisible();
    // Y los dos desplegables desaparecen: no hay nada que elegir.
    await expect(page.getByText("Calentamiento por defecto")).toHaveCount(0);
    await expect(page.getByText("Vuelta a la calma por defecto")).toHaveCount(0);
    // El interruptor está deshabilitado mientras guarda: se espera a que vuelva
    // para que la captura no salga con el giro a medias.
    await expect(marca).toBeEnabled({ timeout: 30_000 });
    await panel.scrollIntoViewIfNeeded();
    await panel.screenshot({
      path: `${SHOTS}/entreno-completo-DESPUES-nado-z1-n1.png`,
    });

    /* ── Y SE PUEDE DESHACER ────────────────────────────────────────────────
       Volver atrás NO le pone ninguna pieza: vuelve a ser un hueco, que es lo
       que era. Y deja el bloque como estaba: el barrido lo aprueba él. */
    await marca.click();
    await expect(marca).not.toBeChecked({ timeout: 30_000 });
    await expect(page.getByText("Calentamiento por defecto")).toBeVisible();
    await expect(
      page.getByText(/pero eso puede ser que aún no se los hayas puesto/),
    ).toBeVisible();
  });

  test("carrera Z1 mantenimiento: antes de soltar la pieza, se NOMBRA", async ({
    page,
  }) => {
    // Este bloque SÍ tiene calentamiento hoy (la rampa compartida de 15'), y su
    // propia notación ya empieza calentando. Marcarlo soltaría la pieza, así que
    // la ficha tiene que preguntar antes y decir QUÉ suelta.
    await page.setViewportSize({ width: 1400, height: 1100 });
    await page.goto(`/library/blocks/${CARRERA_Z1_MANT_N1}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    const marca = page.getByRole("switch", {
      name: "Este bloque es el entreno completo",
    });
    await expect(marca).toBeVisible({ timeout: 90_000 });
    await expect(marca).not.toBeChecked();
    await expect(
      page.getByText(/Se soltará lo que tenga puesto/),
      "con pieza puesta, la ficha avisa de lo que va a pasar",
    ).toBeVisible();

    // El aviso de arriba es HTML del servidor y se ve antes de que React haya
    // enganchado los manejadores: un clic aquí puede caer en el vacío. Se
    // reintenta hasta que el diálogo aparece, que es la señal de que la ficha
    // está viva de verdad.
    const dialogo = page.getByRole("alertdialog");
    await expect(async () => {
      await marca.click();
      await expect(dialogo).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });

    await expect(dialogo).toContainText("¿Este bloque es el entreno completo?");
    // LA PIEZA, POR SU NOMBRE. «¿Seguro?» a secas no dice qué se pierde.
    await expect(dialogo).toContainText(/rampa progresiva/i);
    await dialogo.screenshot({
      path: `${SHOTS}/entreno-completo-CONFIRMA-carrera-z1-n1.png`,
    });

    // Se CANCELA: el barrido lo aprueba él, no un test.
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toBeHidden({ timeout: 15_000 });
    await expect(marca).not.toBeChecked();
  });
});
