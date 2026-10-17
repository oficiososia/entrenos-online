/**
 * block-modes.ts — Capa de MODOS DE BLOQUE legibles para el coach, POR ENCIMA del
 * motor de individualizacion (los 3 diales de coach_dial_overrides + el ±12% de
 * horas). NO reimplementa la mecanica: mapea cada modo a los knobs que YA existen
 * y compone con applyZoneEmphasis (zone-emphasis.ts) + el multiplicador de horas
 * de seed-plan-volume-core.ts.
 *
 * POR QUE EXISTE (scripts/eval/dial-sweep.ts (archivo 2026-10-11-scripts-versionados)): los diales `volume_vs_intensity` y
 * `progresion_base_vs_especifico` mueven el MISMO eje low<->high (son casi
 * redundantes/confusos para un coach), y "especifico" empuja SIEMPRE Z5+ aunque
 * en LARGA distancia lo especifico es Z3-Z4 (ritmo de competicion), no VO2. El
 * coach no quiere sliders: quiere el CARACTER de un mesociclo. Esta capa expone 4
 * MODOS legibles y los traduce, distance-aware, a esos knobs.
 *
 * LOS 4 MODOS (caracter de un mesociclo):
 *   - base:        mas volumen (horas ↑),  distribucion hacia Z1/Z2 (base aerobica).
 *   - calidad:     volumen normal,         distribucion hacia la CALIDAD DE SU DISTANCIA
 *                                          (distance-aware: Z3-Z4 en 'long', Z5+ en 'short'/'all').
 *   - descarga:    volumen bajo (horas ↓↓), CONSERVA la calidad: el recorte cae
 *                                          entero sobre el volumen aerobico (P8).
 *   - afinamiento: volumen bajo (horas ↓),  MANTIENE la calidad de su distancia (no la baja).
 *
 * descarga y afinamiento comparten ahora la MISMA postura de distribucion
 * (recortar volumen sosteniendo la intensidad) y se diferencian por la
 * PROFUNDIDAD del recorte de horas: 0,67 vs 0,88. Es lo que dice el dato del
 * entrenador (P8) y lo que dice la teoria del taper. La descarga TOTAL -- bajar
 * tambien la calidad -- existe, pero es la EXCEPCION y vive en el otro nivel:
 * el tipo de microciclo `RECU` (ver ZONE_TYPE_SHIFT/QUALITY_FRACTION_BY_TYPE en
 * foto-fill.ts). Un mesociclo en `descarga` cuyas semanas se marcan RECU es la
 * via para "apagalo todo" (la semana de Navidad del historico).
 *
 * SEPARACION DE EJES (decision del task, NO la cuestionamos): la PRIORIDAD AL
 * PUNTO DEBIL (limitador) NO va dentro del modo — sigue siendo un control
 * separado (`limiter_emphasis` + computeLimiterZoneBias). applyBlockMode acepta un
 * `limiterBias` externo y lo pasa TAL CUAL a applyZoneEmphasis (se componen).
 *
 * COMO SE CONSIGUE EL "ESPECIFICO" DISTANCE-AWARE (la parte fina):
 *   El dial actual (dialMultiplierForZone) solo mueve low<->high y NUNCA toca la
 *   banda media (Z3-Z4). Ademas los dos diales de zona son un balancin: no pueden
 *   bajar low y high a la vez, luego NINGUNA combinacion de diales puede SUBIR la
 *   banda media. Por eso la calidad de LARGA (Z3-Z4) es inexpresable solo con
 *   diales. La forma mas limpia sin reescribir la mecanica compartida:
 *     1) HORAS  -> `hoursMultiplier` (misma familia ±12% que el dial de volumen).
 *     2) low<->high -> el dial `volume_vs_intensity` EXISTENTE (via applyZoneEmphasis).
 *     3) CALIDAD distance-aware -> `qualityBias { band, strength }`: un sesgo que
 *        apunta a la BANDA correcta segun la distancia ('long'->mid Z3-Z4,
 *        'short'/'all'->high Z5+) y se aplica como pre-multiplicador por banda
 *        `(1 + strength*DIAL_SCALE)` (mismo contrato y mismos topes DIAL_SCALE/
 *        DIAL_HARD_CAP que el dial) ANTES de applyZoneEmphasis. applyZoneEmphasis
 *        renormaliza a 100 y aplica el floor, asi que subir una banda sube su
 *        share relativo. Es el UNICO mecanismo nuevo, y es minimo.
 *
 * INTEGRACION (increment 2, mesocycles.coach_block_mode +
 * mesocycles.coach_limiter_discipline, migracion
 * 20260714130000_mesocycle_block_mode.sql): el modo ahora se persiste POR
 * MESOCICLO y el motor lo lee de BD via `resolveEffectiveBlockMode` (abajo) --
 * lib/methodologies/seed-zone-targets.ts (creacion de plan) y
 * lib/periodization/coach-dial-recompute.ts (recompute de un plan existente,
 * usado por el selector de UI en components/periodization/coach-dials-panel.tsx)
 * lo consultan por-mesociclo en vez de recibir un unico modo plano para todo
 * el plan/escenario. El `hoursMultiplier` del modo sigue sin vivir aqui: es EL
 * knob de horas del mesociclo y SUSTITUYE (no se suma a) el acople
 * volume_vs_intensity->horas de seed-plan-volume-core.ts; el
 * `volume_vs_intensity` que este modulo emite en `dials` es SOLO para su
 * efecto de ZONA (applyZoneEmphasis nunca lee horas). Asi no hay doble conteo.
 *
 * [heuristica] Las MAGNITUDES (multiplicadores de horas, strength) son de
 * ingenieria; la DIRECCION (base=mas Z1/Z2; calidad/afinamiento=calidad de su
 * distancia con larga->Z3-Z4 no Z5+; descarga/afinamiento=menos volumen) esta
 * anclada a la doctrina de especificidad por distancia ya documentada en
 * zone-emphasis.ts (Cejuela/Esteve-Lanao; Munoz 2014; Selles-Perez 2019) y a la
 * teoria del taper (mantener intensidad, recortar volumen). Ningun rationale que
 * use estas magnitudes debe marcarlas como [evidencia]. EXCEPCION: el
 * DELOAD_HOURS_MULTIPLIER y la postura de `descarga` -- el primero es el factor
 * de descarga por defecto del motor (factor-de-descarga.ts, 0,70), ver abajo.
 */

