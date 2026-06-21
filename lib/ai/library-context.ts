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
  lines.push(
    "Cuando el coach use frases como \"esto\", \"lo que veo\", \"esta disciplina\" o \"aquí\", interpreta que se refiere a este contexto. Prioriza esta disciplina en search_workouts salvo que pida otra.",
  );
  return lines.join("\n");
}
