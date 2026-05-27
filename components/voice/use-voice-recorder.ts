"use client";

import * as React from "react";

import type {
  TranscribeErrorResponse,
  TranscribeResponse,
} from "@/lib/ai/voice.types";
import { MAX_AUDIO_DURATION_MS } from "@/lib/ai/voice.types";

/* -------------------------------------------------------------------------- */
/* Public types                                                                */
/* -------------------------------------------------------------------------- */

export type RecorderState =
  | "idle"
  | "requesting-permission"
  | "recording"
  | "stopping"
  | "transcribing"
  | "ready"
  | "error";

export interface UseVoiceRecorderOptions {
  conversationId?: string;
  /** Auto-stop después de N ms grabando. Default 60_000. */
  maxDurationMs?: number;
  /** Detectar silencio (RMS) y auto-stop tras N ms. Default desactivado. */
  silenceTimeoutMs?: number;
  /** Llamado cuando la transcripción es exitosa. */
  onTranscript?: (text: string) => void;
  /** Llamado cuando hay un error (texto en ES). */
  onError?: (message: string) => void;
}

export interface UseVoiceRecorderResult {
  state: RecorderState;
  /** ms transcurridos desde que empezó a grabar. 0 si no está grabando. */
  elapsedMs: number;
  /** Texto transcrito cuando `state === "ready"`. */
  transcript: string | null;
  /** Último mensaje de error en ES. */
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
  cancel: () => void;
  reset: () => void;
}

/* -------------------------------------------------------------------------- */
/* MIME detection with Safari fallback                                         */
/* -------------------------------------------------------------------------- */

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mpeg",
] as const;

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // Some browsers throw if mime is malformed — skip.
    }
  }
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* Error message helpers                                                       */
/* -------------------------------------------------------------------------- */

function permissionErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") {
      return "Permiso de micrófono denegado. Habilítalo en el navegador.";
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return "No hemos encontrado ningún micrófono.";
    }
    if (err.name === "NotReadableError") {
      return "El micrófono está en uso por otra aplicación.";
    }
  }
  return "No hemos podido acceder al micrófono.";
}

function transcribeErrorMessage(
  status: number,
  body: TranscribeErrorResponse | null,
): string {
  if (body?.code === "unauthorized" || status === 401) {
    return "Tu sesión ha caducado. Vuelve a iniciar sesión.";
  }
  if (body?.code === "missing_audio") {
    return "No hemos podido capturar audio.";
  }
  if (body?.code === "audio_too_large" || status === 413) {
    return "El audio es demasiado largo. Prueba con un fragmento más corto.";
  }
  if (body?.code === "invalid_audio_type" || status === 415) {
    return "Formato de audio no soportado en este navegador.";
  }
  if (body?.code === "audio_too_long" || body?.code === "transcription_failed") {
    return body.error ?? "No hemos podido transcribir el audio.";
  }
  if (body?.code === "rate_limited" || status === 429) {
    const sec = body?.retryAfterMs
      ? Math.ceil(body.retryAfterMs / 1000)
      : null;
    return sec
      ? `Demasiadas peticiones. Inténtalo de nuevo en ${sec}s.`
      : "Demasiadas peticiones. Espera un momento.";
  }
  if (status === 502) {
    return "El servicio de transcripción no está disponible. Reintenta.";
  }
  return body?.error ?? "No hemos podido transcribir el audio.";
}

/* -------------------------------------------------------------------------- */
/* Hook                                                                        */
/* -------------------------------------------------------------------------- */

