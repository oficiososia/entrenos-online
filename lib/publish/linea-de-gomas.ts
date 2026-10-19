/**
 * linea-de-gomas.ts — LA LÍNEA DE GOMAS DE HOMBRO de los días de natación. PURO.
 *
 * ── LA DECISIÓN (entrenador, 19-oct-2026) ───────────────────────────────────
 * Las gomas de prevención de hombro (10' con goma ligera ANTES de nadar) van en
 * TODO DÍA DE NATACIÓN, como una LÍNEA dentro de la sesión de nado, una sola
 * vez por día (en la primera sesión de nado del día). NO son una sesión de
 * gimnasio. Alcance: lo que él copia, la publicación a intervals.icu (y .zwo)
 * y la exportación a TrainingPeaks. La app del atleta no, de momento.
 *
 * ── DERIVADA AL LEER, NADA SE GUARDA ────────────────────────────────────────
 * La línea no es un dato: sale de «este día tiene nado y esta es su primera
 * sesión de nado». Se calcula cada vez que se compone el texto, así que no hay
 * nada que migrar, que quedarse obsoleto ni que borrar si el entrenador mueve
 * un nado de día.
 *
 * ── UN CONCEPTO, UN SITIO ───────────────────────────────────────────────────
 * El texto sale de la plantilla `gomas_hombro` (`lib/strength/plantillas-
 * complementarias.ts`), no se reescribe aquí.
 *
 * ── LO QUE LA LÍNEA NO TOCA ─────────────────────────────────────────────────
 * Es TEXTO: viaja como una pieza de calentamiento SIN pasos (ver `sinMedir` en
 * `entreno-unificado.ts`), así que ni los metros del nado ni los segundos de
 * `moving_time` cambian, y en el formato de intervals.icu va en la descripción
 * —antes del separador—, donde sus líneas sin `-` ni `Nx` no se leen como paso
 * ni como repetición.
 *
 * ── SIN DOBLE LÍNEA ─────────────────────────────────────────────────────────
 * Si el entrenador ya escribió las gomas (en el marco que editó, en el
 * calentamiento o en el texto de la sesión) no se añade otra: `yaLlevaGomas`.
 *
 * Quién la llama: `piezas-de-asignacion.ts` (fichero e intervals.icu),
 * `trainingpeaks.ts` / `export-queries.ts` (exportación),
 * `copiar-sesion-actions.ts` (lo que se copia) y `gomas-del-dia-queries.ts`
 * (que lee el día cuando quien compone solo tiene UNA asignación).
 */

import { buildComplementarySession } from "@/lib/strength/plantillas-complementarias";

/** Lo mínimo de una asignación que hace falta para decidir la línea. `AssignmentRow` lo cumple. */
export interface AsignacionParaGomas {
  id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  /** `workout_assignments.status`: 'planned' | 'completed' | 'skipped'. Ausente = como si no estuviera saltada. */
  status?: string | null;
  custom_description?: string | null;
  marco_editado?: { antes: readonly string[] } | null;
  session?: {
    discipline: { code: string };
    notes?: string | null;
    segments?: ReadonlyArray<{
      segment_kind?: string;
      custom_description: string | null;
      workout?: { description: string | null } | null;
    }>;
  } | null;
  override_warmup_session?: {
    segments?: ReadonlyArray<{
      custom_description: string | null;
      workout?: { description: string | null } | null;
    }>;
  } | null;
  workout?: { description?: string | null; block?: { disc_code: string } | null } | null;
}

const NATACION = "natacion";

/** Valor de `workout_assignments.status` de una sesión que el atleta se salta. */
const SALTADA = "skipped";

/** El texto de la línea: el de la plantilla `gomas_hombro`. */
export function textoDeLaLineaDeGomas(): string {
  return buildComplementarySession("gomas_hombro").description;
}

/** Disciplina de la asignación (sesión compuesta o entreno suelto), o `null`. */
function disciplinaDe(a: AsignacionParaGomas): string | null {
  return a.session?.discipline.code ?? a.workout?.block?.disc_code ?? null;
}

