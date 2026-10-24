/**
 * target-tss.ts — Pure helpers for the PLANNED TSS dimension of the foto.
 *
 * The foto's "TSS PLANEADO" row reads `microcycles.target_tss` directly
 * (lib/periodization/fetch-foto-core.ts). This module owns the deterministic
 * computation of that value from the methodology's per-phase TSS range
 * (methodology_phase_guidance.tss_weekly_min/max), modulated by the microcycle
 * type (recovery/deload weeks carry less load).
 *
 * Pure (no DB, no IA, no server-only) so it can be unit-tested directly and
 * reused by the seeder in foto-fill-core.ts. The DB read + persistence live in
 * the seeder; the math lives here.
 */

import { ifDeLaZona } from "@/lib/zones";
import { motorPhaseFromTrainingPhaseCode } from "./phase-map";
import { microcycleTypeFactor as _microcycleTypeFactor } from "./microcycle-type-factors";
import { exponenteDelIf } from "@/lib/planning/doctrina-carga";

export {
  MICROCYCLE_TYPE_FACTORS,
  microcycleTypeFactor,
} from "./microcycle-type-factors";

/**
 * Computes the planned weekly TSS for a microcycle: the midpoint of the
 * methodology+phase range [min, max], scaled by the microcycle type factor and
 * rounded to an integer.
 *
 * Returns `null` (do not write) when the range is missing or invalid, so the
 * caller can leave an existing value untouched instead of clobbering it.
 *
 *   target_tss = round( (min + max) / 2 × factor )
 *
 * `explicitFactor` (opcional): factor de carga POR SEMANA ya resuelto (la rampa
 * progresiva intra-mesociclo de mesocycle-progression.ts). Cuando se pasa, tiene
 * PRIORIDAD sobre el factor plano por tipo — así el TSS deja de ser idéntico en
 * todas las semanas de carga y sigue la misma progresión que las horas. Si es
 * null/undefined se mantiene el comportamiento previo (factor por tipo).
 */
export function computeTargetTss(
  tssWeeklyMin: number | null | undefined,
  tssWeeklyMax: number | null | undefined,
  microcycleType: string | null | undefined,
  explicitFactor?: number | null,
): number | null {
  const min = typeof tssWeeklyMin === "number" && Number.isFinite(tssWeeklyMin) ? tssWeeklyMin : null;
  const max = typeof tssWeeklyMax === "number" && Number.isFinite(tssWeeklyMax) ? tssWeeklyMax : null;
  if (min == null && max == null) return null;
  // Tolerate one bound missing: fall back to the present one as the midpoint.
  const lo = min ?? max!;
  const hi = max ?? min!;
  if (lo < 0 || hi < 0) return null;
  const midpoint = (lo + hi) / 2;
  const factor =
    explicitFactor != null && Number.isFinite(explicitFactor) && explicitFactor > 0
      ? explicitFactor
      : _microcycleTypeFactor(microcycleType);
  const value = Math.round(midpoint * factor);
  return value > 0 ? value : null;
}

/*
 * IF por zona: ya no vive aquí. Desde el 21-oct-2026 es `ifDeLaZona`
 * (lib/zones.ts), el CENTRO de la banda de cada zona por deporte (Z4 = 1,00).
 * Esta tabla (`ZONE_IF`, Coggan a mano: Z1 0,55 · Z4 0,88) y la de
 * `lib/actividades/metrics.ts` (Z4 0,92) se retiraron a favor de esa función.
 * Las DOS políticas ante una zona ilegible siguen donde estaban:
 *
 *  · `computeZoneWeightedTss` (aquí abajo): zona ilegible → se EXCLUYE del
 *    mix y el % se renormaliza sobre las zonas conocidas. Es una estimación
 *    semanal: inventarle un IF a una zona ilegible sesgaría el total.
 *  · `zoneIfForSessionWeight` (assign-catalog-workouts.ts): zona ilegible →
 *    el IF del rodaje (Z1). Es un PESO relativo para repartir el TSS de la
 *    semana entre sesiones: la sesión tiene que pesar ALGO o desaparecería
 *    del reparto.
 */

/**
 * TSS semanal estimado desde las HORAS reales planificadas de la semana y su
 * mix de zonas (% de TIEMPO): TSS = horas × Σ(pct_z/100 × IF_z^e) × 100, con
 * e = 2, y 3 en natación (sTSS) cuando el llamante dice la disciplina
 * (`exponenteDelIf`, lib/planning/doctrina-carga.ts). Sin disciplina —una
 * mezcla de la semana entera, de varios deportes— se queda en IF².
 *
 * Esta es la vía PRINCIPAL del "TSS PLANEADO": se ancla al atleta (sus horas,
 * ya moduladas por rampa/tipo/nivel) en vez de a una plantilla por metodología
 * idéntica para 6h y 17h (P1 del veredicto it01: 620 TSS en 6.4h = IF≈0.98
 * sostenido, imposible). El midpoint de methodology_phase_guidance queda como
 * FALLBACK cuando la semana aún no tiene horas o zonas sembradas.
 *
 * Devuelve null si faltan horas (>0) o el mix está vacío — el caller decide el
 * fallback. Redondeado a entero, nunca 0 (mínimo 1 si hay horas).
 */
export function computeZoneWeightedTss(
  weeklyHours: number | null | undefined,
  zoneTargets: Array<{ zone_code: string; target_pct: number }> | null | undefined,
  disciplina?: string | null,
): number | null {
  if (weeklyHours == null || !Number.isFinite(weeklyHours) || weeklyHours <= 0) return null;
  const active = (zoneTargets ?? []).filter(
    (z) => Number.isFinite(z.target_pct) && z.target_pct > 0 && ifDeLaZona(z.zone_code, disciplina) != null,
  );
  if (active.length === 0) return null;
  const totalPct = active.reduce((a, z) => a + z.target_pct, 0);
  if (totalPct <= 0) return null;
  // Normaliza el mix a 100 (defensivo: targets pueden no sumar exacto).
  const e = exponenteDelIf(disciplina);
  const weightedIf = active.reduce(
    (a, z) => a + (z.target_pct / totalPct) * ifDeLaZona(z.zone_code, disciplina)! ** e,
    0,
  );
  const value = Math.round(weeklyHours * weightedIf * 100);
  return Math.max(1, value);
}

/**
 * Candidate phase_code keys to look up in methodology_phase_guidance for a given
 * training_phases.code, most specific first.
 *
 * The guidance table is seeded with BOTH vocabularies: the Spanish training
 * phase codes (base/especifico/pico/descarga/mantenimiento/transicion) AND the
 * legacy motor codes (base/build/peak/race). training_phases.code is Spanish, so
 * we try it verbatim first (it has TSS seeded), then fall back to the mapped
 * motor phase for any methodology that only carries the legacy rows.
 *
 *   base        → ["base", "base"]
 *   especifico  → ["especifico", "build"]
 *   pico        → ["pico", "peak"]
 *   descarga    → ["descarga", "taper"]
 *   transicion  → ["transicion", "recovery"]
 *   mantenimiento → ["mantenimiento", "base"]
 */
export function tssGuidancePhaseCandidates(
  trainingPhaseCode: string | null | undefined,
): string[] {
  const out: string[] = [];
  if (trainingPhaseCode) out.push(trainingPhaseCode);
  const motor = motorPhaseFromTrainingPhaseCode(trainingPhaseCode);
  if (!out.includes(motor)) out.push(motor);
  return out;
}
