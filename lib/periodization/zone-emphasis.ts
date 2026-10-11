/**
 * zone-emphasis.ts - Fase 3/5 del motor de individualizacion: pesos de zona por
 * fase/metodologia/distancia + limitador->zona + diales del coach + score de
 * distribucion.
 *
 * Rompe la homogeneizacion (D1 de scripts/eval/macro-quality-battery.ts, retirada en b4aa91a: hoy
 * dos metodologias pueden dar un plan casi identico, par minimo ~0.000)
 * introduciendo una capa de MODULACION sobre los % base de
 * methodology_zone_templates, en vez de leerlos tal cual.
 *
 * Orden de aplicacion (ver docs/specs/copiloto-individualizacion/plan-implementacion.md
 * §1.2, formula de enfasis):
 *   1. base_template[zona]              - methodology_zone_templates (+ distance_band)
 *   2. x phase_sequence_factor[fase]     - piramide en base -> polariza cerca de A
 *   3. x dial_modifier[dial]             - los 3 diales del coach (Fase 5, objetivos-y-diales.md §1)
 *   4. + limiter_zone_bias[zona]         - limitador de la disciplina (P1.3, conecta con D-A de F2)
 *   5. normaliza a suma 100, floor 2%, respeta tope max_hit_sessions (llamador)
 *
 * NOTA (Fase 5, precedencia canonica de plan-implementacion.md §1.1): esta
 * funcion es la capa 4-5 de la precedencia (dial > default). Las capas
 * superiores -- edicion manual de celda (1) y objetivo de periodo aceptado (2,
 * `period_objectives`) -- se resuelven ANTES de llegar aqui: el llamador
 * (recompute de diales, ver coach-dials.ts) nunca reescribe una fila
 * `microcycle_zone_targets.is_manual_override = true`, y un objetivo aceptado
 * para esa disciplina/semana sustituye el resultado de esta funcion en vez de
 * componerse con el (nunca se multiplican).
 *
 * REGLA DE ORO DEL GATE (pre-implementacion-gate.md, veracidad-datos.md): la
 * DIRECCION piramide-en-base -> polarizada-en-especifico esta en Filipas 2022
 * (n=60, DOI 10.1111/sms.14101) pero Filipas NO cuantifica shifts por zona.
 * Las MAGNITUDES exactas de este fichero son heuristica de ingenieria. Todo
 * rationale que las use debe decir "direccion validada por Filipas 2022;
 * magnitudes estimadas" y NUNCA citar Filipas como fuente del %.
 *
 * La direccion larga=mas Z2/Z3 (tempo) vs corta=mas Z5-Z8 esta anclada a
 * Cejuela/Esteve-Lanao (moneda ECO) + Munoz et al. 2014 (Ironman, DOI
 * 10.1123/ijspp.2012-0352) + Selles-Perez et al. 2019 (Half-Ironman, PMC6873141).
 * Ver docs/specs/copiloto-individualizacion/cejuela-doctrina.md. NUNCA citar
 * "Laursen 2002" como fuente de esta direccion (R3 del gate: Laursen 2002 es
 * HIIT, no un estudio de distribucion de intensidad en triatlon/Ironman).
 *
 * El sesgo del limitador (`limiter_zone_bias`) reutiliza la MISMA formula
 * proporcional-a-la-brecha que D-A (computeLimiterVolumeBonus en
 * discipline-volume.ts): bonus = k * gap_normalizado. Joyner & Coyle 2008
 * avala que el limitante es deporte-especifico pero NO da ningun %: rationale
 * SIEMPRE `[heuristica]`, nunca `[evidencia]` (R4).
 *
 * Todas las funciones son PURAS (sin DB, sin LLM) para ser unit-testeadas
 * directamente y reutilizadas por lib/methodologies/seed-zone-targets.ts (el
 * punto real donde microcycle_zone_targets se materializa desde la plantilla).
 */

import { DEFAULT_LIMITER_K } from "./discipline-volume";
import { plannedEcoFromZonePct } from "@/lib/planning/eco-load";

// ---------------------------------------------------------------------------
// Tipos compartidos
// ---------------------------------------------------------------------------

export type MethodologyPhaseCode = "base" | "build" | "peak" | "race";

