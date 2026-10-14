import { test, expect, type Page } from "@playwright/test";

import { mockChatStream } from "../helpers/mocks";

/**
 * Bucle guardar → mejorar → aplicar del copiloto de biblioteca.
 *
 * Dos funcionalidades, ambas @auth-required y SIN coste (rutas de IA mockeadas).
 * (El diálogo de dictado de piezas se retiró el 2026-10-14 y sus tests con él.)
 *
 *  1. "Mejorar con IA" (app/(app)/library/blocks/[blockId]/page.tsx): en el detalle
 *     de una pieza de natación con peldaño base, el botón navega a ?improve=<id> y
 *     el copiloto muestra el banner "Mejorar esta pieza".
 *  2. APLICAR variación (SwimSessionCard → ApplyVariationButtons): con /api/chat
 *     mockeado emitiendo un tool-output de `vary_swim_block` con `target_workout_id`,
 *     la card muestra "Guardar como variación" y "Reemplazar".
 *
 * Selectores DEFENSIVOS (getByRole/getByLabel/text regex). Lo no determinista →
 * test.skip con TODO. NUNCA ejecuta Playwright real aquí: solo se escribe.
 */

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];

/* -------------------------------------------------------------------------- */
/* Helpers locales                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Abre el copiloto flotante (FAB "Copiloto") y devuelve el contenedor del diálogo
 * del copiloto. En desktop es un role="dialog" con aria-label "Copiloto de la
 * biblioteca"; el FAB tiene aria-label "Abrir copiloto de la biblioteca".
 */