import {
  applyZoneEmphasis,
  zoneBand,
  DIAL_SCALE,
  DIAL_HARD_CAP,
  type DialValues,
  type DistanceBand,
  type ZoneTargetRow,
  type MethodologyPhaseCode,
  type LimiterZoneBiasResult,
  type ApplyZoneEmphasisResult,
} from "./zone-emphasis";
import { motorPhaseFromTrainingPhaseCodeOrNull, type MotorPhase } from "./phase-map";
import { FACTOR_DESCARGA_POR_DEFECTO } from "./factor-de-descarga";

// ---------------------------------------------------------------------------
// Tipos y constantes
// ---------------------------------------------------------------------------

/** Los 4 modos legibles para el coach (caracter de un mesociclo). */
export type BlockMode = "base" | "calidad" | "descarga" | "afinamiento";

export const BLOCK_MODES: readonly BlockMode[] = ["base", "calidad", "descarga", "afinamiento"];

/**
 * Etiqueta legible de cada modo — FUENTE UNICA. Vive AQUI (y no en un
 * componente) porque un modulo "use client" no es importable sin arrastrarlo
 * a un Server Component. plan-cockpit.tsx, season-brief-card.tsx y
 * mesocycle-structure-menu.tsx ya consumian esta fuente unica; hasta el
 * rename "afinamiento" -> "Puesta a punto" (vocabulario del coach — no usa
 * "afinamiento" en su metodologia destilada, ver
 * doctrina/vocabulario-de-fases en engram) quedaban ademas TRES copias
 * locales del mismo mapa con el label hardcodeado — MODE_META
 * (mesocycle-mode-panel), MODE_BADGE_META (mesocycle-bar) y un
 * BLOCK_MODE_LABELS propio (periodization-timeline), la ultima señalada por
 * el propio comentario de mesocycle-bar como "candidato a extraer a
 * block-modes.ts". Ese rename las hubiera dejado desincronizadas de raiz, asi
 * que las tres se consolidaron para leer el label de AQUI (className/hint
 * siguen siendo locales — eso SI varia por componente).
 *
 * IMPORTANTE: este label es SOLO texto de UI. La clave `afinamiento` (valor
 * de BlockMode, persistido en `mesocycles.coach_block_mode`) NO cambia — ver
 * el resto de este fichero, donde "afinamiento" sigue siendo el identificador
 * interno en todos los switch/case, tipos y tests.
 */
