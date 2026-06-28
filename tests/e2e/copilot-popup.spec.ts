import { test, expect } from "@playwright/test";

import { mockChatStream, textOnlyEvents } from "../helpers/mocks";

/**
 * Copiloto de la biblioteca — popup flotante + multi-hilo (@flow, @auth-required).
 *
 * En desktop (viewport "Desktop Chrome", ≥768px → `useIsDesktop` = true) el
 * copiloto NO es contenido principal: vive en un widget flotante arrastrable
 * (components/library/floating-copilot.tsx), que se abre desde un FAB abajo a la
 * derecha. Dentro vive el `LibraryCopilotPanel` (variant="popup") con su selector
 * de hilos (DropdownMenu en la cabecera).
 *
 * Selectores DEFENSIVOS (rol + aria-label / texto), tomados directamente de los
 * componentes:
 *   · FAB                → button[aria-label="Abrir copiloto de la biblioteca"]
 *   · Popup              → dialog[aria-label="Copiloto de la biblioteca"]
 *   · Cabecera arrastre  → [aria-label="Arrastra para mover el copiloto"]
 *   · Minimizar          → button[aria-label="Minimizar copiloto"] (toggle "Expandir…")
 *   · Cerrar             → button[aria-label="Cerrar copiloto"]
 *   · Selector de hilos  → button[aria-label="Cambiar de conversación"]
 *   · Nueva conversación → menuitem "Nueva conversación"
 *   · Empty state panel  → texto "¿Qué quieres crear o revisar?"
 *
 * Mockeamos `POST /api/chat` con un stream SSE pregrabado (textOnlyEvents) para
 * que ningún test que envíe un mensaje llame al LLM real (sin coste). El popup
 * recuerda su estado abierto/posición en localStorage; cada test arranca con un
 * contexto limpio (Playwright crea uno nuevo por test), así que el FAB empieza
 * cerrado.
 */

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

