/**
 * Pure functions for warmup/cooldown resolution.
 *
 * Precedence (highest to lowest):
 *   1. Override on the assignment (per-athlete)
 *   2. Default on the block (from catalog)
 *   3. null (none)
 *
 * These are zero-dependency pure functions — safe to test without DB.
 */

export interface WarmupCooldownResolution {
  warmup_session_id: string | null;
  cooldown_session_id: string | null;
  warmup_source: "override" | "block_default" | "none";
  cooldown_source: "override" | "block_default" | "none";
}

/**
 * Resolves the effective warmup and cooldown session IDs for an assignment.
 *
 * @param overrideWarmupId   - from workout_assignments.override_warmup_session_id
 * @param overrideCooldownId - from workout_assignments.override_cooldown_session_id
 * @param blockWarmupId      - from workout_blocks.default_warmup_session_id (via the workout's block)
 * @param blockCooldownId    - from workout_blocks.default_cooldown_session_id
 */
export function resolveWarmupCooldown(
  overrideWarmupId: string | null | undefined,
  overrideCooldownId: string | null | undefined,
  blockWarmupId: string | null | undefined,
  blockCooldownId: string | null | undefined,
): WarmupCooldownResolution {
  const warmupId = overrideWarmupId ?? blockWarmupId ?? null;
  const cooldownId = overrideCooldownId ?? blockCooldownId ?? null;

  const warmupSource: WarmupCooldownResolution["warmup_source"] =
    overrideWarmupId != null
      ? "override"
      : blockWarmupId != null
        ? "block_default"
        : "none";

  const cooldownSource: WarmupCooldownResolution["cooldown_source"] =
    overrideCooldownId != null
      ? "override"
      : blockCooldownId != null
        ? "block_default"
        : "none";

  return {
    warmup_session_id: warmupId,
    cooldown_session_id: cooldownId,
    warmup_source: warmupSource,
    cooldown_source: cooldownSource,
  };
}

/* -------------------------------------------------------------------------- */
/* Escalado del calentamiento al tamaño del peldaño                           */
/* -------------------------------------------------------------------------- */

/**
 * PROBLEMA (medido 2026-08-10 contra nlxoxzvtykvjuzbwkubs — ver engram
 * project=entrenos-online, topic_key `audit/cobertura-calentamientos-tres-disciplinas`):
 * el `default_warmup_session_id`/`default_cooldown_session_id` de un
 * `workout_block` apunta a UNA sola pieza, la MISMA en los 10 niveles
 * (N1..N10) de la familia. Ejemplo real (familia "Natación umbral ·
 * progresión", pieza de 850m):
 *   N1  (principal  475m) → calentamiento 850m = 179% del principal
 *   N4  (principal  975m) → calentamiento 850m =  87%
 *   N7  (principal 1550m) → calentamiento 850m =  55%
 *   N10 (principal 1900m) → calentamiento 850m =  45%
 * Bici/carrera: mismo patrón con la rampa compartida de 900s (15') cableada a
 * los 340 bloques de ambas disciplinas (43min a 194min de principal).
 *
 * FIX: escalar lo que se SIRVE, no lo que hay en BD. La pieza asociada sigue
 * siendo una sola fila — un solo patrón de contenido — en `workout_sessions` /
 * `session_segments`; lo que cambia es la CANTIDAD servida para el peldaño
 * concreto que se está resolviendo y, cuando se puede reescribir con
 * fidelidad, el TEXTO que la describe. Deliberadamente NO separa
 * preparación/activación en campos nuevos (ese es otro arco, sin aprobar) — la
 * protección de la activación emerge de la propia granularidad de la notación
 * real (ver `roundToUnit` más abajo), no de una clasificación explícita.
 */