/** Banda de distancia del evento objetivo. 'all' = generico (sin especificidad). */
export type DistanceBand = "long" | "short" | "all";

export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

export const ZONE_CODES: readonly ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

/** Suelo minimo por zona activa (P0 invariante: nunca "plan sin Z1"). */
export const ZONE_FLOOR_PCT = 2;

/**
 * ¿Le aplica el suelo a esta zona? SOLO al sustrato aerobico (Z1/Z2).
 *
 * La invariante es «nunca un plan sin base aerobica», NO «siempre algo de
 * intensidad»: las zonas de CALIDAD (Z3+) pueden quedar por debajo del suelo o
 * en ~0, y asi una fase base — o el pico de un Ironman — no recibe VO2 ni
 * anaerobico que nadie prescribio (P0-B).
 *
 * FUENTE UNICA. Es un predicado exportado y no una copia inline porque ya se
 * desincronizo una vez: `acceptPeriodObjective` (period-objective-actions.ts)
 * nacio el 2026-07-02 con el suelo sobre TODAS las zonas, P0-B lo corrigio aqui
 * el 2026-07-13, y aquella copia se quedo con la regla vieja — de modo que
 * aceptar un objetivo de periodo resucitaba el bug e inflaba Z5-Z8 al 2%.
 * Cualquier superficie que escriba `microcycle_zone_targets` aplica el suelo
 * con ESTE predicado.
 */
export function isAerobicFloorZone(zone: string): boolean {
  return zone === "Z1" || zone === "Z2";
}

export interface ZoneTargetRow {
  zone_code: string;
  target_pct: number;
}

// ---------------------------------------------------------------------------
// athlete_goal_events.distance -> DistanceBand
// ---------------------------------------------------------------------------

const LONG_DISTANCE_CODES = new Set(["70.3", "ironman", "marathon", "half_marathon", "ultra"]);
const SHORT_DISTANCE_CODES = new Set(["sprint", "olympic", "5k", "10k"]);

/**
 * Mapea el codigo de distancia del evento (athlete_goal_events.distance /
 * EventDistance de discipline-volume.ts) a la banda usada por
 * methodology_zone_templates.distance_band. 'custom' o desconocido -> 'all'
 * (usa el generico, no inventa una banda).
 */
export function distanceToBand(distance: string | null | undefined): DistanceBand {
  if (!distance) return "all";
  if (LONG_DISTANCE_CODES.has(distance)) return "long";
  if (SHORT_DISTANCE_CODES.has(distance)) return "short";
  return "all";
}

// ---------------------------------------------------------------------------
// 1. phase_sequence_factor - piramide en base -> polariza cerca de A
// ---------------------------------------------------------------------------

/**
 * Multiplicador por fase y "banda" de zona (baja=Z1-Z2, media=Z3-Z4,
 * alta=Z5-Z8). Aplica LA DIRECCION de Filipas 2022 (la SECUENCIA piramide->
 * polarizada importa mas que la etiqueta fija) PERO especifica por DISTANCIA:
 *
 *   - corta (sprint/olimpico, 'short'/'all'): la polarizacion cerca de A sube
 *     la banda ALTA (Z5-Z8): VO2/anaerobico SON especificos de la prueba corta.
 *   - larga (IM/70.3, 'long'): la "polarizacion" de fondo es hacia el RITMO DE
 *     COMPETICION = banda MEDIA (Z3/Z4 umbral/tempo). La banda ALTA NO sube
 *     cerca de A (se mantiene <=1.0): en larga distancia el VO2/anaerobico no
 *     es especifico y roba adaptacion al ritmo objetivo.
 *
 * [evidencia] Direccion: especificidad por distancia (Cejuela: larga -> Z2-Z4
 * ritmo de competicion; corta -> Z5/Z6) + Filipas 2022 (n=60,
 * DOI 10.1111/sms.14101, secuencia piramide->polarizada). [heuristica] Las
 * MAGNITUDES son de ingenieria; ningun estudio cuantifica estos multiplicadores.
 * (Opus P2: la tabla era ciega a la distancia y empujaba VO2 en peak/race de un
 * IM.)
 */
const PHASE_SEQUENCE_FACTOR_SHORT: Record<
  MethodologyPhaseCode,
  { low: number; mid: number; high: number }
