/**
 * RAMPA GARANTIZADA hacia (y desde) la zona del main — invariante del ensamblador.
 *
 * Fase 0 del arco de calentamientos
 * (`docs/specs/entrenos-complejos/arco-calentamientos.md` §2 opción A, §3).
 *
 * PROBLEMA que resuelve: en periodización el calentamiento sale de la pieza
 * ESTÁTICA del bloque (familia×nivel) sin mirar la zona del main. Un bloque de
 * umbral y uno de rodaje reciben el MISMO warmup del bloque, o ninguno. Nadie
 * ram­pea. Resultado: sesiones planificadas que entran en FRÍO a un main Z4+, o
 * cortan en seco al terminar.
 *
 * La inteligencia YA existe, pero solo para natación y solo por el chat: vive
 * dispersa en `warmupCoherenceBrief` (priming Z3→zona-del-main si Z4+),
 * `enforceWarmupFloor` (piso Z1) e `isHighIntensityZone` (escalado del
 * cooldown). Este módulo la EXTRAE a una transformación DETERMINISTA de
 * segmentos, multidisciplina (mira ZONA, no disciplina), sin LLM ni schema:
 *
 *   1. `enforceRampToMainZone` — si el main es Z4+ y el warmup NO toca la zona
 *      puente (~Z3/activación) hacia esa zona, INSERTA un puente corto de
 *      activación (Z3 → toque de la zona del main) antes del main.
 *   2. Piso de calentamiento — si no hay NADA suave antes del main, inserta Z1.
 *   3. Cooldown progresivo — si tras un main Z5+ el enfriamiento corta en seco
 *      (no baja por zonas), inserta un tramo Z1 de bajada.
 *
 * Todo es ADITIVO e IDEMPOTENTE: no borra lo que el coach cableó; solo AÑADE el
 * puente / piso / bajada si faltan, y marca lo insertado con `source: 'auto-ramp'`
 * para que sea auditable y para no re-insertarlo en una segunda pasada.
 *
 * Módulo PLANO: sin `"use client"` / `"server-only"`. Solo importa tipos
 * (borrados por el compilador) de `structure.ts`. Las funciones de zona son
 * autocontenidas (los helpers equivalentes de `swim-generator.ts` no son
 * importables aquí por la barrera de capas `lib/ai` → `lib/workouts`).
 */

import type { Step, Target, WorkoutStructure } from "./structure";
import type { EffectiveSegmentLike } from "./effective-segments";

/* -------------------------------------------------------------------------- */
/* Marcador de origen                                                          */
/* -------------------------------------------------------------------------- */

/** Marca de los segmentos SINTÉTICOS que inserta este módulo (auditable + idempotente). */
export const AUTO_RAMP_SOURCE = "auto-ramp";

/* -------------------------------------------------------------------------- */
/* Forma mínima de un segmento rampeable                                       */
/* -------------------------------------------------------------------------- */

/**
 * Lo que la rampa necesita de un segmento, POR ENCIMA de lo que pide
 * `effectiveSegments` (`segment_kind` + `position`): la `structure` parseada
 * (árbol de pasos con zonas) para poder LEER la zona pico y DETECTAR el puente,
 * y un `source` para marcar/idempotencia. Todo opcional: un segmento sin
 * `structure` es opaco a la rampa (no se le puede leer la zona) — se respeta
 * intacto y no bloquea la inserción del puente/piso, que se emiten como
 * segmentos NUEVOS.
 */
export interface RampSegmentLike extends EffectiveSegmentLike {
  /** Árbol de pasos parseado (zonas por step). `null`/ausente = segmento opaco. */
  structure?: WorkoutStructure | null;
  /** Origen del segmento; `AUTO_RAMP_SOURCE` en los que inserta este módulo. */
  source?: string | null;
}

/** Unidad de las distancias del puente/piso/bajada por disciplina. */
export type RampUnit = "meters" | "seconds";

