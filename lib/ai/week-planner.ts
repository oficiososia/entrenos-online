/**
 * week-planner.ts
 *
 * Función pura y determinista que decide la ESTRUCTURA de una semana de
 * entrenamiento: qué tipo de sesión va cada día, su zona principal,
 * duración estimada y TSS aproximado.
 *
 * Sin I/O, sin imports de servidor. Totalmente testeable en vitest.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MethodologyCode =
  | "polarized_80_20"
  | "threshold_sweet_spot"
  | "pyramidal"
  | "friel"
  | "block_issurin"
  | "linear_matveyev"
  // Metodologías de RUNNING (solo carrera; gated por applicable_sports)
  | "daniels_vdot"
  | "pfitzinger";

export type PhaseCode = "base" | "build" | "peak" | "race";

export type SlotType =
  | "rest"
  | "endurance"
  | "tempo"
  | "threshold"
  | "vo2max"
  | "recovery"
  | "long"
  | "technique"
  | "brick"
  | "muscular_force"
  // Repeticiones / strides neuromusculares (Daniels R; Z7)
  | "speed";

export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

// ---------------------------------------------------------------------------
// Zone system: Friel 8 zones
// ---------------------------------------------------------------------------
// Z1 = Recovery        (<55% FTP)   — recuperación activa
// Z2 = Aerobic Endur.  (56-75%)     — rodajes, calentamientos, largos
// Z3 = Tempo           (76-90%)     — sweet spot bajo
// Z4 = Sub-threshold   (91-99%)
// Z5 = Threshold       (100-105%)   — umbral exacto
// Z6 = VO2max          (106-120%)   — intervalos VO2max
// Z7 = Anaerobic       (>120%)      — capacidad anaeróbica
// Z8 = Neuromuscular   (sprints)    — potencia neuromuscular
//
// Grupos fisiológicos:
//   zona_baja  = Z1 + Z2  (~80% en polarizado)
//   zona_media = Z3 + Z4 + Z5
//   zona_alta  = Z6 + Z7 + Z8  (~15-20% en polarizado)
// ---------------------------------------------------------------------------

export type DisciplineCode = "natacion" | "ciclismo" | "carrera";

export interface WeekPlanInput {
  /**
   * `null` = el plan NO tiene metodología, y eso es un modo, no un error
   * (spec `docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md` §5(d)).
   * El planner sigue necesitando UNA forma semanal para colocar los días, así
   * que usa un andamio genérico — pero lo dice en `notes` y `methodology_summary`
   * deja de afirmar una doctrina que el plan no tiene. Lo que desaparece sin
   * metodología no es la semana: es el JUEZ.
   */
  methodology_code: MethodologyCode | null;
  phase_code: PhaseCode;
  /** Si null, se usa tss_max de la fase */
  target_tss: number | null;
  tss_min: number;
  tss_max: number;
  zone_targets: Array<{ zone_code: ZoneCode; target_pct: number }>;
  /** 1..7 (1=lun, 7=dom). Vacío → todos disponibles */
  available_days: number[];
  /** Horas/semana objetivo del atleta */
  athlete_weekly_hours: number | null;
  /** Sesiones recientes para variedad */
  recent_sessions?: Array<{
    week_offset: number;
    day_of_week: number;
    session_type: SlotType;
  }>;
  /** Días ya ocupados (no programar) */
  occupied_days?: number[];
  /** Para triatlón: las disciplinas a mezclar */
  disciplines?: Array<DisciplineCode>;
}

export interface SlotProposal {
  day_of_week: number; // 1..7
  session_type: SlotType;
  primary_zone: ZoneCode | null; // null si rest
  duration_min: { min: number; max: number };
  estimated_tss: number;
  discipline: DisciplineCode | null;
  rationale: string;
}

export interface WeekPlanOutput {
  slots: SlotProposal[];
  total_tss_estimate: number;
  notes: string[];
  methodology_summary: string;
}

// ---------------------------------------------------------------------------
// Internal pattern types
// ---------------------------------------------------------------------------

/** Raw slot template before day assignment */
interface RawSlot {
  session_type: SlotType;
  primary_zone: ZoneCode | null;
  /** Preferred day of week (1..7). Will be adjusted if unavailable. */
  preferred_day: number;
  duration_min: { min: number; max: number };
  /** Fraction of weekly TSS this slot should receive */
  tss_fraction: number;
  /** If true, must maintain 48h gap from other quality sessions */
  is_quality: boolean;
}

// ---------------------------------------------------------------------------
// Patterns by methodology × phase
// ---------------------------------------------------------------------------

type MethodologyPhasePatterns = Record<
  MethodologyCode,
  Record<PhaseCode, RawSlot[]>
>;