> = {
  base: { low: 1.05, mid: 0.95, high: 0.85 },
  build: { low: 0.97, mid: 1.05, high: 1.1 },
  peak: { low: 0.93, mid: 1.05, high: 1.2 },
  race: { low: 0.9, mid: 1.0, high: 1.3 },
};

const PHASE_SEQUENCE_FACTOR_LONG: Record<
  MethodologyPhaseCode,
  { low: number; mid: number; high: number }
> = {
  base: { low: 1.06, mid: 0.94, high: 0.85 },
  build: { low: 1.0, mid: 1.1, high: 0.9 },
  peak: { low: 0.98, mid: 1.18, high: 0.85 },
  race: { low: 0.96, mid: 1.25, high: 0.8 },
};

/** Z1-Z2 = baja ("facil"); Z3-Z4 = media ("gris"/tempo-umbral); Z5-Z8 = alta (HIT). */
export function zoneBand(zone: string): "low" | "mid" | "high" {
  if (zone === "Z1" || zone === "Z2") return "low";
  if (zone === "Z3" || zone === "Z4") return "mid";
  return "high";
}

/**
 * Devuelve el multiplicador phase_sequence_factor para una zona concreta en una
 * fase concreta, ESPECIFICO POR BANDA DE DISTANCIA ('long' usa la tabla de
 * ritmo-de-competicion; 'short'/'all' la de polarizacion clasica). Funcion
 * pura, sin normalizar (la normalizacion a suma 100 ocurre en applyZoneEmphasis).
 */
export function phaseSequenceFactorForZone(
  phase: MethodologyPhaseCode,
  zoneCode: string,
  distanceBand: DistanceBand = "all",
): number {
  const table = distanceBand === "long" ? PHASE_SEQUENCE_FACTOR_LONG : PHASE_SEQUENCE_FACTOR_SHORT;
  const row = table[phase] ?? table.base;
  const band = zoneBand(zoneCode);
  return row[band];
}

// ---------------------------------------------------------------------------
// 2. limiter_zone_bias - limitador -> zona (P1.3), mismo patron que D-A
// ---------------------------------------------------------------------------

/**
 * Zona hacia la que se desplaza peso cuando la disciplina esta limitada.
 * [heuristica] Direccion de ingenieria: un limitador de VO2max/economia se
 * beneficia de mas base aerobica (Z2) antes de anadir mas calidad; no hay RCT
 * que fije esta zona destino para el bonus de reparto entre zonas.
 */
const LIMITER_TARGET_ZONE: ZoneCode = "Z2";

export interface LimiterZoneBiasResult {
  /** Puntos porcentuales (pp) a mover hacia LIMITER_TARGET_ZONE, resto de zonas donan proporcionalmente. Suma 0. */
  deltaPctByZone: Partial<Record<ZoneCode, number>>;
  applied: boolean;
  /** Rationale SIEMPRE con marcador [heuristica] (R4) - nunca [evidencia]. */
  rationale: string;
}

/**
 * P1.3: el limitador de una disciplina no solo mueve horas (F2,
 * computeLimiterVolumeBonus en discipline-volume.ts) sino tambien el ENFASIS
 * DE ZONA de esa disciplina. Reutiliza la MISMA formula proporcional a la
 * brecha (D-A): bonus_pp = k * gap_normalizado, con el mismo `k` (default
 * DEFAULT_LIMITER_K=0.10, escalable 0-0.20 por el dial `limiter_emphasis` de
 * Fase 5) y el mismo gap_normalizado (0..1, brecha del nivel de la disciplina
 * limitante frente al nivel medio de las otras).
 *
 * Cuando se aplica (limitador declarado + niveles suficientes + brecha > 0),
 * mueve `bonus_pp` puntos porcentuales HACIA Z2 (mas base aerobica para la
 * disciplina limitada), descontando proporcionalmente del resto de zonas
 * activas del reparto de ESA disciplina. Sin limitador o sin brecha, delta=0
 * en todas las zonas y el rationale lo indica explicitamente (mismo contrato
 * que computeLimiterVolumeBonus: nunca silencioso).
 *
 * [heuristica] Joyner & Coyle 2008 (deporte-especifico, sin %). Rationale
 * SIEMPRE `[heuristica]`, nunca `[evidencia]` (R4 del gate).
 */
