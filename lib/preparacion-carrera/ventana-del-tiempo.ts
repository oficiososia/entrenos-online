/**
 * LA VENTANA DEL TIEMPO de una carrera (QA 30-nov): qué horas pedir de la previsión.
 * Puro y sin servidor: lo usan el motor (`motor/servidor.ts`, al pedir la previsión) y
 * la guía (`guia-carrera.ts`, la salida del corredor de referencia de su plan de ritmo).
 *
 * Y LA DE UNA PERSONA (juicio 30-nov, el A4 de Carla): de SU salida (la de su oleada,
 * `plan.salida`) a SU llegada (con su ritmo, `plan.ritmo.tiempo_s`): las horas de la
 * previsión que pinta su informe, el resumen de esas horas y el viento en el recorrido a
 * su paso. Lo usan el pintor del A4 (`informe-carrera.tsx`) y la previsión de D-2; el viento a su
 * paso ya no sale de aquí: va en su plan de ritmo (`plan-de-ritmo.ts`, con SU salida y SUS horas).
 */
import type { HoraDelClima } from "./modelo";

/**
 * La ventana del tiempo de una carrera: desde la PRIMERA salida hasta la llegada
 * típica de la ÚLTIMA oleada (QA 30-nov: Valencia sale en nueve oleadas, de 08:15 a
 * 09:35, y la última llega hacia las 14:00). Sin oleadas, la salida y la duración.
 */
export function ventanaDelTiempo(c: { hora_salida: string | null; logistica?: { cajones?: { oleadas?: ReadonlyArray<{ hora: string | null }> | null } | null } | null }, duracionMin: number | null): { hora: string | null; duracionMin: number | null } {
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const horas = (c.logistica?.cajones?.oleadas ?? []).map((o) => o.hora).filter((h): h is string => typeof h === "string" && /^\d{2}:\d{2}$/.test(h)).sort();
  if (horas.length < 2) return { hora: c.hora_salida, duracionMin };
  const extra = min(horas.at(-1)!) - min(horas[0]!);
  return { hora: horas[0]!, duracionMin: (duracionMin ?? 240) + extra };
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const deMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ES_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** De su salida a su llegada: la hora de salida, la de llegada (con el tiempo más lento) y la duración media (para el viento). */
export interface VentanaDeLaPersona {
  salida: string;
  /** Su llegada con el tiempo más lento de su banda, al minuto («13:30»). */
  llegada: string;
  /** La media de su banda (min): a qué hora pasa por cada km. */
  duracion_min: number;
  /** Su oleada, si sale por oleadas. */
  oleada: number | null;
}

/** Su ventana, o null sin su salida o sin su tiempo (entonces el informe enseña la mañana entera). */
export function ventanaDeLaPersona(plan: {
  salida?: { hora: string | null; oleada?: { n: number } | null } | null;
  ritmo?: { tiempo_s: { rapido: number; lento: number } | null } | null;
} | null): VentanaDeLaPersona | null {
  const salida = plan?.salida?.hora ?? null;
  const t = plan?.ritmo?.tiempo_s ?? null;
  if (!salida || !ES_HORA.test(salida) || !t || !(t.lento > 0) || !(t.rapido > 0)) return null;
  return {
    salida,
    llegada: deMin(aMin(salida) + Math.ceil(t.lento / 60)),
    duracion_min: Math.round((t.rapido + t.lento) / 2 / 60),
    oleada: plan?.salida?.oleada?.n ?? null,
  };
}

/** Las horas de la previsión que tocan su carrera: la de su salida (en punto) hasta la de su llegada. Sin ventana, todas. */
export function horasDeLaVentana(horas: readonly HoraDelClima[] | null | undefined, v: VentanaDeLaPersona | null): HoraDelClima[] {
  const todas = [...(horas ?? [])];
  if (!v) return todas;
  const desde = Math.floor(aMin(v.salida) / 60) * 60;
  const hasta = aMin(v.llegada);
  const suyas = todas.filter((h) => aMin(h.hora) >= desde && aMin(h.hora) <= hasta);
  return suyas.length > 0 ? suyas : todas;
}

/** El resumen de unas horas (el recuadro de la previsión): el aire, el viento máximo, sus rachas y la humedad, de menos a más. */
export function resumenDeLasHoras(horas: readonly HoraDelClima[]): {
  aire_min_c: number;
  aire_max_c: number;
  viento_max_kmh: number;
  racha_max_kmh: number | null;
  humedad_min_pct: number;
  humedad_max_pct: number;
} | null {
  if (horas.length === 0) return null;
  const rachas = horas.map((h) => h.racha_kmh).filter((x): x is number => typeof x === "number");
  return {
    aire_min_c: Math.min(...horas.map((h) => h.temp_c)),
    aire_max_c: Math.max(...horas.map((h) => h.temp_c)),
    viento_max_kmh: Math.max(...horas.map((h) => h.viento_kmh)),
    racha_max_kmh: rachas.length > 0 ? Math.max(...rachas) : null,
    humedad_min_pct: Math.min(...horas.map((h) => h.humedad_pct)),
    humedad_max_pct: Math.max(...horas.map((h) => h.humedad_pct)),
  };
}