/** Config de escalado: un ratio objetivo, la banda de proporción que lo rodea, y suelo/techo absolutos. */
export interface WarmupScalingConfig {
  /** Ratio calentamiento:principal objetivo (0..1). */
  targetRatio: number;
  /** Proporción mínima aceptada tras el escalado (protege si `targetRatio` se recalibra fuera de rango). */
  minRatio: number;
  /** Proporción máxima aceptada. */
  maxRatio: number;
  /** Suelo absoluto (metros o segundos, según `WarmupMeasureUnit`) — el calentamiento nunca desaparece. */
  minAbsolute: number;
  /** Techo absoluto — el calentamiento nunca se dispara. */
  maxAbsolute: number;
}

/**
 * Natación — 40% del volumen del principal.
 *
 * DOCTRINA CONFIGURABLE — punto de partida defendible, NO recalibrado por el
 * agente (el coach ajusta estos valores; ver CLAUDE.md "parámetros de
 * doctrina configurables").
 *
 * Origen: los DOS únicos pares (pieza cableada, familia) que existen hoy en BD
 * implican un ratio de 44,7% (familia "progresión": pieza de 850m sobre un
 * principal N10=1900m) y de 57,9% (familia "habilidad": pieza de 1100m sobre
 * el mismo N10=1900m). N10 es el nivel ancla canónico de la familia
 * (`workout_families.canonical_block_id`), así que leer esos dos ratios como
 * la calibración implícita que ya usaba el coach al elegir el tamaño de la
 * pieza es razonable. 40% es un valor redondo dentro de ese rango real.
 */
export const SWIM_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.4,
  minRatio: 0.25,
  maxRatio: 0.65,
  minAbsolute: 300, // el primer tramo "soltar" de las piezas reales ya es 200-300m
  maxAbsolute: 1200, // por encima del mayor calentamiento hoy en catálogo (1100m)
};

/**
 * Bici/carrera — 20% del volumen del principal.
 *
 * DOCTRINA CONFIGURABLE — mismo aviso que arriba.
 *
 * Origen: la única pieza cableada hoy (rampa 15' = 900s) cubre 340 bloques con
 * principales de 43 a 194 minutos; su ratio implícito va de 34,9% (el nivel
 * más corto) a 7,7% (la tirada larga de Z5 en nivel alto) — rango mucho más
 * ancho que natación porque bici/carrera tiene mucho más rango dinámico de
 * duración entre un rodaje corto y una tirada larga. 20% cae entre ambos
 * extremos: por debajo del corto (que hoy sobre-calienta sesiones cortas) y
 * por encima del largo (que hoy sub-calienta tiradas largas).
 */
export const BIKE_RUN_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.2,
  minRatio: 0.1,
  maxRatio: 0.4,
  minAbsolute: 480, // 8' — mínimo funcional (la sola activación ya ronda varios minutos)
  maxAbsolute: 1500, // 25' — generoso sin comerse un tercio de una tirada corta
};

/** Unidad de medida del calentamiento: metros (natación) o segundos (bici/carrera). */
export type WarmupMeasureUnit = "meters" | "seconds";

/** Config de escalado + unidad de medida para una disciplina. */
export function scalingConfigForDiscipline(
  disciplineCode: "natacion" | "ciclismo" | "carrera",
): { config: WarmupScalingConfig; measure: WarmupMeasureUnit } {
  if (disciplineCode === "natacion") {
    return { config: SWIM_WARMUP_SCALING, measure: "meters" };
  }
  return { config: BIKE_RUN_WARMUP_SCALING, measure: "seconds" };
}

export interface ScaledAmount {
  /** Cantidad final (metros o segundos, según la unidad de la config usada). Entero. */
  amount: number;
  /** false cuando no había volumen de principal válido para escalar (se conserva el original). */
  scaled: boolean;
}

