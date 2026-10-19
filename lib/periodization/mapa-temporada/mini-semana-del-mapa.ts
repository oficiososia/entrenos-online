/**
 * mini-semana-del-mapa.ts — De la MINI SEMANA de un bloque a lo que el mapa
 * deriva de ella (propuesta mini-semana-mesociclo §4.7 y §5.7, decisión 7).
 * Puro.
 *
 * En un bloque con mini semana PROPIA, y para cada deporte de resistencia que
 * tenga sesiones en ella:
 *   · la FASE de la casilla la sigue poniendo él (mueve las horas, es del
 *     bloque entero): aquí no se toca;
 *   · la ZONA DE FOCO se DERIVA: la unión de las zonas ≥ Z3 de sus sesiones
 *     `series` (`zonasEfectivas`);
 *   · «SIN CARGA» se deriva: sin sesiones `series` ⇒ sin carga;
 *   · la MEZCLA del TSS previsto sale de sus sesiones (`mezclaDeLaMiniSemana`),
 *     en vez de `mezclaDeCasilla` (el 20 % de foco a partes iguales).
 * Un deporte SIN sesiones en la mini semana no se deriva: su casilla manda
 * como hoy (la mini semana no dice nada de él). Un bloque sin mini semana
 * propia tampoco: todo como siempre (los bloques sin ella no se pueden dejar
 * de soportar).
 *
 * Lo llaman `borrador.ts` (`aBloquesDelMotor`), `casillas.ts`
 * (`resolverCasilla`), `carga-prevista.ts` (`tssDeHoras`) y la tabla del mapa
 * (`components/periodization/mapa-temporada/tabla-del-mapa.tsx`).
 */

import type { ZoneCode } from "@/lib/library/types";
import { repartoPorZona, zonasEfectivas, type SesionTipo } from "@/lib/periodization/mini-semana";
import { zoneNumber } from "@/lib/zones";
import type { ParametrosMapaTemporada } from "./parametros";
import type { CasillaDeResistencia, DeporteDeResistencia, TiposDeBloque } from "./tipos";
import { zonaDeFoco } from "./zonas-de-foco";

/** La zona más baja que cuenta como foco (la de calidad: Z3). */
export const ZONA_MINIMA_DE_FOCO_DE_LA_MINI_SEMANA = 3;

const DEPORTES: readonly DeporteDeResistencia[] = ["natacion", "ciclismo", "carrera"];

/** Las sesiones de `deporte` (la disciplina de la mini semana es el mismo código). */
export function sesionesDelDeporte(sesiones: readonly SesionTipo[] | null | undefined, deporte: DeporteDeResistencia): SesionTipo[] {
  return (sesiones ?? []).filter((s) => s.disciplina === deporte);
}

/**
 * Lo que la mini semana dice del foco de un deporte: la unión de las zonas
 * ≥ Z3 de sus `series`, y «sin carga» si no tiene ninguna `series`. PURA.
 */
export function focoDeLaMiniSemana(delDeporte: readonly SesionTipo[]): { zonas: ZoneCode[]; sinCarga: boolean } {
  const series = delDeporte.filter((s) => s.tipo === "series");
  const zonas = new Set<ZoneCode>();
  for (const s of series) {
    for (const z of zonasEfectivas(s)) if ((zoneNumber(z) ?? 0) >= ZONA_MINIMA_DE_FOCO_DE_LA_MINI_SEMANA) zonas.add(z);
  }
  return { zonas: [...zonas].sort((a, b) => (zoneNumber(a) ?? 0) - (zoneNumber(b) ?? 0)), sinCarga: series.length === 0 };
}

/**
 * Los tipos del bloque con la zona de foco y «sin carga» de los deportes que
 * tienen sesiones en la mini semana SUSTITUIDOS por lo derivado. Lo demás (fase,
 * nota, «no entra») queda como está; sin mini semana devuelve los mismos
 * `tipos`. No muta. PURA.
 */
export function tiposConMiniSemana(tipos: TiposDeBloque, sesiones: readonly SesionTipo[] | null | undefined): TiposDeBloque {
  if (!sesiones || sesiones.length === 0) return tipos;
  let out = tipos;
  for (const d of DEPORTES) {
    if (tipos[d] === null) continue;
    const suyas = sesionesDelDeporte(sesiones, d);
    if (suyas.length === 0) continue;
    const { zonas, sinCarga } = focoDeLaMiniSemana(suyas);
    const base: CasillaDeResistencia = tipos[d] ?? {};
    if (out === tipos) out = { ...tipos };
    out[d] = { ...base, zona_foco: zonaDeFoco(zonas), carga: sinCarga ? "sin_carga" : null };
  }
  return out;
}

/** ¿Está esta casilla derivada de la mini semana? (el deporte tiene sesiones en ella). */
export function estaDerivadaDeLaMiniSemana(sesiones: readonly SesionTipo[] | null | undefined, deporte: DeporteDeResistencia): boolean {
  return sesionesDelDeporte(sesiones, deporte).length > 0;
}

/**
 * La mezcla de zonas (% de tiempo) que sale de las sesiones de un deporte en
 * la mini semana (§5.7): cada sesión pesa por su duración si la tiene y, las
 * que no, como la media de las que sí (todas por igual si ninguna la tiene);
 * el peso de cada sesión se reparte a partes iguales entre sus zonas
 * efectivas (`repartoPorZona`, la misma regla que la Foto del motor). `[A CALIBRAR]` con él. `sin_carga` = todo en `zona_rodaje`, como
 * hoy. `null` si ninguna sesión trae zona (manda entonces la metodología). PURA.
 */
export function mezclaDeLaMiniSemana(
  delDeporte: readonly SesionTipo[],
  params: ParametrosMapaTemporada,
): Array<{ zone_code: string; target_pct: number }> | null {
  if (delDeporte.length === 0) return null;
  if (focoDeLaMiniSemana(delDeporte).sinCarga) return [{ zone_code: params.zona_rodaje, target_pct: 100 }];
  const conDuracion = delDeporte.filter((s) => s.duracionS != null && s.duracionS > 0);
  const media = conDuracion.length > 0 ? conDuracion.reduce((n, s) => n + (s.duracionS ?? 0), 0) / conDuracion.length : 1;
  const peso = new Map<string, number>();
  for (const s of delDeporte) {
    const w = s.duracionS != null && s.duracionS > 0 ? s.duracionS : media;
    for (const { zona, fraccion } of repartoPorZona(s)) peso.set(zona, (peso.get(zona) ?? 0) + w * fraccion);
  }
  const total = [...peso.values()].reduce((n, w) => n + w, 0);
  if (!(total > 0)) return null;
  return [...peso.entries()]
    .sort((a, b) => (zoneNumber(a[0]) ?? 0) - (zoneNumber(b[0]) ?? 0))
    .map(([zone_code, w]) => ({ zone_code, target_pct: (w / total) * 100 }));
}
