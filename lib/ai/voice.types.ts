/**
 * Tipos compartidos cliente/servidor para el endpoint de transcripción.
 *
 * Este módulo NO es server-only — puede importarse desde componentes
 * cliente para tipar la respuesta del fetch a `/api/voice/transcribe`.
 */

export interface TranscribeResponse {
  text: string;
  duration_ms: number;
}

export interface TranscribeErrorResponse {
  error: string;
  code?:
    | "unauthorized"
    | "forbidden"
    | "invalid_audio_type"
    | "audio_too_large"
    | "audio_too_long"
    | "rate_limited"
    | "transcription_failed"
    | "missing_audio"
    | "internal_error";
  retryAfterMs?: number;
}

export const ALLOWED_AUDIO_MIME_TYPES = [
  "audio/webm",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mp3",
  "audio/mpeg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/ogg",
  "audio/ogg; codecs=opus",
] as const;

export type AllowedAudioMimeType = (typeof ALLOWED_AUDIO_MIME_TYPES)[number];

/** Whisper-1 acepta hasta 25 MB. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

/** Cap defensivo de duración (Whisper no impone duración exacta pero queremos
 *  evitar audios de varios minutos costosos). */
export const MAX_AUDIO_DURATION_MS = 60_000;