const PATTERNS: MethodologyPhasePatterns = {
  // =========================================================================
  // POLARIZED 80/20
  // =========================================================================
  polarized_80_20: {
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 60, max: 75 }, tss_fraction: 0.22, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.16, is_quality: false },
      // Polarizado: la doctrina exige MINIMIZAR media (Z3-Z5). Se usa vo2max (Z6 alta)
      // en lugar de threshold (Z4 media) para que ambas sesiones de calidad sean alta
      // intensidad y no se acumule tiempo en Z3-Z5. (anterior: threshold/Z4)
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 60, max: 75 }, tss_fraction: 0.20, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 90, max: 150 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      // Polarizado build: se reemplaza threshold/Z4 por vo2max/Z6 para eliminar la
      // zona media del plan polarizado. La doctrina 80/20 exige que la calidad sea
      // únicamente alta (Z6+), sin sesiones de umbral en zona media. (anterior: threshold/Z4)
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 70, max: 90 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 60, max: 75 }, tss_fraction: 0.19, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 100, max: 180 }, tss_fraction: 0.28, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 50, max: 65 }, tss_fraction: 0.25, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 45, max: 60 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 50, max: 65 }, tss_fraction: 0.22, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 75, max: 90 }, tss_fraction: 0.38, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 45, max: 55 }, tss_fraction: 0.35, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 45, max: 60 }, tss_fraction: 0.40, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // THRESHOLD / SWEET SPOT
  // =========================================================================
  threshold_sweet_spot: {
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 60, max: 80 }, tss_fraction: 0.13, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.22, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 4, duration_min: { min: 45, max: 60 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 5, duration_min: { min: 75, max: 90 }, tss_fraction: 0.21, is_quality: true },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 90, max: 150 }, tss_fraction: 0.29, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 70, max: 85 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 60, max: 75 }, tss_fraction: 0.13, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 4, duration_min: { min: 75, max: 90 }, tss_fraction: 0.20, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 100, max: 150 }, tss_fraction: 0.29, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 60, max: 75 }, tss_fraction: 0.26, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 45, max: 55 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 55, max: 70 }, tss_fraction: 0.23, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 75, max: 90 }, tss_fraction: 0.36, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 45, max: 55 }, tss_fraction: 0.35, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.18, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 45, max: 60 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // PYRAMIDAL
  // =========================================================================
  pyramidal: {
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 60, max: 75 }, tss_fraction: 0.21, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 60, max: 75 }, tss_fraction: 0.19, is_quality: true },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 5, duration_min: { min: 60, max: 75 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 90, max: 150 }, tss_fraction: 0.22, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 45, max: 60 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 65, max: 80 }, tss_fraction: 0.23, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 55, max: 70 }, tss_fraction: 0.20, is_quality: true },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 5, duration_min: { min: 60, max: 75 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 100, max: 160 }, tss_fraction: 0.21, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 40, max: 55 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 55, max: 70 }, tss_fraction: 0.26, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 40, max: 55 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 55, max: 70 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 75, max: 90 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 45, max: 55 }, tss_fraction: 0.36, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 45, max: 60 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // FRIEL
  // =========================================================================
  friel: {
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.04, is_quality: false },
      { session_type: "muscular_force", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 75, max: 90 }, tss_fraction: 0.18, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 90, max: 120 }, tss_fraction: 0.22, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 4, duration_min: { min: 70, max: 85 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 50 }, tss_fraction: 0.05, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 85, max: 100 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 150, max: 200 }, tss_fraction: 0.18, is_quality: false },
    ],
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.05, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 65, max: 80 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 80, max: 100 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 4, duration_min: { min: 70, max: 85 }, tss_fraction: 0.20, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 50 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 85, max: 100 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 150, max: 200 }, tss_fraction: 0.15, is_quality: false },
    ],
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.05, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 55, max: 70 }, tss_fraction: 0.26, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 40, max: 50 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 50, max: 65 }, tss_fraction: 0.23, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 70, max: 85 }, tss_fraction: 0.21, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 80, max: 100 }, tss_fraction: 0.18, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 40 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 40, max: 50 }, tss_fraction: 0.38, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 40 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 40, max: 55 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // BLOCK ISSURIN
  // =========================================================================
  block_issurin: {
    // Acumulación = Base: máximo volumen
    base: [
      { session_type: "long", primary_zone: "Z2", preferred_day: 1, duration_min: { min: 100, max: 150 }, tss_fraction: 0.22, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 80, max: 100 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 80, max: 100 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 65, max: 80 }, tss_fraction: 0.18, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 90, max: 120 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 120, max: 180 }, tss_fraction: 0.10, is_quality: false },
    ],
    // Transmutación = Build: umbral + vo2max + tempo
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 70, max: 85 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 3, duration_min: { min: 70, max: 85 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 60, max: 75 }, tss_fraction: 0.22, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 6, duration_min: { min: 75, max: 90 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 80, max: 120 }, tss_fraction: 0.10, is_quality: false },
    ],
    // Realización = Peak: simulación + activador Z6 + Z1 dominante
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 35, max: 50 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 50, max: 65 }, tss_fraction: 0.27, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 35, max: 50 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 50, max: 65 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 65, max: 80 }, tss_fraction: 0.36, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 40, max: 55 }, tss_fraction: 0.38, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 40, max: 55 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // LINEAR MATVEYEV
  // =========================================================================
  linear_matveyev: {
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 90, max: 110 }, tss_fraction: 0.18, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 4, duration_min: { min: 80, max: 100 }, tss_fraction: 0.17, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 100, max: 150 }, tss_fraction: 0.20, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 70, max: 90 }, tss_fraction: 0.18, is_quality: false },
    ],
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 70, max: 85 }, tss_fraction: 0.24, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "tempo", primary_zone: "Z3", preferred_day: 4, duration_min: { min: 70, max: 85 }, tss_fraction: 0.19, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 100, max: 150 }, tss_fraction: 0.21, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 40, max: 55 }, tss_fraction: 0.06, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 60, max: 75 }, tss_fraction: 0.25, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 3, duration_min: { min: 40, max: 50 }, tss_fraction: 0.07, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 4, duration_min: { min: 55, max: 70 }, tss_fraction: 0.23, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 5, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 80, max: 100 }, tss_fraction: 0.39, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 45, max: 55 }, tss_fraction: 0.36, is_quality: true },
      { session_type: "rest", primary_zone: null, preferred_day: 3, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 4, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.19, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 40, max: 55 }, tss_fraction: 0.35, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
  },

  // =========================================================================
  // DANIELS (VDOT) — RUNNING. E>=80% invariante; T<=10%, I<=8%, R<=5%.
  // Zonas Daniels -> Z: E=Z2 (recovery=Z1), M=Z3, T=Z4, I=Z6, R=Z7(speed).
  // =========================================================================
  daniels_vdot: {
    // Phase I: ~95% E, sin calidad formal (strides folded en easy)
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 40, max: 60 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 30, max: 50 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 4, duration_min: { min: 40, max: 60 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 70, max: 120 }, tss_fraction: 0.25, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 7, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
    ],
    // Phase II (Early Quality): 2 calidad (R + T), long
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "speed", primary_zone: "Z7", preferred_day: 2, duration_min: { min: 50, max: 70 }, tss_fraction: 0.10, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 40, max: 60 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 4, duration_min: { min: 40, max: 55 }, tss_fraction: 0.13, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 5, duration_min: { min: 50, max: 70 }, tss_fraction: 0.18, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 6, duration_min: { min: 30, max: 45 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 90, max: 150 }, tss_fraction: 0.25, is_quality: false },
    ],
    // Phase III (Transition Quality): I + T (pueden ir consecutivos), long
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 40, max: 55 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 3, duration_min: { min: 60, max: 75 }, tss_fraction: 0.16, is_quality: true },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 60, max: 80 }, tss_fraction: 0.16, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 6, duration_min: { min: 40, max: 60 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 100, max: 150 }, tss_fraction: 0.22, is_quality: false },
    ],
    // Phase IV (Final Quality / taper): T predomina, volumen -25/30%
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 2, duration_min: { min: 35, max: 50 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 35, max: 50 }, tss_fraction: 0.14, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 4, duration_min: { min: 45, max: 60 }, tss_fraction: 0.16, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 5, duration_min: { min: 25, max: 40 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 6, duration_min: { min: 25, max: 40 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 60, max: 90 }, tss_fraction: 0.18, is_quality: false },
    ],
  },

  // =========================================================================
  // PFITZINGER — RUNNING (maratón). PIRAMIDAL: ~80-85% Z1-Z2, umbral.
  // Dom=largo, Mié=medio-largo, Mar=calidad. long+medium-long ~45-55% vol.
  // =========================================================================
  pfitzinger: {
    // Mesociclo Endurance
    base: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 35, max: 50 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 55, max: 70 }, tss_fraction: 0.12, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 75, max: 90 }, tss_fraction: 0.20, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 4, duration_min: { min: 35, max: 50 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 5, duration_min: { min: 60, max: 75 }, tss_fraction: 0.16, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 6, duration_min: { min: 35, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 110, max: 130 }, tss_fraction: 0.30, is_quality: false },
    ],
    // Mesociclo Lactate Threshold + Endurance (corazón del plan)
    build: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 35, max: 50 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 70, max: 85 }, tss_fraction: 0.15, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 85, max: 105 }, tss_fraction: 0.22, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 4, duration_min: { min: 35, max: 50 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 5, duration_min: { min: 60, max: 80 }, tss_fraction: 0.15, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 6, duration_min: { min: 30, max: 45 }, tss_fraction: 0.08, is_quality: false },
      { session_type: "long", primary_zone: "Z3", preferred_day: 7, duration_min: { min: 130, max: 160 }, tss_fraction: 0.32, is_quality: false },
    ],
    // Mesociclo Race Preparation: VO2max + tune-up, long se mantiene
    peak: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 35, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "vo2max", primary_zone: "Z6", preferred_day: 2, duration_min: { min: 60, max: 75 }, tss_fraction: 0.14, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 80, max: 100 }, tss_fraction: 0.20, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 4, duration_min: { min: 35, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 5, duration_min: { min: 65, max: 75 }, tss_fraction: 0.12, is_quality: true },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 6, duration_min: { min: 35, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 100, max: 130 }, tss_fraction: 0.24, is_quality: false },
    ],
    // Taper (3 semanas): volumen -20/40/60%, intensidad se mantiene
    race: [
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 1, duration_min: { min: 30, max: 45 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "threshold", primary_zone: "Z4", preferred_day: 2, duration_min: { min: 40, max: 55 }, tss_fraction: 0.12, is_quality: true },
      { session_type: "endurance", primary_zone: "Z2", preferred_day: 3, duration_min: { min: 45, max: 60 }, tss_fraction: 0.18, is_quality: false },
      { session_type: "recovery", primary_zone: "Z1", preferred_day: 4, duration_min: { min: 30, max: 45 }, tss_fraction: 0.12, is_quality: false },
      { session_type: "speed", primary_zone: "Z7", preferred_day: 5, duration_min: { min: 30, max: 45 }, tss_fraction: 0.10, is_quality: false },
      { session_type: "rest", primary_zone: null, preferred_day: 6, duration_min: { min: 0, max: 0 }, tss_fraction: 0.00, is_quality: false },
      { session_type: "long", primary_zone: "Z2", preferred_day: 7, duration_min: { min: 75, max: 90 }, tss_fraction: 0.25, is_quality: false },
    ],
  },
};

