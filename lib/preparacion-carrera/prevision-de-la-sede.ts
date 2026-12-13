import "server-only";

/**
 * LA PREVISIÓN DE LA SEDE para la D-7 de «Preparar carrera»: las horas de la
 * carrera (de la salida a la salida + la duración prevista; sin hora, de 9 a
 * 13) de la previsión horaria de Open-Meteo (`lib/meteo/open-meteo.ts`, con la
 * clave de pago si está: uso comercial), con el WBGT de Liljegren
 * (`lib/meteo/wbgt.ts`) y su MÁXIMO en la ventana, y las horas una a una
 * (`horas`: la guía las pinta, con el viento en el recorrido). La hora de salida se toma
 * como hora de Madrid (`instanteDeMadrid`): en las sedes de fuera de la
 * península cae una hora antes o después, dentro del ±2 °C del WBGT estimado.
 *
 * Lo llama el cron (`app/api/cron/preparar-carrera/route.ts`) como la
 * `PrevisionDeLaSede` de `regenerar-d7.ts`.
 */

import { instanteDeMadrid } from "@/lib/grupo-chat/agenda";
import { ATRIBUCION_OPEN_METEO, obtenerPrevisionHoraria } from "@/lib/meteo/open-meteo";
import type { CondicionMeteo } from "@/lib/meteo/tipos";
import { calcularWbgt } from "@/lib/meteo/wbgt";

import type { ClimaDelInforme } from "./modelo";
import type { PrevisionDeLaSede } from "./regenerar-d7";

type Obtener = (lat: number, lon: number, horas: number) => Promise<{ ok: true; condiciones: CondicionMeteo[] } | { ok: false; error: string }>;

const r1 = (x: number) => Math.round(x * 10) / 10;

/** De las condiciones horarias (la [0] es la hora en curso) al clima del informe. Puro. */
export function climaDeLasHoras(
  condiciones: CondicionMeteo[],
  ahora: Date,
  inicio: Date,
  duracionMin: number,
  lat: number,
  lon: number,
): ClimaDelInforme | null {
  const base = Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate(), ahora.getUTCHours());
  const desde = Math.floor((inicio.getTime() - base) / 3_600_000);
  const hasta = Math.ceil((inicio.getTime() + duracionMin * 60_000 - base) / 3_600_000);
  const horas: Array<{ c: CondicionMeteo; t: string }> = [];
  for (let i = Math.max(0, desde); i <= Math.min(hasta, condiciones.length - 1); i++) {
    horas.push({ c: condiciones[i]!, t: new Date(base + i * 3_600_000).toISOString() });
  }
  if (horas.length === 0) return null;
  const wbgt = horas.map((h) => calcularWbgt(h.c, lat, lon, h.t).wbgtC);
  const r0 = (x: number | null | undefined) => (typeof x === "number" ? Math.round(x) : null);
  return {
    origen: "prevision",
    aire_max_c: r1(Math.max(...horas.map((h) => h.c.temperaturaC))),
    aire_min_c: r1(Math.min(...horas.map((h) => h.c.temperaturaC))),
    agua_c: null,
    humedad_pct: Math.round(horas[0]!.c.humedadPct),
    viento_kmh: Math.round(Math.max(...horas.map((h) => h.c.vientoKmh))),
    wbgt_c: r1(Math.max(...wbgt)),
    consultado_at: ahora.toISOString(),
    fuente: ATRIBUCION_OPEN_METEO,
    horas: horas.map(({ c, t }) => ({
      hora: horaDeMadrid(t),
      temp_c: r1(c.temperaturaC),
      sensacion_c: typeof c.sensacionC === "number" ? r1(c.sensacionC) : null,
      humedad_pct: Math.round(c.humedadPct),
      viento_kmh: Math.round(c.vientoKmh),
      racha_kmh: r0(c.rachaKmh),
      viento_dir: Math.round(c.vientoDirGrados),
      lluvia_mm: typeof c.precipitacionMm === "number" ? r1(c.precipitacionMm) : null,
      lluvia_prob: r0(c.probPrecipitacionPct),
    })),
  };
}

/** «10:00» en hora de Madrid de un instante ISO. */
export function horaDeMadrid(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

export function previsionDeLaSede(ahora: Date, obtener: Obtener = obtenerPrevisionHoraria): PrevisionDeLaSede {
  return async ({ lat, lon, fecha, hora, duracionMin }) => {
    const inicio = instanteDeMadrid(fecha, hora ?? "09:00");
    const duracion = duracionMin ?? 240;
    const horas = Math.ceil((inicio.getTime() + duracion * 60_000 - ahora.getTime()) / 3_600_000) + 2;
    if (horas <= 0 || horas > 16 * 24) return null;
    const r = await obtener(lat, lon, horas);
    // `null` es «no hay previsión» (fuera de los 16 días). Que Open-Meteo FALLE es otra cosa y se LANZA:
    // antes también daba `null`, y la D-7 apuntaba «sin previsión» para siempre por un 503 de una mañana.
    // Quien llama decide: la D-7 lo cuenta como fallo y reintenta mañana (auditoría 2026-12, 02 M4).
    if (!r.ok) throw new Error(`open-meteo: ${r.error}`);
    return climaDeLasHoras(r.condiciones, ahora, inicio, duracion, lat, lon);
  };
}
