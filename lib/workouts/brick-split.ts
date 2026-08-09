/**
 * brick-split.ts — Reparto de un BRICK (transición) por disciplina.
 *
 * PROBLEMA QUE RESUELVE
 * (docs/specs/entrenos-complejos/transiciones-bricks.md):
 * un brick es una sesión con DOS (o más) disciplinas encadenadas —típico
 * bici→carrera, también nado→bici / nado→carrera— pero el modelo histórico
 * cuenta la sesión ENTERA como la disciplina de `workout_sessions.discipline_id`
 * (la "líder", la de arranque). Resultado: la carga y las horas de la segunda
 * disciplina (p. ej. la carrera de un bici→carrera) son INVISIBLES para el plan.
 *
 * La migración `discipline_id nullable` en `session_segments` ya está aplicada:
 * `null` ⇒ el segmento HEREDA la disciplina de la sesión; un valor distinto ⇒ el
 * segmento es de OTRA disciplina (el brick). Este módulo AGREGA esa verdad por
 * segmento: dado el reparto por segmento, dice qué disciplinas hay y cuánta dosis
 * (segundos / metros) cae en cada una.
 *
 * PURO: sin `server-only`, sin DB, sin red. Reutiliza únicamente tipos.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DECISIÓN-INDEPENDIENTE vs DECISIÓN-DE-DOCTRINA
 * ─────────────────────────────────────────────────────────────────────────────
 * Lo que este módulo hace es MECÁNICO y no requiere criterio del coach:
 *   - detectar que una sesión es un brick (≥2 disciplinas efectivas distintas),
 *   - repartir su dosis (segundos / metros) por disciplina.
 *
 * Lo que este módulo NO decide (y deja como HOOKS parametrizados con default
 * NEUTRO, para que el coach fije los valores más adelante — ver §4 de la spec):
 *   - `TRANSITION_COST`        — coste de la transición T1/T2 (default 0),
 *   - `aggregateBrickHardness` — cómo se agrega la dureza (default = máximo),
 *   - `leadDisciplineOf`       — disciplina "líder" para horas/día (default =
 *                                 la de más volumen).
 * Ninguno de esos tres inventa números de doctrina: son PLACEHOLDERS explícitos.
 */

/* -------------------------------------------------------------------------- */
/* Entrada: un segmento con disciplina + dosis                                 */
/* -------------------------------------------------------------------------- */

/**
 * Lo MÍNIMO que necesitamos de un segmento para repartir por disciplina:
 *  - `disciplineCode` — la disciplina EFECTIVA del segmento. `null`/`undefined`
 *    ⇒ hereda la de la sesión (regla de la columna nullable). El llamante puede
 *    resolver la herencia antes (pasar ya el código efectivo) o dejarla a
 *    `null` y confiar en el fallback de sesión de las funciones de abajo.
 *  - `durationSeconds` — dosis en segundos (bici/carrera). `null` ⇒ 0.
 *  - `volumeMeters` — dosis en metros (natación). `null` ⇒ 0.
 */
export interface BrickSegmentInput {
  disciplineCode: string | null | undefined
  durationSeconds: number | null | undefined
  volumeMeters: number | null | undefined
}

/** Reparto de dosis de UNA disciplina dentro de un brick. */
export interface DisciplineDose {
  disciplineCode: string
  /** Segundos atribuidos a esta disciplina (suma de sus segmentos). */
  durationSeconds: number
  /** Metros atribuidos a esta disciplina (suma de sus segmentos). */
  volumeMeters: number
}

/* -------------------------------------------------------------------------- */
/* Resolución de disciplina efectiva por segmento                              */
/* -------------------------------------------------------------------------- */

/**
 * Disciplina EFECTIVA de un segmento: la suya si la declara, si no la de la
 * sesión (regla de `session_segments.discipline_id` nullable ⇒ hereda). Devuelve
 * `null` sólo si ni el segmento ni la sesión resuelven una disciplina.
 */
