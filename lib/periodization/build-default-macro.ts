/**
 * build-default-macro.ts — Constructor DETERMINISTA del macrociclo por defecto:
 * mesociclos base → específico → pico → DESCARGA (taper) para una ventana de
 * semanas y un evento objetivo. Sin LLM: la estructura por defecto de un plan
 * es doctrina, no creatividad.
 *
 * P1 del veredicto it01: ningún camino determinista creaba el meso de descarga
 * — la maquinaria de taper (taperWeekPlan, PHASE_VOLUME_FACTOR.taper, mapeo
 * descarga→race en zonas) existía pero era inalcanzable, y la semana más
 * grande del plan quedaba a 2 semanas de un Ironman.
 *
 * TAPER POR TIER (doctrina TrainingPeaks-ATP, memoria del proyecto):
 *   - tier A  → taper completo: larga distancia 2 semanas (3 si la ventana es
 *     muy larga, ≥28s), corta 1 semana.
 *   - tier B  → 1 semana de afilamiento.
 *   - tier C  → train-through (sin taper; se compite entrenando).
 * [evidencia] recorte de volumen 41-60% manteniendo intensidad (Bosquet 2007,
 * Mujika) — el recorte lo ejecutan PHASE_VOLUME_FACTOR.taper y taperWeekPlan;
 * aquí solo se decide CUÁNTAS semanas. [heuristica] las longitudes exactas.
 *
 * Pura (sin DB): el harness de la batería y cualquier flujo de producto
 * (wizard/acciones) construyen los specs aquí y los persisten ellos.
 */

import { distanceToBand } from "./zone-emphasis";

export type EventTier = "A" | "B" | "C";

/** training_phases.id canónicos (ver migraciones): base/especifico/pico/descarga. */
const PHASE_ID = { base: 1, build: 2, peak: 3, taper: 4 } as const;

export interface MacroMesoSpec {
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  /**
   * Etiqueta HONESTA del patrón real del bloque: los mesos de carga de n
   * semanas son rampa→IMPACTO→REC (mesocycleWeekPlan) = "(n-1)+1"; el taper no
   * tiene patrón de carga (null). (P2 it01: la etiqueta ciclaba 2+1/3+1/4+1
   * por índice y nunca coincidía con la realidad.)
   */
  loading_pattern: string | null;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!) + n * 86400000);
  return dt.toISOString().slice(0, 10);
}

/**
 * Semanas de taper para un tier + distancia + ventana. Garantiza que queden
 * ≥4 semanas de carga (si no caben, el taper se recorta — y con ventanas
 * imposibles cae a 0; el aviso `ventana_insuficiente` de plan-warnings.ts es
 * quien comunica el problema, no este constructor).
 */
export function taperWeeksFor(
  tier: EventTier,
  distance: string | null | undefined,
  weeks: number,
): number {
  if (tier === "C") return 0;
  let t: number;
  if (tier === "B") {
    t = 1;
  } else {
    const band = distanceToBand(distance);
    t = band === "long" ? (weeks >= 28 ? 3 : 2) : 1;
  }
  while (t > 0 && weeks - t < 4) t--;
  return t;
}

export interface BuildDefaultMacroInput {
  /** Lunes de inicio del plan (ISO yyyy-mm-dd). */
  startMonday: string;
  /** Nº total de semanas del plan (microciclos). */
  weeks: number;
  /** Distancia del evento objetivo (EventDistance) o null sin evento. */
  distance?: string | null;
  /** Prioridad del evento (default A). */
  tier?: EventTier;
}

/**
 * Construye los specs de mesociclo del macro por defecto. Reparte las semanas
 * de CARGA en 2-5 mesos (≈4 semanas por bloque; primero=base, último=pico,
 * intermedios=específico) y añade el meso de DESCARGA (taper) al final según
 * el tier. Fechas contiguas semana a semana. Determinista.
 */
export function buildDefaultMacro(input: BuildDefaultMacroInput): MacroMesoSpec[] {
  const weeks = Math.max(0, Math.floor(input.weeks));
  if (weeks === 0) return [];
  const tier = input.tier ?? "A";
  const taper = taperWeeksFor(tier, input.distance ?? null, weeks);
  const loadWeeks = weeks - taper;

  const nMesos = Math.min(5, Math.max(2, Math.round(loadWeeks / 4)));
  const base = Math.floor(loadWeeks / nMesos);
  let remainder = loadWeeks - base * nMesos;

  // Nº de mesos de BASE por distancia: la larga distancia (IM/70.3/maratón)
  // exige una base aeróbica AMPLIA (8-12 sem) antes del trabajo específico; con
  // 1 solo meso base la fase específica se estira demasiado (P2 it03: IM con
  // 5/24 sem de base y 13 de específico a 30% Z3Z4 para un evento aeróbico).
  // Corta → 1 base basta. Requiere ≥4 mesos para no quedarse sin build.
  const band = distanceToBand(input.distance ?? null);
  const nBase = band === "long" && nMesos >= 4 ? 2 : 1;

  const specs: MacroMesoSpec[] = [];
  let cursor = 0;
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    if (chunk <= 0) continue;
    const isPeak = i === nMesos - 1;
    const phase_id = isPeak ? PHASE_ID.peak : i < nBase ? PHASE_ID.base : PHASE_ID.build;
    // El meso PICO previo a un taper cierra en IMPACTO (endsInImpact), sin REC
    // → NO es un ciclo carga+descarga "n+1" (implicaría una REC que no existe):
    // es una rampa hacia el pico. loading_pattern = null (honesto; el CHECK solo
    // admite 4+1/3+1/2+1/1+1/custom/null). (P2 it03, regresión menor G1.)
    const peakEndsInImpact = isPeak && taper > 0;
    const loading_pattern = peakEndsInImpact ? null : chunk >= 2 ? `${chunk - 1}+1` : null;
    specs.push({
      phase_id,
      start_date: addDays(input.startMonday, cursor * 7),
      end_date: addDays(input.startMonday, (cursor + chunk) * 7 - 1),
      order_index: specs.length,
      loading_pattern,
    });
    cursor += chunk;
  }

  if (taper > 0) {
    specs.push({
      phase_id: PHASE_ID.taper,
      start_date: addDays(input.startMonday, cursor * 7),
      end_date: addDays(input.startMonday, (cursor + taper) * 7 - 1),
      order_index: specs.length,
      loading_pattern: null,
    });
  }

  return specs;
}
