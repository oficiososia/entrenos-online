import { test, expect, type Page } from "@playwright/test";

import { mockChatStream, mockVoiceTranscribe } from "../helpers/mocks";

/**
 * Bucle voz → guardar → mejorar → aplicar del copiloto de biblioteca.
 *
 * Tres funcionalidades, todas @auth-required y SIN coste (rutas de IA mockeadas):
 *
 *  1. VOZ → split → "Guardar pieza" (DictatePieceDialog + WorkoutSplitCard):
 *     en /library (natación, hoja del catálogo) el botón "Dictar pieza" abre un
 *     diálogo con grabador. Con la notación LIMPIA "8x100 crol Z3 c/1'45" el split
 *     parsea sin LLM. El grabador real necesita getUserMedia + MediaRecorder; lo
 *     stubbeamos vía addInitScript para que el flujo llegue a la WorkoutSplitCard.
 *  2. "Mejorar con IA" (app/(app)/library/blocks/[blockId]/page.tsx): en el detalle
 *     de una pieza de natación con peldaño base, el botón navega a ?improve=<id> y
 *     el copiloto muestra el banner "Mejorar esta pieza".
 *  3. APLICAR variación (SwimSessionCard → ApplyVariationButtons): con /api/chat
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
 * Stub de getUserMedia + MediaRecorder ANTES de cargar la página. El recorder
 * (components/voice/use-voice-recorder.ts) llama a navigator.mediaDevices
 * .getUserMedia() y crea un MediaRecorder; al hacer stop() emite un blob no
 * vacío y dispara fetch("/api/voice/transcribe"). Con este stub no hace falta
 * micrófono ni audio real: al iniciar emitimos un chunk fake y, al parar,
 * disparamos los eventos `dataavailable` + `stop` de forma síncrona.
 *
 * Se combina con `mockVoiceTranscribe`, que intercepta la ruta y devuelve la
 * transcripción fija — así el blob es irrelevante (lo descarta el mock de red).
 */
async function stubRecorder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // getUserMedia → un MediaStream con un track parable (no se usa audio real).
    const fakeTrack = {
      stop() {
        /* noop */
      },
    } as unknown as MediaStreamTrack;
    const fakeStream = {
      getTracks: () => [fakeTrack],
    } as unknown as MediaStream;

    const nav = navigator as unknown as {
      mediaDevices?: { getUserMedia?: (c: unknown) => Promise<MediaStream> };
    };
    if (!nav.mediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {},
      });
    }
    nav.mediaDevices!.getUserMedia = () => Promise.resolve(fakeStream);

    // MediaRecorder mínimo que el hook necesita: start(timeslice) → emite un
    // chunk; stop() → emite el último chunk + el evento "stop".
    class FakeMediaRecorder {
      static isTypeSupported(): boolean {
        return true;
      }
      mimeType = "audio/webm";
      state: "inactive" | "recording" = "inactive";
      private listeners: Record<string, ((ev: unknown) => void)[]> = {};
      constructor(_stream: unknown, opts?: { mimeType?: string }) {
        if (opts?.mimeType) this.mimeType = opts.mimeType;
      }
      addEventListener(type: string, cb: (ev: unknown) => void) {
        (this.listeners[type] ??= []).push(cb);
      }
      removeEventListener() {
        /* noop */
      }
      private emit(type: string, ev: unknown) {
        for (const cb of this.listeners[type] ?? []) cb(ev);
      }
      start() {
        this.state = "recording";
        // Un chunk no vacío para que el blob final tenga size > 0.
        const data = new Blob(["fake-audio"], { type: this.mimeType });
        setTimeout(() => this.emit("dataavailable", { data }), 0);
      }
      stop() {
        this.state = "inactive";
        const data = new Blob(["fake-audio-tail"], { type: this.mimeType });
        this.emit("dataavailable", { data });
        this.emit("stop", {});
      }
    }
    (
      window as unknown as { MediaRecorder: unknown }
    ).MediaRecorder = FakeMediaRecorder;
  });
}

/**
 * Abre el diálogo "Dictar pieza" de forma resiliente a la hidratación. El
 * trigger (components/library/dictate-piece-dialog.tsx) es un client component
 * cuyo onClick puede no estar cableado todavía cuando navegamos con
 * waitUntil:"commit" (el botón es visible vía SSR pero React aún no ha hidratado
 * el handler). Reintentamos el click hasta que el dialog aparezca. Devuelve el
 * role="dialog" ya visible (Base UI Dialog, etiquetado por "Dictar pieza").
 */
