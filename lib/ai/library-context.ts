/**
 * Contexto de la biblioteca que el coach está viendo, enviado por el copiloto
 * en cada turno para que el asistente ancle sus sugerencias a la vista actual.
 */
export interface LibraryChatContext {
  /** Vista activa de la biblioteca. */
  view: "block" | "warmup" | "cooldown" | "session";
  /** Disciplina activa. */
  discipline: "natacion" | "ciclismo" | "carrera";
  /** Texto de búsqueda activo, si lo hay. */
  query?: string;
  /** Id del bloque si el coach está en el detalle de un bloque. */
  blockDetailId?: string;
  /**
   * Id del entreno (workouts.id) que el coach ha abierto para MEJORAR/variar con
   * el copiloto (botón "Mejorar con IA" desde una pieza). Cuando está presente,
   * el copiloto enfoca el turno en ESE entreno y se lo pasa a las tools de
   * variación (vary_swim_block / vary_swim_session) sin que el coach lo teclee.
   */
  improveWorkoutId?: number;
  /**
   * Id del entreno (workouts.id) que el coach quiere usar como PLANTILLA/semilla
   * para generar uno NUEVO e independiente (botón "Trabajar en base a"). Análogo
   * a `improveWorkoutId` pero para GENERACIÓN sembrada, no variación: el copiloto
   * se lo pasa como `based_on_workout_id` a generate_swim_session /
   * generate_swim_block y el original NO se toca.
   */
  basedOnWorkoutId?: number;
}

const VIEW_LABEL: Record<LibraryChatContext["view"], string> = {
  block: "el catálogo de bloques (zona × objetivo × nivel)",
  warmup: "las plantillas de calentamiento",
  cooldown: "las plantillas de vuelta a la calma",
  session: "las sesiones compuestas",
};

const DISCIPLINE_LABEL: Record<LibraryChatContext["discipline"], string> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

function isLibraryChatContext(value: unknown): value is LibraryChatContext {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.view === "block" ||
      v.view === "warmup" ||
      v.view === "cooldown" ||
      v.view === "session") &&
    (v.discipline === "natacion" ||
      v.discipline === "ciclismo" ||
      v.discipline === "carrera")
  );
}

/**
 * Construye una sección de prompt con el contexto de la biblioteca. Devuelve
 * cadena vacía si el contexto es inválido (defensivo: la entrada viene del
 * cliente).
 */
export function buildLibraryContextSection(context: unknown): string {
  if (!isLibraryChatContext(context)) return "";

  const lines = [
    "",
    "---",
    "CONTEXTO DE LA BIBLIOTECA (lo que el coach está viendo ahora):",
    `- Vista: ${VIEW_LABEL[context.view]}.`,
    `- Disciplina: ${DISCIPLINE_LABEL[context.discipline]} (code: ${context.discipline}).`,
  ];
  if (context.query && context.query.trim().length > 0) {
    lines.push(`- Búsqueda activa: "${context.query.trim()}".`);
  }
  if (context.blockDetailId) {
    lines.push(`- Está abierto el detalle del bloque #${context.blockDetailId}.`);
  }
  if (
    typeof context.improveWorkoutId === "number" &&
    Number.isFinite(context.improveWorkoutId)
  ) {
    lines.push(
      `- El coach ha abierto el entreno #${context.improveWorkoutId} para MEJORARLO/variarlo con el copiloto.`,
      `  Cuando pida una variación ("hazlo con pull+palas", "con aletas", "enfócalo a técnica de X"), pásale ESE workout_id (${context.improveWorkoutId}) a vary_swim_block (o vary_swim_session si quiere corregir una debilidad sobre la sesión entera). NO le pidas el id ni busques otro: el entreno objetivo es ese.`,
    );
  }
  if (
    typeof context.basedOnWorkoutId === "number" &&
    Number.isFinite(context.basedOnWorkoutId)
  ) {
    lines.push(
      `- El coach quiere TRABAJAR EN BASE A el entreno #${context.basedOnWorkoutId}: úsalo como PLANTILLA/semilla para generar uno NUEVO e independiente, SIN tocar el original.`,
      `  Pásale ESE id (${context.basedOnWorkoutId}) como based_on_workout_id a generate_swim_session (sesión completa) o generate_swim_block (pieza suelta), aplicando los cambios que pida (zona/nivel/objetivo/volumen). NO uses vary_* aquí: la salida es una pieza nueva, no una variación atada al original.`,
    );
  }
  lines.push(
    "Cuando el coach use frases como \"esto\", \"lo que veo\", \"esta disciplina\" o \"aquí\", interpreta que se refiere a este contexto. Prioriza esta disciplina en search_workouts salvo que pida otra.",
  );
  return lines.join("\n");
}