export function effectiveSegmentDiscipline(
  segmentDiscipline: string | null | undefined,
  sessionDiscipline: string | null | undefined,
): string | null {
  return segmentDiscipline ?? sessionDiscipline ?? null
}

/* -------------------------------------------------------------------------- */
/* Detección de brick                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Disciplinas EFECTIVAS presentes entre los segmentos (heredando la de la
 * sesión donde el segmento no declara una). Orden de PRIMERA APARICIÓN (útil
 * para "líder = arranque" si el coach lo prefiere en el futuro). Segmentos sin
 * disciplina resoluble se ignoran.
 */
export function disciplinesPresent(
  segments: readonly BrickSegmentInput[],
  sessionDiscipline: string | null | undefined,
): string[] {
  const seen: string[] = []
  for (const seg of segments) {
    const code = effectiveSegmentDiscipline(seg.disciplineCode, sessionDiscipline)
    if (code && !seen.includes(code)) seen.push(code)
  }
  return seen
}

/**
 * ¿Es un BRICK? — hay ≥2 disciplinas EFECTIVAS distintas entre sus segmentos
 * (definición de `is_brick` de la spec §3.1.3, sin materializar columna). Una
 * sesión mono-disciplina (todos los segmentos heredan, o todos declaran la
 * misma) devuelve `false` ⇒ el resto del motor la trata IGUAL que antes.
 */
export function isBrickSession(
  segments: readonly BrickSegmentInput[],
  sessionDiscipline: string | null | undefined,
): boolean {
  return disciplinesPresent(segments, sessionDiscipline).length >= 2
}

/* -------------------------------------------------------------------------- */
/* Reparto de dosis por disciplina                                             */
/* -------------------------------------------------------------------------- */

/**
 * Reparte la DOSIS (segundos + metros) de los segmentos por su disciplina
 * EFECTIVA. Para una sesión mono-disciplina devuelve UNA sola entrada con toda
 * la dosis (idéntico a "todo cuenta como la disciplina de la sesión"); para un
 * brick devuelve una entrada por disciplina, cada una con la suma de SUS
 * segmentos.
 *
 * Los segmentos de `transition` (T1/T2) suelen no declarar disciplina ⇒ heredan
 * la de la sesión (la líder). Su coste extra es una DECISIÓN DE DOCTRINA
 * (`TRANSITION_COST`, default 0) y NO se añade aquí: este reparto sólo mueve la
 * dosis YA existente en los segmentos a la disciplina correcta.
 *
 * @param segments segmentos con disciplina + dosis
 * @param sessionDiscipline disciplina de la sesión (fallback de herencia)
 * @returns lista de `DisciplineDose`, en orden de primera aparición
 */
export function sessionDisciplineSplit(
  segments: readonly BrickSegmentInput[],
  sessionDiscipline: string | null | undefined,
): DisciplineDose[] {
  const byCode = new Map<string, DisciplineDose>()
  const order: string[] = []

  for (const seg of segments) {
    const code = effectiveSegmentDiscipline(seg.disciplineCode, sessionDiscipline)
    if (!code) continue
    let entry = byCode.get(code)
    if (!entry) {
      entry = { disciplineCode: code, durationSeconds: 0, volumeMeters: 0 }
      byCode.set(code, entry)
      order.push(code)
    }
    entry.durationSeconds += seg.durationSeconds ?? 0
    entry.volumeMeters += seg.volumeMeters ?? 0
  }

  return order.map((code) => byCode.get(code)!)
}

/* ═════════════════════════════════════════════════════════════════════════ */
/* HOOKS DE DOCTRINA — placeholders con default NEUTRO                          */
/*                                                                             */
/* Estos tres son los enganches donde el coach FIJARÁ su criterio (spec §4).   */
/* Los defaults NO inventan doctrina: son neutros por diseño para que el       */
/* comportamiento actual (sin coste de transición, líder = más volumen) no     */
/* cambie hasta que el coach los conecte.                                       */
/* ═════════════════════════════════════════════════════════════════════════ */

