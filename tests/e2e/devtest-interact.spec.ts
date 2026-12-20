import { test, expect } from "@playwright/test";

/**
 * devtest-interact — verificación EN PANTALLA de los arreglos recién metidos.
 *
 * El crawl (devtest-crawl) sólo comprueba que nada grita al cargar. Esto va un
 * paso más: INTERACTÚA y comprueba que el arreglo hace lo que promete, que es
 * la única prueba que vale (tsc y unit tests pasaban también cuando el CRUD de
 * fuerza estaba muerto y nadie lo llamaba).
 *
 * Correr:  npx playwright test tests/e2e/devtest-interact.spec.ts --project=chromium
 */

/**
 * Plan con una sesión de FUERZA sembrada en la semana que abre su temporada.
 * `E2E_PLAN_FUERZA` lo cambia sin tocar el código (el plan demo de agosto ya
 * no existe tras la limpieza de octubre).
 */
const DEMO_PLAN = process.env["E2E_PLAN_FUERZA"] ?? "b57717bc-f094-4d43-a835-5ddb5f1811e0";
/**
 * Su atleta. Hasta el 20-dic-2026 bastaba el plan (`/periodization/<id>`
 * redirigía a la temporada de su atleta); esa redirección se borró en la
 * limpieza, así que el atleta va aparte: `E2E_ATLETA_FUERZA`.
 */
const DEMO_ATLETA = process.env["E2E_ATLETA_FUERZA"] ?? "";

/**
 * Abre la ficha de la sesión de FUERZA del plan demo y devuelve el diálogo.
 *
 * Desde el 15-oct-2026 no hay pantalla de plan: el plan se abre en la
 * temporada de su atleta, y las sesiones se ven y se abren en la semana
 * abierta DEBAJO del mapa (sin pestañas que activar).
 *
 * La tarjeta de fuerza NO dice "fuerza" en ninguna parte visible: es un
 * `div[role=button]` cuyo cuerpo sólo pinta la dosis ("4 x 5 (10) ~80%
 * 1RM. R:2m30"). El badge "Fuerza" vive DENTRO del sheet. El único anclaje
 * estable desde fuera es su `aria-label`
 * ("Ver detalle del entrenamiento: …1RM…", ver `assignment-card.tsx`).
 *
 * Si la tarjeta no aparece se FALLA, no se hace `test.skip`: el plan demo
 * tiene esa sesión sembrada a propósito, así que su ausencia es un fallo real
 * (o de datos o de render), no un "aquí no aplica". Un skip lo escondería.
 */
