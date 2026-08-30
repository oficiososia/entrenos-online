/**
 * TEMPORAL — comprobar EN PANTALLA que la ficha de una pieza del catálogo
 * compartido ya se edita, y que la cerradura del nº de bloques está viva.
 *
 * `tsc` limpio y los tests verdes NO prueban que la app funcione: el 2026-08-29
 * un agente los tuvo verdes con la biblioteca devolviendo 500 en todas las
 * páginas. Esto abre la pantalla de verdad, con el arnés autenticado.
 *
 * ⚠️ ESTE SPEC ESCRIBE EN LA BASE DE DATOS. La vuelta completa (escribir,
 * guardar, recargar, comprobar) es la única forma de saber que la puerta abre de
 * verdad y no devuelve 200 con cero filas. Se hace sobre una pieza que NO cuelga
 * de ningún bloque —así ni el atleta ni ningún peldaño ven el ida y vuelta— y
 * deja el nombre exactamente como estaba. Si el spec se corta a medias, el
 * nombre de esa pieza se queda con « ·PRUEBA» al final: se quita a mano.
 *
 *   npx playwright test tests/e2e/tmp-pieza-compartida-editable.spec.ts
 */
import { test, expect } from "@playwright/test";

/** La que él tenía abierta: 2.110 m, 5 series, y NINGÚN bloque la usa. */
const PIEZA_HUERFANA = "5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96";
/** Una que usan 6 bloques: aquí guardar tiene que pedir confirmación. */
const PIEZA_CON_6 = "db03cbc9-90b1-442b-9a00-8e7a100f8d9a";
/** `full_session`: fuera de los cuatro tipos que abre la puerta. Sigue cerrada. */
const PIEZA_FULL_SESSION = "1acd76b9-c010-4143-b79a-40278bb2d3e3";

test.describe("@auth-required la pieza compartida ya se edita", () => {
  // El dev server compila bajo demanda y hoy hay más de un agente tocando
  // componentes de la biblioteca: la primera navegación puede pasar de 30 s.
  test.slow();
  test.use({ navigationTimeout: 120_000 });

  test("la huérfana: hay formulario, y guardar NO pide confirmación", async ({
    page,
  }) => {
    await page.goto(`/library/piezas/${PIEZA_HUERFANA}`);
    // Con RSC en streaming el `body` está VACÍO en `domcontentloaded`: la
    // primera navegación de la tanda además compila la ruta. Los 5 s por
    // defecto de `expect` no llegan, y el fallo se lee como «no está el h1»
    // cuando lo que pasa es que todavía no ha llegado.
    await expect(page.getByRole("heading", { level: 1 })).toContainText("2110 m", {
      timeout: 60_000,
    });

    // El cartel viejo ya no está, y el nuevo dice de quién es la pieza.
    await expect(page.getByText("Del sistema (solo lectura)")).toHaveCount(0);
    await expect(page.getByText("Del catálogo compartido", { exact: true })).toBeVisible();

    // Hay formulario de verdad.
    const nombre = page.getByLabel("Nombre de la pieza");
    await expect(nombre).toBeVisible();
    await expect(page.getByRole("button", { name: "Añadir serie" })).toBeVisible();

    // Sin bloques colgados no hay aviso de radio de acción.
    await expect(page.getByText(/bloques del catálogo usan esta pieza/)).toHaveCount(0);

    await page.screenshot({
      path: ".qa-shots/pieza-2110-DESPUES.png",
      fullPage: true,
    });

    /* ── LA VUELTA COMPLETA: escribir, guardar, recargar y comprobar ────────
     * Se hace sobre la huérfana a propósito: no la usa ningún bloque, así que
     * ni el atleta ni ningún peldaño ven este ida y vuelta. Al final se deja
     * exactamente como estaba. */
    const original = await nombre.inputValue();
    const tocado = `${original} ·PRUEBA`;
    await nombre.fill(tocado);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText(/^Guardado: \d+ series?\./)).toBeVisible({
      timeout: 15_000,
    });

    await page.reload();
    await expect(page.getByLabel("Nombre de la pieza")).toHaveValue(tocado);

    // Y se deja como estaba.
    await page.getByLabel("Nombre de la pieza").fill(original);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText(/^Guardado: \d+ series?\./)).toBeVisible({
      timeout: 15_000,
    });
    await page.reload();
    await expect(page.getByLabel("Nombre de la pieza")).toHaveValue(original);
  });

  test("la que usan 6 bloques: guardar pide un segundo clic que dice cuántos", async ({
    page,
  }) => {
    await page.goto(`/library/piezas/${PIEZA_CON_6}`);
    await expect(page.getByLabel("Nombre de la pieza")).toBeVisible();
    await expect(page.getByText(/6 bloques del catálogo usan esta pieza/)).toBeVisible();

    const nombre = page.getByLabel("Nombre de la pieza");
    const original = await nombre.inputValue();
    await nombre.fill(`${original} ·NO`);

    // Primer clic: arma la confirmación y NO guarda.
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("button", { name: "Sí, cambiar 6 bloques" })).toBeVisible();
    // `getByRole("alert")` a secas caza también el anunciador de rutas de Next
    // (`#__next-route-announcer__`), que es un div vacío con ese papel: se
    // acota a la sección de las series.
    await expect(
      page.getByRole("region", { name: "Series" }).getByRole("alert"),
    ).toContainText("6 bloques");
    await expect(page.getByText(/^Guardado:/)).toHaveCount(0);

    await page.screenshot({
      path: ".qa-shots/pieza-con-6-bloques-CONFIRMACION.png",
      fullPage: true,
    });

    // Cancelar deja el botón como estaba y no escribe nada.
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();

    // Y al recargar, el nombre sigue siendo el de antes: no se guardó nada.
    await page.reload();
    await expect(page.getByLabel("Nombre de la pieza")).toHaveValue(original);
  });

  test("una sesión completa compartida sigue siendo de solo lectura", async ({
    page,
  }) => {
    await page.goto(`/library/piezas/${PIEZA_FULL_SESSION}`);
    await expect(page.getByText("Del catálogo compartido (solo lectura)")).toBeVisible();
    await expect(page.getByLabel("Nombre de la pieza")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Duplicar para editar" })).toBeVisible();
    await page.screenshot({
      path: ".qa-shots/pieza-full-session-SIGUE-CERRADA.png",
      fullPage: true,
    });
  });
});

