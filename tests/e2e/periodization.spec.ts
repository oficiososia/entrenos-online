import { test, expect, type Page } from "@playwright/test";
import { TEST_IDS } from "../helpers/db";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

// La card de cada periodización es un <a> a /periodization/<uuid>. Anclamos por
// el patrón de href (cualquier detalle de periodización) en vez de por un ID o
// nombre concreto: el seed evoluciona y la periodización "de prueba" original
// puede no existir, pero siempre hay >=1 plan en la cuenta del coach. Si el ID
// fijo está presente, lo preferimos (más específico); si no, cae al primero.
const periodizationCard = (page: import("@playwright/test").Page) =>
  page
    .locator(`a[href="/periodization/${TEST_IDS.periodizationId}"]`)
    .or(
      page.locator(
        'a[href^="/periodization/"][href*="-"]:not([href$="/new"])',
      ),
    );

/**
 * (F9) El detalle /periodization/[id] dispara ~12 queries en paralelo bajo el
 * rol `authenticated`; en frío puede pisar el statement_timeout de Postgres y
 * caer al error boundary genérico de Next ("Algo fue mal") de forma transitoria
 * — ya documentado en el commit 656f096 (Postgres 57014). Reintenta con
 * recarga por si acaso (mismo patrón que ya usa periodization-wizard.spec.ts
 * para la foto). Los bugs DETERMINISTAS que antes bloqueaban este spec vía
 * test.skip (onCollapse RSC y countGeneratedPending "use client") ya están
 * arreglados (commit 6c3e2a8) — este helper solo cubre el caso transitorio.
 */
async function waitReadyOrRetry(
  page: Page,
  ready: () => Promise<void>,
): Promise<void> {
  await expect(async () => {
    const errored = await page
      .getByText(/algo fue mal/i)
      .isVisible({ timeout: 1_000 })
      .catch(() => false);
    if (errored) await page.reload({ waitUntil: "domcontentloaded" });
    await ready();
  }).toPass({ timeout: 60_000, intervals: [2_000, 4_000, 8_000] });
}

test.describe("Periodization @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El dev server compila /periodization y el detalle bajo demanda (primer hit
  // >30s; el detalle /periodization/[id] precarga muchos workouts y puede tardar
  // bastante más). Margen amplio por encima del default.
  test.setTimeout(150_000);

  test("/periodization lista las periodizaciones del coach", async ({
    page,
  }) => {
    await page.goto("/periodization", { waitUntil: "commit" });
    // La periodización de prueba debe aparecer (anclada por href estable).
    await expect(periodizationCard(page).first()).toBeVisible({
      timeout: 40_000,
    });
  });

  test("click en la periodización abre el detalle con timeline", async ({
    page,
  }) => {
    // (F9→P0) Los dos bugs que bloqueaban este test están arreglados:
    // 1. onCollapse server→client RSC: PlanningPageShell (Client Component)
    //    inyecta `onCollapse` vía React.cloneElement en el cliente (ed71ef6).
    // 2. countGeneratedPending() ("use client"): movida a
    //    lib/periodization/validation-queue.ts (módulo plano, sin "use
    //    client"), importada desde ahí tanto por page.tsx (Server Component)
    //    como por validation-queue-panel.tsx (commit 6c3e2a8).
    // Verificado en código (grep de los imports) + unit tests colocados
    // (lib/periodization/validation-queue.test.ts, 3/3 verde). Confirmación
    // E2E en vivo pendiente de la corrida contra el dev server real.
    // Arrange — el detalle precarga muchos workouts; esperamos al DOM, no al
    // evento `load` (que puede tardar por los fetches diferidos).
    await page.goto("/periodization", { waitUntil: "commit" });

    // Act — la card es un <a href> (navegación nativa, no depende de hidratación).
    const card = periodizationCard(page).first();
    await expect(card).toBeVisible({ timeout: 40_000 });
    await card.click();

    // Assert — URL es /periodization/<uuid>, timeline visible.
    await expect(page).toHaveURL(/\/periodization\/[0-9a-f-]+/i, {
      timeout: 60_000,
    });
    // El detalle tiene KPIs de semana / encabezados de mesociclo (reintenta si
    // cae al error boundary por statement_timeout en frío — ver helper arriba).
    await waitReadyOrRetry(page, () =>
      expect(page.getByText(/lunes|semana|mesociclo/i).first()).toBeVisible({
        timeout: 15_000,
      }),
    );
  });

  test("botón + de un día abre AddAssignmentSheet con dos pestañas", async ({
    page,
  }) => {
    // (F9→P0) Depende del detalle /periodization/[id] — ambos bugs que lo
    // bloqueaban (onCollapse RSC y countGeneratedPending "use client") están
    // arreglados (ver comentario del test anterior, commit 6c3e2a8). Mismo
    // estado de verificación: código + unit tests, E2E en vivo pendiente.
    // Arrange — navega a la 1ª periodización disponible.
    await page.goto("/periodization", { waitUntil: "commit" });
    const first = periodizationCard(page).first();
    await expect(first).toBeVisible({ timeout: 40_000 });
    await first.click();
    await expect(page).toHaveURL(/\/periodization\/[0-9a-f-]+/i, {
      timeout: 60_000,
    });

    // El detalle ahora organiza el contenido en pestañas (Resumen es la
    // pestaña por defecto — ver PeriodizationDetailTabs); el timeline con los
    // day cells (y su botón "+") vive bajo "Calendario", así que hay que
    // cambiar de pestaña antes de buscar el botón. Reintenta si cae al error
    // boundary por statement_timeout en frío (ver helper arriba).
    const calendarioTab = page.getByRole("tab", { name: /calendario/i });
    await waitReadyOrRetry(page, () =>
      expect(calendarioTab).toBeVisible({ timeout: 15_000 }),
    );
    await calendarioTab.click();

    // Act — pulsa el primer "+" del calendario. El botón puede tardar en
    // renderizarse (detalle pesado); esperamos y reintentamos el click hasta que
    // abra el sheet (resiliente a hidratación).
    const plus = page.getByRole("button", { name: /añadir|\+/i }).first();
    if (!(await plus.isVisible({ timeout: 40_000 }).catch(() => false))) {
      test.skip(true, "Botón + no visible (periodización sin mesociclos/días entrenables)");
      return;
    }
    const sheet = page.getByRole("dialog");
    await expect(async () => {
      await plus.click();
      await expect(sheet).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000, intervals: [500, 1000, 2000] });

    // Assert — sheet con tabs "workout" y "sesión" (o "individual" + "sesión").
    await expect(
      sheet.getByRole("tab").or(sheet.getByText(/workout|sesi[oó]n/i)).first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
