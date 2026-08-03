/**
 * INVARIANTES de una transformación de entreno de natación — PURAS (sin LLM,
 * sin I/O).
 *
 * El coach pega un entreno y pide un cambio ACOTADO: "hazlo con pull y palas
 * MANTENIENDO EL OBJETIVO". Ese "manteniendo el objetivo" es un contrato, y un
 * contrato que no se verifica es una promesa. Aquí se verifica EN CÓDIGO,
 * después de que responda el modelo:
 *
 *  1. VOLUMEN — el total no cambia más allá de la tolerancia de redondeo a
 *     piscina (una transformación con palas no puede "de paso" recortar 600 m).
 *  2. ZONA/INTENCIÓN — la zona de la serie principal sigue siendo la misma y
 *     conserva su volumen (cambiar Z4 por Z3 es otro entreno, no el mismo con
 *     material).
 *  3. ARQUITECTURA DE SETS — la forma (cuántas series, de cuántas repes, de qué
 *     distancia, en qué zona) se preserva. `8x100Z4` no se convierte en
 *     `4x200Z4` "porque con palas se nada distinto" salvo que el coach lo pida.
 *  4. MATERIAL POR SEGMENTO — el material pedido vive en `equipment[]` de los
 *     pasos, NO como una nota suelta ("con palas") que ningún consumidor
 *     entiende: ni el visor, ni TrainingPeaks, ni la carga.
 *
 * Cada invariante se puede RELAJAR si la instrucción del coach lo pide
 * explícitamente (`parseTransformIntent`): "hazlo más corto" relaja el volumen,
 * "pásalo a 4x200" relaja la arquitectura. Lo que NUNCA se relaja solo es el
 * silencio: si un invariante se rompe sin que se pidiera, la propuesta sale
 * MARCADA como no conseguida.
 */

import type { Step, SwimEquipment, WorkoutStructure } from "@/lib/workouts/structure";
import { SWIM_EQUIPMENT, SWIM_STROKES, type SwimStroke } from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";

/* ========================================================================== */
/* Firma de ARQUITECTURA                                                       */
/* ========================================================================== */

/**
 * Firma canónica de la ARQUITECTURA de una estructura: la forma de los sets,
 * sin los ejes que una transformación SÍ puede tocar.
 *
 * Qué ENTRA (es la forma): anidamiento, `reps`, `distance_m` y la zona de cada
 * hoja.
 * Qué NO entra (a propósito, es lo que la transformación cambia):
 *  · stroke / mode / equipment — los ejes del material y el estilo.
 *  · `send_off_s` y la duración de los `rest` — con palas o con pull se nada a
 *    otra velocidad; exigir el MISMO send-off convertiría cualquier cambio de
 *    material en una violación, que es justo lo contrario de lo que el coach
 *    pide. (El descanso sí se vigila indirectamente: el expert-review tiene su
 *    propio check de coherencia de descansos por zona.)
 *  · `note` — es prosa.
 */
export function architectureSignature(structure: WorkoutStructure): string {
  const render = (steps: Step[]): string =>
    steps
      .map((s) => {
        if (s.type === "repeat") {
          return `${s.reps ?? 1}x(${render(s.children ?? [])})`;
        }
        if (s.type === "interval") {
          const measure =
            s.distance_m !== undefined ? `${s.distance_m}m` : `${s.duration_s ?? 0}s`;
          return `${measure}@${s.target?.zone ?? "-"}`;
        }
        if (s.type === "ramp") {
          return `ramp:${s.ramp_from?.zone ?? "-"}>${s.ramp_to?.zone ?? "-"}`;
        }
        // `rest`: cuenta como separador, pero su MAGNITUD no forma parte de la
        // arquitectura (ver cabecera): dos entrenos con el mismo esqueleto y
        // distinto descanso son el mismo entreno con otra densidad.
        return "r";
      })
      .join("+");
  return render(structure.steps);
}

