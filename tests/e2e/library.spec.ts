import { test, expect } from "@playwright/test";

/**
 * Biblioteca — vista actual (rediseño de catálogo).
 *
 * El esquema de navegación cambió: ya NO es `?content=warmup`, sino
 * `?type=<block|warmup|cooldown|session>&disc=<natacion|ciclismo|carrera>`
 * (ver `parseLibraryNav` en lib/library/queries.ts). El tipo por defecto es
 * `block` → "Hoja del catálogo" (una rejilla zona×objetivo×nivel, role="grid").
 *
 * Navegamos con `waitUntil:"commit"` y afirmamos sobre un elemento concreto en
 * vez de esperar el evento `load`: el dev server compila estas rutas bajo
 * demanda y puede tardar, así que esperamos al contenido, no a la red.
 */

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Library @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El dev server compila las rutas de biblioteca bajo demanda (primer hit
  // lento). Margen por encima del default.
  test.setTimeout(90_000);

  test("/library (tipo block por defecto) muestra la Hoja del catálogo", async ({
    page,
  }) => {
    await page.goto("/library", { waitUntil: "commit" });

    // Cabecera del modo catálogo (type=block es el default).
    await expect(
      page.getByRole("heading", { name: /hoja del cat[aá]logo/i }),
    ).toBeVisible({ timeout: 30_000 });

    // La rejilla del catálogo (role="grid") con su resumen "X / 400 celdas".
    await expect(page.getByRole("grid", { name: /hoja del cat[aá]logo/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/\d+\s*\/\s*\d+\s*celdas/i).first()).toBeVisible();
  });

  test("type=warmup → renderiza la vista de plantillas de calentamiento", async ({
    page,
  }) => {
    await page.goto("/library?type=warmup&disc=natacion", {
      waitUntil: "commit",
    });
    // Cabecera de la biblioteca (modo lista, no la hoja).
    await expect(
      page.getByRole("heading", { name: /^biblioteca$/i }),
    ).toBeVisible({ timeout: 30_000 });
    // La vista de plantillas debe renderizar SIN crash: o hay cards con badge
    // "Plantilla", o el empty-state de "no hay calentamientos/plantillas". La
    // disciplina por defecto (natación) puede no tener plantillas sembradas.
    await expect(
      page
        .getByText(/^plantilla$/i)
        .or(page.getByText(/no hay calentamientos|aún no hay plantillas/i))
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("type=cooldown → renderiza la vista de plantillas de vuelta a la calma", async ({
    page,
  }) => {
    await page.goto("/library?type=cooldown&disc=natacion", {
      waitUntil: "commit",
    });
    await expect(
      page.getByRole("heading", { name: /^biblioteca$/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page
        .getByText(/^plantilla$/i)
        .or(page.getByText(/no hay cooldowns|aún no hay plantillas/i))
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("type=session → vista de sesiones compuestas (no crash)", async ({
    page,
  }) => {
    await page.goto("/library?type=session&disc=natacion", {
      waitUntil: "commit",
    });
    // La pestaña «Sesiones» de la barra de la biblioteca queda marcada (la
    // lista puede estar vacía). Aquí ya no hay título visible «Biblioteca»:
    // repetía la entrada activa del lateral.
    await expect(
      page
        .getByRole("navigation", { name: "Filtros de biblioteca" })
        .getByRole("link", { name: /^sesiones$/i }),
    ).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect(page).toHaveURL(/type=session/);
  });

  test("type switcher cambia la URL preservando la disciplina", async ({
    page,
  }) => {
    await page.goto("/library?type=warmup&disc=ciclismo", {
      waitUntil: "commit",
    });
    // El nav de filtros vive en el topbar de la biblioteca.
    const typeNav = page.getByRole("navigation", { name: /filtros de biblioteca/i });
    await expect(typeNav).toBeVisible({ timeout: 30_000 });
    // Click en "Vueltas a la calma" → ?type=cooldown&disc=ciclismo (preserva
    // disciplina). El `type` sigue siendo "cooldown": es valor de API, no texto.
    await typeNav
      .getByRole("link", { name: /vueltas a la calma/i })
      .first()
      .click();
    await expect(page).toHaveURL(/type=cooldown/);
    await expect(page).toHaveURL(/disc=ciclismo/);
  });

  test("filtro disciplina natacion aplica (catálogo de natación)", async ({
    page,
  }) => {
    await page.goto("/library?type=block&disc=natacion", {
      waitUntil: "commit",
    });
    // La hoja del catálogo de natación expone su disciplina en el aria-label
    // del grid ("Hoja del catálogo — Natación").
    await expect(
      page.getByRole("grid", { name: /hoja del cat[aá]logo\s*[—-]\s*nataci[oó]n/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("CTA 'Nuevo' presente y la ruta de creación /library/new responde", async ({
    page,
  }) => {
    await page.goto("/library", { waitUntil: "commit" });
    // El botón "Nuevo" (dropdown) vive en el topbar; aria-label estable. Es el
    // disparador del menú de creación (Entreno abre el panel «Escribir un
    // entreno»; Calentamiento / Cooldown / Importar → /library/new?kind=...;
    // Sesión → /sessions/new).
    const newBtn = page.getByRole("button", {
      name: /crear nuevo elemento de biblioteca/i,
    });
    await expect(newBtn).toBeVisible({ timeout: 30_000 });
    await expect(newBtn).toHaveText(/nuevo/i);

    // El destino real del menú es el editor de creación. Verificamos que la ruta
    // existe y renderiza su formulario (no dependemos de la apertura del portal
    // del dropdown, frágil bajo el dev server). kind=warmup es la opción
    // "Calentamiento".
    await page.goto("/library/new?kind=warmup", { waitUntil: "commit" });
    await expect(
      page
        .getByRole("heading")
        .filter({ hasText: /bloque|nuevo|crear/i })
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  });
});
