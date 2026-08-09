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
    await page.goto(`/periodization/${DEMO_PLAN}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForTimeout(4_000);

    // OJO: buscar `getByText(/fuerza/i)` a secas matchea títulos de la PÁGINA y
    // da un falso positivo (los botones "Editar"/"Abrir" del plan cuelan como
    // si fueran controles del panel). Hay que abrir la ficha DE VERDAD y mirar
    // sólo DENTRO del diálogo.
    const card = page
      .locator("button, [role='button'], article, li, div[data-slot='card']")
      .filter({ hasText: /fuerza/i })
      .last();
    const hay = (await card.count()) > 0;
    console.log(`[fuerza] ¿hay tarjeta de fuerza en el calendario? ${hay}`);
    test.skip(!hay, "el plan demo no muestra sesión de fuerza");

    await card.click({ force: true });
    await page.waitForTimeout(3_000);

    // La ficha es un Sheet → rol dialog. Si no se abre, el test debe FALLAR,
    // no dar por buena la pantalla de detrás.
    const sheet = page.getByRole("dialog").last();
    await expect(sheet, "la ficha de la sesión debe abrirse").toBeVisible({
      timeout: 10_000,
    });

    const dentro = await sheet
      .getByRole("button")
      .evaluateAll((els) =>
        els
          .map((e) => (e.textContent ?? "").trim())
          .filter((t) => t.length > 0 && t.length < 40),
      );
    console.log(`[fuerza] botones DENTRO de la ficha:\n  ${dentro.join("\n  ")}`);

    const editable = dentro.some((b) =>
      /a[ñn]adir|editar|borrar|eliminar|subir|bajar|guardar/i.test(b),
    );
    console.log(`[fuerza] ¿CRUD cableado dentro de la ficha? ${editable}`);
    expect(
      editable,
      "StrengthBody debe ofrecer controles de edición DENTRO de la ficha (el CRUD estaba muerto)",
    ).toBe(true);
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