// ---------------------------------------------------------------------------
// Rationale strings per session type (en español)
// ---------------------------------------------------------------------------

const RATIONALE: Record<SlotType, string> = {
  rest: "Descanso completo para recuperación muscular y nerviosa",
  recovery: "Recuperación activa Z1, favorece circulación sin acumular fatiga",
  endurance: "Resistencia aeróbica Z2 (56-75% FTP), base fundamental y calentamientos prolongados",
  tempo: "Tempo sostenido Z3 (76-90% FTP), sweet spot bajo — solo si la metodología lo requiere",
  threshold: "Intervalos de umbral Z4 (91-99% FTP), aumenta potencia en umbral láctico",
  vo2max: "Intervalos de alta intensidad Z6 (106-120% FTP), mejora VO2max",
  long: "Sesión larga aeróbica Z2 para desarrollar resistencia y economía",
  technique: "Trabajo técnico y de habilidad con intensidad controlada Z1-Z2",
  brick: "Sesión combinada bici+carrera Z2 para adaptación a transición",
  muscular_force: "Fuerza muscular específica a baja cadencia Z2, potencia mecánica",
  speed: "Repeticiones/strides neuromusculares Z7, economía y velocidad sin carga aeróbica (Daniels R)",
};

// ---------------------------------------------------------------------------
// Methodology summaries
// ---------------------------------------------------------------------------

/**
 * Resumen que se muestra cuando el plan NO tiene metodología. No nombra ninguna
 * escuela a propósito: el andamio que da forma a la semana es fontanería, no
 * doctrina, y presentarlo como "Piramidal Base: …" sería exactamente la mentira
 * que este modo existe para evitar.
 */
const SIN_METODOLOGIA_SUMMARY =
  "Sin metodología: la semana se arma sobre un andamio genérico. Nada la compara contra una doctrina — no hay cumplimiento que pintar ni divergencia que avisar.";

const METHODOLOGY_SUMMARIES: Record<MethodologyCode, Record<PhaseCode, string>> = {
  polarized_80_20: {
    base: "80/20 Base: ~80% zona_baja (Z1-Z2), ~20% zona_alta (Z6+); 1-2 sesiones de calidad separadas 48h",
    build: "80/20 Build: mantiene polarización con intervalos Z4/Z6 más largos en calidad",
    peak: "80/20 Peak: HIT corto e intenso Z6, volumen reducido para afilamiento",
    race: "80/20 Race: activador único Z6, descanso dominante pre-competición",
  },
  threshold_sweet_spot: {
    base: "Sweet Spot Base: 2 sesiones Z3 semanales, largo Z2 fin de semana",
    build: "Sweet Spot Build: umbral Z4 + sweet spot Z3, introduce progresión de intensidad",
    peak: "Sweet Spot Peak: umbral Z4 + vo2max Z6 para especificidad máxima",
    race: "Sweet Spot Race: activador umbral Z4 corto, recovery dominante",
  },
  pyramidal: {
    base: "Piramidal Base: distribución piramidal Z1>Z2>Z3, largo aeróbico Z2 + 2 HIT Z4/Z6",
    build: "Piramidal Build: incremento de Z3-Z4, mantiene largo Z2 y volumen",
    peak: "Piramidal Peak: HIT específico Z6 de alta calidad, volumen reducido",
    race: "Piramidal Race: activador Z6, tapering marcado",
  },
  friel: {
    base: "Friel Base: >80% zona_baja (Z1-Z2), sin Z4+; fuerza muscular específica Z2 incluida",
    build: "Friel Build: introduce umbral Z4 y tempo Z3 sobre base aeróbica Z2",
    peak: "Friel Peak: trabajo de limitadores + umbral Z4 + vo2max Z6",
    race: "Friel Race: activador Friel 5-6 días antes, tapering progresivo",
  },
  block_issurin: {
    base: "Issurin Acumulación: volumen máximo Z2, 2 sesiones largas, umbral Z4 de mantenimiento",
    build: "Issurin Transmutación: umbral Z4 + vo2max Z6 + tempo Z3 específico",
    peak: "Issurin Realización: activador Z6 + umbral Z4, Z1 dominante para llegada en forma",
    race: "Issurin Race: activador corto Z6, descanso y recuperación total",
  },
  linear_matveyev: {
    base: "Matveyev Base: 4-5 sesiones Z2 progresivas, volumen creciente sin intensidad alta",
    build: "Matveyev Build: umbral Z4 progresivo + tempo Z3 sobre volumen aeróbico Z2",
    peak: "Matveyev Peak: 2 sesiones de calidad Z4/Z6 + simulación de carrera",
    race: "Matveyev Race: activador Z4 corto 3-4 días antes, tapering completo",
  },
  daniels_vdot: {
    base: "Daniels Phase I (running): ~95% Easy (Z2) + strides; base aeróbica, sin calidad formal",
    build: "Daniels Phase II (running): 2 calidad/sem (R Z7 + T Z4) + long; E>=80%, R<=5%, T<=10%",
    peak: "Daniels Phase III (running): I (VO2max Z6) + T (Z4), posibles consecutivos; E>=80%, I<=8%",
    race: "Daniels Phase IV (running): taper -25/30%, T predomina, intensidad mantenida",
  },
  pfitzinger: {
    base: "Pfitzinger Endurance (running): piramidal, base aeróbica amplia + 1 LT/sem; Dom largo, Mié medio-largo",
    build: "Pfitzinger LT+Endurance (running): umbral Z4 protagonista + long con ritmo maratón; corazón del plan",
    peak: "Pfitzinger Race Prep (running): VO2max Z6 + tune-up, long se mantiene; afinamiento",
    race: "Pfitzinger Taper (running): volumen -20/40/60%, intensidad mantenida, strides frecuentes",
  },
};