/**
 * Calcula la cantidad de calentamiento a SERVIR para un peldaño concreto, en
 * proporción al volumen de SU principal — `mainAmount` es el volumen/duración
 * del principal DE ESE PELDAÑO, no de la familia ni de otro nivel. Clamp en
 * dos capas: proporción primero (no actúa mientras `targetRatio` viva dentro
 * de `[minRatio, maxRatio]`, que es el caso hoy — es una red de seguridad
 * para si se recalibra en el futuro), absoluto después (siempre gana —
 * protege ante un principal degenerado, muy pequeño o muy grande).
 *
 * Pura: no toca BD ni conoce de dónde sale `mainAmount` — el llamante decide
 * qué campo del bloque pasar, con la misma precedencia que ya usa
 * `catalog-volume.ts` (zona canónica del Excel del entrenador si la hay, si
 * no el target del bloque).
 */
export function scaleWarmupAmountToMain(
  originalAmount: number,
  mainAmount: number | null | undefined,
  config: WarmupScalingConfig,
): ScaledAmount {
  if (mainAmount == null || !(mainAmount > 0) || !(originalAmount > 0)) {
    return { amount: originalAmount, scaled: false };
  }
  const target = mainAmount * config.targetRatio;
  const ratioClamped = Math.min(
    Math.max(target, mainAmount * config.minRatio),
    mainAmount * config.maxRatio,
  );
  const absClamped = Math.min(Math.max(ratioClamped, config.minAbsolute), config.maxAbsolute);
  return { amount: Math.round(absClamped), scaled: true };
}

/* -------------------------------------------------------------------------- */
/* Coherencia de texto: reescribir la notación cuando se puede con fidelidad  */
/* -------------------------------------------------------------------------- */

/**
 * Gramática de las piezas REALES de calentamiento/vuelta-a-calma (distinta de
 * la gramática general de `lib/workouts/parser.ts`): esas piezas separan sus
 * tramos con " · ", que `parseWorkoutDescription` NO reconoce — verificado
 * 2026-08-10 contra las piezas `piece_kind IN ('warmup','cooldown')` reales:
 * `parseWorkoutDescription("300Z1 · 4x50Z2 r=15\" · ...", "natacion")` cae a
 * `unparsed`, y el caso de bici/carrera pierde tramos (se queda solo con el
 * último). Por eso este es un tokenizador PROPIO y deliberadamente estrecho:
 * solo entiende las formas que existen hoy en el catálogo, y ante cualquier
 * otra cosa se RINDE (sirve el original) en vez de arriesgar una reescritura
 * infiel — exactamente lo que pide el encargo.
 *
 * Tramos separados por " · ":
 *   - natación:     `300Z1`  |  `4x50Z2 r=15"`  |  `4x(25Z2+25Z3) r=10"`
 *   - bici/carrera: `10' Z1`
 */

function normalizeQuotes(raw: string): string {
  return raw.replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"');
}

interface SwimToken {
  kind: "plain" | "reps" | "reps_compound";
  reps: number;
  distA: number;
  zoneA: string;
  distB?: number;
  zoneB?: string;
  /** ` r=15"` verbatim — se conserva sin tocar, nunca se escala. */
  restSuffix?: string;
}