export function computeLimiterZoneBias(
  zoneTargets: ZoneTargetRow[],
  isLimitedDiscipline: boolean,
  gapNormalizado: number,
  k: number = DEFAULT_LIMITER_K,
): LimiterZoneBiasResult {
  const zero: LimiterZoneBiasResult = {
    deltaPctByZone: {},
    applied: false,
    rationale: "[heuristica] Disciplina sin limitador declarado (o sin brecha real de nivel): sin sesgo de zona.",
  };

  if (!isLimitedDiscipline) return zero;
  if (!Number.isFinite(gapNormalizado) || gapNormalizado <= 0) {
    return {
      ...zero,
      rationale:
        "[heuristica] Disciplina limitante declarada pero sin brecha real de nivel frente a las demas: sin sesgo de zona (bonus=0).",
    };
  }
  const clampedGap = Math.max(0, Math.min(1, gapNormalizado));

  const targetZ2 = zoneTargets.find((z) => z.zone_code === LIMITER_TARGET_ZONE);
  if (!targetZ2 || targetZ2.target_pct <= 0) {
    return {
      ...zero,
      rationale:
        "[heuristica] Disciplina limitante declarada, pero la metodologia no reserva Z2 en esta fase: sin sesgo de zona.",
    };
  }

  const bonusPp = k * clampedGap * 100; // puntos porcentuales absolutos hacia Z2
  const donors = zoneTargets.filter((z) => z.zone_code !== LIMITER_TARGET_ZONE && z.target_pct > 0);
  const donorSum = donors.reduce((s, z) => s + z.target_pct, 0);

  const deltaPctByZone: Partial<Record<ZoneCode, number>> = {
    [LIMITER_TARGET_ZONE]: bonusPp,
  };
  for (const d of donors) {
    const share = donorSum > 0 ? d.target_pct / donorSum : 1 / donors.length;
    const code = d.zone_code as ZoneCode;
    deltaPctByZone[code] = (deltaPctByZone[code] ?? 0) - bonusPp * share;
  }

  return {
    deltaPctByZone,
    applied: true,
    rationale:
      `[heuristica] Sesgo de zona del limitador: bonus = k(${k}) * gap_normalizado(${clampedGap.toFixed(2)}) = ` +
      `${bonusPp.toFixed(1)}pp movidos hacia ${LIMITER_TARGET_ZONE} (mas base aerobica para la disciplina limitada), ` +
      `descontados proporcionalmente del resto de zonas activas. Joyner & Coyle 2008 avala que el limitante es ` +
      `deporte-especifico; NO cuantifica el %. Direccion heuristica, magnitud de ingenieria. Comparte k y ` +
      `gap_normalizado con el sesgo de VOLUMEN (D-A, computeLimiterVolumeBonus).`,
  };
}

// ---------------------------------------------------------------------------
// 2b. dial_modifier - los 3 diales del coach (Fase 5, objetivos-y-diales.md §1)
// ---------------------------------------------------------------------------

/**
 * Los 3 diales del panel de individualizacion (Fase 5). Reemplazan los 4 de
 * `diseno.md` §2.5: se elimina `frontload_vs_backload` (su funcion la cubren
 * los objetivos por periodo, `period_objectives`).
 *
 * - `volume_vs_intensity`: +1 = mas volumen -> sube Z1/Z2, baja Z5+.
 * - `progresion_base_vs_especifico`: +1 = mas especifico/polarizado -> sube
 *   Z5+, baja Z1/Z2 (efecto opuesto a volume_vs_intensity en las mismas
 *   bandas; si el coach mueve ambos a +1 se compensan parcialmente, es
 *   intencional: son ejes distintos, no alias).
 * - `limiter_emphasis`: escala `k` del sesgo del limitador (D-A,
 *   computeLimiterZoneBias) entre 0 y 0.20; en +1, dobla el bonus por defecto
 *   (DEFAULT_LIMITER_K=0.10 -> 0.20). NO mueve pesos de zona por si mismo mas
 *   alla de escalar ese sesgo.
 */
export type DialName =
  | "volume_vs_intensity"
  | "progresion_base_vs_especifico"
  | "limiter_emphasis";