/** Minúsculas, sin tildes, comillas rectas y un solo espacio: «Gomas» = «gomas». */
function normal(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘´`′]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ¿Alguna de estas líneas ya ES las gomas de hombro? Una línea cuenta si es la
 * nuestra, si empieza por «gomas» (con o sin «10'» delante) o si habla de goma
 * Y de hombro. Una goma suelta dentro de una serie («patada con goma en los
 * tobillos») NO cuenta: es material del nado, no la prevención.
 */
export function yaLlevaGomas(textos: ReadonlyArray<string | null | undefined>): boolean {
  const nuestra = normal(textoDeLaLineaDeGomas());
  for (const crudo of textos) {
    if (!crudo) continue;
    for (const linea of crudo.split(/\r?\n/)) {
      const l = normal(linea);
      if (!l) continue;
      if (l === nuestra) return true;
      if (/^(\d+\s*(min|')?\s*(de\s+)?)?gomas?\b/.test(l)) return true;
      if (/\bgomas?\b/.test(l) && /\bhombros?\b/.test(l)) return true;
    }
  }
  return false;
}

/** Las líneas que la asignación ya trae escritas por el entrenador. */
function textosDe(a: AsignacionParaGomas): string[] {
  const t: Array<string | null | undefined> = [a.custom_description, a.workout?.description, ...(a.marco_editado?.antes ?? [])];
  if (a.session) {
    t.push(a.session.notes);
    for (const s of a.session.segments ?? []) t.push(s.custom_description, s.workout?.description);
  }
  for (const s of a.override_warmup_session?.segments ?? []) t.push(s.custom_description, s.workout?.description);
  return t.filter((x): x is string => typeof x === "string");
}

/** Las asignaciones de una fecha (el compositor recibe todas las que tenga y esto las acota). */
export function asignacionesDelDia<T extends { scheduled_date: string }>(todas: readonly T[], fecha: string): T[] {
  return todas.filter((a) => a.scheduled_date === fecha);
}

/**
 * ¿Es esta la PRIMERA sesión de nado de su día? Orden: `scheduled_time` (las
 * que tienen hora, antes que las que no) y, a igualdad o sin hora, por `id`:
 * determinista, no depende del orden en que lleguen. `delDia` puede traer la
 * propia asignación o no, y otros días: se acota por fecha.
 *
 * Decisión del entrenador (19-oct-2026): si el atleta SE SALTA el primer nado
 * del día, la línea pasa al SIGUIENTE. Una asignación `skipped` no cuenta como
 * nado del día (ni ella lleva la línea ni se la quita a otra). Sin `status`,
 * se comporta como antes.
 */
export function esPrimeraSesionDeNado(a: AsignacionParaGomas, delDia: readonly AsignacionParaGomas[]): boolean {
  if (disciplinaDe(a) !== NATACION || a.status === SALTADA) return false;
  const nados = [a, ...delDia.filter((o) => o.id !== a.id)]
    .filter((o) => o.scheduled_date === a.scheduled_date && disciplinaDe(o) === NATACION && o.status !== SALTADA)
    .sort((x, y) => {
      const hx = x.scheduled_time ?? null;
      const hy = y.scheduled_time ?? null;
      if (hx !== hy) {
        if (hx === null) return 1;
        if (hy === null) return -1;
        return hx < hy ? -1 : 1;
      }
      return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
    });
  return nados[0]?.id === a.id;
}

/**
 * La línea de gomas que le toca a esta asignación, o `null`: solo si es nado,
 * es la primera del día y el entrenador no las ha escrito ya.
 */
export function lineaDeGomasDelDia(a: AsignacionParaGomas, delDia: readonly AsignacionParaGomas[]): string | null {
  if (!esPrimeraSesionDeNado(a, delDia)) return null;
  if (yaLlevaGomas(textosDe(a))) return null;
  return textoDeLaLineaDeGomas();
}