test.describe("@auth-required cómo se sirve en cada peldaño", () => {
  test.slow();
  test.use({ navigationTimeout: 120_000 });

  test("la huérfana dice que no se sirve en ninguno, y si cabe en la banda", async ({
    page,
  }) => {
    await page.goto(`/library/piezas/${PIEZA_HUERFANA}`);
    const seccion = page.getByRole("region", { name: /peldañ/i });
    await expect(seccion).toBeVisible();
    await expect(seccion).toContainText(/Ningún bloque la usa/i);
    // 2.110 m contra un techo de 2.100: se pasa por 10.
    await expect(seccion).toContainText(/10 m/);
    await seccion.screenshot({ path: ".qa-shots/peldanos-pieza-huerfana.png" });
  });

  test("la que usan 6 bloques enseña TRAMOS, no diez filas", async ({ page }) => {
    await page.goto(`/library/piezas/${PIEZA_CON_6}`);
    const seccion = page.getByRole("region", { name: /peldañ/i });
    await expect(seccion).toBeVisible();
    await seccion.scrollIntoViewIfNeeded();
    await seccion.screenshot({ path: ".qa-shots/peldanos-pieza-con-6.png" });
    // Diez filas «N1 …», «N2 …» sería exactamente lo que él NO quiere.
    const texto = (await seccion.textContent()) ?? "";
    const menciones = texto.match(/N\d+/g) ?? [];
    console.log("[peldaños] menciones de nivel:", menciones.join(" "));
    expect(menciones.length).toBeLessThan(10);
  });
});

/** Cuelga de DOS familias completas (10 peldaños cada una): aquí sí hay escalera. */
const PIEZA_DOS_FAMILIAS_ENTERAS = "e6d67304-52c9-4cb7-add0-87c57185e7d1";

test.describe("@auth-required las dos puntas del reparto", () => {
  test.slow();
  test.use({ navigationTimeout: 120_000 });

  test("la que cubre familias enteras: un tramo por familia, no diez filas", async ({
    page,
  }) => {
    await page.goto(`/library/piezas/${PIEZA_DOS_FAMILIAS_ENTERAS}`);
    const seccion = page.getByRole("region", { name: /peldañ/i });
    await expect(seccion).toBeVisible();
    await seccion.screenshot({ path: ".qa-shots/peldanos-familia-entera.png" });
    const texto = (await seccion.textContent()) ?? "";
    console.log("[peldaños·familia entera]", texto.replace(/\s+/g, " ").slice(0, 700));
    // Las DOS familias enteras, cada una con sus diez peldaños en UN solo
    // tramo: la respuesta honesta a «cómo se ajusta para los niveles» es que
    // aquí no se ajusta.
    await expect(seccion.getByText("10 peldaños")).toHaveCount(2);
    await expect(
      seccion.getByText("Igual en los diez peldaños: el nivel no cambia lo que se sirve."),
    ).toHaveCount(2);
    await expect(seccion.getByText("N1–N10")).toHaveCount(2);
  });

  test("la de 310 bloques no revienta la ficha", async ({ page }) => {
    // El caso peor medido: 310 bloques en 35 coordenadas. Sin el tope serían
    // 123 tarjetas.
    const t0 = Date.now();
    // Directo por id: llegar por la lista dependía de qué tarjeta cae primera
    // en la pestaña, que no es lo que esta prueba mide.
    await page.goto("/library/piezas/eef5e5e3-7d35-40cf-8f10-6ad6725d542b");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const seccion = page.getByRole("region", { name: /peldañ/i });
    await expect(seccion).toBeVisible();
    console.log("[310] ms hasta ver la sección:", Date.now() - t0);
    const tarjetas = await seccion.getByRole("article").count();
    console.log("[310] tarjetas de coordenada pintadas:", tarjetas);
    await seccion.screenshot({ path: ".qa-shots/peldanos-pieza-310.png" });
    await expect(seccion).toContainText(/coordenadas más la usan/);
  });
});

test("@auth-required la ficha ENTERA, de arriba abajo", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 2400 });
  await page.goto(`/library/piezas/${PIEZA_HUERFANA}`, { timeout: 120_000 });
  await expect(page.getByRole("region", { name: /peldañ/i })).toBeVisible();
  await page.screenshot({
    path: ".qa-shots/pieza-2110-DESPUES-entera.png",
    fullPage: true,
  });
});