async function openDictateDialog(page: Page) {
  const dictateBtn = page.getByRole("button", { name: /dictar pieza/i });
  await expect(dictateBtn).toBeVisible({ timeout: 30_000 });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.first().isVisible().catch(() => false))) {
      await dictateBtn.click();
    }
    await expect(
      dialog.getByText(/^dictar pieza$/i).first(),
    ).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return dialog;
}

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

test.describe("Voz → guardar → mejorar → aplicar @auth-required @flow", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El dev server compila /library y el detalle de bloque bajo demanda (primer
  // hit lento). Margen amplio por encima del default.
  test.setTimeout(120_000);

  /* ---------------------------------------------------------------------- */
  /* 1. VOZ → split → guardar como pieza                                    */
  /* ---------------------------------------------------------------------- */

  test("Dictar pieza: el diálogo abre con su grabador y el selector de disciplina", async ({
    page,
  }) => {
    // La hoja del catálogo de natación es donde vive "Dictar pieza"
    // (app/(app)/library/page.tsx: solo en isSheet && disc === "natacion").
    await page.goto("/library?type=block&disc=natacion", {
      waitUntil: "commit",
    });

    // Diálogo abierto: título "Dictar pieza" (DialogTitle).
    const dialog = await openDictateDialog(page);

    // Fase de grabación: botón "Grabar" (RecordPhase) presente.
    await expect(
      dialog.getByRole("button", { name: /^grabar$/i }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("Dictar pieza: voz → split parseado → 'Guardar pieza' (camino determinista)", async ({
    page,
  }) => {
    // Stub del grabador (getUserMedia + MediaRecorder) ANTES de cargar la página.
    await stubRecorder(page);
    // Notación LIMPIA → splitDictatedWorkout parsea sin LLM.
    await mockVoiceTranscribe(page, { text: "8x100 crol Z3 c/1'45" });

    await page.goto("/library?type=block&disc=natacion", {
      waitUntil: "commit",
    });

    const dialog = await openDictateDialog(page);

    // Grabar → (stub emite chunk) → Detener → transcribe (mock) → fase "review".
    await dialog.getByRole("button", { name: /^grabar$/i }).click();
    const stopBtn = dialog.getByRole("button", { name: /detener/i });
    await expect(stopBtn).toBeVisible({ timeout: 10_000 });
    await stopBtn.click();

    // Fase "review": el textarea de transcripción se rellena con el mock y
    // aparece el botón "Estructurar".
    const transcript = dialog.getByLabel(/texto transcrito/i);
    await expect(transcript).toHaveValue(/8x100\s*crol\s*Z3/i, {
      timeout: 15_000,
    });
    const structureBtn = dialog.getByRole("button", { name: /estructurar/i });
    await expect(structureBtn).toBeVisible();
    await structureBtn.click();

    // Fase "split": WorkoutSplitCard. La estructura editable (NotationInput) +
    // el selector de coordenada (Zona/Objetivo/Nivel) deben aparecer.
    await expect(
      dialog.getByText(/estructura \(laps\)/i),
    ).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByLabel(/^zona$/i)).toBeVisible();
    await expect(dialog.getByLabel(/^objetivo$/i)).toBeVisible();
    await expect(dialog.getByLabel(/^nivel$/i)).toBeVisible();

    // Rellenar la coordenada mínima (Base UI Select: abrir y elegir opción).
    await dialog.getByLabel(/^zona$/i).click();
    await page.getByRole("option", { name: /^Z3$/ }).click();
    await dialog.getByLabel(/^objetivo$/i).click();
    await page.getByRole("option").first().click();
    await dialog.getByLabel(/^nivel$/i).click();
    await page.getByRole("option", { name: /^N3$/ }).click();

    // "Guardar pieza" se habilita con laps válidos + coordenada completa.
    const saveBtn = dialog.getByRole("button", { name: /guardar pieza/i });
    await expect(saveBtn).toBeEnabled({ timeout: 10_000 });
    await saveBtn.click();

    // Éxito: confirmación "Pieza guardada en el catálogo" (estado saved de la
    // card) o el toast equivalente. Defensivo: cualquiera de los dos.
    await expect(
      page.getByText(/pieza guardada en el cat[aá]logo/i).first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  /* ---------------------------------------------------------------------- */
  /* 2. "Mejorar con IA" → ?improve=<id> → banner "Mejorar esta pieza"      */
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
  /* 3. APLICAR variación: vary_swim_block → "Guardar como variación" +     */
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