export const BLOCK_MODE_LABELS: Record<BlockMode, string> = {
  base: "Base",
  calidad: "Calidad",
  descarga: "Descarga",
  afinamiento: "Puesta a punto",
};

/** Banda de CALIDAD objetivo. En 'long' la calidad es Z3-Z4 (mid); en 'short'/'all' es Z5+ (high). */
export type QualityBand = "mid" | "high";

/**
 * Banda que `qualityFactorForZone` sabe apuntar. Es `QualityBand` MÁS `"low"`
 * (Z1/Z2) — y esa tercera opción no es decorativa: sin ella la función era
 * ESTRUCTURALMENTE incapaz de tocar el eje aeróbico, porque `zoneBand("Z1")`
 * devuelve `"low"` y ninguna banda declarable valía `"low"`, así que el guard
 * `zoneBand(zoneCode) !== bias.band` devolvía 1 SIEMPRE para Z1/Z2.
 *
 * Hoy ningún llamador de producción declara `"low"` (los modos de bloque apuntan
 * a la calidad de su distancia y la intención por disciplina a `mid|high`, que es
 * además lo que restringe el CHECK de `mesocycle_discipline_intent.quality_band`).
 * Se admite para que el tipo no mienta y para que un control futuro de "más
 * recuperación / más base" tenga dónde entrar sin reescribir la mecánica.
 *
 * LO QUE NO ARREGLA, y conviene tenerlo escrito: un factor UNIFORME sobre Z1 y Z2
 * no puede cambiar el REPARTO DE SESIONES aeróbico, porque `allocateByWeights` es
 * invariante a escala. El eje aeróbico↔calidad en sesiones lo mueve el TAMAÑO de
 * la bolsa de calidad (`qualitySessionCount`), no un pre-multiplicador por zona.
 */
export type ZoneBandTarget = QualityBand | "low";

/**
 * Multiplicadores de HORAS por modo. Misma familia que el ±12% del dial de
 * volumen (seed-plan-volume-core.ts): +12% base, -12% afinamiento (taper suave).
 * [heuristica] base y afinamiento.
 *
 * DELOAD_HOURS_MULTIPLIER = `FACTOR_DESCARGA_POR_DEFECTO` (0,70): desde el
 * 17-oct-2026 lo LEE de factor-de-descarga.ts, la fuente unica de la
 * profundidad de la descarga (antes 0,67, su dato medido P8). Es el mismo
 * valor que el microciclo REC (microcycle-type-factors.ts), asi que los dos
 * niveles (modo de bloque y tipo de semana) recortan la MISMA cantidad y no se
 * contradicen. Sigue siendo claramente mas profundo que el taper (0,88).
 */
export const BASE_HOURS_MULTIPLIER = 1.12;
export const TAPER_HOURS_MULTIPLIER = 0.88;
export const DELOAD_HOURS_MULTIPLIER = FACTOR_DESCARGA_POR_DEFECTO;

/**
 * Sesgo de calidad distance-aware. `band` es la banda que el modo quiere mover
 * (null = el modo no toca la calidad, p.ej. `base`). `strength` en [-1, 1]
 * respeta el MISMO contrato que un dial: factor = 1 + strength*DIAL_SCALE, con
 * tope DIAL_HARD_CAP. +1 sube la calidad de su distancia, -1 la baja.
 */
export interface QualityBias {
  band: ZoneBandTarget | null;
  strength: number;
}

/**
 * Traduccion de un modo a los knobs del motor. `hoursMultiplier` = knob de horas
 * (familia ±12%); `dials` = sesgo low<->high con el dial EXISTENTE; `qualityBias`
 * = sesgo distance-aware que los diales no pueden expresar (la banda media en
 * larga). Los tres juntos son "multiplicador de horas + sesgo de distribucion".
 */
export interface BlockModeEngineParams {
  hoursMultiplier: number;
  dials: DialValues;
  qualityBias: QualityBias;
}

// ---------------------------------------------------------------------------
// distanceBand -> banda de calidad
// ---------------------------------------------------------------------------

/**
 * La calidad ESPECIFICA de cada distancia: larga (IM/70.3) compite en Z3-Z4
 * (ritmo/umbral), asi que su calidad es la banda MEDIA; corta (sprint/olimpico) y
 * el generico compiten con VO2/anaerobico, asi que su calidad es la banda ALTA.
 * Arregla el hallazgo de dial-sweep (el dial "especifico" empujaba Z5+ tambien en
 * larga). [evidencia] direccion; [heuristica] no hay magnitud aqui, solo la banda.
 */