async function openFloatingCopilot(page: Page) {
  const fab = page.getByRole("button", {
    name: /abrir copiloto de la biblioteca/i,
  });
  await expect(fab).toBeVisible({ timeout: 30_000 });
  const dialog = page.getByRole("dialog", {
    name: /copiloto de la biblioteca/i,
  });
  // Carrera de hidratación: components/library/floating-copilot.tsx lee
  // localStorage en un effect post-montaje y, en ese mismo effect, hace
  // setOpen(storedOpen) (= false en contexto limpio). Si el click del FAB
  // (setOpen(true)) ocurre ANTES de ese effect, queda pisado y el popup no abre.
  // Reintentamos el click hasta que el dialog aparezca (defensivo, sin tocar app).
  await expect(async () => {
    if (!(await dialog.isVisible().catch(() => false))) {
      await fab.click();
    }
    await expect(dialog).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return dialog;
}

/* -------------------------------------------------------------------------- */
/* Fixture INLINE: tool-output de vary_swim_block (REFERENCIA→MODIFICACIÓN)    */
/* -------------------------------------------------------------------------- */

/**
 * Shape de `vary_swim_block` (lib/ai/swim-tools.ts) que el cliente parsea en
 * components/chat/chat-message.tsx → parseSwimSession/parseSwimApplyTarget. Para
 * que la SwimSessionCard muestre "Guardar como variación" / "Reemplazar"
 * (ApplyVariationButtons) basta con: `target_workout_id` (entero > 0),
 * `proposed_structure` (objeto) y `description`/`proposed_text` (string), además
 * de `segments` (array). El resto es relleno realista.
 */
function varySwimBlockOutput(targetWorkoutId = 4242): Record<string, unknown> {
  const proposedStructure = {
    version: 1,
    pool_length_m: 25,
    steps: [
      {
        type: "set",
        repeat: 8,
        distance_m: 100,
        stroke: "crol",
        mode: "nado",
        equipment: ["palas", "pull_buoy"],
        zone: "Z3",
        rest_s: 20,
      },
    ],
  };
  return {
    persisted: false,
    discipline: "natacion",
    granularity: "block",
    role: "main",
    focus: "posición con palas y pull-buoy",
    base_workout_id: targetWorkoutId,
    // Clave para ApplyVariationButtons: entreno REFERENCIADO.
    target_workout_id: targetWorkoutId,
    target_structure_status: "parsed",
    zone_code: "Z3",
    objective_code: "desarrollo_progresion",
    level_n: 3,
    pool_length_m: 25,
    proposed_structure: proposedStructure,
    proposed_text: "8x100 crol Z3 c/1'45 con palas + pull-buoy",
    description: "8x100 crol Z3 c/1'45 con palas + pull-buoy",
    segments: [
      {
        role: "main",
        text: "8x100 crol Z3 c/1'45",
        stroke: "crol",
        mode: "nado",
        equipment: ["palas", "pull_buoy"],
        note: null,
      },
    ],
    rationale: "Mantiene la serie principal y añade palas para la tracción.",
    total_volume_m: 1600,
    citations: [],
    warnings: null,
  };
}

/**
 * Eventos SSE (UIMessageStream) con un tool-output de `vary_swim_block`. Mismo
 * formato que los builders de tests/helpers/mocks.ts (no los editamos: los
 * replicamos inline para este tool concreto).
 */
function varySwimBlockEvents(
  targetWorkoutId = 4242,
  assistantText = "Aquí tienes la variación con palas y pull-buoy.",
): object[] {
  const toolCallId = "call-vary-block-1";
  return [
    { type: "text-start", id: "txt-1" },
    { type: "text-delta", id: "txt-1", delta: assistantText },
    { type: "text-end", id: "txt-1" },
    {
      type: "tool-input-start",
      toolCallId,
      toolName: "vary_swim_block",
    },
    {
      type: "tool-input-available",
      toolCallId,
      toolName: "vary_swim_block",
      input: {},
    },
    {
      type: "tool-output-available",
      toolCallId,
      toolName: "vary_swim_block",
      output: varySwimBlockOutput(targetWorkoutId),
    },
    { type: "finish" },
  ];
}

/* -------------------------------------------------------------------------- */
/* Suite                                                                       */
/* -------------------------------------------------------------------------- */

test.describe("Guardar → mejorar → aplicar @auth-required @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El dev server compila /library y el detalle de bloque bajo demanda (primer
  // hit lento). Margen amplio por encima del default.
  test.setTimeout(120_000);

  /* ---------------------------------------------------------------------- */
  /* 1. "Mejorar con IA" → ?improve=<id> → banner "Mejorar esta pieza"      */
  /* ---------------------------------------------------------------------- */

  // El botón "Mejorar con IA" solo existe en el detalle de una pieza de NATACIÓN
  // con peldaño base. No tenemos un blockId de natación confirmado en TEST_DATA
  // (TEST_IDS son de periodización/atleta), y navegar por la hoja del catálogo
  // hasta una pieza concreta es frágil bajo el dev server.
  //
  // Antes esto era un `test.skip("…", fn)` de declaración: el cuerpo no se
  // ejecutaba NUNCA, así que la puerta condicional de abajo era código muerto y
  // el test no podía fallar ni aunque se sembrara el dato. Ahora la puerta
  // manda — sin `E2E_SWIM_BLOCK_ID` se omite igual que antes, y con él se corre.
  test("Mejorar con IA navega a ?improve= y abre el banner del copiloto", async ({
    page,
  }) => {
    // Una pieza de natación con peldaño base (workouts.variation_index inicial)
    // confirmada en el entorno de prueba.
    const blockId = process.env["E2E_SWIM_BLOCK_ID"];
    test.skip(!blockId, "Falta E2E_SWIM_BLOCK_ID (pieza de natación con base)");

    await page.goto(`/library/blocks/${blockId}`, { waitUntil: "commit" });

    const improveBtn = page.getByRole("link", { name: /mejorar con ia/i });
    await expect(improveBtn).toBeVisible({ timeout: 30_000 });
    await improveBtn.click();

    // La URL pasa a contener ?improve=<workoutId>.
    await expect(page).toHaveURL(/improve=\d+/);

    // El copiloto (flotante en desktop) se abre por openSignal y muestra el
    // banner "Mejorar esta pieza".
    await expect(
      page.getByText(/mejorar esta pieza/i).first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  /* ---------------------------------------------------------------------- */
  /* 2. APLICAR variación: vary_swim_block → "Guardar como variación" +     */
  /*    "Reemplazar" (ApplyVariationButtons)                                */
  /* ---------------------------------------------------------------------- */

  test("Aplicar variación: vary_swim_block muestra 'Guardar como variación' y 'Reemplazar'", async ({
    page,
  }) => {
    // /api/chat mockeado: emite el tool-output de vary_swim_block con
    // target_workout_id → la SwimSessionCard ofrece aplicar la variación.
    await mockChatStream(page, varySwimBlockEvents(4242));

    // En natación para que el copiloto quede en contexto de natación (no afecta
    // al mock, pero mantiene coherencia de la card de natación).
    await page.goto("/library?type=block&disc=natacion", {
      waitUntil: "commit",
    });

    const dialog = await openFloatingCopilot(page);

    // Composer del chat (ChatComposer): placeholder "Pregúntame por workouts…".
    const composer = dialog.getByPlaceholder(/pregúntame/i);
    await expect(composer).toBeVisible({ timeout: 15_000 });
    await composer.fill(
      "Haz una variación de este entreno con palas y pull-buoy.",
    );
    // Enviar (botón aria-label "Enviar") o Enter.
    const sendBtn = dialog.getByRole("button", { name: /^enviar$/i });
    if (await sendBtn.isVisible().catch(() => false)) {
      await sendBtn.click();
    } else {
      await composer.press("Enter");
    }

    // Tras el stream mockeado, la SwimSessionCard se renderiza con los dos
    // botones de aplicación. No hacemos click (no persistimos): solo afirmamos
    // que existen.
    await expect(
      dialog.getByRole("button", { name: /guardar como variación/i }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      dialog.getByRole("button", { name: /^reemplazar$/i }),
    ).toBeVisible({ timeout: 10_000 });
  });
});
