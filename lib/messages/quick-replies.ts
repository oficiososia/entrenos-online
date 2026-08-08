/**
 * quick-replies.ts — respuestas rápidas del coach ante el feedback de una sesión.
 *
 * EL JOB (spec §1.3, job 1): el coach lee "me costó muchísimo, RPE 9" y hoy no
 * tiene camino para contestar sin escribir de cero. Estos chips convierten el
 * caso más frecuente en un clic.
 *
 * DECISIÓN DE INTERACCIÓN: un chip RELLENA el compositor, NO envía. El coach
 * siempre ve y puede editar lo que va a salir con su nombre. Una respuesta
 * enviada de un toque es rápida hasta el día que sale la equivocada — y en una
 * relación de entrenamiento el texto ES el trabajo.
 *
 * Módulo PURO (sin `server-only`, sin BD): lo importa el componente cliente del
 * compositor y sus tests corren sin montar nada.
 */

import type { AthleteFeeling } from "@/lib/periodization/utils";

/**
 * Umbrales que deciden qué familia de respuestas se ofrece.
 *
 * Son PARÁMETROS, no constantes de la física: la escala CR-10 la interpreta
 * cada entrenador contra su propia doctrina, y estos números están para que el
 * coach los mueva sin buscar por el código. No se recalibran solos ni se
 * derivan de los datos.
 */
export const QUICK_REPLY_THRESHOLDS = {
  /** A partir de aquí la sesión se lee como "le costó" (CR-10 de Foster). */
  hardRpe: 8,
  /** Por debajo de aquí se lee como "se quedó con margen". */
  easyRpe: 3,
} as const;

/** El feedback de la sesión sobre el que se decide qué ofrecer. */
export interface FeedbackSignal {
  rpe: number | null;
  feeling: string | null;
  note: string | null;
}

/** Cómo se ha leído el feedback. Se expone para que la UI pueda rotular el grupo. */
export type FeedbackTone = "hard" | "easy" | "neutral" | "none";

const NEGATIVE_FEELINGS: ReadonlySet<string> = new Set<AthleteFeeling>([
  "very_bad",
  "bad",
]);
const POSITIVE_FEELINGS: ReadonlySet<string> = new Set<AthleteFeeling>([
  "good",
  "very_good",
]);

/**
 * Clasifica el feedback. `"none"` = el atleta no reportó nada, que NO es lo
 * mismo que "reportó normal": sin señal no se sugiere nada específico, porque
 * una respuesta que finge leer algo que no existe es peor que ninguna.
 *
 * El RPE manda sobre la sensación cuando ambos existen y discrepan: es la
 * medida con escala documentada, la sensación es un emoji.
 */
export function readFeedbackTone(signal: FeedbackSignal): FeedbackTone {
  const hasRpe = signal.rpe != null && Number.isFinite(signal.rpe);
  const hasFeeling = !!signal.feeling;
  if (!hasRpe && !hasFeeling && !signal.note) return "none";

  if (hasRpe) {
    if ((signal.rpe as number) >= QUICK_REPLY_THRESHOLDS.hardRpe) return "hard";
    if ((signal.rpe as number) <= QUICK_REPLY_THRESHOLDS.easyRpe) return "easy";
  }
  if (hasFeeling) {
    if (NEGATIVE_FEELINGS.has(signal.feeling as string)) return "hard";
    // Una sensación buena NO basta para "easy": lo normal es acabar bien una
    // sesión bien dosificada. "easy" quiere decir "sobró", y eso lo dice el RPE.
    if (POSITIVE_FEELINGS.has(signal.feeling as string) && hasRpe) return "neutral";
  }
  return "neutral";
}

/**
 * Borradores por tono. Van en la voz del entrenador y en segunda persona, y
 * todos son ABIERTOS o accionables: ninguno cierra la conversación con un "ok".
 *
 * Deliberadamente cortos: son un punto de partida para editar, no un mensaje
 * terminado. Si el coach los envía tal cual siguen siendo dignos; si los edita,
 * no estorban.
 */
const REPLIES_BY_TONE: Record<Exclude<FeedbackTone, "none">, readonly string[]> = {
  hard: [
    "Normal que costara: venías de una carga alta. Mañana suave y recuperamos.",
    "¿Fue el ritmo o llegaste ya cansado de base? Según eso ajusto la semana.",
    "Anotado. Si se repite en la próxima de esta serie, bajamos un punto.",
  ],
  easy: [
    "Perfecto, era exactamente la idea: terminarla con margen.",
    "Si la notaste corta, en la siguiente subimos un punto de exigencia.",
    "Bien controlada. Esa sensación es la que quiero en las sesiones de este bloque.",
  ],
  neutral: [
    "Bien hecho. ¿Cómo llegaste al final de la serie principal?",
    "Anotado, seguimos con el plan tal cual.",
    "¿Algo que ajustar para la próxima parecida?",
  ],
};

/**
 * Respuestas sugeridas para un feedback. Lista vacía cuando no hay señal —
 * la UI entonces no pinta la fila de chips en vez de ofrecer genéricos.
 */
export function quickRepliesFor(signal: FeedbackSignal): string[] {
  const tone = readFeedbackTone(signal);
  if (tone === "none") return [];
  return [...REPLIES_BY_TONE[tone]];
}

/** Rótulo del grupo de chips, para que el coach sepa POR QUÉ se le ofrecen. */
export function quickReplyHeading(tone: FeedbackTone): string | null {
  switch (tone) {
    case "hard":
      return "Le costó — respuestas rápidas";
    case "easy":
      return "Le sobró — respuestas rápidas";
    case "neutral":
      return "Respuestas rápidas";
    case "none":
      return null;
  }
}
