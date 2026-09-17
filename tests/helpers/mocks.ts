import type { Page, Route } from "@playwright/test";

/**
 * Mocks de red para tests E2E baratos (@flow).
 *
 * Permiten testear el flujo voz → IA → propuesta SIN micrófono, sin Whisper y
 * sin gastar tokens de GPT-5:
 *
 *  - `mockVoiceTranscribe`  → intercepta `POST /api/voice/transcribe` y
 *    devuelve una transcripción fija. Evita Whisper real.
 *  - `mockChatStream`       → intercepta `POST /api/chat` y devuelve un
 *    UIMessageStream SSE pregrabado (texto + tool-output) idéntico en forma al
 *    que produce `streamText().toUIMessageStreamResponse()`. Evita GPT-5.
 *
 * El parser cliente (`lib/chat/sse-client.ts` y `chat-thread.tsx`) consume
 * eventos SSE `data: {json}\n\n`. Reproducimos exactamente ese formato.
 */

/* -------------------------------------------------------------------------- */
/* Voz                                                                         */
/* -------------------------------------------------------------------------- */

export const DEFAULT_TRANSCRIPT =
  "Para Miguel este lunes mete un Z4 de carrera de una hora";

export interface VoiceMockOptions {
  text?: string;
  durationMs?: number;
}

/**
 * Intercepta la transcripción de voz. Devuelve `{ text, duration_ms }`, el
 * mismo shape que `TranscribeResponse`.
 */
export async function mockVoiceTranscribe(
  page: Page,
  opts: VoiceMockOptions = {},
): Promise<void> {
  const body = JSON.stringify({
    text: opts.text ?? DEFAULT_TRANSCRIPT,
    duration_ms: opts.durationMs ?? 3200,
  });
  await page.route("**/api/voice/transcribe", async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body,
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Chat SSE                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Construye el cuerpo SSE de un UIMessageStream. Cada evento es una línea
 * `data: <json>\n\n`. El stream termina con `data: [DONE]\n\n`.
 */
export function buildUiMessageStream(events: ReadonlyArray<object>): string {
  const lines = events.map((e) => `data: ${JSON.stringify(e)}\n\n`);
  lines.push("data: [DONE]\n\n");
  return lines.join("");
}

/** Eventos de un texto simple (sin tools). */
export function textOnlyEvents(text: string): object[] {
  const id = "txt-1";
  return [
    { type: "text-start", id },
    { type: "text-delta", id, delta: text },
    { type: "text-end", id },
    { type: "finish" },
  ];
}

/** Payload de un `propose_assignment` (propuesta individual). */
export interface SingleProposalFixture {
  proposalId?: string;
  scheduledDate?: string;
  workoutId?: number;
  description?: string;
  discipline?: string;
  zone?: string;
  level?: number;
  durationSeconds?: number;
  rationale?: string;
}

export function singleProposalOutput(
  fx: SingleProposalFixture = {},
): Record<string, unknown> {
  return {
    proposal_id: fx.proposalId ?? "11111111-1111-4111-8111-111111111111",
    scheduled_date: fx.scheduledDate ?? "2026-06-01",
    rationale: fx.rationale ?? "Encaja con el target de la fase.",
    workout_summary: {
      id: fx.workoutId ?? 4242,
      description:
        fx.description ?? "60' carrera Z4\nProgresivo, mantener cadencia.",
      discipline: fx.discipline ?? "carrera",
      zone: fx.zone ?? "Z4",
      objective: "umbral",
      level: fx.level ?? 3,
      variation_index: 1,
      target_duration_seconds: fx.durationSeconds ?? 3600,
      target_volume_meters: null,
    },
  };
}

/** Eventos SSE para una propuesta individual (texto + tool propose_assignment). */
export function singleProposalEvents(
  fx: SingleProposalFixture = {},
  assistantText = "He preparado esta propuesta para Miguel.",
): object[] {
  const toolCallId = "call-single-1";
  return [
    { type: "text-start", id: "txt-1" },
    { type: "text-delta", id: "txt-1", delta: assistantText },
    { type: "text-end", id: "txt-1" },
    {
      type: "tool-input-start",
      toolCallId,
      toolName: "propose_assignment",
    },
    {
      type: "tool-input-available",
      toolCallId,
      toolName: "propose_assignment",
      input: {},
    },
    {
      type: "tool-output-available",
      toolCallId,
      toolName: "propose_assignment",
      output: singleProposalOutput(fx),
    },
    { type: "finish" },
  ];
}

/** Payload de un `propose_microcycle_plan` (batch de N sesiones). */
export interface BatchProposalFixture {
  batchId?: string;
  count?: number;
  startDate?: string;
  hoursTotal?: number;
}

export function batchProposalOutput(
  fx: BatchProposalFixture = {},
): Record<string, unknown> {
  const count = fx.count ?? 3;
  const start = new Date(`${fx.startDate ?? "2026-06-01"}T00:00:00`);
  const proposals = Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return {
      proposal_id: `22222222-2222-4222-8222-${String(i).padStart(12, "0")}`,
      scheduled_date: d.toISOString().slice(0, 10),
      workout_id: 5000 + i,
      rationale: `Sesión ${i + 1} del microciclo.`,
      workout_summary: {
        id: 5000 + i,
        description: `Sesión ${i + 1}\nBloque principal según fase.`,
        discipline: i % 2 === 0 ? "carrera" : "natacion",
        zone: "Z2",
        objective: "base",
        level: 3,
        variation_index: 1,
        target_duration_seconds: 3600,
        target_volume_meters: null,
      },
    };
  });
  return {
    batch_id: fx.batchId ?? "33333333-3333-4333-8333-333333333333",
    proposals,
    hours_total: fx.hoursTotal ?? count,
    distribution_by_discipline: { carrera: 2, natacion: 1 },
    notes: "Plan generado cumpliendo el target de horas.",
    warnings: null,
  };
}