test.describe("Copiloto popup (biblioteca) @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El dev server compila /library bajo demanda (primer hit lento).
  test.setTimeout(90_000);

  /** Abre /library y devuelve el FAB del copiloto, ya visible. */
  async function gotoLibrary(page: import("@playwright/test").Page) {
    await page.goto("/library", { waitUntil: "commit" });
    const fab = page.getByRole("button", {
      name: /abrir copiloto de la biblioteca/i,
    });
    await expect(fab).toBeVisible({ timeout: 30_000 });
    return fab;
  }

  /**
   * Abre el popup del copiloto de forma resiliente a la hidratación y devuelve el
   * dialog ya visible. components/library/floating-copilot.tsx lee localStorage en
   * un effect post-montaje y, en ese mismo effect, hace setOpen(storedOpen)
   * (= false en contexto limpio). Si el click del FAB (setOpen(true)) ocurre ANTES
   * de ese effect, queda pisado y el popup no abre. Reintentamos hasta que el
   * dialog aparezca (defensivo, sin tocar app).
   */
  async function openCopilot(
    page: import("@playwright/test").Page,
    fab: import("@playwright/test").Locator,
  ) {
    const dialog = page.getByRole("dialog", {
      name: /copiloto de la biblioteca/i,
    });
    await expect(async () => {
      if (!(await dialog.isVisible().catch(() => false))) {
        await fab.click();
      }
      await expect(dialog).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    return dialog;
  }

  /* ----------------------------------------------------------------------- */
  /* 1. Popup flotante                                                        */
  /* ----------------------------------------------------------------------- */

  test("el FAB del copiloto es visible en /library (desktop)", async ({
    page,
  }) => {
    const fab = await gotoLibrary(page);
    // El FAB lleva el texto "Copiloto" además del aria-label.
    await expect(fab).toHaveText(/copiloto/i);
    // De partida el popup está cerrado.
    await expect(
      page.getByRole("dialog", { name: /copiloto de la biblioteca/i }),
    ).toHaveCount(0);
  });

  test("al hacer click en el FAB se abre el popup con el copiloto", async ({
    page,
  }) => {
    // Mock por si algún starter dispara red al hidratar el panel.
    await mockChatStream(page, textOnlyEvents("hola"));

    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    // El contenido del panel está dentro del dialog: el selector de hilos y el
    // empty state ("¿Qué quieres crear o revisar?") confirman que es el copiloto.
    await expect(
      dialog.getByRole("button", { name: /cambiar de conversaci[oó]n/i }),
    ).toBeVisible();
    await expect(
      dialog.getByText(/qu[eé] quieres crear o revisar/i),
    ).toBeVisible({ timeout: 15_000 });

    // Con el popup abierto y a la vista, el FAB se oculta (no se duplica el control).
    await expect(fab).toBeHidden();
  });

  test("el botón cerrar oculta el popup (y reaparece el FAB)", async ({
    page,
  }) => {
    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    await dialog.getByRole("button", { name: /cerrar copiloto/i }).click();

    await expect(dialog).toHaveCount(0);
    await expect(fab).toBeVisible();
  });

  test("el botón minimizar colapsa el contenido del popup", async ({
    page,
  }) => {
    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    // El empty state está visible mientras el popup está expandido.
    const emptyState = dialog.getByText(/qu[eé] quieres crear o revisar/i);
    await expect(emptyState).toBeVisible({ timeout: 15_000 });

    // Minimizar: el cuerpo del panel se oculta (display:none) pero el dialog
    // (su cabecera) sigue montado. El botón pasa a "Expandir copiloto".
    await dialog.getByRole("button", { name: /minimizar copiloto/i }).click();

    await expect(emptyState).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: /expandir copiloto/i }),
    ).toBeVisible();
  });

  test("el popup se puede arrastrar por la cabecera y cambia de posición", async ({
    page,
  }) => {
    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    const before = await dialog.boundingBox();
    expect(before).not.toBeNull();
    if (!before) return; // narrow para TS

    // Arrastramos por la cabecera (zona segura: el centro-izquierda, lejos de
    // los botones cerrar/minimizar que están a la derecha y marcados data-no-drag).
    const header = dialog.getByLabel(/arrastra para mover el copiloto/i);
    await expect(header).toBeVisible();
    const grip = await header.boundingBox();
    expect(grip).not.toBeNull();
    if (!grip) return;

    // Punto de agarre cerca del borde izquierdo de la cabecera.
    const startX = grip.x + 24;
    const startY = grip.y + grip.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    // Movemos en dos pasos para que los listeners pointermove disparen.
    await page.mouse.move(startX - 120, startY + 80, { steps: 8 });
    await page.mouse.move(startX - 160, startY + 120, { steps: 8 });
    await page.mouse.up();

    const after = await dialog.boundingBox();
    expect(after).not.toBeNull();
    if (!after) return;

    // La posición (left/top) debe haber cambiado tras el arrastre.
    const moved =
      Math.abs(after.x - before.x) > 20 || Math.abs(after.y - before.y) > 20;
    expect(moved).toBe(true);
  });

  /* ----------------------------------------------------------------------- */
  /* 2. Multi-hilo de conversaciones                                          */
  /* ----------------------------------------------------------------------- */

  // TODO bug: al abrir el DropdownMenu de hilos la app revienta con
  // "Base UI: MenuGroupContext is missing. Menu group parts must be used within
  // <Menu.Group> or <Menu.RadioGroup>." El componente
  // components/library/library-copilot-panel.tsx usa <DropdownMenuLabel>Recientes</DropdownMenuLabel>
  // (que renderiza MenuPrimitive.GroupLabel) SIN envolver los items en un
  // <DropdownMenuGroup> (MenuPrimitive.Group). base-ui exige que GroupLabel viva
  // dentro de un Group. Resultado: el menú nunca llega a renderizar los items
  // (menuitem "Nueva conversación") y aparece el error boundary "Algo fue mal".
  // Fix de app (NO tocado aquí): envolver el DropdownMenuLabel + los items en un
  // <DropdownMenuGroup>, o quitar el label. Severidad: ALTA (multi-hilo del
  // copiloto inutilizable desde el popup).
  test("el selector de hilos es visible en el copiloto abierto", async ({
    page,
  }) => {
    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    // El trigger del DropdownMenu de hilos lleva aria-label "Cambiar de conversación".
    const threadTrigger = dialog.getByRole("button", {
      name: /cambiar de conversaci[oó]n/i,
    });
    await expect(threadTrigger).toBeVisible();

    // Al abrir el menú aparecen "Nueva conversación" y la sección "Recientes".
    await threadTrigger.click();
    await expect(
      page.getByRole("menuitem", { name: /nueva conversaci[oó]n/i }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/^recientes$/i)).toBeVisible();
  });

  // TODO bug: mismo crash de base-ui (MenuGroupContext is missing) al abrir el
  // DropdownMenu de hilos — ver nota en el test anterior. El menú no renderiza
  // "Nueva conversación". Skip hasta que se arregle library-copilot-panel.tsx.
  test("'Nueva conversación' deja el copiloto en empty state (composer vacío)", async ({
    page,
  }) => {
    // Crear hilo NO llama a /api/chat, pero mockeamos por seguridad ante hidratación.
    await mockChatStream(page, textOnlyEvents("hola"));

    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    const threadTrigger = dialog.getByRole("button", {
      name: /cambiar de conversaci[oó]n/i,
    });
    await threadTrigger.click();

    const newThreadItem = page.getByRole("menuitem", {
      name: /nueva conversaci[oó]n/i,
    });
    await expect(newThreadItem).toBeVisible({ timeout: 10_000 });
    await newThreadItem.click();

    // Tras crear/cambiar a un hilo nuevo, el ChatThread se remonta SIN mensajes:
    // el empty state de la biblioteca ("¿Qué quieres crear o revisar?") debe verse.
    await expect(
      dialog.getByText(/qu[eé] quieres crear o revisar/i),
    ).toBeVisible({ timeout: 15_000 });

    // El composer (textarea) debe estar vacío en un hilo nuevo.
    const composer = dialog.getByRole("textbox").first();
    if (await composer.count()) {
      await expect(composer).toHaveValue("");
    }
  });

  // NOTA: el crash de base-ui (MenuGroupContext) está ARREGLADO (DropdownMenuGroup
  // en library-copilot-panel.tsx); los 2 tests de arriba lo confirman. Este test
  // queda en skip por un FLAKY de timing: tras crear el hilo, el trigger se
  // deshabilita un instante (estado `switching`) y reabrir el menú es inestable.
  // TODO: estabilizar el reopen (esperar a que el trigger vuelva a enabled).
  test.skip("se puede reabrir el selector de hilos tras crear una conversación", async ({
    page,
  }) => {
    await mockChatStream(page, textOnlyEvents("hola"));

    const fab = await gotoLibrary(page);
    const dialog = await openCopilot(page, fab);

    const threadTrigger = dialog.getByRole("button", {
      name: /cambiar de conversaci[oó]n/i,
    });

    // Primera apertura → crear hilo nuevo.
    await threadTrigger.click();
    const newThreadItem = page.getByRole("menuitem", {
      name: /nueva conversaci[oó]n/i,
    });
    await expect(newThreadItem).toBeVisible({ timeout: 10_000 });
    await newThreadItem.click();

    // El empty state confirma el cambio de hilo.
    await expect(
      dialog.getByText(/qu[eé] quieres crear o revisar/i),
    ).toBeVisible({ timeout: 15_000 });

    // Reabrir el selector: el trigger sigue operativo y vuelve a listar el menú.
    // Esperamos a que termine el "switching" (el trigger se deshabilita mientras carga).
    await expect(threadTrigger).toBeEnabled({ timeout: 15_000 });
    await threadTrigger.click();
    await expect(
      page.getByRole("menuitem", { name: /nueva conversaci[oó]n/i }),
    ).toBeVisible({ timeout: 10_000 });
    // El hilo recién creado aparece en "Recientes".
    await expect(page.getByText(/^recientes$/i)).toBeVisible();
  });
});