/** Todo el material usado en la estructura (unión de los `equipment[]` hoja). */
export function equipmentUsed(structure: WorkoutStructure): Set<SwimEquipment> {
  const used = new Set<SwimEquipment>();
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") for (const e of s.equipment ?? []) used.add(e);
    }
  };
  visit(structure.steps);
  return used;
}

/** Volumen (m) de una estructura en una zona concreta. */
export function zoneVolumeM(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone) {
        total += s.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/* ========================================================================== */
/* Tolerancias                                                                 */
/* ========================================================================== */

/**
 * Tolerancia (m) del invariante de VOLUMEN. Es la tolerancia de REDONDEO A
 * PISCINA que pidió el coach, con un mínimo absoluto: cada pierna reescrita
 * puede moverse hasta media piscina, y un entreno tiene varias piernas, así que
 * un umbral de "una sola piscina" marcaría como violación un redondeo legítimo.
 *
 * `[heuristica]` — el 2% no está medido, es ingeniería: sobre un entreno de
 * 3000 m en piscina de 25 da 60 m (dos piernas de 25 redondeadas y algo de
 * margen), y sobre uno de 1000 m se queda en el suelo de una piscina (25 m).
 */
export function volumeToleranceM(baseVolumeM: number, poolLengthM: number): number {
  const pool = poolLengthM === 50 ? 50 : 25;
  return Math.max(pool, Math.round(baseVolumeM * 0.02));
}

/**
 * Tolerancia relativa del invariante de ZONA. `[heuristica]`: el volumen en la
 * zona objetivo puede moverse un 10% (el mismo redondeo a piscina se concentra
 * a menudo en la serie principal, que es la que más metros tiene), no más.
 */
const ZONE_VOLUME_TOLERANCE = 0.1;

/* ========================================================================== */
/* Intención del coach (qué invariantes se relajan)                            */
/* ========================================================================== */

export interface TransformIntent {
  /** El coach pidió cambiar el VOLUMEN ("más corto", "hazlo de 2000"). */
  changesVolume: boolean;
  /** El coach pidió cambiar la ZONA/intensidad ("pásalo a Z3", "más suave"). */
  changesZone: boolean;
  /** El coach pidió cambiar la ARQUITECTURA ("en 4x200", "hazlo continuo"). */
  changesArchitecture: boolean;
  /** Material que hay que AÑADIR, por código canónico. */
  addsEquipment: SwimEquipment[];
  /** El coach pidió QUITAR todo el material ("sin material"). */
  removesEquipment: boolean;
  /** El coach pidió cambiar de estilo ("pásalo a espalda"). */
  changesStroke: SwimStroke | null;
  /** El coach pidió trabajo de brazada (pull) — implica `mode: "brazada"`. */
  wantsPull: boolean;
  /** El coach pidió trabajo de patada (kick) — implica `mode: "patada"`. */
  wantsKick: boolean;
}

const EQUIPMENT_ASK: ReadonlyArray<readonly [SwimEquipment, RegExp]> = [
  ["pull_buoy", /\b(pull[\s-]?buoys?|pullbuoys?|flotador(?:es)?)\b/i],
  ["palas", /\b(palas?|paddles?|manoplas)\b/i],
  ["aletas", /\b(aletas?|fins?)\b/i],
  ["tabla", /\b(tablas?|kickboards?)\b/i],
  ["banda", /\b(bandas?|goma\s+de\s+tobillos?)\b/i],
  ["snorkel", /\b(snorkels?|tubo\s+frontal)\b/i],
  ["paracaidas", /\b(paraca[ií]das|parachutes?)\b/i],
];

const STROKE_ASK: ReadonlyArray<readonly [SwimStroke, RegExp]> = [
  ["espalda", /\b(espalda|backstroke)\b/i],
  ["braza", /\b(braza|pecho|breaststroke)\b/i],
  ["mariposa", /\b(mariposa|butterfly)\b/i],
  ["estilos", /\b(estilos|individual\s+medley)\b/i],
  ["crol", /\b(crol|croll|libre|freestyle)\b/i],
];

const NO_EQUIPMENT_RE = /\bsin\s+(?:material|equipo|palas|aletas|pull[\s-]?buoy|tabla|snorkel)\b|\ba\s+pelo\b|\bsin\s+nada\b/i;
const VOLUME_CHANGE_RE =
  /\b(m[aá]s\s+(?:corto|corta|largo|larga|volumen|metros)|menos\s+(?:volumen|metros)|acorta|alarga|reduce|recorta|ampl[ií]a|s[uú]belo|b[aá]jalo|de\s+\d{3,5}\s*m\b|a\s+\d{3,5}\s*(?:m|metros)\b)/i;
const ZONE_CHANGE_RE =
  /\b(m[aá]s\s+(?:suave|f[aá]cil|duro|fuerte|intens[oa])|menos\s+intens[oa]|p[aá]sa(?:lo|la)?\s+a\s+z[1-8]\b|en\s+z[1-8]\b|baja\s+la\s+intensidad|sube\s+la\s+intensidad|cambia\s+la\s+zona)/i;
/**
 * Petición explícita de otra ARQUITECTURA. El "Nx D" solo cuenta precedido de
 * una preposición de transformación ("a 4x200", "en 4x200", "como 4x200"): un
 * "8x100" suelto dentro de la instrucción suele ser el coach NOMBRANDO la serie
 * que ya existe ("ponle palas al 8x100"), y tomarlo por una petición de cambio
 * relajaría el invariante en silencio — justo lo contrario de lo que se busca.
 */
const ARCHITECTURE_CHANGE_RE =
  /\b(cont[ií]nu[oa]|fracci[oó]n|fracci[oó]nalo|fraccionad[oa]|(?:a|en|como)\s+\d+\s*[x×]\s*\d+|pir[aá]mide|roto|escalera|cambia\s+(?:la\s+)?(?:estructura|arquitectura|forma)|reestructura|junta\s+las\s+series|parte\s+las\s+series)/i;
const PULL_RE = /\b(pull|brazada|brazos|solo\s+brazos)\b/i;
const KICK_RE = /\b(kick|patada|piernas|solo\s+piernas)\b/i;

/**
 * Lee la instrucción del coach y decide QUÉ invariantes quedan relajados.
 * PURA y determinista: la decisión de "esto rompe el contrato" nunca depende
 * del modelo, solo de lo que el coach escribió.
 */
export function parseTransformIntent(instruction: string): TransformIntent {
  const text = (instruction ?? "").trim();
  const addsEquipment: SwimEquipment[] = [];
  const removesEquipment = NO_EQUIPMENT_RE.test(text);

  if (!removesEquipment) {
    for (const [code, re] of EQUIPMENT_ASK) {
      if (re.test(text)) addsEquipment.push(code);
    }
  }

  let changesStroke: SwimStroke | null = null;
  for (const [code, re] of STROKE_ASK) {
    if (re.test(text)) {
      changesStroke = code;
      break;
    }
  }

  return {
    changesVolume: VOLUME_CHANGE_RE.test(text),
    changesZone: ZONE_CHANGE_RE.test(text),
    changesArchitecture: ARCHITECTURE_CHANGE_RE.test(text),
    addsEquipment,
    removesEquipment,
    changesStroke,
    // "pull" y "kick" también aparecen como material (pull_buoy) o como modo:
    // solo cuenta como petición de MODO si la palabra suelta está presente.
    wantsPull: PULL_RE.test(text),
    wantsKick: KICK_RE.test(text),
  };
}

/* ========================================================================== */
/* Verificación                                                                */
/* ========================================================================== */

export type InvariantId = "volumen" | "zona" | "arquitectura" | "material";

export interface InvariantCheck {
  id: InvariantId;
  /** `true` = se cumple (o se relajó a propósito). */
  ok: boolean;
  /** `true` si el coach pidió explícitamente cambiar esto (invariante relajado). */
  relaxed: boolean;
  /** Explicación legible; en violación, sirve de feedback CONCRETO al reintento. */
  detail: string;
}

export interface InvariantReport {
  /** `true` si NINGÚN invariante exigible se violó. */
  ok: boolean;
  checks: InvariantCheck[];
  /** Mensajes de las violaciones (vacío si `ok`). Feedback para el reintento. */
  violations: string[];
}

export interface InvariantInput {
  baseStructure: WorkoutStructure;
  nextStructure: WorkoutStructure;
  /** Zona de la serie principal del entreno base (el "objetivo" a preservar). */
  baseMainZone: string | null;
  poolLengthM: number;
  intent: TransformIntent;
  /**
   * Textos de los segmentos propuestos. Se usan para detectar el fallo #1 del
   * material: escribirlo como PALABRA dentro de la notación ("8x100 con palas")
   * en vez de en `equipment[]`. Ahí el parser lo descarta o lo mete en una
   * `note` que nadie consume.
   */
  nextSegmentTexts?: string[];
}

/** ¿El texto de un segmento menciona material como PALABRA (fallo a evitar)? */
function mentionsEquipmentWord(text: string): SwimEquipment | null {
  for (const [code, re] of EQUIPMENT_ASK) {
    if (re.test(text)) return code;
  }
  return null;
}

/**
 * Verifica los cuatro invariantes de la transformación. PURA.
 *
 * Devuelve un informe completo (no corta en el primer fallo) porque el
 * reintento necesita TODOS los errores a la vez: corregir uno y romper otro es
 * el bucle infinito clásico.
 */
export function checkTransformInvariants(input: InvariantInput): InvariantReport {
  const { baseStructure, nextStructure, baseMainZone, poolLengthM, intent } = input;
  const checks: InvariantCheck[] = [];

  // ── 1) VOLUMEN ────────────────────────────────────────────────────────────
  const baseVol = summarizeWorkload(baseStructure).total_distance_m;
  const nextVol = summarizeWorkload(nextStructure).total_distance_m;
  const tolerance = volumeToleranceM(baseVol, poolLengthM);
  const volumeDelta = nextVol - baseVol;
  const volumeOk = Math.abs(volumeDelta) <= tolerance;
  checks.push({
    id: "volumen",
    ok: intent.changesVolume || volumeOk,
    relaxed: intent.changesVolume,
    detail: intent.changesVolume
      ? `Volumen ${baseVol} m → ${nextVol} m (el coach pidió cambiarlo).`
      : volumeOk
        ? `Volumen preservado: ${baseVol} m → ${nextVol} m (tolerancia ±${tolerance} m).`
        : `El volumen total cambió de ${baseVol} m a ${nextVol} m (${
            volumeDelta > 0 ? "+" : ""
          }${volumeDelta} m), fuera de la tolerancia de ±${tolerance} m. El coach NO pidió cambiar el volumen: ajusta las distancias para volver a ~${baseVol} m.`,
  });

  // ── 2) ZONA / INTENCIÓN ───────────────────────────────────────────────────
  if (baseMainZone) {
    const baseZoneVol = zoneVolumeM(baseStructure, baseMainZone);
    const nextZoneVol = zoneVolumeM(nextStructure, baseMainZone);
    const zoneTolerance = Math.max(
      poolLengthM === 50 ? 50 : 25,
      Math.round(baseZoneVol * ZONE_VOLUME_TOLERANCE),
    );
    const zoneOk =
      nextZoneVol > 0 && Math.abs(nextZoneVol - baseZoneVol) <= zoneTolerance;
    checks.push({
      id: "zona",
      ok: intent.changesZone || zoneOk,
      relaxed: intent.changesZone,
      detail: intent.changesZone
        ? `Zona principal ${baseMainZone}: ${baseZoneVol} m → ${nextZoneVol} m (el coach pidió cambiar la intensidad).`
        : zoneOk
          ? `Objetivo preservado: ${nextZoneVol} m en ${baseMainZone} (base ${baseZoneVol} m).`
          : nextZoneVol === 0
            ? `La transformación se quedó SIN volumen en la zona objetivo ${baseMainZone}: el entreno ya no ataca lo que atacaba. Mantén la serie principal en ${baseMainZone} con ~${baseZoneVol} m.`
            : `El volumen en la zona objetivo ${baseMainZone} pasó de ${baseZoneVol} m a ${nextZoneVol} m, fuera de la tolerancia de ±${zoneTolerance} m. Devuélvelo a ~${baseZoneVol} m.`,
    });
  }

  // ── 3) ARQUITECTURA DE SETS ───────────────────────────────────────────────
  const baseArch = architectureSignature(baseStructure);
  const nextArch = architectureSignature(nextStructure);
  const archOk = baseArch === nextArch;
  checks.push({
    id: "arquitectura",
    ok: intent.changesArchitecture || archOk,
    relaxed: intent.changesArchitecture,
    detail: intent.changesArchitecture
      ? `Arquitectura cambiada a petición del coach: "${baseArch}" → "${nextArch}".`
      : archOk
        ? `Arquitectura de sets preservada: "${baseArch}".`
        : `La arquitectura de sets cambió y el coach no lo pidió: "${baseArch}" → "${nextArch}". Mantén las MISMAS series (mismas repeticiones, distancias y zonas); cambia solo el material/estilo/modo.`,
  });

  // ── 4) MATERIAL POR SEGMENTO ──────────────────────────────────────────────
  const used = equipmentUsed(nextStructure);
  const materialProblems: string[] = [];

  for (const asked of intent.addsEquipment) {
    if (!used.has(asked)) {
      materialProblems.push(
        `el material pedido "${asked}" no aparece en el campo equipment[] de ningún paso`,
      );
    }
  }
  if (intent.removesEquipment && used.size > 0) {
    materialProblems.push(
      `el coach pidió SIN material y la propuesta sigue usando: ${Array.from(used).join(", ")}`,
    );
  }
  for (const text of input.nextSegmentTexts ?? []) {
    const leaked = mentionsEquipmentWord(text);
    if (leaked) {
      materialProblems.push(
        `el material "${leaked}" está escrito como palabra dentro de la notación ("${text}") en vez de en el campo equipment[]`,
      );
    }
  }

  const materialRelevant =
    intent.addsEquipment.length > 0 ||
    intent.removesEquipment ||
    (input.nextSegmentTexts?.length ?? 0) > 0;
  checks.push({
    id: "material",
    ok: materialProblems.length === 0,
    relaxed: false,
    detail:
      materialProblems.length === 0
        ? materialRelevant
          ? intent.addsEquipment.length > 0
            ? `Material aplicado POR SEGMENTO en equipment[]: ${Array.from(used).join(", ") || "—"}.`
            : "Material coherente con lo pedido."
          : "Sin cambios de material pedidos."
        : `Problemas de material: ${materialProblems.join("; ")}. El material va SIEMPRE en el campo estructurado equipment[] de cada segmento, nunca como palabra en "text".`,
  });

  const violations = checks.filter((c) => !c.ok).map((c) => c.detail);
  return { ok: violations.length === 0, checks, violations };
}

/* ========================================================================== */
/* Utilidad compartida                                                         */
/* ========================================================================== */

/** Etiqueta legible de un código de material (para prompts y mensajes). */
export function equipmentLabel(code: SwimEquipment): string {
  switch (code) {
    case "pull_buoy":
      return "pull-buoy";
    case "paracaidas":
      return "paracaídas";
    default:
      return code;
  }
}

/** Todos los códigos válidos (re-export cómodo para prompts). */
export const ALL_SWIM_EQUIPMENT: readonly SwimEquipment[] = SWIM_EQUIPMENT;
export const ALL_SWIM_STROKES: readonly SwimStroke[] = SWIM_STROKES;