/** Eventos SSE para un plan semanal (texto + tool propose_microcycle_plan). */
export function batchProposalEvents(
  fx: BatchProposalFixture = {},
  assistantText = "Aquí tienes el plan de la semana.",
): object[] {
  const toolCallId = "call-batch-1";
  return [
    { type: "text-start", id: "txt-1" },
    { type: "text-delta", id: "txt-1", delta: assistantText },
    { type: "text-end", id: "txt-1" },
    {
      type: "tool-input-start",
      toolCallId,
      toolName: "propose_microcycle_plan",
    },
    {
      type: "tool-input-available",
      toolCallId,
      toolName: "propose_microcycle_plan",
      input: {},
    },
    {
      type: "tool-output-available",
      toolCallId,
      toolName: "propose_microcycle_plan",
      output: batchProposalOutput(fx),
    },
    { type: "finish" },
  ];
}

/* -------------------------------------------------------------------------- */
/* Dobles del STREAM QUE SE CORTA                                              */
/* -------------------------------------------------------------------------- */

/**
 * EL STREAM DEL 2026-08-27: una tool anunciada que nunca devuelve.
 *
 * El servidor emite `tool-input-start` + `tool-input-available` —el chip
 * «Ejecutando <tool>…» ya está en pantalla con su contador— y ahí **se corta**:
 * ni `tool-output-available`, ni `finish`, ni `[DONE]`. Es lo que pasa cuando
 * la función muere en su `maxDuration` (en producción ni siquiera deja fila en
 * `ai_usage`), y es lo que dejaba el spinner girando para siempre.
 *
 * Con la IA sin crédito este doble es la ÚNICA forma de ejercitar ese camino;
 * la forma de los eventos es exactamente la del stream real.
 */
export function toolSinRespuestaEvents(
  toolName = "grow_cell_matrix",
  textoPrevio?: string,
): object[] {
  const eventos: object[] = [];
  if (textoPrevio) {
    eventos.push(
      { type: "text-start", id: "txt-1" },
      { type: "text-delta", id: "txt-1", delta: textoPrevio },
      { type: "text-end", id: "txt-1" },
    );
  }
  eventos.push(
    { type: "tool-input-start", toolCallId: "call-colgada", toolName },
    {
      type: "tool-input-available",
      toolCallId: "call-colgada",
      toolName,
      input: {},
    },
  );
  // Y NADA MÁS. Ese silencio es el defecto.
  return eventos;
}

/**
 * Intercepta `POST /api/chat` y responde con un stream que **se corta**: sin
 * `finish` y sin el `[DONE]` que cierra limpiamente. `mockChatStream` siempre
 * añade ese `[DONE]`, así que hace falta un doble aparte para reproducir un
 * corte de verdad.
 */
export async function mockChatStreamCortado(
  page: Page,
  events: ReadonlyArray<object>,
): Promise<void> {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  await page.route("**/api/chat", async (route: Route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
      },
      body,
    });
  });
}

/**
 * Intercepta `POST /api/chat` y NO contesta durante `retenerMs`.
 *
 * Reproduce el turno que está en marcha: el hilo en `streaming`, el botón
 * «Detener» disponible. Sirve para probar qué pasa cuando el coach lo pulsa
 * — que hasta hoy era: nada visible.
 */
export async function mockChatStreamColgado(
  page: Page,
  retenerMs = 30_000,
): Promise<void> {
  await page.route("**/api/chat", async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, retenerMs));
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8" },
      body: "data: [DONE]\n\n",
    });
  });
}

/**
 * Intercepta `POST /api/chat` y responde con un stream SSE pregrabado.
 * Pasa la lista de eventos UIMessageStream (usa los builders de arriba).
 */
export async function mockChatStream(
  page: Page,
  events: ReadonlyArray<object>,
): Promise<void> {
  const body = buildUiMessageStream(events);
  await page.route("**/api/chat", async (route: Route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        connection: "keep-alive",
      },
      body,
    });
  });
}
