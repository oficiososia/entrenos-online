/**
 * LA RECOGIDA DEL DORSAL, DENTRO DEL CALENDARIO DE LA SEMANA (mejora 6, 4-dic). NACE AQUÍ y se
 * copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/dorsal-en-el-calendario.ts`,
 * `npm run espejo:check` del atleta). Lo usaba el pintor del plan de Nexo, que se retiró (el
 * pintor único, 6-dic): pendiente de que lo monte el informe personal (`informe-carrera.tsx`).
 *
 * El día, el horario y el sitio de la recogida SIGUEN en la logística de la carrera
 * (`carrera.logistica.dorsal`, la tabla Qué · Dónde · Cuándo de «Logística»): el calendario los
 * LEE de allí al pintar, sin copiarlos al plan (`cifras.plan.calendario` no cambia). Un concepto,
 * un sitio: si la organización cambia el horario, cambia en los dos a la vez.
 *
 *   · `recogidasDelDorsal`: cada día de recogida publicado, con su día respecto a la carrera
 *     (D-2, D-1…), su horario (`horarioDelDia`, el mismo de la logística) y el enlace al mapa del
 *     sitio (`enlacesDeLaLogistica`, el mismo de la logística: la dirección publicada como
 *     búsqueda). Solo los días de antes o del día de la carrera.
 *   · `calendarioConElDorsal`: los días del calendario (D-28…D0) con la recogida en su día; si
 *     ese día no tenía nada, entra como un día más, en su orden. Fuera de la ventana del
 *     calendario (antes de su primer día), no entra: sigue en «Logística».
 *
 * Puro: sin red, sin base, sin reloj.
 */

import { enlacesDeLaLogistica, type EnlaceAlMapa } from "./enlace-al-mapa";
import { horarioDelDia, type Logistica } from "./logistica";
import type { DiaDelCalendario } from "./plan";
import { diasEntre } from "./reglas";

/** Un día de recogida del dorsal, para pintarlo en el calendario. */
export interface RecogidaDelDorsal {
  /** Respecto a la carrera: -2, -1, 0… */
  dia: number;
  fecha: string;
  /** «10:00–20:00», «hasta 09:00», «sin horario publicado» (`horarioDelDia`). */
  horario: string;
  /** El sitio como lo dice la organización; null si no lo dice. */
  lugar: string | null;
  /** El sitio en Google Maps (la dirección publicada); null si no se sabe dónde es. */
  mapa: EnlaceAlMapa | null;
}

/** Un día del calendario con, si toca, la recogida del dorsal. */
export interface DiaDelCalendarioConDorsal extends DiaDelCalendario {
  dorsal: RecogidaDelDorsal | null;
}

/** Lo que hace falta de la carrera: su fecha, su ciudad y su logística. */
export interface CarreraDelDorsal {
  fecha: string | null;
  ciudad?: string | null;
  logistica?: Logistica | null;
}

const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Cada día de recogida publicado, del primero al último, hasta el día de la carrera. */
export function recogidasDelDorsal(carrera: CarreraDelDorsal): RecogidaDelDorsal[] {
  const d = carrera.logistica?.dorsal;
  if (!d || !carrera.fecha || !ES_FECHA.test(carrera.fecha)) return [];
  const mapa = enlacesDeLaLogistica(carrera.logistica, carrera.ciudad).dorsal;
  return d.dias
    .filter((x) => ES_FECHA.test(x.fecha))
    .map((x) => ({ dia: diasEntre(carrera.fecha!, x.fecha), fecha: x.fecha, horario: horarioDelDia(x), lugar: d.lugar ?? d.direccion ?? null, mapa }))
    .filter((x) => x.dia <= 0)
    .sort((a, b) => a.dia - b.dia);
}

/** «Recoge el dorsal: 10:00–20:00, en FIBES, Palacio de Exposiciones y Congresos.» */
export function textoDeLaRecogida(r: Pick<RecogidaDelDorsal, "horario" | "lugar">): string {
  const cuando = r.horario === "sin horario publicado" ? "aún sin horario publicado" : r.horario;
  return `Recoge el dorsal: ${cuando}${r.lugar ? `, en ${r.lugar}` : ""}.`;
}

/**
 * Los días del calendario con la recogida en su día (lee `carrera.logistica`, no la copia). Sin
 * calendario (sin fecha o carrera pasada), vacío: la recogida sigue en «Logística». Una recogida
 * antes del primer día del calendario no entra.
 */
export function calendarioConElDorsal(calendario: readonly DiaDelCalendario[], carrera: CarreraDelDorsal): DiaDelCalendarioConDorsal[] {
  const dias: DiaDelCalendarioConDorsal[] = calendario.map((d) => ({ ...d, dorsal: null }));
  if (dias.length === 0) return dias;
  const primero = Math.min(...dias.map((d) => d.dia));
  for (const r of recogidasDelDorsal(carrera)) {
    if (r.dia < primero) continue;
    const dia = dias.find((d) => d.dia === r.dia);
    if (dia) dia.dorsal = r;
    else dias.push({ dia: r.dia, fecha: r.fecha, eventos: [], dorsal: r });
  }
  return dias.sort((a, b) => a.dia - b.dia);
}
