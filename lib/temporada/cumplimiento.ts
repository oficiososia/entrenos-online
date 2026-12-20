/**
 * lib/temporada/cumplimiento.ts — EL ESTADO DE CUMPLIMIENTO de una sesión, el
 * color de su tarjeta en la semana de la Temporada (decisión 21 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md): **hecha** (≥ 80 % de lo
 * planificado), **parcial** (50–79 %), **no hecha**; y, antes de que pase,
 * **hoy** o **prevista**. Una sesión **opcional** no hecha nunca sale como «no
 * hecha» ni suma a las horas previstas; lo hecho, sí (decisión 15; la marca
 * es `workout_assignments.opcional`, `lib/periodization/sesion-opcional.ts`). PURO.
 *
 * Qué se compara, por orden: la duración (lo hecho en movimiento frente a la
 * duración que manda, `medidaPlanificada`); si no hay duración, la distancia;
 * si tampoco, el TSS. Sin nada planificado que medir, una actividad cuenta
 * como hecha. Marcada a mano sin actividad = hecha (lo hecho es lo
 * planificado, como en `planificado-y-hecho.ts`).
 *
 * Lo llama la semana de `components/temporada/`; lo prueba `cumplimiento.test.ts`.
 */

import type { ActividadHecha } from "@/lib/periodization/vista-semanas";

/** ⚠️ PARÁMETRO — desde aquí (incluido) la sesión está hecha. Fijo por decisión 21. */
export const UMBRAL_HECHA = 0.8;
/** ⚠️ PARÁMETRO — desde aquí (incluido) y por debajo de `UMBRAL_HECHA`, parcial. */
export const UMBRAL_PARCIAL = 0.5;

export type EstadoDeCumplimiento = "hecha" | "parcial" | "no_hecha" | "hoy" | "prevista" | "opcional";

export interface Cumplimiento {
  estado: EstadoDeCumplimiento;
  /** El % de lo planificado que se hizo (redondeado), si se pudo medir. */
  pct: number | null;
}

export interface SesionParaCumplimiento {
  fecha: string;
  status: "planned" | "completed" | "skipped";
  /** Lo planificado que manda (`medidaPlanificada`). */
  duracionS: number | null;
  metros: number | null;
  tss: number | null;
  /** La actividad emparejada, si la hay. */
  hecho: ActividadHecha | null;
  opcional?: boolean;
}

function proporcion(s: SesionParaCumplimiento): number | null {
  const h = s.hecho;
  if (!h) return null;
  if (s.duracionS && s.duracionS > 0 && h.moving_time_s != null) return h.moving_time_s / s.duracionS;
  if (s.metros && s.metros > 0 && h.distance_m != null) return h.distance_m / s.metros;
  if (s.tss && s.tss > 0 && h.tss != null) return h.tss / s.tss;
  return null;
}

/** El estado de la sesión el día `hoy` (`YYYY-MM-DD`). */
export function cumplimientoDeLaSesion(s: SesionParaCumplimiento, hoy: string): Cumplimiento {
  const p = proporcion(s);
  if (s.hecho) {
    if (p == null) return { estado: "hecha", pct: null };
    const pct = Math.round(p * 100);
    if (p >= UMBRAL_HECHA) return { estado: "hecha", pct };
    if (p >= UMBRAL_PARCIAL) return { estado: "parcial", pct };
    return { estado: s.opcional ? "opcional" : "no_hecha", pct };
  }
  if (s.status === "completed") return { estado: "hecha", pct: null };
  if (s.status === "skipped") return { estado: s.opcional ? "opcional" : "no_hecha", pct: null };
  if (s.opcional) return { estado: "opcional", pct: null };
  if (s.fecha < hoy) return { estado: "no_hecha", pct: null };
  if (s.fecha === hoy) return { estado: "hoy", pct: null };
  return { estado: "prevista", pct: null };
}

/** La etiqueta de la tarjeta: «Hecha», «Parcial · 70 %», «No hecha», «Hoy», «Opcional»; «» = prevista. */
export function etiquetaDeCumplimiento(c: Cumplimiento): string {
  switch (c.estado) {
    case "hecha":
      return "Hecha";
    case "parcial":
      return c.pct != null ? `Parcial · ${c.pct} %` : "Parcial";
    case "no_hecha":
      return "No hecha";
    case "hoy":
      return "Hoy";
    case "opcional":
      return "Opcional";
    case "prevista":
      return "";
  }
}

/** Lo hecho frente a lo planificado de la semana, en horas (las opcionales no suman a lo previsto). */
export function horasDeLaSemana(sesiones: readonly SesionParaCumplimiento[]): { previstas: number; hechas: number } {
  let previstas = 0;
  let hechas = 0;
  for (const s of sesiones) {
    if (!s.opcional && s.duracionS) previstas += s.duracionS / 3600;
    if (s.hecho?.moving_time_s) hechas += s.hecho.moving_time_s / 3600;
    else if (s.status === "completed" && s.duracionS) hechas += s.duracionS / 3600;
  }
  return { previstas, hechas };
}
