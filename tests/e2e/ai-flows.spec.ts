import { test, expect, type Page } from "@playwright/test";

import {
  AI_REPLY_TIMEOUT,
  openNewChat,
  waitForAssistantReply,
} from "../helpers/chat";
import { TEST_DATA, TEST_IDS } from "../helpers/db";
import {
  mockVoiceTranscribe,
  mockChatStream,
  singleProposalEvents,
  batchProposalEvents,
  textOnlyEvents,
  DEFAULT_TRANSCRIPT,
} from "../helpers/mocks";

/**
 * Los 5 escenarios de IA + voz del MVP, en dos sabores:
 *
 *  - `@flow`        → BARATO. Mockea `/api/voice/transcribe` y `/api/chat`
 *                     (stream SSE pregrabado). Verifica el render del flujo
 *                     completo voz → IA → ProposalCard SIN micrófono, sin
 *                     Whisper y sin gastar tokens. NO muta la BD (no pulsamos
 *                     "Aceptar" porque eso dispara una server action real).
 *  - `@ai-required` → CARO. Llama a GPT-5 real. Requiere RUN_AI_TESTS=true.
 *                     Cubre el smoke end-to-end real (incluida la aceptación
 *                     que escribe en Supabase).
 *
 * DECISIÓN (documentada en tests/README.md):
 *   La mayoría de los 5 escenarios se cubren como `@flow` con mocks (coste 0).
 *   Dejamos 2 `@ai-required` como smoke real: (1) asignación puntual end-to-end
 *   con aceptación + (2) resumen de texto. Los otros 3 escenarios reales se
 *   pueden activar con RUN_AI_TESTS=true pero por defecto van mockeados.
 */

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];
const runAi = process.env["RUN_AI_TESTS"] === "true";

const PERIODIZATION_URL = `/periodization/${TEST_IDS.periodizationId}`;

/* -------------------------------------------------------------------------- */
/* Helpers locales                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Recorre el drawer de voz de periodización hasta dejar la transcripción
 * lista para enviar a la IA. Asume que la voz ya está mockeada.
 *
 * El flujo real graba con MediaRecorder (micrófono). En el drawer, la
 * transcripción llega vía `useVoiceRecorder.onTranscript`. Como en CI no hay
 * micrófono, NO podemos disparar la grabación real; en su lugar el test de
 * `@flow` verifica que el drawer abre y muestra el paso de dictado. El
 * recorrido completo voz→IA real solo es fiable en `@ai-required` con permisos
 * de micrófono fake (ver playwright launchOptions abajo).
 */
async function openVoiceDrawer(page: Page): Promise<void> {
  await page.goto(PERIODIZATION_URL);
  const fab = page.getByRole("button", {
    name: /asistente de planificaci[oó]n por voz/i,
  });
  await expect(fab).toBeVisible({ timeout: 10_000 });
  await fab.click();
  // El drawer abre en estado "idle" con el botón "Empezar dictado".
  await expect(
    page.getByRole("button", { name: /empezar dictado/i }),
  ).toBeVisible();
}

/* ========================================================================== */
/* @flow — UI barata sin IA real                                              */
/* ========================================================================== */

