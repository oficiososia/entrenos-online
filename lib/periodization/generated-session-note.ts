/**
 * generated-session-note.ts — MATERIALIZACIÓN de una sesión GENERADA on-demand
 * (PATH B) en algo que el coach pueda VER, VALIDAR o TIRAR.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA DECISIÓN: SE CUELGA DE LA ASIGNACIÓN, NO SE ESCRIBE EN EL CATÁLOGO
 * ─────────────────────────────────────────────────────────────────────────────
 * La sesión generada NO está en `workouts`/`workout_blocks` y NO se inserta
 * ahí. Se escribe ENTERA en `workout_assignments.custom_description` con
 * `workout_id: null` y `generated_status: 'pending'`. Tres razones, en orden de
 * peso:
 *
 *  1. **El catálogo es COMPARTIDO entre atletas.** `workout_blocks` es
 *     multi-atleta (lo dice `assign-catalog-workouts.ts` al justificar por qué
 *     el override de duración larga NO toca el catálogo). Insertar ahí una
 *     salida del LLM sin validar la haría elegible por `resolveCatalogWorkout`
 *     para CUALQUIER otro atleta y plan en la siguiente pasada: contenido sin
 *     revisar promovido a verdad de catálogo, en silencio. Es exactamente lo
 *     contrario de lo que el PATH B tiene que garantizar.
 *  2. **Rompería la idempotencia del motor.** Su contrato es que "regenerar
 *     media periodización dé exactamente los mismos entrenos que regenerarla
 *     entera". Si la pasada 1 sembrara un bloque nuevo, la pasada 2 lo
 *     encontraría como catálogo real (`source:'catalog'`) y daría OTRO plan.
 *     Un motor determinista dejaría de serlo por un efecto secundario.
 *  3. **El mecanismo ya existe y el coach ya lo conoce.** `acceptAsCustom`
 *     (app/(app)/periodization/proposals-actions.ts) escribe EXACTAMENTE esta forma
 *     —`workout_id: null` + la sesión en `custom_description`— para una
 *     propuesta de IA aceptada. Y `generated_status:'pending'` es la cola
 *     "Por validar" que ya tiene panel, contador y acciones de aceptar/rechazar
 *     (`validation-queue.ts`, `acceptGeneratedAssignment`). No se inventa una
 *     cola nueva: se entra por la que ya está.
 *
 * Cuando el coach valide una de estas sesiones y quiera que viva en su
 * biblioteca, el camino es el suyo de siempre (el copiloto de biblioteca crea
 * el bloque), no un INSERT automático a sus espaldas.
 *
 * Módulo PURO (sin BD, sin LLM, sin `server-only`): solo texto.
 */

import { stringifyStructure, type DisciplineCode } from "@/lib/workouts/stringify";
import type { GeneratedSession } from "./resolve-catalog-workout";

/**
 * Prefijo de las asignaciones GENERADAS por hueco de zona (el degradado de
 * siempre). Definido aquí —y reexportado por `assign-catalog-workouts.ts`—
 * para que el marcador nuevo pueda declararse como una EXTENSIÓN suya y no
 * como un marcador rival: todo lo que hoy reconoce `⚙ GENERADO:` sigue
 * reconociendo también lo nuevo (la cola "Por validar", su fallback de texto,
 * y el criterio de propiedad del motor).
 */
export const GENERATED_MARKER = "⚙ GENERADO:";

/**
 * Prefijo EXCLUSIVO de las sesiones generadas ON-DEMAND (PATH B). Empieza por
 * `GENERATED_MARKER` a propósito. Es la ÚNICA firma que distingue una fila del
 * motor SIN `workout_id` de una fila del coach sin `workout_id`, así que es
 * parte del criterio de propiedad de `isEngineSeededAssignment` — cambiar este
 * texto sin más haría que la siguiente regeneración dejara de reconocer sus
 * propias filas y las duplicara.
 */
export const GENERATED_NEW_MARKER = "⚙ GENERADO: sesión nueva";

const DISCIPLINE_LABEL: Readonly<Record<string, string>> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

const STRINGIFY_DISCIPLINES: ReadonlySet<string> = new Set<string>([
  "natacion",
  "ciclismo",
  "carrera",
]);

/**
 * Escribe la sesión en la NOTACIÓN DEL COACH (`stringifyStructure`), que es
 * como él lee un entreno. Si la estructura no se puede escribir (disciplina
 * desconocida o forma inesperada), devuelve null: mejor una nota sin cuerpo
 * que una excepción que tumbe el rellenado de la foto.
 */
export function generatedSessionText(
  session: GeneratedSession,
  disciplineCode: string,
): string | null {
  if (!STRINGIFY_DISCIPLINES.has(disciplineCode)) return null;
  try {
    const text = stringifyStructure(session.structure, disciplineCode as DisciplineCode).trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

export interface GeneratedSessionNoteInput {
  session: GeneratedSession;
  /** Código de disciplina de la sesión ("natacion" | "ciclismo" | "carrera"). */
  disciplineCode: string;
  /** Zona PEDIDA por la doctrina — que aquí es también la ENTREGADA. */
  zoneCode: string;
}

/**
 * `custom_description` de una asignación con sesión GENERADA on-demand.
 * Tres partes: la firma del motor (marcador + por qué), la sesión en la
 * notación del coach, y una línea de procedencia. Determinista.
 */
export function buildGeneratedSessionNote(input: GeneratedSessionNoteInput): string {
  const { session, disciplineCode, zoneCode } = input;
  const disc = DISCIPLINE_LABEL[disciplineCode] ?? disciplineCode;
  const lines: string[] = [
    `${GENERATED_NEW_MARKER} de ${disc} en ${zoneCode} — tu biblioteca no tiene ningún entreno de ${disc} en ${zoneCode}, así que en vez de servirte una zona vecina se ha generado la sesión en la zona CORRECTA. Es provisional: pendiente de validación del coach.`,
  ];
  const text = generatedSessionText(session, disciplineCode);
  if (text) lines.push(text);
  const rationale = typeof session.meta?.["rationale"] === "string" ? session.meta["rationale"] : null;
  if (rationale && rationale.trim().length > 0) lines.push(`Por qué: ${rationale.trim()}`);
  const warnings = session.meta?.["warnings"];
  if (Array.isArray(warnings) && warnings.length > 0) {
    lines.push(`Avisos del generador: ${warnings.map((w) => String(w)).join("; ")}`);
  }
  return lines.join("\n");
}