export interface EnforceRampOptions {
  /** Zona declarada del main (p.ej. de `block.zone_code`). Prioritaria sobre la leída de la estructura. */
  mainZone?: string | null;
  /**
   * Disciplina, solo para elegir la UNIDAD y magnitudes por defecto del puente:
   * natación → metros; bici/carrera → segundos. No cambia la LÓGICA (que mira
   * zona, no disciplina).
   */
  discipline?: string | null;
  /** Fuerza la unidad (gana a `discipline`). */
  unit?: RampUnit;
  /**
   * Magnitud del tramo puente/piso/bajada. Por defecto se deriva de la unidad
   * (100 m nado / 120 s bici-carrera). Un solo número: los tres tramos usan la
   * misma escala (el puente y la bajada son cortos por doctrina).
   */
  legSize?: number;
}

const WARMUP = "warmup";
const MAIN = "main";
const COOLDOWN = "cooldown";

/* -------------------------------------------------------------------------- */
/* Zona: parsing y comparación                                                 */
/* -------------------------------------------------------------------------- */

/** Número de zona de un código "Z4" / "z4" / "Z4-Z5" (toma el MAYOR de un rango). `null` si no parsea. */
export function zoneNumber(zone: string | null | undefined): number | null {
  if (!zone) return null;
  const nums = zone.match(/\d+/g);
  if (!nums || nums.length === 0) return null;
  return Math.max(...nums.map(Number));
}

/**
 * Zona de ALTA intensidad = Z4+. Mismo criterio que `isHighIntensityZone` de
 * `swim-generator.ts:234-238` (no importable aquí por capas), replicado por la
 * regla del arco (§3): "Z4+ = umbral/VO2".
 */
export function isHighIntensityZone(zone: string | null | undefined): boolean {
  const n = zoneNumber(zone);
  return n !== null && n >= 4;
}

/* -------------------------------------------------------------------------- */
/* Lectura de la estructura de un segmento                                     */
/* -------------------------------------------------------------------------- */

/** Recorre los `interval` hoja de una estructura (expandiendo `repeat`), en orden. */
function* intervalLeaves(structure: WorkoutStructure): Generator<Step> {
  function* visit(steps: Step[]): Generator<Step> {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) yield* visit(s.children);
      else if (s.type === "interval") yield s;
    }
  }
  yield* visit(structure.steps);
}

/** Zona PICO (mayor) que toca la estructura, mirando `interval` y `ramp`. `null` si no hay ninguna. */
function peakZoneOfStructure(structure: WorkoutStructure | null | undefined): number | null {
  if (!structure) return null;
  let peak: number | null = null;
  const consider = (z: string | null | undefined) => {
    const n = zoneNumber(z);
    if (n !== null && (peak === null || n > peak)) peak = n;
  };
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") consider(s.target?.zone);
      else if (s.type === "ramp") {
        consider(s.ramp_from?.zone);
        consider(s.ramp_to?.zone);
      }
    }
  };
  visit(structure.steps);
  return peak;
}

/** ¿La estructura toca ALGUNA zona con número >= `min`? (para detectar el puente y el piso). */
function touchesZoneAtLeast(structure: WorkoutStructure | null | undefined, min: number): boolean {
  const peak = peakZoneOfStructure(structure);
  return peak !== null && peak >= min;
}