export function distanceQualityBand(distanceBand: DistanceBand): QualityBand {
  return distanceBand === "long" ? "mid" : "high";
}

// ---------------------------------------------------------------------------
// suggestBlockModeByPhase — el copiloto PROPONE el modo por fase (determinista)
// ---------------------------------------------------------------------------

/**
 * Normaliza un codigo de fase (training_phases.code en ESPANOL — base,
 * especifico, pico, descarga, transicion, mantenimiento — o el codigo INGLES
 * del motor/metodologia, o texto legacy) a la meta-fase de 6 valores del motor.
 * Reusa el diccionario CANONICO de phase-map.ts para los codigos ES reales y
 * cae a coincidencia parcial para el resto (build/peak/taper/recovery/legacy),
 * de forma que la sugerencia distinga taper (fase de competicion) de recovery
 * (transicion) — la granularidad que las 4 fases colapsadas pierden.
 */
function motorPhaseForSuggestion(phaseCode: string): MotorPhase {
  const canonical = motorPhaseFromTrainingPhaseCodeOrNull(phaseCode);
  if (canonical) return canonical;
  const lower = phaseCode.trim().toLowerCase();
  if (lower.includes("recovery") || lower.includes("transic")) return "recovery";
  if (
    lower.includes("taper") ||
    lower.includes("descarga") ||
    lower.includes("afil") ||
    lower.includes("afin") ||
    lower.includes("race") ||
    lower.includes("competi")
  ) {
    return "taper";
  }
  if (lower.includes("peak") || lower.includes("pico")) return "peak";
  if (lower.includes("build") || lower.includes("especific") || lower.includes("specific")) {
    return "build";
  }
  // base / preparatorio / mantenimiento / desconocido -> base
  return "base";
}

/**
 * PROPONE el MODO de bloque por defecto para una fase — determinista, sin IA,
 * gratis y reproducible. Es el punto de partida que el copiloto pone en cada
 * mesociclo al crear el plan para que el coach REVISE en vez de rellenar en
 * blanco; NO es un candado (el coach lo cambia y su valor manda).
 *
 * Mapeo (fase -> caracter del bloque), anclado a la doctrina de periodizacion
 * ya documentada arriba y en zone-emphasis.ts:
 *   - base                -> `base`        (construir base aerobica: mas volumen, Z1/Z2).
 *   - especifico / build  -> `calidad`     (trabajo especifico de calidad de su distancia).
 *   - pico / peak         -> `calidad`     (el bloque de MAXIMA calidad especifica;
 *                                           el recorte de volumen del taper es la fase
 *                                           de descarga, aparte — por eso `calidad` y no
 *                                           `afinamiento`: el pico SOSTIENE volumen y sube
 *                                           calidad, no afina todavia).
 *   - descarga / taper    -> `afinamiento` (taper clasico de competicion: recorta volumen,
 *                                           MANTIENE la intensidad — Bosquet 2007/Mujika).
 *   - transicion / recovery -> `descarga`  (bloque de transicion/recuperacion: recorte
 *                                           profundo de volumen).
 *   - mantenimiento / desconocido -> `base`.
 *
 * `isDeload` tiene PRECEDENCIA: un bloque marcado como descarga/recuperacion es
 * `descarga` sea cual sea su fase (recorte profundo conservando el estimulo de
 * calidad, P8). Resuelve el "segun corresponda" de una fase `descarga` que en
 * realidad es una semana de recuperacion intra-plan y no el taper de competicion.
 *
 * `distanceBand` se acepta por simetria con blockModeToEngineParams y para
 * futuros ajustes por distancia, pero HOY no cambia QUE modo se elige: la
 * distancia cambia COMO se expande el modo (Z3-Z4 en larga, Z5+ en corta, via
 * blockModeToEngineParams/distanceQualityBand), no cual se propone.
 */
export function suggestBlockModeByPhase(
  phaseCode: string,
  distanceBand?: DistanceBand,
  isDeload?: boolean,
): BlockMode {
  if (isDeload) return "descarga";
  switch (motorPhaseForSuggestion(phaseCode)) {
    case "base":
      return "base";
    case "build":
      return "calidad";
    case "peak":
      return "calidad";
    case "taper":
    case "race":
      return "afinamiento";
    case "recovery":
      return "descarga";
    default:
      return "base";
  }
}

