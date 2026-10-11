/**
 * Transcripción de audio (`transcribeAudio`): primero por el AI Gateway y, si no soporta el endpoint,
 * con fallback al endpoint nativo de OpenAI.
 * Lo llama app/api/voice/transcribe/route.ts.
 */
import "server-only";

import type { TranscribeResponse } from "./voice.types";

/**
 * Transcripción de audio mediante OpenAI Whisper-1.
 *
 * Estrategia v1 (mayo 2026):
 * - Vercel AI Gateway expone `https://ai-gateway.vercel.sh/v1` con API
 *   compatible OpenAI para chat. Hoy NO documenta oficialmente
 *   `/v1/audio/transcriptions`, pero al ser un passthrough OpenAI-compatible
 *   el endpoint suele funcionar. Lo intentamos primero porque centraliza
 *   facturación y logs en el Gateway.
 * - Si el Gateway responde 404 / 405 (capacidad no soportada) y hay
 *   `OPENAI_API_KEY` configurada, hacemos fallback al endpoint nativo de
 *   OpenAI `https://api.openai.com/v1/audio/transcriptions`.
 *
 * Env vars relevantes:
 * - `AI_GATEWAY_API_KEY` (recomendado, ya usado por /api/chat).
 * - `OPENAI_API_KEY` (fallback opcional, solo si quieres puentear el Gateway).
 *
 * Doc del issue de seguimiento del soporte en Gateway:
 *   https://github.com/vercel/ai/issues/13504
 */

interface OpenAITranscriptionResponse {
  text: string;
  // verbose_json incluye duration; con response_format=json no llega.
  duration?: number;
  language?: string;
}

export interface TranscribeOptions {
  audio: Blob | File;
  /** ISO-639-1, default `es`. */
  language?: string;
  /** Pista opcional para mejorar reconocimiento de nombres/jerga. */
  prompt?: string;
  abortSignal?: AbortSignal;
}

const GATEWAY_BASE = "https://ai-gateway.vercel.sh/v1";
const OPENAI_BASE = "https://api.openai.com/v1";
const TRANSCRIPTION_PATH = "/audio/transcriptions";
const MODEL = "whisper-1";

class TranscriptionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly providerBody?: string,
  ) {
    super(message);
    this.name = "TranscriptionError";
  }
}

async function callTranscriptionEndpoint(
  baseUrl: string,
  apiKey: string,
  options: TranscribeOptions,
): Promise<Response> {
  const form = new FormData();
  // OpenAI espera campo "file" con un Blob/File. El SDK fetch nativo de Node
  // 20+ acepta Blob/File en FormData sin problema.
  const filename =
    options.audio instanceof File ? options.audio.name : "audio.webm";
  form.append("file", options.audio, filename);
  form.append("model", MODEL);
  form.append("language", options.language ?? "es");
  form.append("response_format", "json");
  if (options.prompt) {
    form.append("prompt", options.prompt);
  }

  return fetch(`${baseUrl}${TRANSCRIPTION_PATH}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: options.abortSignal,
  });
}

export async function transcribeAudio(
  options: TranscribeOptions,
): Promise<TranscribeResponse> {
  const startedAt = Date.now();
  const gatewayKey = process.env.AI_GATEWAY_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!gatewayKey && !openaiKey) {
    throw new TranscriptionError(
      "No hay credenciales configuradas. Define AI_GATEWAY_API_KEY o OPENAI_API_KEY.",
      500,
    );
  }

  // 1) Intento vía AI Gateway si tenemos clave.
  let response: Response | null = null;
  let attemptedGateway = false;

  if (gatewayKey) {
    attemptedGateway = true;
    try {
      response = await callTranscriptionEndpoint(
        GATEWAY_BASE,
        gatewayKey,
        options,
      );

      // Si el Gateway aún no soporta el endpoint, devuelve 404/405/501.
      // En ese caso, probamos fallback a OpenAI directo si está disponible.
      if (
        (response.status === 404 ||
          response.status === 405 ||
          response.status === 501) &&
        openaiKey
      ) {
        const bodyForLog = await response.text().catch(() => "");
        console.warn(
          `[voice] AI Gateway no soporta transcripción (status=${response.status}). Fallback a OpenAI directo. Body: ${bodyForLog.slice(0, 200)}`,
        );
        response = null;
      }
    } catch (err) {
      if (!openaiKey) throw err;
      console.warn(
        "[voice] AI Gateway falló, intentando OpenAI directo:",
        err instanceof Error ? err.message : String(err),
      );
      response = null;
    }
  }

  // 2) Fallback a OpenAI directo.
  if (!response && openaiKey) {
    response = await callTranscriptionEndpoint(
      OPENAI_BASE,
      openaiKey,
      options,
    );
  }

  if (!response) {
    throw new TranscriptionError(
      attemptedGateway
        ? "Gateway no soporta transcripción y no hay OPENAI_API_KEY de fallback."
        : "Sin credenciales para transcripción.",
      500,
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new TranscriptionError(
      `Transcripción falló (status=${response.status})`,
      response.status,
      body,
    );
  }

  const data = (await response.json()) as OpenAITranscriptionResponse;
  const text = (data.text ?? "").trim();

  if (!text) {
    throw new TranscriptionError(
      "El audio no contenía habla detectable.",
      422,
    );
  }

  return {
    text,
    duration_ms: Date.now() - startedAt,
  };
}

export { TranscriptionError };