/** ¿La estructura tiene ALGÚN tramo suave (Z1-Z2)? (para el piso de calentamiento). */
function hasEasy(structure: WorkoutStructure | null | undefined): boolean {
  if (!structure) return false;
  for (const leaf of intervalLeaves(structure)) {
    const n = zoneNumber(leaf.target?.zone);
    if (n !== null && n <= 2) return true;
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* Construcción de segmentos sintéticos                                        */
/* -------------------------------------------------------------------------- */

function unitFor(opts: EnforceRampOptions): RampUnit {
  if (opts.unit) return opts.unit;
  const d = (opts.discipline ?? "").toLowerCase();
  // Natación → metros. Bici/carrera (y cualquier otra) → segundos.
  if (d.includes("nata") || d.includes("swim")) return "meters";
  return "seconds";
}

function defaultLeg(unit: RampUnit): number {
  return unit === "meters" ? 100 : 120;
}

/** Un `interval` con una zona concreta y la unidad correcta. */
function leg(zone: string, size: number, unit: RampUnit): Step {
  const base: Step = { type: "interval", target: { zone } };
  if (unit === "meters") base.distance_m = size;
  else base.duration_s = size;
  return base;
}

/**
 * Estructura de un puente ASCENDENTE Z3 → zona-del-main (activación). Progresiva
 * y BREVE (2 tramos cortos), fiel a la doctrina de `warmupCoherenceBrief`
 * ("remata con un puente breve hacia esa zona"). Si la zona del main es la
 * propia Z3, un único tramo Z3 basta.
 */
function bridgeStructure(mainZoneN: number, size: number, unit: RampUnit): WorkoutStructure {
  const steps: Step[] = [leg("Z3", size, unit)];
  if (mainZoneN > 3) steps.push(leg(`Z${mainZoneN}`, size, unit));
  return { version: 1, steps };
}

function floorStructure(size: number, unit: RampUnit): WorkoutStructure {
  return { version: 1, steps: [leg("Z1", size, unit)] };
}

/**
 * Bajada progresiva del cooldown, dimensionada al pico: cuanto más duro el main,
 * más tramos de bajada (Z2→Z1 para picos altos; solo Z1 si el pico es moderado).
 */
function cooldownDownStructure(peakN: number, size: number, unit: RampUnit): WorkoutStructure {
  const steps: Step[] = [];
  if (peakN >= 6) steps.push(leg("Z2", size, unit));
  steps.push(leg("Z1", size, unit));
  return { version: 1, steps };
}

/**
 * Fabrica un segmento sintético marcado `auto-ramp`, clonando la forma del
 * segmento vecino (`template`) para conservar cualquier campo extra que arrastre
 * el tipo real (`Seg`), y sobrescribiendo lo que define la rampa.
 */
function makeSynthetic<Seg extends RampSegmentLike>(
  template: Seg,
  kind: string,
  structure: WorkoutStructure,
): Seg {
  return {
    ...template,
    segment_kind: kind,
    structure,
    source: AUTO_RAMP_SOURCE,
    position: template.position, // se renumera después, aguas abajo
  } as Seg;
}

/* -------------------------------------------------------------------------- */
/* La transformación                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Inserta —de forma ADITIVA, DETERMINISTA e IDEMPOTENTE— el puente hacia la zona
 * del main, el piso de calentamiento y la bajada del cooldown que falten.
 *
 * Recibe los segmentos YA en orden global (warmup → main/otros → cooldown), tal
 * y como los deja `effectiveSegments` antes de renumerar `position`. Devuelve un
 * NUEVO array (no muta la entrada); si no hay nada que insertar, devuelve una
 * copia de la misma lista. No renumera `position` (lo hace el llamante).
 *
 * Regla de zona del main: `opts.mainZone` si viene; si no, la zona pico leída de
 * los segmentos `main`. Si no se puede determinar ninguna zona del main y no hay
 * estructura → no toca nada (no puede razonar).
 */
export function enforceRampToMainZone<Seg extends RampSegmentLike>(
  segments: readonly Seg[],
  opts: EnforceRampOptions = {},
): Seg[] {
  const out = [...segments];

  const mains = out.filter((s) => s.segment_kind === MAIN);
  const warmups = out.filter((s) => s.segment_kind === WARMUP);
  const cooldowns = out.filter((s) => s.segment_kind === COOLDOWN);

  // Zona pico del main: la declarada gana; si no, la leída de las estructuras.
  const declaredN = zoneNumber(opts.mainZone);
  const readN = mains.reduce<number | null>((acc, s) => {
    const p = peakZoneOfStructure(s.structure);
    if (p === null) return acc;
    return acc === null ? p : Math.max(acc, p);
  }, null);
  const mainN = declaredN ?? readN;

  // Sin zona del main → no hay nada que razonar.
  if (mainN === null) return out;

  const unit = unitFor(opts);
  const size = opts.legSize ?? defaultLeg(unit);

  // Anclas para clonar la forma del tipo real. Si no hay warmup/cooldown, el
  // main sirve de plantilla (misma sesión, mismos campos de contorno).
  const warmupTemplate = warmups[0] ?? mains[0] ?? out[0];
  const cooldownTemplate = cooldowns[0] ?? mains[0] ?? out[out.length - 1];

  // Idempotencia: ¿ya hay un segmento auto-ramp de un tipo dado?
  const hasAuto = (kind: string) =>
    out.some((s) => s.source === AUTO_RAMP_SOURCE && s.segment_kind === kind);

  /* --- (2) Piso de calentamiento -------------------------------------------
   * Si NADA suave (Z1-Z2) precede al main, mete un Z1 al principio. Mira los
   * warmups; si no hay ninguno con estructura suave, hace falta piso. */
  const warmupHasEasy = warmups.some((s) => hasEasy(s.structure));
  if (!warmupHasEasy && !hasAuto(WARMUP) && warmupTemplate) {
    const floor = makeSynthetic(warmupTemplate, WARMUP, floorStructure(size, unit));
    // Al PRINCIPIO de todo (antes del primer warmup real, o del main si no hay warmup).
    out.unshift(floor);
  }

  /* --- (1) Puente hacia la zona del main -----------------------------------
   * Solo si el main es Z4+ y el warmup efectivo NO toca ya la zona puente
   * (~Z3+). Si ya hay activación que llega a Z3 o más, no se duplica. */
  if (mainN >= 4) {
    const warmupTouchesBridge = warmups.some((s) => touchesZoneAtLeast(s.structure, 3));
    if (!warmupTouchesBridge && !bridgeAlreadyPresent(out)) {
      const bridge = makeSynthetic(
        warmupTemplate,
        WARMUP,
        bridgeStructure(mainN, size, unit),
      );
      // Justo ANTES del main (tras recalcular el índice: el piso pudo desplazarlo).
      const idx = out.findIndex((s) => s.segment_kind === MAIN);
      if (idx === -1) out.push(bridge);
      else out.splice(idx, 0, bridge);
    }
  }

  /* --- (3) Cooldown progresivo ---------------------------------------------
   * Si el main fue Z5+ y el cooldown corta en seco (no baja por zonas / no
   * existe), añade una bajada Z(2)→Z1 al final. */
  if (mainN >= 5 && !hasAuto(COOLDOWN)) {
    const cooldownDescends = cooldowns.some((s) => hasEasy(s.structure));
    if (!cooldownDescends && cooldownTemplate) {
      const down = makeSynthetic(
        cooldownTemplate,
        COOLDOWN,
        cooldownDownStructure(mainN, size, unit),
      );
      out.push(down); // al FINAL de todo
    }
  }

  return out;
}

/**
 * ¿Ya hay un puente auto-ramp (un warmup sintético cuya estructura toca Z3+)?
 * Idempotencia del puente: distinto del piso (Z1), que también es warmup+auto.
 */
function bridgeAlreadyPresent(segments: readonly RampSegmentLike[]): boolean {
  return segments.some(
    (s) =>
      s.source === AUTO_RAMP_SOURCE &&
      s.segment_kind === WARMUP &&
      touchesZoneAtLeast(s.structure, 3),
  );
}

/* Re-export de `Target` para no arrastrar un import muerto si se tipa fuera. */
export type { Target };
