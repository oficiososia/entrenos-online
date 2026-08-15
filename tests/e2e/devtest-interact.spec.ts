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

const DEMO_PLAN = "b57717bc-f094-4d43-a835-5ddb5f1811e0";

/**
 * Abre la ficha de la sesión de FUERZA del plan demo y devuelve el diálogo.
 *
 * Dos trampas que costaron un test verde-mentiroso durante semanas:
 *
 * 1. El calendario NO está montado al cargar — la página abre en la pestaña
 *    «Resumen» y las tarjetas del microciclo no existen en el DOM hasta que
 *    se activa «Calendario». Buscar la tarjeta antes de eso no encuentra
 *    nada. Hay que ACTIVAR la pestaña a mano (ver la nota de abajo sobre el
 *    deep-link, que hoy no funciona en esta pantalla).
 *
 * 2. La tarjeta de fuerza NO dice "fuerza" en ninguna parte visible: es un
 *    `div[role=button]` cuyo cuerpo sólo pinta la dosis ("4 x 5 (10) ~80%
 *    1RM. R:2m30"). El badge "Fuerza" vive DENTRO del sheet. El único anclaje
 *    estable desde fuera es su `aria-label`
 *    ("Ver detalle del entrenamiento: …1RM…", ver `assignment-card.tsx`).
 *
 * Si la tarjeta no aparece se FALLA, no se hace `test.skip`: el plan demo
 * tiene esa sesión sembrada a propósito, así que su ausencia es un fallo real
 * (o de datos o de render), no un "aquí no aplica". Un skip lo escondería.
 */
async function abrirFichaDeFuerza(page: import("@playwright/test").Page) {
  await page.goto(`/periodization/${DEMO_PLAN}?tab=calendario`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });

  // COMPROBADO EN VIVO (2026-08-09): el `?tab=calendario` de arriba HOY NO
  // HACE NADA — las pestañas del plan, al contrario que las de la ficha del
  // atleta (059743d), no leen el search param y la página se queda en
  // «Resumen». Por eso se activa la pestaña a mano. Es un `role="tab"`
  // (TabsTrigger), NO un `role="button"`: con button el click expiraba.
  // Cuando el deep-link exista, este click seguirá siendo inofensivo.
  // Con `if (await count())` esto NO funcionaba: se evalúa antes de que la
  // pestaña exista (la página es pesada y aún no ha hidratado) → 0 → no se
  // pulsaba y no había tarjetas. Hay que ESPERARLA.
  const tabCalendario = page.getByRole("tab", { name: /^Calendario$/ }).first();
  await expect(
    tabCalendario,
    "la pestaña Calendario debe existir en la ficha del plan",
  ).toBeVisible({ timeout: 60_000 });
  await tabCalendario.click();

  // Sin `waitForTimeout` fijo: la página del plan es pesada (~12 queries en
  // paralelo) y tarda lo que tarda. Se espera a la tarjeta, que es la señal
  // real de que el calendario ya está pintado.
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
  test("404 autenticado conserva el shell (sidebar + header)", async ({ page }) => {
    await page.goto("/esta-ruta-no-existe-devtest", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(1_500);

    // El shell del grupo (app) debe seguir ahí: navegación a las secciones.
    const nav = page.getByRole("link", { name: /biblioteca|periodizaci|dashboard/i });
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

    const zonas = page.getByRole("tab", { name: /zonas/i });
    await expect(zonas, "la pestaña Zonas debe existir").toBeVisible();
    const selected = await zonas.getAttribute("aria-selected");
    const state = await zonas.getAttribute("data-state");
    console.log(`[tabs] Zonas aria-selected=${selected} data-state=${state}`);
    expect(
      selected === "true" || state === "active",
      "?tab=zones debe abrir la pestaña Zonas, no Resumen",
    ).toBe(true);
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

  test("copiloto de alta: saluda, no se queda mudo", async ({ page }) => {
    // Regresión: `athleteProfile` usaba `null` tanto para "cargando" como para
    // "falló la carga", así que el guard del saludo no se desbloqueaba nunca y
    // el panel se quedaba en blanco. Debe haber SIEMPRE un mensaje visible.
    await page.goto("/periodization/nueva", {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForTimeout(6_000); // el saludo espera a la carga del perfil

    // OJO: buscar /objetivo/ a secas matchea la etiqueta "EVENTO OBJETIVO
    // (OPCIONAL)" del formulario y da un FALSO POSITIVO. Hay que buscar el
    // saludo real, que es una frase del copiloto (con signo de interrogación).
    const saludo = page.getByText(
      /(planificamos|hacia qu[ée] prueba|hola[,.]|empezamos)/i,
    );
    const n = await saludo.count();
    console.log(`[saludo] frases de bienvenida del copiloto: ${n}`);
    for (let i = 0; i < Math.min(n, 3); i++) {
      console.log(`[saludo] "${(await saludo.nth(i).innerText()).slice(0, 120)}"`);
    }
    expect(
      n,
      "el copiloto debe decir algo al abrir, nunca quedarse mudo",
    ).toBeGreaterThan(0);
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