export function useVoiceRecorder(
  options: UseVoiceRecorderOptions = {},
): UseVoiceRecorderResult {
  const {
    conversationId,
    maxDurationMs = MAX_AUDIO_DURATION_MS,
    silenceTimeoutMs,
    onTranscript,
    onError,
  } = options;

  const [state, setState] = React.useState<RecorderState>("idle");
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [transcript, setTranscript] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const startedAtRef = React.useRef<number>(0);
  const maxTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = React.useRef(false);

  // Silence detection (optional).
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const analyserRef = React.useRef<AnalyserNode | null>(null);
  const silenceRafRef = React.useRef<number | null>(null);
  const silenceStartRef = React.useRef<number | null>(null);

  const fireError = React.useCallback(
    (msg: string) => {
      setError(msg);
      setState("error");
      onError?.(msg);
    },
    [onError],
  );

  const cleanup = React.useCallback(() => {
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    if (silenceRafRef.current !== null) {
      cancelAnimationFrame(silenceRafRef.current);
      silenceRafRef.current = null;
    }
    silenceStartRef.current = null;
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        /* noop */
      }
      analyserRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {
        /* noop */
      });
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          /* noop */
        }
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  const transcribe = React.useCallback(
    async (blob: Blob) => {
      setState("transcribing");
      const fd = new FormData();
      // Server accepts the MIME from the blob; ensure we send a filename so
      // some servers/proxies don't strip the multipart filename.
      const ext = blob.type.includes("webm")
        ? "webm"
        : blob.type.includes("mp4")
          ? "m4a"
          : blob.type.includes("ogg")
            ? "ogg"
            : "audio";
      fd.append("audio", blob, `voice.${ext}`);
      if (conversationId) fd.append("conversation_id", conversationId);

      try {
        const res = await fetch("/api/voice/transcribe", {
          method: "POST",
          body: fd,
        });

        if (!res.ok) {
          let body: TranscribeErrorResponse | null = null;
          try {
            body = (await res.json()) as TranscribeErrorResponse;
          } catch {
            body = null;
          }
          fireError(transcribeErrorMessage(res.status, body));
          return;
        }

        const data = (await res.json()) as TranscribeResponse;
        const text = (data.text ?? "").trim();
        if (text.length === 0) {
          fireError("No hemos detectado voz en el audio.");
          return;
        }
        setTranscript(text);
        setError(null);
        setState("ready");
        onTranscript?.(text);
      } catch (err) {
        console.error("[useVoiceRecorder] transcribe failed", err);
        fireError("No hemos podido contactar con el servidor.");
      }
    },
    [conversationId, fireError, onTranscript],
  );

  const stop = React.useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "inactive") return;
    setState("stopping");
    try {
      rec.stop();
    } catch (err) {
      console.error("[useVoiceRecorder] stop failed", err);
    }
  }, []);

  const cancel = React.useCallback(() => {
    cancelledRef.current = true;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* noop */
      }
    }
    cleanup();
    setElapsedMs(0);
    setTranscript(null);
    setError(null);
    setState("idle");
  }, [cleanup]);

  const reset = React.useCallback(() => {
    cancelledRef.current = false;
    cleanup();
    setElapsedMs(0);
    setTranscript(null);
    setError(null);
    setState("idle");
  }, [cleanup]);

  const setupSilenceDetection = React.useCallback(
    (stream: MediaStream) => {
      if (!silenceTimeoutMs || silenceTimeoutMs <= 0) return;
      try {
        const AudioCtor: typeof AudioContext | undefined =
          typeof window !== "undefined"
            ? (window.AudioContext ??
              (window as unknown as { webkitAudioContext?: typeof AudioContext })
                .webkitAudioContext)
            : undefined;
        if (!AudioCtor) return;
        const ctx = new AudioCtor();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyserRef.current = analyser;
        source.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);

        const tick = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getFloatTimeDomainData(buf);
          let sumSquares = 0;
          for (let i = 0; i < buf.length; i++) {
            sumSquares += buf[i] * buf[i];
          }
          const rms = Math.sqrt(sumSquares / buf.length);
          const SILENCE_RMS = 0.01;
          const now = performance.now();
          if (rms < SILENCE_RMS) {
            if (silenceStartRef.current === null) {
              silenceStartRef.current = now;
            } else if (now - silenceStartRef.current >= silenceTimeoutMs) {
              stop();
              return;
            }
          } else {
            silenceStartRef.current = null;
          }
          silenceRafRef.current = requestAnimationFrame(tick);
        };
        silenceRafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        console.warn("[useVoiceRecorder] silence detection unavailable", err);
      }
    },
    [silenceTimeoutMs, stop],
  );

  const start = React.useCallback(async () => {
    if (state === "recording" || state === "stopping" || state === "transcribing") {
      return;
    }
    cancelledRef.current = false;
    setError(null);
    setTranscript(null);
    setElapsedMs(0);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      fireError("Tu navegador no soporta la grabación de audio.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      fireError("Tu navegador no soporta MediaRecorder.");
      return;
    }

    setState("requesting-permission");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      fireError(permissionErrorMessage(err));
      return;
    }
    streamRef.current = stream;

    const mimeType = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch (err) {
      console.error("[useVoiceRecorder] MediaRecorder ctor failed", err);
      cleanup();
      fireError("Este navegador no soporta el formato de audio requerido.");
      return;
    }
    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    });

    recorder.addEventListener("error", (event) => {
      const detail = (event as unknown as { error?: Error }).error;
      console.error("[useVoiceRecorder] recorder error", detail);
      cleanup();
      fireError("Error grabando el audio.");
    });

    recorder.addEventListener("stop", () => {
      const wasCancelled = cancelledRef.current;
      cancelledRef.current = false;
      const blobType = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: blobType });
      chunksRef.current = [];
      cleanup();

      if (wasCancelled) {
        setState("idle");
        return;
      }
      if (blob.size === 0) {
        fireError("No hemos capturado audio.");
        return;
      }
      void transcribe(blob);
    });

    try {
      recorder.start(1000);
    } catch (err) {
      console.error("[useVoiceRecorder] start failed", err);
      cleanup();
      fireError("No hemos podido iniciar la grabación.");
      return;
    }

    startedAtRef.current = performance.now();
    setState("recording");

    tickerRef.current = setInterval(() => {
      setElapsedMs(Math.round(performance.now() - startedAtRef.current));
    }, 200);

    maxTimerRef.current = setTimeout(() => {
      stop();
    }, maxDurationMs);

    setupSilenceDetection(stream);
  }, [
    cleanup,
    fireError,
    maxDurationMs,
    setupSilenceDetection,
    state,
    stop,
    transcribe,
  ]);

  // Stop & cleanup on unmount.
  React.useEffect(() => {
    return () => {
      cancelledRef.current = true;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          /* noop */
        }
      }
      cleanup();
    };
  }, [cleanup]);

  return {
    state,
    elapsedMs,
    transcript,
    error,
    start,
    stop,
    cancel,
    reset,
  };
}
