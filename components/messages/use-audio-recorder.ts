"use client";

/**
 * use-audio-recorder.ts — grabar un audio con el micrófono del dispositivo.
 *
 * `MediaRecorder` con el formato que el navegador sepa grabar (`audio/mp4` en
 * Safari/iPad, `audio/webm` en Chrome: `pickRecorderMime`). El hook no sube ni
 * envía nada: al parar entrega `{ blob, mime, durationS }` y el compositor lo
 * deja en "adjunto pendiente" para que el entrenador lo oiga y lo envíe.
 *
 * Tope de 5 minutos: al llegar, para solo y entrega lo grabado. Cancelar
 * descarta todo y apaga el micrófono (el indicador del navegador se va).
 *
 * Lo usa `channel-composer.tsx`.
 */

import * as React from "react";

import { AUDIO_MAX_SECONDS, pickRecorderMime } from "@/lib/messages/attachments";

export interface RecordedAudio {
  blob: Blob;
  /** MIME normalizado y de la lista del bucket. */
  mime: string;
  durationS: number;
}

interface UseAudioRecorderOptions {
  onFinish: (audio: RecordedAudio) => void;
  onError: (message: string) => void;
}

/** ¿Puede este navegador grabar audio? (en servidor, `false`: sin desajuste de hidratación) */
function canRecord(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}
const subscribeNever = () => () => {};

export function useAudioRecorder({ onFinish, onError }: UseAudioRecorderOptions) {
  const supported = React.useSyncExternalStore(subscribeNever, canRecord, () => false);
  const [recording, setRecording] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = React.useRef(false);

  // Los callbacks en una ref: cambiar de conversación no debe cortar una
  // grabación en marcha ni dejar a `onstop` con un manejador viejo.
  const handlersRef = React.useRef({ onFinish, onError });
  React.useEffect(() => {
    handlersRef.current = { onFinish, onError };
  }, [onFinish, onError]);

  const release = React.useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
  }, []);

  const stop = React.useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const cancel = React.useCallback(() => {
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else release();
  }, [release]);

  const start = React.useCallback(async () => {
    if (recorderRef.current) return;
    const picked = pickRecorderMime((t) => MediaRecorder.isTypeSupported(t));
    if (!picked) {
      handlersRef.current.onError("Este navegador no puede grabar audio.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      handlersRef.current.onError("No tenemos permiso para usar el micrófono.");
      return;
    }

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: picked.recorderType });
    const startedAt = Date.now();
    cancelledRef.current = false;
    streamRef.current = stream;
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const durationS = Math.min(AUDIO_MAX_SECONDS, Math.round((Date.now() - startedAt) / 1000));
      const wasCancelled = cancelledRef.current;
      release();
      if (wasCancelled) return;
      const blob = new Blob(chunks, { type: picked.mime });
      if (blob.size === 0) {
        handlersRef.current.onError("No se ha grabado nada.");
        return;
      }
      handlersRef.current.onFinish({ blob, mime: picked.mime, durationS });
    };

    recorder.start();
    setElapsed(0);
    setRecording(true);
    timerRef.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(seconds);
      if (seconds >= AUDIO_MAX_SECONDS) stop();
    }, 250);
  }, [release, stop]);

  // Al desmontar (cambiar de pantalla con el micrófono abierto): se descarta.
  React.useEffect(
    () => () => {
      cancelledRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  return { supported, recording, elapsed, start, stop, cancel };
}