/**
 * (a) COSTE DE LA TRANSICIÓN (T1/T2), en segundos.
 *
 * PLACEHOLDER — default 0: hoy la transición no suma dosis propia. El coach
 * decidirá si un T1 nado→bici o un T2 bici→carrera tienen un coste fijo (¿60 s?
 * ¿120 s?) o dependiente del par de disciplinas, y a qué disciplina se atribuye
 * (ninguna / la de destino / un factor propio) — spec §4.1. Mientras valga 0, el
 * reparto de dosis no cambia respecto a lo que ya hay escrito en los segmentos.
 */
// (a) COSTE DE LA TRANSICIÓN T1/T2. Decisión del coach (2026-08-08): SUMA SIMPLE,
// sin coste extra → un brick pesa lo que suman sus mitades, sin recargo por la
// transición en sí. (Si algún día se quiere darle coste, subir este valor.)
export const TRANSITION_COST = 0

/**
 * (b) AGREGACIÓN DE DUREZA de un brick. Decisión del coach (2026-08-08): MÁXIMO de
 * las mitades + un INCREMENTO por el cambio — un brick pesa MÁS que su tramo más
 * duro porque el cambio de gesto (correr con piernas de bici) es lo duro.
 *
 * El máximo evita infra-estimar (no promedia a la baja); el bump refleja el
 * estímulo de la transición. La MAGNITUD del bump es un parámetro de DOCTRINA:
 * default modesto (+10% relativo, seguro a la escala de dureza), el coach lo
 * afina — yo no recalibro el número.
 */
export const BRICK_HARDNESS_BUMP = 0.1 // +10% sobre la mitad más dura
export function aggregateBrickHardness(halves: readonly number[]): number {
  if (halves.length === 0) return 0
  return Math.max(...halves) * (1 + BRICK_HARDNESS_BUMP)
}

/**
 * (c) DISCIPLINA LÍDER de un brick (para "horas/día", icono, listado).
 *
 * PLACEHOLDER — default = la de MÁS VOLUMEN (más dosis). El coach decidirá si la
 * líder es la de ARRANQUE (como fijó la migración 20260617160000: ciclismo en
 * bici→carrera) o una etiqueta "brick" explícita (spec §4.5). El default "más
 * volumen" es neutro para la agregación de horas/día y no depende del orden.
 *
 * La unidad de comparación es homogénea por brick (bici/carrera comparten
 * segundos; los bricks con natación mezclan metros y segundos, caso en que se
 * compara primero por segundos y se desempata por metros). Empate ⇒ primera
 * disciplina en aparecer (estable).
 *
 * @returns código de la disciplina líder, o `null` si no hay ninguna
 */
export function leadDisciplineOf(split: readonly DisciplineDose[]): string | null {
  if (split.length === 0) return null
  let best = split[0]!
  for (const d of split.slice(1)) {
    if (
      d.durationSeconds > best.durationSeconds ||
      (d.durationSeconds === best.durationSeconds && d.volumeMeters > best.volumeMeters)
    ) {
      best = d
    }
  }
  return best.disciplineCode
}

/* -------------------------------------------------------------------------- */
/* Etiqueta legible de un brick                                                */
/* -------------------------------------------------------------------------- */

const DISCIPLINE_SHORT: Record<string, string> = {
  natacion: 'nado',
  ciclismo: 'bici',
  carrera: 'carrera',
}

/**
 * Etiqueta legible de un brick a partir de los códigos de disciplina en orden
 * de aparición: `"Brick bici→carrera"`, `"Brick nado→bici"`, etc.
 *
 * Recibe los códigos EFECTIVOS (ya resueltos de la sesión). Los desconocidos
 * se muestran tal cual para que el coach vea qué falta mapear.
 *
 * @param disciplineCodes lista de códigos en orden de aparición (primer
 *   elemento = disciplina de arranque, mismo orden que `disciplinesPresent`).
 */
export function brickLabel(disciplineCodes: readonly string[]): string {
  const parts = disciplineCodes.map((c) => DISCIPLINE_SHORT[c] ?? c)
  return `Brick ${parts.join('→')}`
}