export const DIAL_NAMES: readonly DialName[] = [
  "volume_vs_intensity",
  "progresion_base_vs_especifico",
  "limiter_emphasis",
];

/** value en [-1, 1] por dial (coach_dial_overrides.value). Diales ausentes = 0 (sin efecto). */
export type DialValues = Partial<Record<DialName, number>>;

/**
 * Contrato de los diales (parametros-y-variables.md, punto 6, "MANTENER"):
 * `weight_final = weight_base * (1 + dial * DIAL_SCALE)`, con tope duro
 * `DIAL_HARD_CAP` sobre el swing total absoluto para evitar planes
 * degenerados. Eleccion de ingenieria, no derivada de literatura -- no lleva
 * marcador [evidencia] en ningun rationale.
 */
export const DIAL_SCALE = 0.2;
export const DIAL_HARD_CAP = 0.4;

function clampDial(value: number | undefined): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value as number));
}

/**
 * Aplica `volume_vs_intensity` y `progresion_base_vs_especifico` como
 * multiplicadores por banda de zona (low=Z1-Z2, mid=Z3-Z4, high=Z5-Z8), en el
 * mismo espacio que phase_sequence_factor. `limiter_emphasis` NO se aplica
 * aqui (escala `k` en el llamador de computeLimiterZoneBias, ver
 * seed-zone-targets.ts); se acepta en `DialValues` solo para que el llamador
 * pueda pasar el mismo objeto de diales sin filtrarlo.
 *
 * volume_vs_intensity +1 (mas volumen)   -> low *= (1+0.20), high *= (1-0.20)
 * progresion_base_vs_especifico +1 (mas especifico) -> high *= (1+0.20), low *= (1-0.20)
 * mid (Z3-Z4) no se toca por ninguno de los dos diales: son los extremos los
 * que compiten por espacio, el "gris" de umbral queda fuera de este dial (el
 * catalogo de objetivos por periodo es quien mueve Z3-Z4 con intencion).
 */
export function dialMultiplierForZone(dials: DialValues, zoneCode: string): number {
  const band = zoneBand(zoneCode);
  if (band === "mid") return 1;

  const volIntensity = clampDial(dials.volume_vs_intensity);
  const baseSpecific = clampDial(dials.progresion_base_vs_especifico);

  // low se beneficia de +volume_vs_intensity y se perjudica de +progresion_base_vs_especifico.
  // high es exactamente lo contrario. Se combinan ANTES de aplicar el cap para
  // que dos diales opuestos a +1 no dupliquen el swing por separado.
  const netForLow = volIntensity - baseSpecific;
  const netForHigh = baseSpecific - volIntensity;
  const net = band === "low" ? netForLow : netForHigh;

  const swing = Math.max(-DIAL_HARD_CAP, Math.min(DIAL_HARD_CAP, net * DIAL_SCALE));
  return 1 + swing;
}

// ---------------------------------------------------------------------------
// 3. applyZoneEmphasis - compone phase_sequence_factor + limiter_zone_bias +
//    dial_modifier, normaliza a suma 100 y aplica el floor de 2% (invariantes
//    compartidos)
// ---------------------------------------------------------------------------

export interface ApplyZoneEmphasisInput {
  /** % base de la plantilla (methodology_zone_templates, ya filtrada por distance_band). */
  baseZoneTargets: ZoneTargetRow[];
  phase: MethodologyPhaseCode;
  /** Sesgo de zona del limitador para ESTA disciplina (computeLimiterZoneBias), o null si no aplica. */
  limiterBias?: LimiterZoneBiasResult | null;
  /** Diales del coach (Fase 5) para este plan, o null/ausente = sin dial (comportamiento identico a antes de Fase 5). */
  dials?: DialValues | null;
  /**
   * Banda de distancia del evento objetivo. Selecciona la tabla de
   * phase_sequence_factor: 'long' (IM/70.3) polariza hacia ritmo de competicion
   * (Z3/Z4); 'short'/'all' hacia la banda alta (Z5-Z8). Default 'all'.
   */
  distanceBand?: DistanceBand;
}

export interface ApplyZoneEmphasisResult {
  zoneTargets: ZoneTargetRow[];
  /** true si algun ajuste (fase, limitador o dial) desvio el resultado del input base. */
  adjusted: boolean;
}

