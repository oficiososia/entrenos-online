/**
 * vista-semanas.ts — lo que la VISTA DE SEMANAS del plan (pestaña «Semanas»,
 * filas = semanas, columnas = lunes…domingo) decide sin tocar la base. PURO.
 *
 * Lo pinta `components/periodization/microcycle-grid.tsx` (una fila por
 * semana). Nada de aquí escribe ni consulta: todo sale de lo que ya se trajo.
 *
 *  · `ordenarSesionesDelDia` — un día puede tener 1, 2 o 3 sesiones (su
 *    semana real tiene lunes y viernes con carrera + fuerza + natación); se
 *    ordenan por la hora (`scheduled_time`) y las que no la tienen van al final,
 *    sin perder el orden en que llegaron.
 *  · `resumenDeLoHecho` — lo hecho de una sesión en una línea («✓ 30'59" ·
 *    6,3 km · 26 TSS»): la actividad emparejada manda; sin ella, el estado y el
 *    TSS que apuntó el entrenador; nunca se inventa un número.
 */

import { formatDuration } from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Orden de las sesiones de un día                                             */
/* -------------------------------------------------------------------------- */

/** Lo mínimo de una sesión para ordenarla dentro de su día. */
export interface SesionOrdenable {
  scheduled_time: string | null;
}

/**
 * Sesiones de un día en el orden en que se hacen: por hora, y las que no
 * tienen hora al final en el orden en que llegaron (estable). No muta.
 */
export function ordenarSesionesDelDia<T extends SesionOrdenable>(sesiones: readonly T[]): T[] {
  return sesiones
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ha = a.s.scheduled_time;
      const hb = b.s.scheduled_time;
      if (ha && hb && ha !== hb) return ha.localeCompare(hb);
      if (ha && !hb) return -1;
      if (!ha && hb) return 1;
      return a.i - b.i;
    })
    .map((x) => x.s);
}

/* -------------------------------------------------------------------------- */
/* Lo hecho                                                                    */
/* -------------------------------------------------------------------------- */

/** Actividad emparejada, reducida (ver `fetchHechoPorAsignacion`). */
export interface ActividadHecha {
  moving_time_s: number | null;
  distance_m: number | null;
  tss: number | null;
}

export interface SesionConEstado {
  status: "planned" | "completed" | "skipped";
  actual_tss?: number | null;
}

export interface ResumenDeLoHecho {
  /** `hecho` (con actividad o marcada), `saltado`. */
  tipo: "hecho" | "saltado";
  /** La línea que se pinta, sin el «✓». */
  texto: string;
}

function formatKm(m: number): string {
  const km = m / 1000;
  return `${km.toLocaleString("es-ES", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/**
 * Una línea con lo hecho. `null` = todavía no hay nada hecho que contar
 * (planificada y sin actividad emparejada).
 *
 * Prioridad: la ACTIVIDAD emparejada (duración, distancia, TSS de la
 * actividad); si no hay, el estado `completed` con el TSS que apuntó el
 * entrenador. Cada pieza solo sale si existe — no hay «0 TSS» inventados.
 */
export function resumenDeLoHecho(
  sesion: SesionConEstado,
  actividad?: ActividadHecha | null,
): ResumenDeLoHecho | null {
  if (actividad) {
    const partes: string[] = [];
    if (actividad.moving_time_s != null && actividad.moving_time_s > 0) {
      partes.push(formatDuration(actividad.moving_time_s));
    }
    if (actividad.distance_m != null && actividad.distance_m >= 50) {
      partes.push(formatKm(actividad.distance_m));
    }
    const tss = actividad.tss ?? sesion.actual_tss ?? null;
    if (tss != null && tss > 0) partes.push(`${Math.round(tss)} TSS`);
    return { tipo: "hecho", texto: partes.length > 0 ? partes.join(" · ") : "Hecho" };
  }
  if (sesion.status === "completed") {
    const tss = sesion.actual_tss ?? null;
    return { tipo: "hecho", texto: tss != null && tss > 0 ? `Hecho · ${Math.round(tss)} TSS` : "Hecho" };
  }
  if (sesion.status === "skipped") return { tipo: "saltado", texto: "Saltado" };
  return null;
}