// ---------------------------------------------------------------------------
// blockModeToEngineParams — funcion pura principal
// ---------------------------------------------------------------------------

/**
 * Mapea un MODO + la banda de distancia del objetivo a los knobs del motor. Pura,
 * determinista, sin BD ni IA. La distance-awareness de calidad/afinamiento vive
 * en `qualityBias.band` (via distanceQualityBand): en 'long' apunta a Z3-Z4, en
 * 'short'/'all' a Z5+.
 *
 * - base:        horas ↑ (BASE_HOURS_MULTIPLIER) + volume_vs_intensity:+1 (sube
 *                Z1/Z2, baja Z5+). Sin qualityBias (la base no persigue calidad).
 * - calidad:     horas ~normal + qualityBias +1 en la banda de SU distancia.
 *                Sin dial de zona: la calidad no es el balancin low<->high, es
 *                subir la banda especifica (mid en larga, high en corta).
 * - descarga:    horas ↓↓ (DELOAD) + SIN dial de zona + qualityBias +1 en la
 *                banda de su distancia. [evidencia P8] El recorte es de VOLUMEN
 *                AEROBICO: el nº de estimulos de calidad se conserva, luego su
 *                peso relativo SUBE. Antes empujaba a Z1/Z2 y ademas bajaba la
 *                calidad (qualityBias -1) — justo lo contrario de lo que hace
 *                el entrenador, que en 10 de 11 descargas siguio metiendo Z4+.
 * - afinamiento: horas ↓ (TAPER) + qualityBias +1 en la banda de su distancia
 *                (MANTIENE/sostiene la calidad especifica, no la diluye con
 *                volumen facil). Taper clasico: recorta volumen, sostiene intensidad.
 */
export function blockModeToEngineParams(
  mode: BlockMode,
  distanceBand: DistanceBand,
): BlockModeEngineParams {
  const qBand = distanceQualityBand(distanceBand);
  switch (mode) {
    case "base":
      return {
        hoursMultiplier: BASE_HOURS_MULTIPLIER,
        dials: { volume_vs_intensity: 1 },
        qualityBias: { band: null, strength: 0 },
      };
    case "calidad":
      return {
        hoursMultiplier: 1,
        dials: {},
        qualityBias: { band: qBand, strength: 1 },
      };
    case "descarga":
      return {
        hoursMultiplier: DELOAD_HOURS_MULTIPLIER,
        dials: {},
        qualityBias: { band: qBand, strength: 1 },
      };
    case "afinamiento":
      return {
        hoursMultiplier: TAPER_HOURS_MULTIPLIER,
        dials: {},
        qualityBias: { band: qBand, strength: 1 },
      };
  }
}

// ---------------------------------------------------------------------------
// qualityFactorForZone — pre-multiplicador por banda (mismo contrato que el dial)
// ---------------------------------------------------------------------------

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

/**
 * Factor multiplicativo para una zona segun el qualityBias del modo. Solo afecta
 * a las zonas de la banda objetivo; el resto queda x1. Reutiliza el contrato del
 * dial: `1 + strength*DIAL_SCALE`, con el swing acotado a ±DIAL_HARD_CAP.
 *
 * La banda objetivo puede ser `mid`, `high` o `low` (ver `ZoneBandTarget`). Los
 * llamadores de HOY solo declaran mid/high, asi que en la practica sigue sin
 * tocar Z1/Z2 y no interfiere con el floor aerobico de applyZoneEmphasis — pero
 * ya no es IMPOSIBLE que lo haga, que es distinto: la version anterior tipaba la
 * banda como `mid|high` y por tanto el eje aerobico quedaba fuera de alcance por
 * construccion, no por decision.
 */
export function qualityFactorForZone(zoneCode: string, bias: QualityBias): number {
  if (!bias.band) return 1;
  if (zoneBand(zoneCode) !== bias.band) return 1;
  const swing = Math.max(-DIAL_HARD_CAP, Math.min(DIAL_HARD_CAP, clampUnit(bias.strength) * DIAL_SCALE));
  return 1 + swing;
}

// ---------------------------------------------------------------------------
// applyBlockMode — compone el modo con applyZoneEmphasis (reusa TODA la mecanica)
// ---------------------------------------------------------------------------