/**
 * Aplica phase_sequence_factor (multiplicativo), dial_modifier (multiplicativo,
 * §2.5 objetivos-y-diales.md) y limiter_zone_bias (aditivo, en pp) sobre los %
 * base, y renormaliza para que la suma siga siendo exactamente 100 por
 * disciplina/semana, con floor de ZONE_FLOOR_PCT en toda zona que partia de >0
 * (invariantes de docs/specs/copiloto-individualizacion/plan-implementacion.md
 * §1.2).
 *
 * Orden: (1) multiplica por phase_sequence_factor; (2) multiplica por
 * dial_modifier (mismo espacio multiplicativo que la fase, se componen ANTES
 * de tocar pp); (3) suma el delta del limitador (en pp, sobre la escala ya
 * multiplicada); (4) aplica floor; (5) renormaliza a 100. Determinista, sin
 * aleatoriedad.
 */
export function applyZoneEmphasis(input: ApplyZoneEmphasisInput): ApplyZoneEmphasisResult {
  const { baseZoneTargets, phase, limiterBias, dials, distanceBand = "all" } = input;
  const active = baseZoneTargets.filter((z) => Number.isFinite(z.target_pct) && z.target_pct > 0);
  if (active.length === 0) return { zoneTargets: [], adjusted: false };

  // (1) phase_sequence_factor multiplicativo (especifico por banda de distancia).
  let working = active.map((z) => ({
    zone_code: z.zone_code,
    target_pct: z.target_pct * phaseSequenceFactorForZone(phase, z.zone_code, distanceBand),
  }));

  // (2) dial_modifier multiplicativo (volume_vs_intensity + progresion_base_vs_especifico).
  if (dials) {
    working = working.map((z) => ({
      zone_code: z.zone_code,
      target_pct: z.target_pct * dialMultiplierForZone(dials, z.zone_code),
    }));
  }

  // (3) limiter_zone_bias aditivo (en pp, ya calculado sobre el reparto activo original).
  if (limiterBias?.applied) {
    working = working.map((z) => ({
      zone_code: z.zone_code,
      target_pct: z.target_pct + (limiterBias.deltaPctByZone[z.zone_code as ZoneCode] ?? 0),
    }));
  }

  // Ningun valor negativo tras el ajuste (el limitador nunca deja una zona en negativo por diseno del donor share,
  // pero el multiplicador de fase es siempre >0; esto es un guard defensivo).
  working = working.map((z) => ({ ...z, target_pct: Math.max(0, z.target_pct) }));

  // (4) floor: toda zona que arranco activa nunca cae por debajo de ZONE_FLOOR_PCT
  //     una vez renormalizada. Aplicamos el floor DESPUES de una primera
  //     normalizacion a 100 para que el floor compita de forma justa con el resto.
  const sumBeforeFloor = working.reduce((s, z) => s + z.target_pct, 0);
  let normalized =
    sumBeforeFloor > 0
      ? working.map((z) => ({ zone_code: z.zone_code, target_pct: (z.target_pct / sumBeforeFloor) * 100 }))
      : working;

  // El suelo aplica SOLO al sustrato aeróbico (Z1/Z2) — ver `isAerobicFloorZone`.
  const belowFloor = normalized.filter((z) => isAerobicFloorZone(z.zone_code) && z.target_pct < ZONE_FLOOR_PCT);
  if (belowFloor.length > 0) {
    const floored = new Set(belowFloor.map((z) => z.zone_code));
    const floorTotal = floored.size * ZONE_FLOOR_PCT;
    const restSum = normalized
      .filter((z) => !floored.has(z.zone_code))
      .reduce((s, z) => s + z.target_pct, 0);
    const remaining = 100 - floorTotal;
    normalized = normalized.map((z) => {
      if (floored.has(z.zone_code)) return { zone_code: z.zone_code, target_pct: ZONE_FLOOR_PCT };
      const share = restSum > 0 ? z.target_pct / restSum : 1 / Math.max(1, normalized.length - floored.size);
      return { zone_code: z.zone_code, target_pct: remaining * share };
    });
  }

  // (5) Redondeo a 2 decimales preservando suma ~100 (el consumidor en BD ya
  // usa numeric(5,2); no hacemos largest-remainder aqui porque el consumidor
  // de sesiones (foto-fill.ts allocateByWeights) ya hace su propio reparto
  // entero - esto solo necesita ser estable y sumar ~100 con tolerancia float).
  const rounded = normalized.map((z) => ({ zone_code: z.zone_code, target_pct: Math.round(z.target_pct * 100) / 100 }));

  const adjusted = rounded.some((z) => {
    const original = active.find((a) => a.zone_code === z.zone_code);
    return original ? Math.abs(original.target_pct - z.target_pct) > 0.01 : true;
  });

  return { zoneTargets: rounded, adjusted };
}

