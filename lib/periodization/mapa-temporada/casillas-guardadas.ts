/**
 * casillas-guardadas.ts — De la casilla de cada deporte en un bloque
 * (`TiposDeBloque`, tipos.ts) a las filas de `mesocycle_discipline_intent` y
 * de vuelta. Puro.
 *
 * No hay tabla nueva: la casilla vive en `mesocycle_discipline_intent`
 * (20260722120000), que ya guardaba «este deporte entra en el bloque» (la
 * existencia de la fila) y la frase libre del entrenador para ese deporte
 * (`intent_text` = la nota de la casilla). La migración
 * 20261014163000_mapa_temporada_casillas le añade `phase_code`, `focus_zone`
 * y `load_mode`. La zona de foco puede ser VARIAS («Z5 + Z7»): en `focus_zone`
 * van unidas por comas («Z5,Z7»), lo que permite la migración
 * 20261017120000_mapa_temporada_varias_zonas (`zonas-de-foco.ts`).
 *
 * LA REGLA de lectura (la misma que /periodization/[id]/objetivos):
 *   · un bloque SIN filas = los cuatro deportes entran EN BLANCO;
 *   · con filas: deporte con fila = entra (en blanco si no trae fase, zona ni
 *     carga); deporte sin fila = NO entra.
 * Y la de escritura, su inversa: si todo entra en blanco y sin notas, cero
 * filas; si no, una fila por cada deporte que entra.
 *
 * `quality_emphasis` y `quality_band` (los diales de calidad de la pantalla
 * de objetivos) no los toca el mapa: el upsert solo nombra estas columnas y
 * conserva las demás.
 *
 * Lo usan `casillas-queries.ts` (BD) y sus tests.
 */

import { isTrainingPhaseCode } from "@/lib/periodization/phase-map";
import { STRENGTH_PHASES, type StrengthPhase } from "@/lib/strength/catalog";
import { DEPORTES_DEL_MAPA, estadoDeCasilla, notaDeCasilla, type DeporteDelMapa } from "./borrador";
import type { CasillaDeFuerza, CasillaDeResistencia, TiposDeBloque } from "./tipos";
import { zonaDeFoco, zonaDeFocoAColumna } from "./zonas-de-foco";

/** Una fila de `mesocycle_discipline_intent` en lo que al mapa le importa. */
export interface FilaDeCasilla {
  mesocycle_id: string;
  discipline_code: DeporteDelMapa;
  intent_text: string | null;
  phase_code: string | null;
  focus_zone: string | null;
  load_mode: string | null;
}

function esDeporte(v: unknown): v is DeporteDelMapa {
  return typeof v === "string" && (DEPORTES_DEL_MAPA as readonly string[]).includes(v);
}

function esFaseDeFuerza(v: unknown): v is StrengthPhase {
  return typeof v === "string" && (STRENGTH_PHASES as readonly string[]).includes(v);
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Las filas de UN bloque → sus casillas. Filas de otros bloques o raras se ignoran. */
export function filasACasillas(filas: ReadonlyArray<Partial<FilaDeCasilla>>): TiposDeBloque {
  const validas = filas.filter((f) => esDeporte(f.discipline_code));
  if (validas.length === 0) return {};
  const tipos: TiposDeBloque = { natacion: null, ciclismo: null, carrera: null, gimnasio: null };
  for (const f of validas) {
    const d = f.discipline_code as DeporteDelMapa;
    const nota = texto(f.intent_text);
    if (d === "gimnasio") {
      const fase = esFaseDeFuerza(f.phase_code) ? f.phase_code : null;
      tipos.gimnasio = fase == null && nota == null ? {} : ({ fase, nota } satisfies CasillaDeFuerza);
      continue;
    }
    const fase = isTrainingPhaseCode(f.phase_code) ? f.phase_code : null;
    const zona_foco = zonaDeFoco(f.focus_zone);
    const carga = f.load_mode === "sin_carga" ? "sin_carga" : null;
    tipos[d] =
      fase == null && zona_foco == null && carga == null && nota == null
        ? {}
        : ({ fase, zona_foco, carga, nota } satisfies CasillaDeResistencia);
  }
  // Una casilla `{}` es «entra en blanco»: para el motor y la pantalla es lo
  // mismo que ausente, así que se deja ausente (una sola forma de decirlo).
  for (const d of DEPORTES_DEL_MAPA) {
    const c = tipos[d];
    if (c != null && Object.keys(c).length === 0) delete (tipos as Record<string, unknown>)[d];
  }
  return tipos;
}

/** Las casillas de un bloque → las filas que lo dicen (vacío = todo en blanco). */
export function casillasAFilas(mesocycleId: string, tipos: TiposDeBloque): FilaDeCasilla[] {
  const todoEnBlanco = DEPORTES_DEL_MAPA.every(
    (d) => estadoDeCasilla(tipos, d) === "en_blanco" && notaDeCasilla(tipos, d) == null,
  );
  if (todoEnBlanco) return [];
  const filas: FilaDeCasilla[] = [];
  for (const d of DEPORTES_DEL_MAPA) {
    const c = tipos[d];
    if (c === null) continue;
    const nota = notaDeCasilla(tipos, d);
    if (d === "gimnasio") {
      const g = (c ?? {}) as CasillaDeFuerza;
      filas.push({ mesocycle_id: mesocycleId, discipline_code: d, intent_text: nota, phase_code: g.fase ?? null, focus_zone: null, load_mode: null });
      continue;
    }
    const r = (c ?? {}) as CasillaDeResistencia;
    filas.push({
      mesocycle_id: mesocycleId,
      discipline_code: d,
      intent_text: nota,
      phase_code: r.fase ?? null,
      focus_zone: zonaDeFocoAColumna(r.zona_foco),
      load_mode: r.carga === "sin_carga" ? "sin_carga" : null,
    });
  }
  return filas;
}

/** ¿Usan las filas algo que solo existe con la migración 20261014163000? */
export function usaColumnasNuevas(filas: readonly FilaDeCasilla[]): boolean {
  return filas.some((f) => f.phase_code != null || f.focus_zone != null || f.load_mode != null);
}

/** ¿Lleva alguna fila varias zonas de foco (solo caben con la migración 20261017120000)? */
export function usaVariasZonas(filas: readonly FilaDeCasilla[]): boolean {
  return filas.some((f) => f.focus_zone != null && f.focus_zone.includes(","));
}

/** Las mismas filas con UNA zona de foco, la primera (para guardar sin la migración 20261017120000). */
export function conLaPrimeraZona(filas: readonly FilaDeCasilla[]): FilaDeCasilla[] {
  return filas.map((f) => (f.focus_zone?.includes(",") ? { ...f, focus_zone: f.focus_zone.split(",")[0]! } : f));
}
