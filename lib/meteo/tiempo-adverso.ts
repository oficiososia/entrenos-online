/**
 * «TIEMPO ADVERSO» para una cita al aire libre del grupo (el aviso del chat,
 * spec `docs/specs/grupo-chat/DISENO.md` §5.3). PURO: recibe las horas de la
 * previsión que caen dentro de la cita y dice si hay algo que avisar y qué.
 *
 * NO inventa umbrales: son los que ya usa Nexo, con nombre aquí porque esos
 * módulos viven solo en la app del atleta (el cron corre en la del
 * entrenador). `tiempo-adverso.test.ts` comprueba que valen lo mismo que allí:
 *   · lluvia: una hora NO es seca con probabilidad ≥ 30 % o ≥ 0,2 mm
 *     (`REGLA_SECO_POR_DEFECTO`, `entrenos-atleta/lib/meteo/ventanas-secas.ts`);
 *   · viento: ≥ 15 km/h o rachas ≥ 30 km/h (`VIENTO_RELEVANTE`,
 *     `entrenos-atleta/lib/meteo/tiempo-de-la-sesion.ts`);
 *   · frío: por debajo de 8 °C (`MEJOR_HORA.umbralFrioC`, `mejor-hora.ts`);
 *   · calor: WBGT por encima de 15 °C, solo carrera
 *     (`PARAMETROS_AJUSTE_CALOR_POR_DEFECTO.wbgtOptimoMax`, el aviso de calor de «Hoy»);
 *   · tormenta: código WMO 95–99.
 * Son parámetros de doctrina: se cambian aquí, con nombre, nunca sueltos.
 *
 * Quién lo llama: `lib/grupo-chat/cron-chat.ts` (la víspera y la pasada de las 06:00).
 */

import type { CondicionMeteo } from "@/lib/meteo/tipos";
import { calcularWbgt } from "@/lib/meteo/wbgt";

export const UMBRALES_TIEMPO_ADVERSO = {
  lluviaProbPct: 30,
  lluviaMm: 0.2,
  vientoKmh: 15,
  rachaKmh: 30,
  frioC: 8,
  wbgtCalorC: 15,
} as const;

export type MotivoAdverso = "lluvia" | "viento" | "frio" | "calor" | "tormenta";

export interface HoraDePrevision {
  /** ISO del instante que describe la condición. */
  instante: string;
  condicion: CondicionMeteo;
}

export interface TiempoAdverso {
  motivos: MotivoAdverso[];
  /** «lluvia 60 % · rachas de 38 km/h · 6 °C». */
  texto: string;
}

export function tiempoAdverso(
  horas: readonly HoraDePrevision[],
  opciones: { esCarrera: boolean; lat: number; lon: number },
  u = UMBRALES_TIEMPO_ADVERSO,
): TiempoAdverso | null {
  if (horas.length === 0) return null;
  const c = horas.map((h) => h.condicion);
  const partes: string[] = [];
  const motivos: MotivoAdverso[] = [];

  if (c.some((x) => x.codigoTiempo != null && x.codigoTiempo >= 95 && x.codigoTiempo <= 99)) {
    motivos.push("tormenta");
    partes.push("tormenta");
  }

  const prob = Math.max(...c.map((x) => x.probPrecipitacionPct ?? 0));
  const mm = c.reduce((s, x) => s + (x.precipitacionMm ?? 0), 0);
  if (c.some((x) => (x.probPrecipitacionPct ?? 0) >= u.lluviaProbPct || (x.precipitacionMm ?? 0) >= u.lluviaMm)) {
    motivos.push("lluvia");
    partes.push(mm >= u.lluviaMm ? `lluvia ${Math.round(prob)} % (${mm.toFixed(1).replace(".", ",")} mm)` : `lluvia ${Math.round(prob)} %`);
  }

  const viento = Math.max(...c.map((x) => x.vientoKmh));
  const racha = Math.max(...c.map((x) => x.rachaKmh ?? 0));
  if (viento >= u.vientoKmh || racha >= u.rachaKmh) {
    motivos.push("viento");
    partes.push(racha >= u.rachaKmh ? `rachas de ${Math.round(racha)} km/h` : `viento de ${Math.round(viento)} km/h`);
  }

  const minima = Math.min(...c.map((x) => x.temperaturaC));
  if (minima < u.frioC) {
    motivos.push("frio");
    partes.push(`${Math.round(minima)} °C`);
  }

  if (opciones.esCarrera) {
    const wbgt = Math.max(...horas.map((h) => calcularWbgt(h.condicion, opciones.lat, opciones.lon, h.instante).wbgtC));
    if (wbgt > u.wbgtCalorC) {
      motivos.push("calor");
      partes.push(`calor (WBGT ${Math.round(wbgt)} °C)`);
    }
  }

  return motivos.length > 0 ? { motivos, texto: partes.join(" · ") } : null;
}