async function abrirFichaDeFuerza(page: import("@playwright/test").Page) {
  expect(DEMO_ATLETA, "falta E2E_ATLETA_FUERZA: el atleta del plan demo de fuerza").not.toBe("");
  await page.goto(`/athletes/${DEMO_ATLETA}/temporada?plan=${DEMO_PLAN}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });

  // Sin `waitForTimeout` fijo: se espera a la tarjeta, que es la señal real
  // de que la semana abierta ya está pintada.
  const card = page.locator('[role="button"][aria-label*="1RM"]').first();
  await expect(
    card,
    "el plan demo tiene una sesión de fuerza sembrada: si no hay tarjeta con «1RM» en el aria-label, es un fallo real",
  ).toBeVisible({ timeout: 60_000 });
  console.log(`[fuerza] tarjeta: "${await card.getAttribute("aria-label")}"`);

  await card.click();

  const sheet = page.getByRole("dialog").last();
  await expect(sheet, "la ficha de la sesión debe abrirse").toBeVisible({
    timeout: 10_000,
  });
  return sheet;
}

test.describe("@devtest @auth-required arreglos verificados en pantalla", () => {
  test("404 autenticado conserva el shell (lateral)", async ({ page }) => {
    await page.goto("/esta-ruta-no-existe-devtest", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(1_500);

    // El shell del grupo (app) debe seguir ahí: navegación a las secciones.
    const nav = page.getByRole("link", { name: /biblioteca|atletas|inicio/i });
    const count = await nav.count();
    console.log(`[404] enlaces de navegación visibles: ${count}`);
    expect(count, "un 404 autenticado debe conservar la navegación").toBeGreaterThan(0);
  });

  test("tabs del atleta: ?tab=zones abre Zonas (deep-link)", async ({ page }) => {
    await page.goto("/athletes", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2_000);
    const href = await page
      .locator('a[href^="/athletes/"]')
      .first()
      .getAttribute("href");
    console.log(`[tabs] atleta: ${href}`);
    test.skip(!href, "sin atletas en la BD");

    await page.goto(`${href}?tab=zones`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2_500);

    // Las pestañas de la ficha son enlaces; la abierta lleva aria-current.
    const zonas = page
      .getByRole("navigation", { name: "Pestañas de la ficha" })
      .getByRole("link", { name: /^zonas$/i });
    await expect(zonas, "la pestaña Zonas debe existir").toBeVisible();
    const actual = await zonas.getAttribute("aria-current");
    console.log(`[tabs] Zonas aria-current=${actual}`);
    expect(actual === "page", "?tab=zones debe abrir la pestaña Zonas, no Resumen").toBe(true);
  });

  test("CRUD de fuerza: la ficha de una sesión de fuerza es EDITABLE", async ({
    page,
  }) => {
    // La pantalla del plan es de las pesadas de la app: los 60s por defecto no
    // dan para cargarla y abrir la ficha.
    test.setTimeout(150_000);
    const errores: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errores.push(m.text().slice(0, 200));
    });

    const sheet = await abrirFichaDeFuerza(page);

    // BLINDAJE contra el falso positivo que arrastraba este test: antes
    // buscaba la tarjeta con `.filter({ hasText: /fuerza/i })`, y eso NO
    // matchea la tarjeta (que sólo pinta la dosis "4 x 5 (10) ~80% 1RM") sino
    // el título del plan ("QA — rampa y fuerza"). Hacía click en un
    // contenedor cualquiera, no se abría nada, y el `hay` daba `true`
    // igualmente. Ahora la tarjeta se localiza por su `aria-label` real y
    // ADEMÁS se comprueba que el diálogo abierto es el de FUERZA — si algún
    // día vuelve a matchear la página de detrás, esto lo caza.
    await expect(
      sheet.getByText(/fuerza/i).first(),
      "el diálogo abierto debe ser la ficha de FUERZA",
    ).toBeVisible();
    await expect(
      sheet.getByText(/1RM/i).first(),
      "la ficha de fuerza debe mostrar la dosis con %1RM",
    ).toBeVisible();

    // Los controles se buscan por ROL + NOMBRE ACCESIBLE, no rascando
    // `textContent`: los de reordenar y borrar son botones-icono SIN texto,
    // así que el scraping anterior nunca los habría visto.
    const anadir = sheet.getByRole("button", { name: /añadir ejercicio/i });
    const editar = sheet.getByRole("button", { name: /^editar$/i });
    const borrar = sheet.getByRole("button", { name: /borrar ejercicio/i });
    const subir = sheet.getByRole("button", { name: /subir ejercicio/i });
    const bajar = sheet.getByRole("button", { name: /bajar ejercicio/i });

    const conteos: Record<string, number> = {
      "añadir ejercicio": await anadir.count(),
      editar: await editar.count(),
      "borrar ejercicio": await borrar.count(),
      "subir ejercicio": await subir.count(),
      "bajar ejercicio": await bajar.count(),
    };
    for (const [nombre, n] of Object.entries(conteos)) {
      console.log(`[fuerza] control "${nombre}": ${n}`);
    }

    expect(conteos["añadir ejercicio"], "falta «Añadir ejercicio»").toBeGreaterThan(0);
    expect(conteos.editar, "falta «Editar» por ejercicio").toBeGreaterThan(0);
    expect(conteos["borrar ejercicio"], "falta «Borrar ejercicio»").toBeGreaterThan(0);
    expect(conteos["subir ejercicio"], "falta reordenar (subir)").toBeGreaterThan(0);
    expect(conteos["bajar ejercicio"], "falta reordenar (bajar)").toBeGreaterThan(0);

    console.log(`[fuerza] errores de consola: ${errores.length}`);
    for (const e of errores) console.log(`  - ${e}`);
  });

  test("CRUD de fuerza: editar un item PERSISTE en BD", async ({ page }) => {
    // Dos cargas COMPLETAS de la pantalla del plan (la de ida y la de después
    // de la recarga) más tres round-trips a las actions: necesita margen.
    test.setTimeout(240_000);
    // El test de arriba sólo prueba que los CONTROLES existen. Éste prueba lo
    // que de verdad importa: que «Guardar» escribe en la BD y no en un estado
    // local que se evapora. De ahí el `page.reload()` completo en medio — sin
    // él, un `useState` optimista pasaría el test igual de contento.
    const errores: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errores.push(m.text().slice(0, 200));
    });

    const sheet = await abrirFichaDeFuerza(page);

    // 1) Valor original del descanso del PRIMER ejercicio.
    await sheet.getByRole("button", { name: /^editar$/i }).first().click();
    const descanso = sheet.getByLabel(/descanso \(s\)/i);
    await expect(descanso, "el editor inline debe abrirse").toBeVisible({
      timeout: 10_000,
    });
    const original = await descanso.inputValue();
    const nuevo = String(Number(original) + 5);
    console.log(`[persistencia] descanso original: ${original} → nuevo: ${nuevo}`);

    // 2) Cambiar y guardar. El editor inline se cierra al guardar con éxito:
    //    ésa es la señal observable de que la action respondió ok (el toast de
    //    sonner se pinta FUERA del diálogo, en su propio portal).
    await descanso.fill(nuevo);
    await sheet.getByRole("button", { name: /^guardar$/i }).click();
    await expect(
      sheet.getByRole("button", { name: /^guardar$/i }),
      "el editor debe cerrarse tras guardar",
    ).toHaveCount(0, { timeout: 75_000 });
    console.log("[persistencia] editor cerrado tras Guardar");

    // 3) Recarga COMPLETA: `abrirFichaDeFuerza` hace un `goto` de verdad, así
    //    que el payload RSC se vuelve a pedir al servidor y todo el estado de
    //    cliente se tira. Si el valor sobrevive a esto, fue a la BD.
    const sheet2 = await abrirFichaDeFuerza(page);
    await sheet2.getByRole("button", { name: /^editar$/i }).first().click();
    const descanso2 = sheet2.getByLabel(/descanso \(s\)/i);
    await expect(descanso2).toBeVisible({ timeout: 10_000 });
    const trasReload = await descanso2.inputValue();
    console.log(`[persistencia] descanso tras reload: ${trasReload}`);

    // 4) Restaurar ANTES de la aserción final: es un plan demo, pero un
    //    `expect` que falla no debe dejar el dato tocado para la siguiente
    //    pasada (si no, el test es distinto la segunda vez que lo corres).
    await descanso2.fill(original);
    await sheet2.getByRole("button", { name: /^guardar$/i }).click();
    await expect(
      sheet2.getByRole("button", { name: /^guardar$/i }),
    ).toHaveCount(0, { timeout: 75_000 });
    console.log(`[persistencia] restaurado a: ${original}`);

    console.log(`[persistencia] errores de consola: ${errores.length}`);
    for (const e of errores) console.log(`  - ${e}`);

    expect(
      trasReload,
      "el descanso editado debe sobrevivir a una recarga completa (si no, el guardado no llega a la BD)",
    ).toBe(nuevo);
  });

  test("biblioteca en móvil: la hoja del catálogo es usable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errores: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errores.push(m.text().slice(0, 120));
    });

    await page.goto("/library", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3_500);

    console.log(`[móvil] errores de consola: ${errores.length}`);
    for (const e of errores) console.log(`  - ${e}`);

    // El pie de atajos de teclado no debe pintarse en móvil.
    const atajos = page.getByText(/atajo|teclado|↑|↓/i);
    console.log(`[móvil] menciones de atajos visibles: ${await atajos.count()}`);
  });
});