// ---------------------------------------------------------------------------
// 3b. Doble lenguaje ECO (Cejuela 2022) - misma zona, dos lecturas (Fase 3, punto 5)
// ---------------------------------------------------------------------------

/**
 * Convierte un reparto de % de TIEMPO por zona (el output de applyZoneEmphasis,
 * la unidad en la que microcycle_zone_targets se siembra) a % de CARGA ECO por
 * zona, para UNA disciplina. Reutiliza plannedEcoFromZonePct (lib/planning/eco-load.ts),
 * que ya implementa la formula ECO = tiempo(min) x valor_zona x factor_disciplina
 * (Cejuela-Anta & Esteve-Lanao 2011).
 *
 * Por que existe (Cejuela & Selles-Perez 2022, DOI 10.3389/fphys.2022.835705,
 * "doble lenguaje" verificado en Tokio 2020: Z1 82% por tiempo -> 51% por ECO;
 * Z3 11% por tiempo -> 41% por ECO): el mismo plan puede leerse como "muy facil"
 * por tiempo y "la intensidad pesa casi tanto como todo el volumen facil" por
 * carga. Esta funcion expone esa segunda lectura para UI/rationale (toggle
 * ECO<->horas); NO sustituye la unidad de siembra (tiempo) ni la unidad por
 * defecto de computeZoneDistributionScore (ver nota ahi: el llamador decide
 * que unidad comparar, con coherencia entre real y esperado).
 *
 * @param zoneTargetsPct % de tiempo por zona (ya con emphasis aplicado), suma ~100.
 * @param disciplineCode "natacion" | "ciclismo" | "carrera" (factor ECO_DISCIPLINE_FACTOR).
 * @param totalSeconds   Segundos totales de la disciplina en la semana (para el ECO absoluto; solo afecta la escala, no la FORMA/% que devuelve computeZoneDistributionScore).
 */
export function zoneTargetsToEcoShare(
  zoneTargetsPct: ZoneTargetRow[],
  disciplineCode: string,
  totalSeconds = 3600,
): { byZonePct: Record<string, number>; totalEco: number } {
  const zonePct: Record<string, number> = {};
  for (const z of zoneTargetsPct) zonePct[z.zone_code] = z.target_pct;

  const { byDiscipline, byZone } = plannedEcoFromZonePct({ [disciplineCode]: totalSeconds }, zonePct);
  const discEco = byDiscipline[disciplineCode] ?? 0;

  // byZone (plannedEcoFromZonePct) es el ECO SIN factor de disciplina, pero
  // como aqui hay UNA sola disciplina el factor es constante para todas sus
  // zonas -> el % relativo entre zonas es identico con o sin factor. Basta
  // normalizar byZone a % (sobre su propia suma) para obtener el reparto de
  // CARGA ECO por zona de esta disciplina.
  const byZoneSum = Object.values(byZone).reduce((s, v) => s + v, 0);
  const byZonePct: Record<string, number> = {};
  if (byZoneSum > 0) {
    for (const [zone, val] of Object.entries(byZone)) {
      byZonePct[zone] = (val / byZoneSum) * 100;
    }
  }

  return { byZonePct, totalEco: discEco };
}

// ---------------------------------------------------------------------------
// 4. zone_distribution_score - coseno actual vs esperado (Fase 3, punto 4)
// ---------------------------------------------------------------------------

