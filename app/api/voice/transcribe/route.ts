/**
 * POST /api/voice/transcribe: recibe un audio, lo transcribe con `transcribeAudio`
 * (lib/ai/voice), registra el uso de IA y guarda la transcripción en
 * `ai_voice_transcripts` si la tabla existe. Declara `maxDuration` de 60 s.
 *
 * Lo llama por fetch components/voice/use-voice-recorder.ts.
 */

import { NextResponse } from "next/server";

import { getCurrentCoach, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { respuestaSiCuotaAgotada } from "@/lib/ai/cuota";
import { transcribeAudio, TranscriptionError } from "@/lib/ai/voice";
import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_AUDIO_BYTES,
  type AllowedAudioMimeType,
  type TranscribeErrorResponse,
  type TranscribeResponse,
} from "@/lib/ai/voice.types";
import { checkRateLimit } from "@/lib/rate-limit";
import { logEvent } from "@/lib/logger";
import { recordAiUsage } from "@/lib/ai/usage-recorder";

// 60s debería sobrar para 60s de audio + RTT.
export const maxDuration = 60;

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isAllowedMime(value: string): value is AllowedAudioMimeType {
  return (ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(value);
}

function errorResponse(
  body: TranscribeErrorResponse,
  status: number,
  extraHeaders?: HeadersInit,
): NextResponse<TranscribeErrorResponse> {
  return NextResponse.json(body, { status, headers: extraHeaders });
}

export async function POST(
  req: Request,
): Promise<NextResponse<TranscribeResponse | TranscribeErrorResponse>> {
  const startedAt = Date.now();
  // 1) Auth.
  const user = await getCurrentUser();
  if (!user) {
    return errorResponse(
      { error: "No autenticado.", code: "unauthorized" },
      401,
    );
  }
  // Solo entrenadores (auditoría oct-2026, A3): un atleta no gasta la IA de voz.
  if (!(await getCurrentCoach())) {
    return errorResponse(
      { error: "Solo para entrenadores.", code: "forbidden" },
      403,
    );
  }

  // Cuota PERSISTENTE por entrenador, leída de `ai_usage` (auditoría 13-dic, M1).
  const cuotaAgotada = await respuestaSiCuotaAgotada(await createClient(), user.id);
  if (cuotaAgotada) return cuotaAgotada;

  logEvent({
    event: "voice.transcribe.start",
    user_id: user.id,
    status: "ok",
  });

  // 2) Rate limit per-user.
  const rl = checkRateLimit(
    `${user.id}:voice`,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((rl.retryAfterMs ?? 1000) / 1000),
    );
    logEvent({
      event: "voice.transcribe.end",
      level: "warn",
      user_id: user.id,
      status: "rate_limited",
      duration_ms: Date.now() - startedAt,
    });
    return errorResponse(
      {
        error: "Demasiadas peticiones. Espera un momento.",
        code: "rate_limited",
        retryAfterMs: rl.retryAfterMs,
      },
      429,
      { "Retry-After": String(retryAfterSec) },
    );
  }

  // 3) Parse multipart.
  let form: FormData;
  try {
    form = await req.formData();
  } catch (err) {
    console.error("[/api/voice/transcribe] formData parse error:", err);
    return errorResponse(
      { error: "Body inválido (se esperaba multipart/form-data).", code: "missing_audio" },
      400,
    );
  }

  const audioField = form.get("audio");
  if (!(audioField instanceof Blob)) {
    return errorResponse(
      { error: "Falta el campo `audio`.", code: "missing_audio" },
      400,
    );
  }

  // 4) Validaciones de audio.
  const mime = (audioField.type || "").toLowerCase();
  // Algunos navegadores incluyen el codec (ej. "audio/webm;codecs=opus").
  // Normalizamos cortando por `;`.
  const baseMime = mime.split(";")[0]?.trim() ?? "";
  if (!isAllowedMime(baseMime) && !isAllowedMime(mime)) {
    return errorResponse(
      {
        error: `Tipo de audio no soportado: ${mime || "desconocido"}.`,
        code: "invalid_audio_type",
      },
      415,
    );
  }

  if (audioField.size > MAX_AUDIO_BYTES) {
    return errorResponse(
      {
        error: `El audio supera el máximo permitido (${Math.round(
          MAX_AUDIO_BYTES / 1024 / 1024,
        )} MB).`,
        code: "audio_too_large",
      },
      413,
    );
  }

  if (audioField.size === 0) {
    return errorResponse(
      { error: "Audio vacío.", code: "missing_audio" },
      400,
    );
  }

  // Nota sobre duración: no podemos validar duración exacta sin parsear el
  // contenedor. Cap defensivo: rechazamos archivos enormes con el límite de
  // bytes; la duración real se validará en el cliente (MediaRecorder) y por
  // Whisper que rechaza audios excesivamente largos.

  // 5) Opcional: conversation_id.
  const conversationIdRaw = form.get("conversation_id");
  let conversationId: string | null = null;
  if (typeof conversationIdRaw === "string" && conversationIdRaw.length > 0) {
    if (!UUID_RE.test(conversationIdRaw)) {
      return errorResponse(
        { error: "conversation_id no es un UUID válido.", code: "missing_audio" },
        400,
      );
    }
    conversationId = conversationIdRaw;
  }

  // 6) Transcribir.
  let result: TranscribeResponse;
  try {
    result = await transcribeAudio({
      audio: audioField,
      language: "es",
    });
  } catch (err) {
    if (err instanceof TranscriptionError) {
      console.error(
        `[/api/voice/transcribe] TranscriptionError status=${err.status}:`,
        err.message,
        err.providerBody?.slice(0, 500),
      );
      // 422 = audio sin habla, 5xx = fallo del proveedor.
      const status = err.status === 422 ? 422 : 502;
      logEvent({
        event: "voice.transcribe.end",
        level: "error",
        user_id: user.id,
        status: status === 422 ? "no_speech" : "provider_error",
        duration_ms: Date.now() - startedAt,
        bytes: audioField.size,
        provider_status: err.status,
      });
      return errorResponse(
        {
          error:
            err.status === 422
              ? "No se detectó habla en el audio."
              : "El servicio de transcripción no respondió correctamente.",
          code: "transcription_failed",
        },
        status,
      );
    }
    console.error("[/api/voice/transcribe] unexpected error:", err);
    logEvent({
      event: "voice.transcribe.end",
      level: "error",
      user_id: user.id,
      status: "error",
      duration_ms: Date.now() - startedAt,
      bytes: audioField.size,
      error: err instanceof Error ? err.message : String(err),
    });
    return errorResponse(
      { error: "Error interno al transcribir.", code: "internal_error" },
      500,
    );
  }

  // 7) Persistir en ai_voice_transcripts. Si la tabla no existe (F1 atrasada)
  //    o RLS bloquea, log warning pero NO fallar la request.
  try {
    const supabase = await createClient();
    const { error: insertErr } = await supabase
      .from("ai_voice_transcripts")
      .insert({
        user_id: user.id,
        conversation_id: conversationId,
        duration_ms: result.duration_ms,
        text: result.text,
      });
    if (insertErr) {
      // Si el code es 42P01 (relation does not exist), avisamos pero seguimos.
      console.warn(
        "[/api/voice/transcribe] no se pudo guardar transcripción:",
        insertErr.message,
      );
    }

    // Registro de coste Whisper (best-effort): el precio por minuto lo aplica
    // `recordAiUsage` a partir de `audioDurationMs`.
    const durationMs = result.duration_ms ?? 0;
    if (durationMs > 0) {
      await recordAiUsage({
        task: "voice_transcription",
        audioDurationMs: durationMs,
        conversationId,
        metadata: { bytes: audioField.size },
        // Cast: la interfaz mínima del helper no admite el cliente tipado.
        supabase: supabase,
        userId: user.id,
      });
    }
  } catch (err) {
    console.warn(
      "[/api/voice/transcribe] error al persistir transcripción:",
      err instanceof Error ? err.message : String(err),
    );
  }

  logEvent({
    event: "voice.transcribe.end",
    user_id: user.id,
    conv_id: conversationId,
    status: "ok",
    duration_ms: Date.now() - startedAt,
    bytes: audioField.size,
    audio_duration_ms: result.duration_ms ?? null,
    text_len: result.text.length,
  });

  return NextResponse.json(result, { status: 200 });
}