// ---------------------------------------------------------------------------
// Helper: determine effective available days
// ---------------------------------------------------------------------------

function effectiveDays(input: WeekPlanInput): number[] {
  const allDays = [1, 2, 3, 4, 5, 6, 7];
  const occupied = new Set(input.occupied_days ?? []);
  const available = input.available_days.length > 0 ? input.available_days : allDays;
  return available.filter((d) => !occupied.has(d)).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// Helper: check 48h recovery between quality sessions
// ---------------------------------------------------------------------------

/**
 * Returns true if assigning a quality slot to `day` respects 48h gap
 * from all already-assigned quality days.
 */
function respects48hGap(day: number, assignedQualityDays: number[]): boolean {
  for (const qDay of assignedQualityDays) {
    // Circular distance in a 7-day week
    const diff = Math.abs(day - qDay);
    const circDiff = Math.min(diff, 7 - diff);
    if (circDiff < 2) return false; // less than 2 days gap
  }
  return true;
}

/**
 * Find a day for a quality session respecting 48h from others.
 * Tries preferred first, then available days in order of preference.
 */
function resolveQualityDay(
  preferredDay: number,
  usedDays: Set<number>,
  availDays: number[],
  assignedQualityDays: number[],
): number | null {
  if (availDays.length === 0) return null;

  // Try preferred first
  if (
    !usedDays.has(preferredDay) &&
    availDays.includes(preferredDay) &&
    respects48hGap(preferredDay, assignedQualityDays)
  ) {
    return preferredDay;
  }

  // Try in forward order from preferred
  const sorted = [...availDays].sort((a, b) => a - b);
  const forwardFirst = [
    ...sorted.filter((d) => d > preferredDay),
    ...sorted.filter((d) => d < preferredDay),
  ];

  for (const d of forwardFirst) {
    if (!usedDays.has(d) && respects48hGap(d, assignedQualityDays)) {
      return d;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Helper: discipline assignment
// ---------------------------------------------------------------------------

function assignDisciplines(
  slots: Array<{ session_type: SlotType; day_of_week: number }>,
  disciplines: DisciplineCode[] | undefined,
): Map<number, DisciplineCode | null> {
  const result = new Map<number, DisciplineCode | null>();

  if (!disciplines || disciplines.length === 0) {
    // No disciplines provided
    for (const s of slots) {
      result.set(s.day_of_week, null);
    }
    return result;
  }

  if (disciplines.length === 1) {
    // Single discipline: apply to all non-rest slots
    for (const s of slots) {
      result.set(s.day_of_week, s.session_type === "rest" ? null : disciplines[0]);
    }
    return result;
  }

  // Triathlon: distribute disciplines
  // Rules:
  // - long on sat (6) → ciclismo
  // - brick → ciclismo+carrera; el slot lleva la disciplina LÍDER (arranque =
  //   ciclismo), que NO es un aplanamiento: es solo el icono/etiqueta del día.
  //   La sesión brick REAL se construye aparte con dos mains de disciplinas
  //   distintas + transición en `createBrickSessionFromMains`
  //   (lib/ai/sessions-helper.ts); la carga de la carrera ya NO es invisible.
  // - natacion appears ~2x/week preferring mon/wed
  // - threshold/vo2max → carrera or ciclismo alternating
  // - recovery/endurance → fill remaining

  const hasCiclismo = disciplines.includes("ciclismo");
  const hasCarrera = disciplines.includes("carrera");
  const hasNatacion = disciplines.includes("natacion");

  let natacionAssigned = 0;
  const maxNatacion = hasNatacion ? 2 : 0;

  // Priority order for triathlon discipline assignment
  const natacionPreferredDays = [1, 3, 5]; // Mon, Wed, Fri

  for (const s of slots) {
    if (s.session_type === "rest") {
      result.set(s.day_of_week, null);
      continue;
    }

    if (s.session_type === "brick") {
      // Disciplina LÍDER del brick (arranque = ciclismo por defecto). Es la
      // etiqueta del día, no la única disciplina: el brick encadena ciclismo y
      // carrera y ambas cargas se contabilizan por segmento en el constructor.
      result.set(s.day_of_week, hasCiclismo ? "ciclismo" : disciplines[0]);
      continue;
    }

    if (s.session_type === "long") {
      result.set(s.day_of_week, hasCiclismo ? "ciclismo" : disciplines[0]);
      continue;
    }

    // Try to assign natacion to preferred days
    if (
      hasNatacion &&
      natacionAssigned < maxNatacion &&
      natacionPreferredDays.includes(s.day_of_week)
    ) {
      result.set(s.day_of_week, "natacion");
      natacionAssigned++;
      continue;
    }

    // threshold/vo2max → alternate between ciclismo and carrera
    if (s.session_type === "threshold" || s.session_type === "vo2max") {
      const currentQualityDisciplines = Array.from(result.values()).filter(
        (d) => d === "ciclismo" || d === "carrera",
      );
      const ciclismoCount = currentQualityDisciplines.filter((d) => d === "ciclismo").length;
      const carreraCount = currentQualityDisciplines.filter((d) => d === "carrera").length;

      if (hasCiclismo && hasCarrera) {
        result.set(s.day_of_week, ciclismoCount <= carreraCount ? "ciclismo" : "carrera");
      } else {
        result.set(s.day_of_week, hasCiclismo ? "ciclismo" : hasCarrera ? "carrera" : disciplines[0]);
      }
      continue;
    }

    // muscular_force → ciclismo
    if (s.session_type === "muscular_force") {
      result.set(s.day_of_week, hasCiclismo ? "ciclismo" : disciplines[0]);
      continue;
    }

    // endurance/recovery/tempo → assign natacion if still needed, else alternate
    if (hasNatacion && natacionAssigned < maxNatacion) {
      result.set(s.day_of_week, "natacion");
      natacionAssigned++;
      continue;
    }

    // Default: alternate between available disciplines
    const nonNullAssigned = Array.from(result.values()).filter((d) => d !== null) as DisciplineCode[];
    const counts = disciplines.reduce(
      (acc, d) => {
        acc[d] = nonNullAssigned.filter((x) => x === d).length;
        return acc;
      },
      {} as Record<DisciplineCode, number>,
    );

    const leastUsed = disciplines.reduce((a, b) => (counts[a] <= counts[b] ? a : b));
    result.set(s.day_of_week, leastUsed);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Helper: apply variety based on recent_sessions
// ---------------------------------------------------------------------------

/**
 * Returns a score for placing `slotType` on `day` given recent history.
 * Lower score = better (less recently used on this day).
 */
function varietyScore(
  slotType: SlotType,
  day: number,
  recentSessions: WeekPlanInput["recent_sessions"],
): number {
  if (!recentSessions || recentSessions.length === 0) return 0;

  let score = 0;
  for (const rs of recentSessions) {
    if (rs.day_of_week === day && rs.session_type === slotType) {
      // More recent = higher penalty
      score += rs.week_offset === -1 ? 3 : 1;
    }
  }
  return score;
}

// ---------------------------------------------------------------------------
// Helper: distribute TSS across assigned slots
// ---------------------------------------------------------------------------

function distributeTSS(
  slots: Array<{ session_type: SlotType; tss_fraction: number; day_of_week: number }>,
  targetTSS: number,
): Map<number, number> {
  const result = new Map<number, number>();

  // Normalize fractions among non-rest slots
  const activeSlots = slots.filter((s) => s.session_type !== "rest");
  const totalFraction = activeSlots.reduce((sum, s) => sum + s.tss_fraction, 0);

  if (totalFraction === 0 || targetTSS === 0) {
    for (const s of slots) {
      result.set(s.day_of_week, 0);
    }
    return result;
  }

  for (const s of slots) {
    if (s.session_type === "rest") {
      result.set(s.day_of_week, 0);
      continue;
    }
    const tss = Math.round((s.tss_fraction / totalFraction) * targetTSS);
    result.set(s.day_of_week, tss);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Helper: generate rationale per slot
// ---------------------------------------------------------------------------

function generateRationale(
  slot: RawSlot,
  day: number,
  methodology: MethodologyCode,
  phase: PhaseCode,
): string {
  const dayNames = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const dayName = dayNames[day] ?? `Día ${day}`;
  const base = RATIONALE[slot.session_type];

  // Add context for quality sessions
  if (slot.is_quality && slot.session_type === "threshold") {
    return `${dayName}: ${base} — clave para ${phase === "build" ? "construir potencia específica" : "mantener el umbral"}`;
  }
  if (slot.is_quality && slot.session_type === "vo2max") {
    return `${dayName}: ${base} — estímulo neuromuscular de alta intensidad`;
  }
  if (slot.session_type === "long") {
    return `${dayName}: ${base} — sesión de fondo para economía y eficiencia`;
  }
  if (slot.session_type === "recovery") {
    return `${dayName}: ${base} — facilita recuperación tras esfuerzo previo`;
  }
  if (slot.session_type === "rest") {
    return `${dayName}: Descanso completo — recuperación sistémica necesaria`;
  }
  if (slot.session_type === "muscular_force") {
    return `${dayName}: ${base} — desarrollo de fuerza aplicada al gesto deportivo`;
  }

  return `${dayName}: ${base}`;
}

// ---------------------------------------------------------------------------
// Helper: get TSS target
// ---------------------------------------------------------------------------

function resolveTSSTarget(input: WeekPlanInput): number {
  if (input.target_tss !== null && input.target_tss > 0) return input.target_tss;
  return input.tss_max > 0 ? input.tss_max : input.tss_min > 0 ? input.tss_min : 300;
}

// ---------------------------------------------------------------------------
// Helper: remap zonas del patrón al SOPORTE de zone_targets
// ---------------------------------------------------------------------------

/** Orden numérico de las zonas Friel, para medir cercanía Z1..Z8. */
const ZONE_ORDER: Record<ZoneCode, number> = {
  Z1: 1, Z2: 2, Z3: 3, Z4: 4, Z5: 5, Z6: 6, Z7: 7, Z8: 8,
};

/**
 * Construye el conjunto de zonas con target_pct > 0 (el "soporte" de la
 * distribución sembrada). Si no hay targets o todos son 0, devuelve un Set vacío
 * (sin restricción): la distribución no aporta señal y se respeta el patrón.
 */
function zoneTargetSupport(
  zoneTargets: WeekPlanInput["zone_targets"],
): Set<ZoneCode> {
  const support = new Set<ZoneCode>();
  if (!zoneTargets || zoneTargets.length === 0) return support;
  for (const zt of zoneTargets) {
    if (zt.target_pct > 0) support.add(zt.zone_code);
  }
  return support;
}

/**
 * Dada una zona y un soporte de zonas permitidas, devuelve la zona del soporte
 * numéricamente más cercana. Empates: prefiere la zona MÁS BAJA (más conservadora
 * fisiológicamente, evita inyectar intensidad no pedida). Si el soporte está
 * vacío, devuelve la zona original.
 */
function nearestZoneInSupport(zone: ZoneCode, support: Set<ZoneCode>): ZoneCode {
  if (support.has(zone)) return zone;
  if (support.size === 0) return zone;
  const target = ZONE_ORDER[zone];
  let best: ZoneCode = zone;
  let bestDist = Infinity;
  for (const z of support) {
    const dist = Math.abs(ZONE_ORDER[z] - target);
    // Empate → preferir la zona más baja (menor ZONE_ORDER)
    if (dist < bestDist || (dist === bestDist && ZONE_ORDER[z] < ZONE_ORDER[best])) {
      best = z;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Reescribe la zona principal (y, de forma coherente, el tipo de sesión) de los
 * slots cuyo primary_zone NO esté en el soporte de zone_targets. La metodología
 * siembra zone_targets en DB; el patrón estático puede usar zonas fuera de ese
 * soporte (p.ej. vo2max/Z6 cuando la distribución pyramidal excluye Z6/Z7).
 * Sin este remap, esas zonas se cuelan en el plan y, vía el matcher, arrastran
 * zonas aún más extremas (Z7). Aquí las acercamos a la zona objetivo más cercana
 * presente en el soporte, renormalizando el plan hacia los targets sembrados.
 *
 * Conservador por diseño:
 *  - Slots de descanso (rest, primary_zone null) no se tocan.
 *  - Si el soporte está vacío (sin targets), no se hace nada: se respeta el patrón.
 *  - Si la zona ya está en soporte, no se toca (polarized/threshold/friel con sus
 *    targets habituales conservan sus patrones intactos).
 */
function remapSlotsToZoneTargets<T extends { session_type: SlotType; primary_zone: ZoneCode | null }>(
  slots: T[],
  support: Set<ZoneCode>,
  notes: string[],
): T[] {
  if (support.size === 0) return slots;

  const remapped = new Set<string>();
  const out = slots.map((slot) => {
    if (slot.session_type === "rest" || slot.primary_zone == null) return slot;
    if (support.has(slot.primary_zone)) return slot;

    const newZone = nearestZoneInSupport(slot.primary_zone, support);
    if (newZone === slot.primary_zone) return slot;

    remapped.add(`${slot.primary_zone}->${newZone}`);

    // Ajustar el tipo de sesión para que sea coherente con la nueva zona, de modo
    // que el rationale y el matcher (que filtra por allowedZones) sigan alineados.
    const newType = sessionTypeForZone(newZone, slot.session_type);
    return { ...slot, primary_zone: newZone, session_type: newType };
  });

  if (remapped.size > 0) {
    notes.push(
      `Zonas del patrón ajustadas al soporte de la distribución sembrada (${[...remapped].join(", ")}) para respetar los zone_targets de la metodología.`,
    );
  }
  return out;
}

/**
 * Tipo de sesión coherente con una zona destino tras el remap. Solo reclasifica
 * los slots de calidad/intensidad (los aeróbicos endurance/long/recovery se
 * dejan tal cual aunque cambie ligeramente la zona dentro de la baja).
 */
function sessionTypeForZone(zone: ZoneCode, current: SlotType): SlotType {
  // No reescribir tipos aeróbicos/estructurales: su semántica no depende de la
  // zona exacta dentro de la banda baja.
  if (
    current === "recovery" ||
    current === "endurance" ||
    current === "long" ||
    current === "muscular_force" ||
    current === "technique" ||
    current === "brick"
  ) {
    return current;
  }
  // Slots de intensidad: alinear el tipo con la banda de la zona destino.
  switch (zone) {
    case "Z1":
      return "recovery";
    case "Z2":
      return "endurance";
    case "Z3":
      return "tempo";
    case "Z4":
    case "Z5":
      return "threshold";
    case "Z6":
      return "vo2max";
    case "Z7":
    case "Z8":
      return "speed";
    default:
      return current;
  }
}

// ---------------------------------------------------------------------------
// Helper: scale slot durations to the athlete's weekly hours target
// ---------------------------------------------------------------------------

/** Topes realistas (min) por tipo de sesión para el escalado de volumen. */
const DURATION_BOUNDS: Record<SlotType, { min: number; max: number }> = {
  rest: { min: 0, max: 0 },
  recovery: { min: 20, max: 90 },
  endurance: { min: 30, max: 180 },
  tempo: { min: 30, max: 150 },
  threshold: { min: 30, max: 120 },
  vo2max: { min: 30, max: 100 },
  long: { min: 60, max: 300 },
  technique: { min: 20, max: 90 },
  brick: { min: 40, max: 240 },
  muscular_force: { min: 30, max: 120 },
  speed: { min: 20, max: 75 },
};

const round5 = (n: number) => Math.round(n / 5) * 5;

/**
 * Escala las duraciones de los slots activos para que el volumen semanal total
 * se acerque a `weeklyHours`. El patrón base es estático (no escala con las horas
 * del atleta): sin esto, un atleta de 12 h y otro de 5 h reciben el mismo plan de
 * ~5-6 h. Devuelve un mapa day_of_week → rango de minutos escalado. Si no hay
 * horas objetivo, devuelve el patrón sin tocar.
 *
 * Nota: con muy pocas sesiones (días de descanso fijos), los topes por tipo
 * impiden alcanzar volúmenes altos (>~10 h) solo alargando; eso requiere añadir
 * sesiones/dobles, fuera del alcance de este escalado.
 */
function scaleSlotDurations(
  assignedSlots: Array<RawSlot & { day_of_week: number }>,
  weeklyHours: number | null,
): Map<number, { min: number; max: number }> {
  const out = new Map<number, { min: number; max: number }>();
  for (const s of assignedSlots) out.set(s.day_of_week, s.duration_min);

  if (!weeklyHours || weeklyHours <= 0) return out;

  const active = assignedSlots.filter((s) => s.session_type !== "rest");
  const baselineMin = active.reduce(
    (sum, s) => sum + (s.duration_min.min + s.duration_min.max) / 2,
    0,
  );
  if (baselineMin <= 0) return out;

  const targetMin = weeklyHours * 60;
  // Clamp global para evitar resultados patológicos con datos extremos.
  const scale = Math.max(0.4, Math.min(3.0, targetMin / baselineMin));

  for (const s of active) {
    const bounds = DURATION_BOUNDS[s.session_type] ?? { min: 20, max: 240 };
    let lo = round5(s.duration_min.min * scale);
    let hi = round5(s.duration_min.max * scale);
    lo = Math.max(bounds.min, Math.min(bounds.max, lo));
    hi = Math.max(lo, Math.min(bounds.max, hi));
    out.set(s.day_of_week, { min: lo, max: hi });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Helper: doubles (segundas sesiones) por metodología
// ---------------------------------------------------------------------------

/** Umbral de horas/sem a partir del cual cada metodología permite desdoblar. */
const DOUBLES_CONFIG: Record<MethodologyCode, { minHours: number }> = {
  polarized_80_20: { minHours: 13 },
  threshold_sweet_spot: { minHours: 13 },
  pyramidal: { minHours: 13 },
  friel: { minHours: 12 },
  block_issurin: { minHours: 13 },
  linear_matveyev: { minHours: 13 },
  daniels_vdot: { minHours: 11 }, // running: mileage alto
  pfitzinger: { minHours: 10 }, // dobles desde ~70 mi/sem (18/85)
};

const DAY_NAMES = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/**
 * Añade segundas sesiones fáciles (dobles) cuando el volumen objetivo no cabe en
 * sesiones únicas (los topes por tipo lo impiden al escalar). El umbral a partir
 * del cual se desdobla es POR METODOLOGÍA (Pfitzinger desde mileage alto, etc.).
 * Los dobles son siempre Z1 fácil, repartidos en días con carga aeróbica, sin
 * doblar dos veces el mismo día y con un tope de sesiones activas.
 */
function addDoublesIfNeeded(
  slots: SlotProposal[],
  methodology: MethodologyCode,
  weeklyHours: number | null,
  notes: string[],
): SlotProposal[] {
  if (!weeklyHours || weeklyHours <= 0) return slots;
  const cfg = DOUBLES_CONFIG[methodology];
  if (!cfg || weeklyHours < cfg.minHours) return slots;

  const mid = (d: { min: number; max: number }) => (d.min + d.max) / 2;
  const targetMin = weeklyHours * 60;
  const activeMin = slots
    .filter((s) => s.session_type !== "rest")
    .reduce((a, s) => a + mid(s.duration_min), 0);

  let deficit = targetMin - activeMin;
  if (deficit <= targetMin * 0.1) return slots; // ya cerca; no hacen falta dobles

  const MAX_ACTIVE = 13;
  let activeCount = slots.filter((s) => s.session_type !== "rest").length;

  // Prioriza días aeróbicos (endurance/long), luego recovery.
  const order = (s: SlotProposal) =>
    s.session_type === "endurance" || s.session_type === "long" ? 0 : s.session_type === "recovery" ? 1 : 2;
  const candidates = slots
    .filter((s) => s.session_type !== "rest")
    .slice()
    .sort((a, b) => order(a) - order(b));

  const usedForDouble = new Set<number>();
  const result = [...slots];
  let added = 0;

  for (const c of candidates) {
    if (deficit <= targetMin * 0.08) break;
    if (activeCount >= MAX_ACTIVE) break;
    if (usedForDouble.has(c.day_of_week)) continue;
    usedForDouble.add(c.day_of_week);
    const dur = Math.max(30, Math.min(60, Math.round(deficit / 5) * 5));
    result.push({
      day_of_week: c.day_of_week,
      session_type: "recovery",
      primary_zone: "Z1",
      duration_min: { min: Math.max(25, dur - 10), max: dur + 5 },
      estimated_tss: 0,
      discipline: c.discipline,
      rationale: `${DAY_NAMES[c.day_of_week] ?? `Día ${c.day_of_week}`}: segunda sesión fácil (doble) Z1 para alcanzar el volumen semanal`,
    });
    deficit -= dur;
    activeCount++;
    added++;
  }

  if (added > 0) {
    notes.push(`Añadidas ${added} sesión(es) doble(s) fácil(es) Z1 para acercarse a ${weeklyHours}h semanales.`);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Main function: planWeekStructure
// ---------------------------------------------------------------------------

export function planWeekStructure(input: WeekPlanInput): WeekPlanOutput {
  const notes: string[] = [];
  const { methodology_code, phase_code } = input;

  // 1. Get raw pattern for this methodology × phase (con fallback tolerante a fallos)
  //    methodology_code puede llegar como cualquier string desde la DB (cast en el
  //    caller). Si no hay patrón para esa metodología o fase, degradamos a un
  //    patrón por defecto en vez de crashear con un TypeError.
  //
  //    `null` NO es lo mismo que "código desconocido": es el modo SIN METODOLOGÍA
  //    del coach. Un plan sin escuela sigue necesitando que alguien decida qué
  //    día cae qué sesión, así que la forma sale de este andamio — pero se dice
  //    en voz alta, no se le cuelga al plan una doctrina que nadie eligió.
  const SCAFFOLD_METHODOLOGY: MethodologyCode = "pyramidal";
  const noMethodology = methodology_code == null;
  const hasMethodologyPattern =
    !noMethodology && (PATTERNS as Record<string, unknown>)[methodology_code] != null;
  const effectiveMethodology = (hasMethodologyPattern ? methodology_code : SCAFFOLD_METHODOLOGY) as MethodologyCode;
  if (noMethodology) {
    notes.push(
      `Sin metodología: la forma de la semana sale del andamio genérico '${SCAFFOLD_METHODOLOGY}'. No hay doctrina contra la que medir — ni cumplimiento ni aviso de divergencia.`,
    );
  } else if (!hasMethodologyPattern) {
    notes.push(
      `Metodología '${methodology_code}' sin patrón en el planner; se usa '${SCAFFOLD_METHODOLOGY}' como fallback.`,
    );
  }
  const phasePatterns = PATTERNS[effectiveMethodology];
  const rawPattern = phasePatterns[phase_code] ?? phasePatterns.base;
  if (!phasePatterns[phase_code]) {
    notes.push(
      `Fase '${phase_code}' sin patrón para '${effectiveMethodology}'; se usa 'base' como fallback.`,
    );
  }

  // 2. Determine available days
  const avail = effectiveDays(input);

  if (avail.length === 0) {
    // No days available — return empty week
    notes.push("No hay días disponibles para programar. Revisa los días disponibles y ocupados.");
    return {
      slots: [],
      total_tss_estimate: 0,
      notes,
      methodology_summary: noMethodology
        ? SIN_METODOLOGIA_SUMMARY
        : (METHODOLOGY_SUMMARIES[effectiveMethodology]?.[phase_code] ?? METHODOLOGY_SUMMARIES[effectiveMethodology]?.base ?? ""),
    };
  }

  // 3. Filter pattern to only include slots that can fit given available days
  //    Separate quality vs non-quality slots for priority assignment
  const allQualitySlots = rawPattern.filter((s) => s.is_quality && s.session_type !== "rest");
  const nonQualitySlots = rawPattern.filter((s) => !s.is_quality);

  // 3.5 Cap de calidad por días disponibles: con pocos días no se llena la semana
  //     de sesiones duras (reservar >=60% para fácil). También respeta el techo
  //     de ~2 sesiones de calidad/semana. Evita que una semana base con 2 días
  //     salga 100% intensidad.
  const maxQuality = Math.min(allQualitySlots.length, Math.floor(avail.length * 0.4));
  const qualitySlots =
    allQualitySlots.length <= maxQuality
      ? allQualitySlots
      : [...allQualitySlots].sort((a, b) => b.tss_fraction - a.tss_fraction).slice(0, maxQuality);
  if (qualitySlots.length < allQualitySlots.length) {
    notes.push(
      `Días disponibles limitados (${avail.length}); se reduce de ${allQualitySlots.length} a ${qualitySlots.length} sesión(es) de calidad para preservar el volumen aeróbico.`,
    );
  }

  const usedDays = new Set<number>();
  const assignedQualityDays: number[] = [];

  // Maps slot preferred_day → actual assigned day
  const dayAssignments = new Map<number, number>(); // preferredDay → actualDay

  // 4. Assign quality slots first (priority, need 48h gap)
  for (const slot of qualitySlots) {
    const day = resolveQualityDay(
      slot.preferred_day,
      usedDays,
      avail,
      assignedQualityDays,
    );

    if (day !== null) {
      dayAssignments.set(slot.preferred_day, day);
      usedDays.add(day);
      assignedQualityDays.push(day);

      if (day !== slot.preferred_day) {
        notes.push(
          `Sesión de calidad (${slot.session_type}) movida del día ${slot.preferred_day} al día ${day} por disponibilidad o restricción 48h.`,
        );
      }
    } else {
      // Cannot place this quality slot — warn and drop it
      notes.push(
        `No se pudo programar sesión de calidad (${slot.session_type}) respetando restricción de 48h. Se omite.`,
      );
    }
  }

  // 5. Assign non-quality slots
  //    Sort by preference: rest slots last (they fill remaining days)
  const nonRestNonQuality = nonQualitySlots.filter((s) => s.session_type !== "rest");
  const restSlots = nonQualitySlots.filter((s) => s.session_type === "rest");

  // Use variety scoring to improve day selection for non-quality active slots
  const sortedNonRest = nonRestNonQuality.sort((a, b) => {
    // Sort by preferred_day ascending for stability
    return a.preferred_day - b.preferred_day;
  });

  for (const slot of sortedNonRest) {
    // Check if we can apply variety nudge
    const candidates = avail.filter((d) => !usedDays.has(d));
    if (candidates.length === 0) break;

    // Score candidates by variety (lower = better)
    const scored = candidates
      .map((d) => ({
        day: d,
        score: varietyScore(slot.session_type, d, input.recent_sessions),
        proximity: Math.abs(d - slot.preferred_day),
      }))
      .sort((a, b) => {
        // Primary: variety score (lower better)
        if (a.score !== b.score) return a.score - b.score;
        // Secondary: proximity to preferred day
        return a.proximity - b.proximity;
      });

    const best = scored[0];
    if (best) {
      dayAssignments.set(slot.preferred_day, best.day);
      usedDays.add(best.day);
      if (best.day !== slot.preferred_day) {
        notes.push(
          `Sesión ${slot.session_type} movida del día ${slot.preferred_day} al día ${best.day}.`,
        );
      }
    }
  }

  // Rest slots fill unassigned available days
  for (const slot of restSlots) {
    const candidates = avail.filter((d) => !usedDays.has(d));
    if (candidates.length === 0) break;
    // Prefer preferred day, else first available
    const day = candidates.includes(slot.preferred_day)
      ? slot.preferred_day
      : candidates[0];
    dayAssignments.set(slot.preferred_day, day);
    usedDays.add(day);
  }

  // 6. Build assigned slot list
  const assignedSlots: Array<
    RawSlot & { day_of_week: number }
  > = [];

  for (const slot of rawPattern) {
    const day = dayAssignments.get(slot.preferred_day);
    if (day !== undefined) {
      assignedSlots.push({ ...slot, day_of_week: day });
    }
    // If not assigned (e.g., quality slot dropped or no days left), skip
  }

  // Sort by day_of_week
  assignedSlots.sort((a, b) => a.day_of_week - b.day_of_week);

  // 6.5 Remap de zonas al SOPORTE de zone_targets.
  //     El patrón por metodología/fase es estático y puede usar zonas fuera de la
  //     distribución sembrada en DB (p.ej. pyramidal/peak usa Z6 aunque la
  //     distribución excluya Z6/Z7). Acercamos cada zona fuera de soporte a la zona
  //     objetivo más cercana presente, para que el TID resultante respete los
  //     zone_targets y el matcher no arrastre zonas extremas (Z7).
  const support = zoneTargetSupport(input.zone_targets);
  const remappedSlots = remapSlotsToZoneTargets(assignedSlots, support, notes);

  // 7. Resolve target TSS
  const targetTSS = resolveTSSTarget(input);

  // 8. Distribute TSS
  const tssMap = distributeTSS(
    remappedSlots.map((s) => ({
      session_type: s.session_type,
      tss_fraction: s.tss_fraction,
      day_of_week: s.day_of_week,
    })),
    targetTSS,
  );

  // 9. Assign disciplines
  const disciplineMap = assignDisciplines(
    remappedSlots.map((s) => ({
      session_type: s.session_type,
      day_of_week: s.day_of_week,
    })),
    input.disciplines,
  );

  // 9.5 Scale durations to the athlete's weekly hours target (the pattern is
  //      static; without this the weekly volume never matches the athlete).
  const scaledDurations = scaleSlotDurations(remappedSlots, input.athlete_weekly_hours);

  // 10. Build output slots
  let slots: SlotProposal[] = remappedSlots.map((slot) => ({
    day_of_week: slot.day_of_week,
    session_type: slot.session_type,
    primary_zone: slot.primary_zone,
    duration_min: scaledDurations.get(slot.day_of_week) ?? slot.duration_min,
    estimated_tss: tssMap.get(slot.day_of_week) ?? 0,
    discipline: disciplineMap.get(slot.day_of_week) ?? null,
    // La metodología EFECTIVA (no la declarada): sin metodología el rationale
    // habla del andamio, que es lo que de verdad decidió esta forma de semana.
    rationale: generateRationale(slot, slot.day_of_week, effectiveMethodology, phase_code),
  }));

  // 10.4 Dobles por metodología: si el volumen objetivo no entra en sesiones
  //      únicas (topes), añadir segundas sesiones fáciles Z1.
  slots = addDoublesIfNeeded(slots, effectiveMethodology, input.athlete_weekly_hours, notes);

  // 11. Validate TSS sum
  const totalTSS = slots.reduce((sum, s) => sum + s.estimated_tss, 0);
  const overageRatio = targetTSS > 0 ? totalTSS / targetTSS : 1;

  if (overageRatio > 1.1) {
    notes.push(
      `TSS total estimado (${totalTSS}) supera el objetivo (${targetTSS}) en más del 10%. Considera reducir duración de la sesión más larga.`,
    );
  }

  if (avail.length < rawPattern.filter((s) => s.session_type !== "rest").length) {
    notes.push(
      `Hay menos días disponibles (${avail.length}) que sesiones en el patrón. Algunas sesiones pueden haberse omitido.`,
    );
  }

  // 11.5 Enforcement de topes de intensidad de Daniels (running).
  //       Las reglas de Daniels son por %volumen; usamos %tiempo como proxy.
  if (effectiveMethodology === "daniels_vdot") {
    const mid = (s: SlotProposal) => (s.duration_min.min + s.duration_min.max) / 2;
    const activeOut = slots.filter((s) => s.session_type !== "rest");
    const totalMin = activeOut.reduce((a, s) => a + mid(s), 0);
    if (totalMin > 0) {
      const share = (zones: ZoneCode[]) =>
        activeOut
          .filter((s) => s.primary_zone != null && zones.includes(s.primary_zone))
          .reduce((a, s) => a + mid(s), 0) / totalMin;
      const easy = share(["Z1", "Z2"]);
      const t = share(["Z4"]);
      const i = share(["Z6"]);
      const r = share(["Z7"]);
      if (easy < 0.78) notes.push(`Daniels: Easy (Z1-Z2) al ${Math.round(easy * 100)}% (objetivo >=80%); pocas sesiones fáciles para los días disponibles.`);
      if (t > 0.12) notes.push(`Daniels: Threshold al ${Math.round(t * 100)}% (tope ~10% del volumen).`);
      if (i > 0.10) notes.push(`Daniels: Interval/VO2max al ${Math.round(i * 100)}% (tope ~8%).`);
      if (r > 0.07) notes.push(`Daniels: Repeticiones (R) al ${Math.round(r * 100)}% (tope ~5%).`);
    }
  }

  // 12. Summary
  const methodology_summary = noMethodology
    ? SIN_METODOLOGIA_SUMMARY
    : (METHODOLOGY_SUMMARIES[effectiveMethodology]?.[phase_code] ?? METHODOLOGY_SUMMARIES[effectiveMethodology]?.base ?? "");

  return {
    slots,
    total_tss_estimate: totalTSS,
    notes,
    methodology_summary,
  };
}