export interface ApplyBlockModeInput {
  /** % base de la plantilla (methodology_zone_templates ya filtrada por distance_band). */
  baseZoneTargets: ZoneTargetRow[];
  /** Fase automatica del mesociclo; el modo es un OVERRIDE de caracter POR ENCIMA de ella. */
  phase: MethodologyPhaseCode;
  mode: BlockMode;
  /** Banda de distancia del objetivo; selecciona la banda de calidad y la tabla de fase. Default 'all'. */
  distanceBand?: DistanceBand;
  /** Sesgo del limitador (control SEPARADO): se pasa tal cual a applyZoneEmphasis. */
  limiterBias?: LimiterZoneBiasResult | null;
}

export interface ApplyBlockModeResult extends ApplyZoneEmphasisResult {
  /** Knob de horas del modo (el llamador lo aplica al presupuesto semanal; ver nota de integracion). */
  hoursMultiplier: number;
  /** Los knobs concretos a los que se tradujo el modo (para rationale/telemetria). */
  params: BlockModeEngineParams;
}

/**
 * Aplica un MODO sobre un reparto de zona base: (1) pre-multiplica la banda de
 * calidad segun qualityBias (distance-aware), (2) delega en applyZoneEmphasis TODO
 * lo demas (phase_sequence_factor por distancia, el dial low<->high del modo, el
 * limiterBias externo, el floor aerobico y la renormalizacion a 100), y (3)
 * adjunta el `hoursMultiplier` del modo. No duplica ninguna mecanica de
 * applyZoneEmphasis.
 *
 * NOTA: si la plantilla no tiene zonas en la banda de calidad (p.ej. una base pura
 * sin Z3-Z4), el pre-multiplicador no puede crear calidad de la nada (multiplica
 * ceros) — mismo comportamiento honesto que el limitador cuando no hay Z2 que
 * reforzar. El modo modula lo que la metodologia asigno, no lo inventa.
 */
export function applyBlockMode(input: ApplyBlockModeInput): ApplyBlockModeResult {
  const { baseZoneTargets, phase, mode, distanceBand = "all", limiterBias } = input;
  const params = blockModeToEngineParams(mode, distanceBand);

  const biased = baseZoneTargets.map((z) => ({
    zone_code: z.zone_code,
    target_pct: z.target_pct * qualityFactorForZone(z.zone_code, params.qualityBias),
  }));

  const emphasis = applyZoneEmphasis({
    baseZoneTargets: biased,
    phase,
    distanceBand,
    dials: params.dials,
    limiterBias: limiterBias ?? null,
  });

  return { ...emphasis, hoursMultiplier: params.hoursMultiplier, params };
}

// ---------------------------------------------------------------------------
// resolveEffectiveBlockMode — increment 2: el modo por-mesociclo (BD) manda
// sobre el modo plano (parametro, increment 1)
// ---------------------------------------------------------------------------

/**
 * Resuelve el modo de bloque EFECTIVO para un mesociclo concreto, dado un
 * mapa por-mesociclo (increment 2: leido de `mesocycles.coach_block_mode`) y
 * un `fallback` plano opcional (increment 1: `ZoneEmphasisContext.blockMode` /
 * `Scenario.mode` de scripts/eval/build-plans.ts -- UN modo para TODO el
 * plan/escenario, sin distinguir mesociclo).
 *
 * Precedencia (mismo criterio "ausente/null = hereda" que
 * `weekly_hours_target`, ver components/periodization/mesocycle-bar.tsx):
 *   1. `mesoIdToBlockMode.get(mesocycleId)` si el mapa existe Y trae un modo
 *      no-null para ese id -- el mesociclo declaro su propio modo en BD.
 *   2. `fallback` -- el mesociclo no tiene modo propio (mapa ausente, sin
 *      entrada, o entrada `null` = "sin modo declarado" en BD): cae al modo
 *      plano del llamador (o `null` si tampoco hay).
 *
 * Pura, sin BD -- unit-testeada directamente (block-modes.test.ts). Los
 * llamadores (seedMicrocycleZoneTargets, recomputeZoneTargetsForDials) son
 * quienes leen `coach_block_mode` de BD y construyen `mesoIdToBlockMode`;
 * esta funcion solo resuelve la PRECEDENCIA, no toca la base de datos.
 */
export function resolveEffectiveBlockMode(
  mesocycleId: string,
  mesoIdToBlockMode: ReadonlyMap<string, BlockMode | null> | null | undefined,
  fallback?: BlockMode | null,
): BlockMode | null {
  return mesoIdToBlockMode?.get(mesocycleId) ?? fallback ?? null;
}