const SWIM_PLAIN_RE = /^(\d+)Z([1-8])$/;
const SWIM_REPS_RE = /^(\d+)x(\d+)Z([1-8])(\s*r=\d+")?$/;
const SWIM_REPS_COMPOUND_RE = /^(\d+)x\((\d+)Z([1-8])\+(\d+)Z([1-8])\)(\s*r=\d+")?$/;

function parseSwimToken(raw: string): SwimToken | null {
  const t = raw.trim();
  let m = t.match(SWIM_REPS_COMPOUND_RE);
  if (m) {
    return {
      kind: "reps_compound",
      reps: Number(m[1]),
      distA: Number(m[2]),
      zoneA: `Z${m[3]}`,
      distB: Number(m[4]),
      zoneB: `Z${m[5]}`,
      restSuffix: m[6] ?? undefined,
    };
  }
  m = t.match(SWIM_REPS_RE);
  if (m) {
    return {
      kind: "reps",
      reps: Number(m[1]),
      distA: Number(m[2]),
      zoneA: `Z${m[3]}`,
      restSuffix: m[4] ?? undefined,
    };
  }
  m = t.match(SWIM_PLAIN_RE);
  if (m) {
    return { kind: "plain", reps: 1, distA: Number(m[1]), zoneA: `Z${m[2]}` };
  }
  return null;
}

function swimTokenVolume(t: SwimToken): number {
  return t.reps * (t.distA + (t.distB ?? 0));
}

function renderSwimToken(t: SwimToken): string {
  const rest = t.restSuffix ?? "";
  if (t.kind === "plain") return `${t.distA}${t.zoneA}`;
  if (t.kind === "reps") return `${t.reps}x${t.distA}${t.zoneA}${rest}`;
  return `${t.reps}x(${t.distA}${t.zoneA}+${t.distB}${t.zoneB})${rest}`;
}

interface DurationToken {
  minutes: number;
  zone: string;
}

const DURATION_PLAIN_RE = /^(\d+)'\s*Z([1-8])$/;

function parseDurationToken(raw: string): DurationToken | null {
  const m = raw.trim().match(DURATION_PLAIN_RE);
  if (!m) return null;
  return { minutes: Number(m[1]), zone: `Z${m[2]}` };
}

function renderDurationToken(t: DurationToken): string {
  return `${t.minutes}' ${t.zone}`;
}

/**
 * Redondea a la unidad indicada sin bajar de una unidad — nunca 0 ni
 * negativo. Es lo que hace que los tramos ya al mínimo (25m = una largada de
 * piscina; 1' = un minuto) no puedan encogerse más: verificado contra el
 * catálogo real, esos tramos mínimos son justo los de "activación" (los que
 * tocan la zona del principal, p.ej. `4x(25Z2+25Z3)`), mientras que los de
 * "soltar/técnica" (300Z1, 4x50Z2) están escritos en incrementos mayores y sí
 * tienen margen para encoger. La protección de la activación EMERGE de la
 * propia granularidad de la notación real — no hace falta clasificar por
 * zona ni separar preparación/activación en campos nuevos.
 */
function roundToUnit(raw: number, unit: number): number {
  return Math.max(unit, Math.round(raw / unit) * unit);
}

export interface NotationScalingResult {
  /** Texto final. Si `rewritten` es false, es EXACTAMENTE `originalText`. */
  text: string;
  /** Cantidad que respalda `text` — coherente por construcción (suma de los tramos reescritos). */
  amount: number;
  /** true solo si se reescribió con fidelidad (tramos reconocidos y suma de partida verificada). */
  rewritten: boolean;
}

function rescaleTokenNotation<Token>(
  originalText: string,
  originalTotal: number,
  targetTotal: number,
  parseToken: (raw: string) => Token | null,
  tokenVolume: (t: Token) => number,
  scaleToken: (t: Token, factor: number) => Token,
  renderToken: (t: Token) => string,
): NotationScalingResult {
  const bail = (): NotationScalingResult => ({
    text: originalText,
    amount: originalTotal,
    rewritten: false,
  });
  if (!(originalTotal > 0) || !(targetTotal > 0)) return bail();

  const rawTokens = normalizeQuotes(originalText)
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawTokens.length === 0) return bail();

  const tokens: Token[] = [];
  for (const raw of rawTokens) {
    const t = parseToken(raw);
    if (t === null) return bail(); // gramática no reconocida: no arriesgar una reescritura infiel
    tokens.push(t);
  }

  const sum = tokens.reduce((acc, t) => acc + tokenVolume(t), 0);
  if (sum !== originalTotal) return bail(); // la base no cuadra con lo declarado: la confianza se rompe

  const factor = targetTotal / originalTotal;
  const scaled = tokens.map((t) => scaleToken(t, factor));
  const achieved = scaled.reduce((acc, t) => acc + tokenVolume(t), 0);
  const text = scaled.map(renderToken).join(" · ");
  return { text, amount: achieved, rewritten: true };
}

/**
 * Reescribe la notación de un calentamiento/vuelta-a-calma de NATACIÓN,
 * escalando la distancia de cada tramo en proporción a `targetTotal /
 * originalTotal`, redondeada a 25m (una largada) sin bajar de 25m por tramo.
 * Reps, zonas y descansos (`r=…"`) se conservan intactos. Ver `roundToUnit`
 * para por qué esto basta para no tocar la activación sin clasificarla aparte.
 * Si CUALQUIER tramo no encaja en la gramática reconocida, o la suma de los
 * tramos no coincide con `originalTotal`, se rinde: texto y total ORIGINALES.
 */
export function rescaleSwimNotation(
  originalText: string,
  originalTotal: number,
  targetTotal: number,
): NotationScalingResult {
  return rescaleTokenNotation<SwimToken>(
    originalText,
    originalTotal,
    targetTotal,
    parseSwimToken,
    swimTokenVolume,
    (t, factor) => ({
      ...t,
      distA: roundToUnit(t.distA * factor, 25),
      distB: t.distB !== undefined ? roundToUnit(t.distB * factor, 25) : undefined,
    }),
    renderSwimToken,
  );
}

/**
 * Ídem `rescaleSwimNotation` para BICI/CARRERA: tramos `N' Zx` en minutos,
 * redondeo a 1', suelo 1'. `originalTotal`/`targetTotal` en SEGUNDOS (la
 * unidad de `duration_seconds`); internamente los tramos viven en minutos
 * (así es como el coach los escribe) pero el ratio es adimensional, así que
 * no importa la unidad en la que se exprese cada tramo.
 */
export function rescaleDurationNotation(
  originalText: string,
  originalTotalSeconds: number,
  targetTotalSeconds: number,
): NotationScalingResult {
  const result = rescaleTokenNotation<DurationToken>(
    originalText,
    originalTotalSeconds / 60,
    targetTotalSeconds / 60,
    parseDurationToken,
    (t) => t.minutes,
    (t, factor) => ({ ...t, minutes: roundToUnit(t.minutes * factor, 1) }),
    renderDurationToken,
  );
  return { ...result, amount: result.amount * 60 };
}

export interface ScaledWarmupPiece {
  /** Texto final a mostrar/copiar. Si `notationRewritten` es false, es EXACTAMENTE el original. */
  text: string;
  /** Cantidad que respalda `text` (metros o segundos) — coherente por construcción. */
  amount: number;
  /** true si `amount` acabó siendo distinto del original (el escalado tuvo efecto real). */
  wasScaled: boolean;
  /** true si `text` se reescribió con fidelidad. Si es false, se sirvió tal cual estaba en BD (texto Y cantidad juntos: nunca un número escalado con un texto que no lo refleje). */
  notationRewritten: boolean;
}

/**
 * Combina el escalado numérico (`scaleWarmupAmountToMain`) con la
 * reescritura de texto (`rescaleSwimNotation`/`rescaleDurationNotation`). Si
 * el principal no tiene volumen válido, o la notación no se puede reescribir
 * con fidelidad, sirve el original COMPLETO (texto y cantidad juntos) — nunca
 * una cantidad escalada acompañada de un texto que describe otra cosa.
 *
 * Caso de UNA serie. Para una pieza COMPUESTA (varias `session_segments`, que
 * es como el entrenador escribe de verdad sus calentamientos grandes) usa
 * `resolveScaledWarmupSegments` — escalar cada serie por separado contra el
 * MISMO principal multiplicaría el calentamiento por el número de series.
 */
export function resolveScaledWarmupPiece(params: {
  originalText: string;
  originalAmount: number;
  mainAmount: number | null | undefined;
  measure: WarmupMeasureUnit;
  config: WarmupScalingConfig;
}): ScaledWarmupPiece {
  const { originalText, originalAmount, mainAmount, measure, config } = params;
  const multi = resolveScaledWarmupSegments({
    segments: [{ text: originalText, amount: originalAmount }],
    mainAmount,
    measure,
    config,
  });
  const only = multi.segments[0]!;
  return {
    text: only.text,
    amount: only.amount,
    wasScaled: multi.wasScaled,
    notationRewritten: multi.notationRewritten,
  };
}

/* -------------------------------------------------------------------------- */
/* Piezas COMPUESTAS: una pieza, N series                                      */
/* -------------------------------------------------------------------------- */

/** Una serie de la pieza: su texto y su cantidad (metros o segundos). */
export interface WarmupSegmentInput {
  text: string;
  amount: number;
}

export interface ScaledWarmupSegments {
  /** Una entrada por serie, en el MISMO orden de entrada. */
  segments: Array<{ text: string; amount: number }>;
  /** Suma de las cantidades de partida. */
  totalOriginal: number;
  /** Suma de las cantidades servidas (== `totalOriginal` si no se escaló). */
  totalAmount: number;
  /** true si el total servido acabó siendo distinto del de partida. */
  wasScaled: boolean;
  /** true solo si TODAS las series se reescribieron con fidelidad. */
  notationRewritten: boolean;
}

/**
 * Escala una pieza de calentamiento de N series al tamaño del principal.
 *
 * POR QUÉ EXISTE (2026-08-12): sus calentamientos reales son de varias series
 * — el del 23-12-2025 son 2.000 m en cuatro — y el catálogo los tenía
 * trinchados en piezas de una sola serie. Al recomponerlos, los dos únicos
 * llamantes del escalado escalaban CADA segmento `warmup` contra el volumen
 * ENTERO del principal: cuatro series salían a 4 × 40% = 160% del principal.
 * Aquí el ratio se aplica UNA vez, al TOTAL de la pieza, y se reparte entre
 * las series en proporción a lo que cada una pesa.
 *
 * TODO O NADA, como la versión de una serie: si CUALQUIER serie no se puede
 * reescribir con fidelidad (o la pieza no tiene cantidades válidas), se
 * devuelven TODAS las series originales, con sus textos y sus cantidades. Una
 * pieza medio escalada mentiría sobre su propio total.
 *
 * NO clasifica ni protege la activación de forma explícita: la protección
 * emerge del redondeo por tramo (`roundToUnit`, 25 m / 1'), igual que en la
 * versión de una serie. Si el entrenador quiere que la activación NO encoja
 * nunca, eso es un parámetro de doctrina que fija él, no el agente.
 */
export function resolveScaledWarmupSegments(params: {
  segments: readonly WarmupSegmentInput[];
  mainAmount: number | null | undefined;
  measure: WarmupMeasureUnit;
  config: WarmupScalingConfig;
}): ScaledWarmupSegments {
  const { segments, mainAmount, measure, config } = params;

  const originals = segments.map((s) => ({ text: s.text, amount: s.amount }));
  const totalOriginal = originals.reduce((acc, s) => acc + (s.amount > 0 ? s.amount : 0), 0);
  const bail = (): ScaledWarmupSegments => ({
    segments: originals,
    totalOriginal,
    totalAmount: totalOriginal,
    wasScaled: false,
    notationRewritten: false,
  });

  if (originals.length === 0) return bail();
  if (originals.some((s) => !(s.amount > 0))) return bail();

  const target = scaleWarmupAmountToMain(totalOriginal, mainAmount, config);
  if (!target.scaled) return bail();

  const factor = target.amount / totalOriginal;
  const rescale = measure === "meters" ? rescaleSwimNotation : rescaleDurationNotation;

  const out: Array<{ text: string; amount: number }> = [];
  for (const seg of originals) {
    const segTarget = Math.round(seg.amount * factor);
    const notation = rescale(seg.text, seg.amount, segTarget);
    if (!notation.rewritten) return bail(); // una sola serie infiel invalida la pieza entera
    out.push({ text: notation.text, amount: notation.amount });
  }

  const totalAmount = out.reduce((acc, s) => acc + s.amount, 0);
  return {
    segments: out,
    totalOriginal,
    totalAmount,
    wasScaled: totalAmount !== totalOriginal,
    notationRewritten: true,
  };
}
