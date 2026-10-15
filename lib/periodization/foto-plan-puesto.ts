/**
 * foto-plan-puesto.ts — «LA FOTO SALE DE LO QUE HAS PUESTO»: las filas PLAN de
 * la Foto de SOLO LECTURA (km, h:mm y nº de sesiones por disciplina; sesiones
 * y minutos por zona) a partir de los entrenos colocados en el calendario de
 * cada semana, no de la rejilla del motor (`microcycle_plan_volume`, el
 * presupuesto que nadie recalcula al poner, mover o quitar un entreno).
 *
 * NO CUENTA NADA POR SU CUENTA. Qué cuenta, cuánto dura, cuántos metros, la
 * fuerza, los bricks y las propuestas sin aceptar los decide
 * `totales-por-disciplina.ts` (`medirAsignacion`, `segundosPorZona`), la
 * misma cuenta que la columna TOTAL de cada semana y los «Totales del plan».
 * Esto solo lo traduce a la forma de la Foto:
 *   · `por_disciplina[code]`: los segundos y metros de cada tramo a su
 *     disciplina (`null` = ninguno de la semana trae esa medida, no «0») y
 *     una sesión a la disciplina donde cuenta (la fuerza, en `gimnasio`);
 *   · `por_zona[zona]`: la sesión cuenta en su zona titular (la del bloque;
 *     sin ella, la de más dosis de su estructura; en una sesión compuesta, la
 *     de su tramo más largo) y los minutos de cada tramo se reparten por zona.
 *
 * PURO. Lo llama `foto-del-plan.ts` (`cargarFotoDelPlan`, que lee las
 * asignaciones con `fetchAsignacionesDeSemanas` y rellena
 * `weeks[].plan_puesto`); lo pinta la Foto en modo `soloLectura`
 * (`components/periodization/periodization-foto.tsx`); lo prueba
 * `foto-plan-puesto.test.ts`.
 */

import { isValidStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import {
  medirAsignacion,
  segundosPorZona,
  type AsignacionContable,
  type TramoMedido,
} from "./totales-por-disciplina";

export interface PlanPuestoDeDisciplina {
  /** Metros puestos; `null` = ningún entreno de la semana los trae. */
  planned_distance_m: number | null;
  /** Segundos puestos; `null` = ningún entreno de la semana trae tiempo. */
  planned_duration_s: number | null;
  planned_sessions_count: number;
}

export interface PlanPuestoDeSemana {
  por_disciplina: Record<string, PlanPuestoDeDisciplina>;
  /** Por código de zona (`Z1`…`Z8`): sesiones y minutos por disciplina. */
  por_zona: Record<string, { sessions_by_discipline: Record<string, number>; minutes_by_discipline: Record<string, number> }>;
}

/** Lo puesto en una semana sin entrenos. */
export const PLAN_PUESTO_VACIO: PlanPuestoDeSemana = { por_disciplina: {}, por_zona: {} };

/** La zona donde cuenta un tramo: la de su bloque; sin ella, la de más dosis de su estructura. */
function zonaTitular(t: TramoMedido): string | null {
  if (t.zona) return t.zona;
  if (!isValidStructure(t.estructura)) return null;
  let mejor: string | null = null;
  let max = 0;
  for (const [z, v] of sessionZoneSplit(t.estructura).byZone) {
    if (v > max) {
      mejor = z;
      max = v;
    }
  }
  return mejor;
}

/**
 * Lo puesto en cada semana, por `microcycle_id`. Una semana sin asignaciones
 * que cuenten no aparece en el mapa.
 */
export function planPuestoPorSemana(
  asignaciones: Iterable<AsignacionContable & { microcycle_id: string }>,
): Map<string, PlanPuestoDeSemana> {
  const out = new Map<string, PlanPuestoDeSemana>();
  for (const a of asignaciones) {
    const medida = medirAsignacion(a);
    if (!medida) continue;
    let semana = out.get(a.microcycle_id);
    if (!semana) {
      semana = { por_disciplina: {}, por_zona: {} };
      out.set(a.microcycle_id, semana);
    }
    const s = semana;
    const deDisciplina = (code: string): PlanPuestoDeDisciplina =>
      (s.por_disciplina[code] ??= { planned_distance_m: null, planned_duration_s: null, planned_sessions_count: 0 });
    const deZona = (zona: string) => (s.por_zona[zona] ??= { sessions_by_discipline: {}, minutes_by_discipline: {} });

    for (const t of medida.tramos) {
      const p = deDisciplina(t.code);
      if (t.segundos != null) p.planned_duration_s = (p.planned_duration_s ?? 0) + t.segundos;
      if (t.metros != null) p.planned_distance_m = (p.planned_distance_m ?? 0) + t.metros;
      if (t.segundos == null) continue;
      for (const { zona, segundos } of segundosPorZona(t)) {
        if (!zona || segundos <= 0) continue;
        const z = deZona(zona);
        z.minutes_by_discipline[t.code] = (z.minutes_by_discipline[t.code] ?? 0) + segundos / 60;
      }
    }

    deDisciplina(medida.code).planned_sessions_count += 1;
    // La zona de la sesión: la de su tramo más largo (el primero si ninguno trae tiempo).
    const principal = [...medida.tramos]
      .sort((x, y) => (y.segundos ?? 0) - (x.segundos ?? 0))
      .map(zonaTitular)
      .find((z) => z != null);
    if (principal) {
      const z = deZona(principal);
      z.sessions_by_discipline[medida.code] = (z.sessions_by_discipline[medida.code] ?? 0) + 1;
    }
  }

  // Los minutos, enteros (como en la rejilla); sin dejar ceros que se lean como medida.
  for (const semana of out.values()) {
    for (const zona of Object.values(semana.por_zona)) {
      for (const [d, m] of Object.entries(zona.minutes_by_discipline)) {
        const r = Math.round(m);
        if (r > 0) zona.minutes_by_discipline[d] = r;
        else delete zona.minutes_by_discipline[d];
      }
    }
  }
  return out;
}
