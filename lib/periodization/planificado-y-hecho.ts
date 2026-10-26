/**
 * planificado-y-hecho.ts — LA REJILLA PLANIFICADO | HECHO del entreno de un
 * atleta, como la del modal de TrainingPeaks: duración, distancia, velocidad
 * media, ritmo medio y TSS, cada una con lo planificado y lo hecho. PURO.
 *
 * Lo planificado es lo que MANDA en la fila (`planned_duration_s` sobre la
 * del bloque, `planned_distance_m` sobre los metros del bloque: la misma
 * regla que `duracionQueManda`, lib/workouts/assignment-duration.ts); lo hecho
 * es la actividad emparejada (`ActividadHecha`, vista-semanas.ts) y, sin ella,
 * solo el TSS que se apuntó. La velocidad y el ritmo se DERIVAN de duración y
 * distancia cuando están las dos; nunca se inventa un número.
 *
 * MARCADA SIN DATOS (caso (b) de `estadoDelHecho`, lib/actividades/hecho-del-dia.ts):
 * hecha a mano y sin actividad. Lo hecho ES lo planificado, fila a fila, con
 * `segunPlan` para que se pinte distinto de lo medido. Si llega la actividad,
 * manda la real.
 *
 * Lo pinta la ficha del entreno (`components/periodization/assignment-detail-sheet.tsx`).
 */

import { formatDuration, formatPace, formatVolume } from "@/lib/format";
import type { ActividadHecha } from "./vista-semanas";
import type { EstadoDelHecho } from "@/lib/actividades/hecho-del-dia";

export interface PlanificadoDeLaSesion {
  /** Código de disciplina (`natacion`, `ciclismo`, `carrera`…), o null. */
  disciplina: string | null;
  /** `planned_duration_s` de la fila. */
  duracionDelPlanS?: number | null;
  /** `workout_blocks.target_duration_seconds` del entreno. */
  duracionDelBloqueS?: number | null;
  /** `planned_distance_m` de la fila. */
  distanciaDelPlanM?: number | null;
  /** `workout_blocks.target_volume_meters` del entreno. */
  distanciaDelBloqueM?: number | null;
  /** `planned_tss`. */
  tss?: number | null;
}

export interface FilaPlanificadoHecho {
  clave: "duracion" | "distancia" | "velocidad" | "ritmo" | "tss";
  etiqueta: string;
  planificado: string | null;
  hecho: string | null;
  /** Lo hecho de esta fila es lo planificado (marcada sin datos), no una medida. */
  segunPlan: boolean;
}

/** Lo planificado de una asignación, tal como lo leen la rejilla y la tarjeta. */
export function planificadoDeAsignacion(a: {
  planned_duration_s?: number | null;
  planned_distance_m?: number | null;
  planned_tss?: number | null;
  workout?: { block?: { target_duration_seconds?: number | null; target_volume_meters?: number | null } | null } | null;
}, disciplina: string | null): PlanificadoDeLaSesion {
  const bloque = a.workout?.block ?? null;
  return {
    disciplina,
    duracionDelPlanS: a.planned_duration_s ?? null,
    duracionDelBloqueS: bloque?.target_duration_seconds ?? null,
    distanciaDelPlanM: a.planned_distance_m ?? null,
    distanciaDelBloqueM: bloque?.target_volume_meters ?? null,
    tss: a.planned_tss ?? null,
  };
}

/** La duración y la distancia que mandan en lo planificado. PURA. */
export function medidaPlanificada(p: PlanificadoDeLaSesion): { duracionS: number | null; metros: number | null } {
  const duracionS = p.duracionDelPlanS ?? p.duracionDelBloqueS ?? null;
  const metros = p.distanciaDelPlanM ?? p.distanciaDelBloqueM ?? null;
  return {
    duracionS: duracionS != null && duracionS > 0 ? duracionS : null,
    metros: metros != null && metros > 0 ? metros : null,
  };
}

function velocidad(s: number | null, m: number | null): string | null {
  if (s == null || m == null || s <= 0 || m <= 0) return null;
  return `${((m / s) * 3.6).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km/h`;
}

function ritmo(s: number | null, m: number | null, disciplina: string | null): string | null {
  if (s == null || m == null || s <= 0 || m <= 0) return null;
  return disciplina === "natacion" ? formatPace((s / m) * 100, "100m") : formatPace((s / m) * 1000, "km");
}

function km(m: number | null): string | null {
  if (m == null || m <= 0) return null;
  if (m < 1000) return formatVolume(m);
  return `${(m / 1000).toLocaleString("es-ES", { maximumFractionDigits: 2 })} km`;
}

/** Las filas de la rejilla. PURA. */
export function filasPlanificadoYHecho(
  p: PlanificadoDeLaSesion,
  hecho: ActividadHecha | null | undefined,
  tssApuntado: number | null = null,
  estado: EstadoDelHecho | null = null,
): FilaPlanificadoHecho[] {
  const plan = medidaPlanificada(p);
  if (estado === "marcado-sin-datos" && !hecho) {
    // Lo hecho es lo planificado (y el TSS que apuntó el entrenador, si lo corrigió).
    return filasPlanificadoYHecho(p, { moving_time_s: plan.duracionS, distance_m: plan.metros, tss: tssApuntado ?? p.tss ?? null }).map(
      (f) => ({ ...f, segunPlan: f.hecho != null && !(f.clave === "tss" && tssApuntado != null) }),
    );
  }
  const hs = hecho?.moving_time_s != null && hecho.moving_time_s > 0 ? hecho.moving_time_s : null;
  const hm = hecho?.distance_m != null && hecho.distance_m >= 50 ? hecho.distance_m : null;
  const tssHecho = hecho?.tss ?? tssApuntado;
  const nado = p.disciplina === "natacion";
  return [
    { clave: "duracion", etiqueta: "Duración", planificado: plan.duracionS ? formatDuration(plan.duracionS) : null, hecho: hs ? formatDuration(hs) : null, segunPlan: false },
    {
      clave: "distancia",
      etiqueta: "Distancia",
      planificado: nado ? (plan.metros ? formatVolume(plan.metros) : null) : km(plan.metros),
      hecho: nado ? (hm ? formatVolume(hm) : null) : km(hm),
      segunPlan: false,
    },
    { clave: "velocidad", etiqueta: "Velocidad media", planificado: velocidad(plan.duracionS, plan.metros), hecho: velocidad(hs, hm), segunPlan: false },
    { clave: "ritmo", etiqueta: "Ritmo medio", planificado: ritmo(plan.duracionS, plan.metros, p.disciplina), hecho: ritmo(hs, hm, p.disciplina), segunPlan: false },
    {
      clave: "tss",
      etiqueta: "TSS",
      planificado: p.tss != null && p.tss > 0 ? String(Math.round(p.tss)) : null,
      hecho: tssHecho != null && tssHecho > 0 ? String(Math.round(tssHecho)) : null,
      segunPlan: false,
    },
  ];
}