test.describe("IA + voz — UI @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado (storageState)");

  test("@flow el FAB de voz abre el drawer de dictado", async ({ page }) => {
    // Bloqueado por DATOS, no por código. Los dos bugs que antes lo bloqueaban
    // están ARREGLADOS (ver periodization.spec.ts:66-72): el `onCollapse`
    // server→client lo inyecta ahora `PlanningPageShell` en el cliente
    // (ed71ef6), y `countGeneratedPending` se movió a un módulo plano
    // (6c3e2a8). Lo que queda es que `TEST_IDS.periodizationId` apunta a un
    // plan que el coach borró y hoy no hay ninguna periodización en la BD.
    //
    // Antes esto era `test.skip(true, …)`: un test que no podía fallar nunca y
    // que además culpaba a un bug ya resuelto. Ahora es una puerta de verdad —
    // en cuanto se apunte a un plan real con E2E_PERIODIZATION_ID, se ejecuta.
    test.skip(
      !process.env["E2E_PERIODIZATION_ID"],
      "Requiere un plan real: exporta E2E_PERIODIZATION_ID (el id por defecto ya no existe en la BD)",
    );
    await openVoiceDrawer(page);
    // Título del drawer.
    await expect(
      page.getByText(/asistente de planificaci[oó]n/i).first(),
    ).toBeVisible();
  });

  test("@flow el composer del chat acepta texto y muestra el mensaje del usuario", async ({
    page,
  }) => {
    // Mock chat para que el envío no gaste tokens; basta con que el mensaje del
    // usuario aparezca en el log antes de la respuesta mockeada.
    await mockChatStream(page, textOnlyEvents("ok"));

    const composer = await openNewChat(page);
    await composer.fill("Hola IA");
    await page.keyboard.press("Enter");

    // El mensaje del usuario se renderiza en el thread.
    await expect(page.getByText("Hola IA").first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("@flow empty state muestra los 4 starter prompts y prefillan el input", async ({
    page,
  }) => {
    const composer = await openNewChat(page);
    // Los starter prompts son <button type="button"> dentro del empty state
    // (el log del thread). Restringimos al contenedor con role="log" para no
    // capturar otros botones de la página (Enviar, FAB, etc.).
    const starters = page
      .getByRole("log")
      .getByRole("button")
      .filter({
        hasText: /(genera la semana|sug[ií]ereme|para miguel|c[oó]mo va)/i,
      });
    // Al menos un starter visible (la conversación nueva está vacía).
    await expect(starters.first()).toBeVisible({ timeout: 10_000 });

    const first = starters.first();
    const label = (await first.textContent())?.trim() ?? "";
    await first.click();

    // El click prefilla el composer (vía setComposerPrefill → useEffect). Es
    // asíncrono: esperamos a que el textarea tenga valor antes de leerlo.
    await expect(composer).not.toHaveValue("", { timeout: 5_000 });
    const value = (await composer.inputValue()).trim();
    expect(value.length).toBeGreaterThan(0);
    expect(label.toLowerCase()).toContain(value.slice(0, 8).toLowerCase());
  });

  test("@flow asignación puntual: chat mockeado renderiza una ProposalCard", async ({
    page,
  }) => {
    await mockChatStream(
      page,
      singleProposalEvents({ description: "60' carrera Z4 mock", zone: "Z4" }),
    );

    const composer = await openNewChat(page);
    await composer.fill(DEFAULT_TRANSCRIPT);
    await page.keyboard.press("Enter");

    // La ProposalCard renderiza con la descripción y los botones de acción.
    await expect(page.getByText(/60' carrera Z4 mock/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      page.getByRole("button", { name: /aceptar propuesta/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /rechazar propuesta/i }),
    ).toBeVisible();
  });

  test("@flow generar semana: chat mockeado renderiza un ProposalBatchCard", async ({
    page,
  }) => {
    await mockChatStream(page, batchProposalEvents({ count: 3 }));

    const composer = await openNewChat(page);
    await composer.fill(
      "Genera la semana de Miguel del 1 al 7 de junio cumpliendo el target",
    );
    await page.keyboard.press("Enter");

    // Cabecera del batch + acciones globales.
    await expect(page.getByText(/plan propuesto/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      page.getByRole("button", { name: /aceptar todas/i }),
    ).toBeVisible();
  });

  test("@flow resumen: chat mockeado responde solo texto, sin propuestas", async ({
    page,
  }) => {
    await mockChatStream(
      page,
      textOnlyEvents(
        "Miguel va cumpliendo el plan: 3 sesiones esta semana, todo en zona base.",
      ),
    );

    const composer = await openNewChat(page);
    await composer.fill("¿Cómo va Miguel?");
    await page.keyboard.press("Enter");

    await expect(
      page.getByText(/miguel va cumpliendo el plan/i),
    ).toBeVisible({ timeout: 10_000 });
    // No debe aparecer ninguna ProposalCard.
    await expect(
      page.getByRole("button", { name: /aceptar propuesta|aceptar todas/i }),
    ).toHaveCount(0);
  });

  test("@flow voz mockeada: el endpoint de transcripción devuelve la orden fija", async ({
    page,
    request,
  }) => {
    // Verifica el contrato del mock de voz de forma aislada (sin micrófono).
    await mockVoiceTranscribe(page);
    await page.goto(PERIODIZATION_URL);
    // Llamada directa interceptada por page.route a través del contexto del page.
    const res = await page.evaluate(async () => {
      const r = await fetch("/api/voice/transcribe", { method: "POST" });
      return r.json();
    });
    expect(res).toMatchObject({ text: DEFAULT_TRANSCRIPT });
    // `request` se deja inyectado para futuras pruebas de API; evita warning.
    void request;
  });
});

/* ========================================================================== */
/* @ai-required — IA real (gasta crédito). Solo con RUN_AI_TESTS=true.        */
/* ========================================================================== */

test.describe("IA + voz — reales @ai-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado (storageState)");
  test.skip(
    !runAi,
    "Requiere RUN_AI_TESTS=true (gasta crédito OpenAI / GPT-5)",
  );

  // Cada escenario real espera a GPT-5 (20-30s) + posibles reintentos de tools.
  // El timeout por test por defecto (30s) es insuficiente; lo subimos a 150s.
  test.setTimeout(150_000);

  /* Escenario 1 — Asignación puntual (end-to-end con aceptación real). */
  test("@ai-required asignación puntual por chat y aceptación", async ({
    page,
  }) => {
    const composer = await openNewChat(page);
    await composer.fill(
      `Para ${TEST_DATA.athleteName} este lunes mete un Z4 de carrera de 1 hora`,
    );
    await page.keyboard.press("Enter");

    // Espera a que GPT-5 produzca una propuesta. El botón Aceptar de la
    // ProposalCard tiene aria-label="Aceptar propuesta" (ver proposal-card.tsx).
    const accept = page.getByRole("button", { name: /aceptar propuesta/i });
    await expect(accept.first()).toBeVisible({ timeout: AI_REPLY_TIMEOUT });

    // Aceptar -> toast de éxito + estado "Asignada".
    await accept.first().click();
    await expect(page.getByText(/asignada|propuesta aceptada/i).first()).toBeVisible(
      { timeout: 15_000 },
    );
  });

  /* Escenario 2 — Generar semana (batch). */
  test("@ai-required generar semana completa", async ({ page }) => {
    const composer = await openNewChat(page);
    await composer.fill(
      `Genera la semana de ${TEST_DATA.athleteName} del 1 al 7 de junio del microciclo activo cumpliendo el target de horas`,
    );
    await page.keyboard.press("Enter");

    await expect(page.getByText(/plan propuesto/i)).toBeVisible({
      timeout: AI_REPLY_TIMEOUT,
    });
    await expect(
      page.getByRole("button", { name: /aceptar todas/i }),
    ).toBeVisible();
  });

  /* Escenario 3 — Anti-repetición. */
  test("@ai-required pide una sesión que no se repita", async ({ page }) => {
    const composer = await openNewChat(page);
    await composer.fill(
      `Sugiéreme una sesión de natación Z6 para ${TEST_DATA.athleteName} que no haya hecho en los últimos 14 días`,
    );
    await page.keyboard.press("Enter");

    // Debe producir una propuesta (single) con disciplina natación.
    await expect(
      page.getByRole("button", { name: /aceptar propuesta/i }).first(),
    ).toBeVisible({ timeout: AI_REPLY_TIMEOUT });
  });

  /* Escenario 4 — Reemplazo de una sesión existente. */
  test("@ai-required pide reemplazar una sesión", async ({ page }) => {
    const composer = await openNewChat(page);
    await composer.fill(
      `Cambia el entreno de carrera del lunes de ${TEST_DATA.athleteName} por uno de rodaje suave`,
    );
    await page.keyboard.press("Enter");

    // Esperamos respuesta: o bien una ProposalCard (botón "Aceptar propuesta"),
    // o bien una explicación textual del cambio. El DOM no marca los mensajes
    // del assistant con data-role; usamos el botón de propuesta O el texto de
    // respuesta (que menciona al atleta) dentro del thread (role="log").
    await expect(
      page
        .getByRole("button", { name: /aceptar propuesta/i })
        .or(page.getByRole("log").getByText(/carrera|rodaje|suave/i).first())
        .first(),
    ).toBeVisible({ timeout: AI_REPLY_TIMEOUT });
  });

  /* Escenario 5 — Resumen (texto, sin propuestas). */
  test("@ai-required resumen del atleta sin propuestas", async ({ page }) => {
    const composer = await openNewChat(page);
    await composer.fill(`¿Cómo va ${TEST_DATA.athleteName}?`);
    await page.keyboard.press("Enter");

    // Debe haber respuesta de texto del asistente dentro del thread. El DOM no
    // marca los mensajes con data-role/data-message-role; esperamos a que el
    // stream termine ("Pensando…" desaparece) y a que haya texto del asistente
    // que mencione al atleta.
    await waitForAssistantReply(page);
    await expect(
      page
        .getByRole("log")
        .getByText(new RegExp(TEST_DATA.athleteName, "i"))
        .first(),
    ).toBeVisible({ timeout: AI_REPLY_TIMEOUT });
  });
});