/**
 * Similitud coseno entre dos distribuciones de zona (vectores alineados por
 * ZONE_CODES, 0 para zonas ausentes). 1 = identicas en FORMA (proporcion
 * relativa), 0 = ortogonales. A diferencia de una distancia L1/L2, el coseno
 * es insensible a la escala total, coherente con que ambos vectores ya son %
 * que suman ~100.
 */
export function cosineSimilarity(
  a: Partial<Record<string, number>>,
  b: Partial<Record<string, number>>,
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const zone of ZONE_CODES) {
    const va = a[zone] ?? 0;
    const vb = b[zone] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * zone_distribution_score (0-100): que tan bien la distribucion REAL de zonas
 * de un plan encaja con la distribucion ESPERADA (la plantilla ya modulada
 * por phase_sequence_factor/limiter_zone_bias/distance_band). Usa similitud
 * coseno (insensible a diferencias de escala total) mapeada linealmente a
 * 0-100: score = round(cosine * 100), con 0 si alguno de los vectores esta
 * vacio (no hay forma de comparar).
 *
 * IMPORTANTE (coherencia con como se mide, punto 5 de la Fase 3): esta
 * funcion compara vectores en la MISMA unidad en la que se le pasen. Cuando
 * el llamador quiere la lectura "por tiempo" pasa % de tiempo en zona; cuando
 * quiere la lectura ECO (Cejuela 2022: doble lenguaje tiempo vs carga, ver
 * cejuela-doctrina.md §1) pasa % de ECO por zona (ver
 * lib/planning/eco-load.ts:plannedEcoFromZonePct + ecoDisciplineShare). El
 * motor por defecto mide y siembra en % DE TIEMPO (microcycle_zone_targets es
 * tiempo, no ECO) - la lectura ECO es un SEGUNDO idioma de exposicion/comparacion,
 * no reemplaza la unidad de siembra.
 */
export function computeZoneDistributionScore(
  actualPctByZone: Partial<Record<string, number>>,
  expectedPctByZone: Partial<Record<string, number>>,
): number {
  const similarity = cosineSimilarity(actualPctByZone, expectedPctByZone);
  return Math.round(Math.max(0, Math.min(1, similarity)) * 100);
}

// ---------------------------------------------------------------------------
// 5. Score compuesto de Fase 3 (plan-implementacion.md §3, Fase 3, punto 2):
//    0.30 zone_distribution + 0.25 ramp + 0.25 taper + 0.20 coverage
// ---------------------------------------------------------------------------

export interface CompositePlanScoreInput {
  /** 0-100. Similitud de forma entre distribucion real y esperada (computeZoneDistributionScore). */
  zoneDistributionScore: number;
  /** 0-100. Calidad de la progresion de carga (p.ej. ramp_rate de lib/planning/plan-quality-score.ts o el criterio C8/ramp de macro-quality-battery.ts). */
  rampScore: number;
  /** 0-100. Cumplimiento del taper (magnitud/timing, p.ej. taper_compliance o C2/C3 de macro-quality-battery.ts). */
  taperScore: number;
  /** 0-100. Cobertura/completitud del plan (p.ej. C1 de plan-quality-battery.ts: % de slots con workout asignado). */
  coverageScore: number;
}

/**
 * Pesos del score compuesto de Fase 3. Reemplaza (en los sitios que adopten
 * este score) cualquier ponderacion anterior que NO incluyera distribucion de
 * zona. Documentado aparte de lib/planning/plan-quality-score.ts (que tiene
 * su propio score de 6 sub-scores con pesos ya fijados y testeados; ver nota
 * de re-baseline en el commit de Fase 3 - no se mezclan ambos sistemas de
 * score en el mismo sitio, R-1 de plan-implementacion.md §6).
 */
export const COMPOSITE_SCORE_WEIGHTS = {
  zone_distribution: 0.3,
  ramp: 0.25,
  taper: 0.25,
  coverage: 0.2,
} as const;

/** Composite score de Fase 3 (0-100), pesos fijos de COMPOSITE_SCORE_WEIGHTS. */
export function computeCompositePlanScore(input: CompositePlanScoreInput): number {
  const w = COMPOSITE_SCORE_WEIGHTS;
  const total =
    input.zoneDistributionScore * w.zone_distribution +
    input.rampScore * w.ramp +
    input.taperScore * w.taper +
    input.coverageScore * w.coverage;
  return Math.round(total);
}
