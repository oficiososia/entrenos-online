/**
 * PROPUESTA DE CALENTAMIENTOS (y vueltas a la calma) para un entreno dado.
 *
 *   "propón calentamientos para estos entrenos y que se guarden asociados;
 *    variados; si el entrenador dice los metros, con esos metros, y si no
 *    SE PREGUNTA"
 *
 * Tres decisiones de producto, cableadas aquí:
 *
 * 1. LOS METROS NO SE INVENTAN. Si la petición no trae metros, esta función NO
 *    genera nada: devuelve `status:"faltan_metros"` con la pregunta sugerida.
 *    El agente PREGUNTA al coach y vuelve a llamar con la respuesta. Es la
 *    mecánica que pidió el coach, y es también la honesta: el metraje de un
 *    calentamiento depende del atleta, del momento de la temporada y de lo que
 *    venga después — adivinarlo es fabricar una decisión de entrenador.
 *
 * 2. VARIEDAD REAL, NO APARENTE. Dos peticiones seguidas no pueden devolver el
 *    mismo calentamiento. Se combinan tres palancas (la misma familia que ya
 *    usa `generate_swim_session`): (a) un BRIEF de forma distinto por propuesta
 *    —técnica+progresivos, aeróbico+activación, material, estilos…—, (b)
 *    rotación aleatoria del punto de entrada a la lista de briefs, y (c)
 *    `avoid_signatures` acumulativo, que arrastra tanto las firmas de esta
 *    llamada como las que traiga el coach de llamadas anteriores.
 *
 * 3. COHERENCIA CON EL ENTRENO PRINCIPAL. Un calentamiento no es un bloque
 *    suelto: prepara ESE esfuerzo. Si el main es de umbral (Z4+), el
 *    calentamiento remata con un puente breve hacia esa zona (la regla de
 *    PRIMING que la doctrina del generador ya tiene para las sesiones
 *    completas), emitido como segmento `preset`.
 *
 * Reutiliza `generateSwimBlock` como motor: así hereda TODAS sus guardas
 * (parseo duro de notación, una-serie-por-pieza, tope de continuo, cross-check
 * de material, redondeo a piscina) en vez de reimplementar media generación.
 * NO persiste nada: devuelve propuestas para la card del copiloto.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { mensajeYRegistro } from "@/lib/errores-registro";
import { stringifyStructure } from "@/lib/workouts/stringify";
import {
  generateSwimBlock,
  blockSignature,
  isHighIntensityZone,
  warmupGuidanceForLevel,
  type SwimBlockParams,
  type SwimBlockProposal,
} from "@/lib/ai/swim-generator";
import type { Citation } from "@/lib/knowledge/citation";
import type { SwimEquipment, WorkoutStructure } from "@/lib/workouts/structure";
import {
  FRACCION_MAXIMA_DE_ACTIVACION,
  SWIM_WARMUP_SCALING,
  WARMUP_VOLUME_FLOOR_M,
  notaDeRatioEnDisputa,
  pideActivacion,
  type DeclaracionDeBanda,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import { sumarCostes, type CosteAgregado } from "@/lib/ai/usage-recorder";
import {
  comprobarCalentamiento,
  seriesDesdeSegmentosNatacion,
  type Comprobacion,
} from "@/lib/library/warmup-checks";

type Db = SupabaseClient<Database>;

/** Pieza que se puede proponer y asociar a un bloque del catálogo. */
export type WarmupKind = "warmup" | "cooldown";

/* ========================================================================== */
/* Metros: extracción y pregunta                                               */
/* ========================================================================== */

/**
 * Metros declarados en un texto libre del coach ("de 600", "600m", "unos 800
 * metros", "1.200 m"). Devuelve null si no hay ninguno.
 *
 * Deliberadamente ESTRECHA: solo acepta un número seguido de una marca de
 * metros (o precedido de "de"/"unos"), y en un rango nadable (100-3000). Un
 * "4x50" del entreno NO cuenta como metros del calentamiento — si esto fuese
 * laxo, la mecánica de preguntar se rompería en silencio, que es justo lo que
 * el coach quiere evitar.
 */
export function extractMetersFromText(text: string | null | undefined): number | null {
  const raw = (text ?? "").trim();
  if (!raw) return null;

  const candidates: number[] = [];
  // "600 m" / "600m" / "600 metros" / "1.200 metros" / "1200 mts"
  const withUnit = /(\d{1,2}[.,]?\d{3}|\d{2,4})\s*(?:m\b|mts?\b|metros?\b)/gi;
  let m: RegExpExecArray | null;
  while ((m = withUnit.exec(raw)) !== null) {
    // Un "4x50m" es parte de una serie, no el metraje pedido: si justo antes
    // hay una "x" de repeticiones, se descarta.
    const before = raw.slice(Math.max(0, m.index - 3), m.index);
    if (/[x×]\s*$/i.test(before)) continue;
    candidates.push(Number(m[1].replace(/[.,]/g, "")));
  }
  // "de 600" / "unos 800" / "sobre 700" sin unidad explícita.
  const withPreposition = /\b(?:de|unos|sobre|con)\s+(\d{3,4})\b(?!\s*[x×])/gi;
  while ((m = withPreposition.exec(raw)) !== null) {
    candidates.push(Number(m[1]));
  }

  const valid = candidates.filter((n) => n >= 100 && n <= 3000);
  return valid.length > 0 ? valid[0] : null;
}

/** Pregunta que el agente debe hacerle al coach cuando faltan los metros. */
export function missingMetersQuestion(kind: WarmupKind, mainVolumeM?: number): string {
  const pieza = kind === "warmup" ? "el calentamiento" : "la vuelta a la calma";
  const pista =
    mainVolumeM && mainVolumeM > 0
      ? ` (el entreno principal son ${mainVolumeM} m, por si te sirve de referencia)`
      : "";
  return `¿De cuántos metros quieres ${pieza}?${pista}`;
}

/* ========================================================================== */
/* Variedad: briefs de forma                                                   */
/* ========================================================================== */

export interface WarmupVariantBrief {
  id: string;
  /** Etiqueta corta para la card ("Técnica + progresivos"). */
  label: string;
  /** Instrucción de FORMA que se le pasa al generador como nota del coach. */
  brief: string;
}

/**
 * Repertorio de FORMAS de calentamiento. No son "sabores" cosméticos: cada una
 * cambia de verdad la estructura (qué se hace, con qué material y en qué
 * orden), que es lo que el coach pidió por "variados". Se recorren rotando el
 * punto de entrada, así que dos peticiones seguidas arrancan por briefs
 * distintos aunque pidan lo mismo.
 */
export const WARMUP_VARIANT_BRIEFS: readonly WarmupVariantBrief[] = [
  {
    id: "tecnica_progresivos",
    label: "Técnica + progresivos",
    brief:
      "Forma: soltar continuo suave → una tanda de TÉCNICA (mode=tecnica, el drill en la nota) → progresivos cortos ascendentes. Sin material de carga.",
  },
  {
    id: "aerobico_activacion",
    label: "Aeróbico + activación",
    brief:
      "Forma: nado aeróbico continuo algo más largo → activación con repeticiones cortas que suben de zona entre sub-series. Poca técnica, más rodaje.",
  },
  {
    id: "material_ligero",
    label: "Con material ligero",
    brief:
      "Forma: usa material LIGERO (snorkel para posición, tabla para patada, pull-buoy o aletas) para orientar la técnica. NUNCA material de carga (palas, paracaídas, banda).",
  },
  {
    id: "estilos_mixto",
    label: "Estilos mezclados",
    brief:
      "Forma: mezcla ESTILOS (crol/espalda/braza) en el soltar y en la técnica, para movilizar hombro y cadera antes del esfuerzo. Alterna el stroke entre segmentos.",
  },
  {
    id: "patada_movilidad",
    label: "Patada + movilidad",
    brief:
      "Forma: incluye una tanda de PATADA (mode=patada, con tabla) para activar el tren inferior, encajada entre el soltar y los progresivos.",
  },
  {
    id: "escalera_ascendente",
    label: "Escalera ascendente",
    brief:
      "Forma: una escalera de distancias ASCENDENTE o descendente en el soltar (p.ej. 100+150+200 o al revés), rematada con repeticiones cortas de activación.",
  },
];

const COOLDOWN_VARIANT_BRIEFS: readonly WarmupVariantBrief[] = [
  {
    id: "suave_estilos",
    label: "Suave alternando estilos",
    brief: "Forma: nado muy suave en Z1 alternando crol y espalda, continuo o en tramos largos.",
  },
  {
    id: "tecnica_baja",
    label: "Técnica a baja intensidad",
    brief:
      "Forma: Z1 con algún tramo de técnica muy suave (mode=tecnica) para soltar el patrón de brazada sin cargar.",
  },
  {
    id: "pull_suave",
    label: "Brazada suave",
    brief:
      "Forma: Z1 con un tramo de brazada suave con pull-buoy (sin palas) para descargar las piernas.",
  },
];

/** Repertorio de formas según la pieza pedida. */
export function variantBriefsFor(kind: WarmupKind): readonly WarmupVariantBrief[] {
  return kind === "warmup" ? WARMUP_VARIANT_BRIEFS : COOLDOWN_VARIANT_BRIEFS;
}

/**
 * Selecciona `count` briefs distintos, rotando el punto de entrada con `rng`.
 * PURA e inyectable: en tests se pasa un `rng` fijo y la selección es estable.
 */
export function pickVariantBriefs(
  kind: WarmupKind,
  count: number,
  rng: () => number = Math.random,
): WarmupVariantBrief[] {
  const all = variantBriefsFor(kind);
  const n = Math.max(1, Math.min(count, all.length));
  const offset = Math.floor(rng() * all.length) % all.length;
  return Array.from({ length: n }, (_, i) => all[(offset + i) % all.length]);
}

/* ========================================================================== */
/* ========================================================================== */
/* El catálogo del entrenador como referencia de estilo                       */
/* ========================================================================== */

/**
 * Trae las piezas que el PROPIO entrenador escribió, del rol y grupo de nivel
 * que toquen, para que el copiloto proponga en su idioma en vez de inventarse
 * uno.
 *
 * Por qué importa: antes de esto convivían tres fuentes de calentamiento sin
 * árbitro — el catálogo, lo que el generador embebía en la estructura, y los
 * textos de respaldo. Las tres hablaban distinto: el catálogo viejo contaba
 * los progresivos en METROS (`4x80m`) y él los cuenta en segundos. Un copiloto
 * que propone en otra notación obliga a reescribir cada propuesta.
 *
 * El nivel solo filtra en NATACIÓN, que es donde el calentamiento tiene
 * contenido técnico de carga (grupos N1-3 / N4-6 / N7-10).
 */
export async function coachPiecesStyleBrief(
  supabase: Db,
  kind: WarmupKind,
  levelN: number,
): Promise<string | null> {
  const pieceKinds = kind === "warmup" ? ["preparation", "activation"] : ["cooldown"];

  // Esto es una MEJORA del prompt, no un requisito: si el catálogo no se puede
  // leer, el copiloto sigue proponiendo con la doctrina genérica. Fallar aquí
  // y tumbar la generación entera sería un pésimo negocio.
  if (typeof (supabase as { from?: unknown })?.from !== "function") return null;

  const { data } = await supabase
    .from("workout_sessions")
    .select(
      "piece_kind, level_min, level_max, historical_uses, session_segments(position, custom_description)",
    )
    .eq("kind", "template")
    .is("owner_user_id", null)
    .in("piece_kind", pieceKinds)
    .eq("discipline_id", 1); // natación

  const filas = (data ?? []) as unknown as Array<{
    piece_kind: string;
    level_min: number | null;
    level_max: number | null;
    historical_uses: number | null;
    session_segments: Array<{ position: number; custom_description: string | null }>;
  }>;

  const enNivel = filas.filter(
    (f) =>
      f.level_min == null ||
      f.level_max == null ||
      (levelN >= f.level_min && levelN <= f.level_max),
  );
  if (enNivel.length === 0) return null;

  // TODAS las series de cada pieza, no solo la primera.
  //
  // Esto leía `session_segments[0]` — el modelo viejo, en que una pieza era UN
  // segmento. Sus 46 calentamientos recompuestos tienen de 2 a 5 series, así
  // que el copiloto aprendía su notación a partir de una cuarta parte del
  // contenido: veía el "soltar" y nunca la activación, que es justo la parte
  // específica de competición. Se unen con " · ", que es como el resto del
  // código concatena las series de una pieza.
  const literales = enNivel
    .sort((a, b) => (b.historical_uses ?? 0) - (a.historical_uses ?? 0))
    .map((f) =>
      (f.session_segments ?? [])
        .slice()
        .sort((g1, g2) => g1.position - g2.position)
        .map((g) => g.custom_description?.trim())
        .filter((t): t is string => !!t)
        .join(" · "),
    )
    .filter((t) => t.length > 0)
    .slice(0, 8);

  if (literales.length === 0) return null;

  return [
    "ASÍ ESCRIBE EL ENTRENADOR estas piezas (extraído de su histórico real, ordenado por cuánto las repite):",
    literales.map((t) => `  · ${t}`).join("\n"),
    "Respeta SU notación, SU material y SU vocabulario. No introduzcas una forma de escribir distinta ni midas en unidades que él no usa.",
  ].join("\n");
}

/* ========================================================================== */
/* Coherencia con el entreno principal                                         */
/* ========================================================================== */

/**
 * Brief de COHERENCIA: qué tiene que hacer este calentamiento para preparar
 * ESE entreno. Reutiliza `warmupGuidanceForLevel` (la doctrina de alcance por
 * nivel que ya usa el generador de sesiones) y añade la regla de PRIMING para
 * mains de alta intensidad, que en el generador vive en el prompt de SESIÓN y
 * no en el de bloque suelto — por eso hay que traerla aquí explícitamente.
 */
export function warmupCoherenceBrief(
  mainZone: string | null,
  levelN: number,
  mainVolumeM?: number,
  /**
   * Tope ABSOLUTO de metros de activación (`topeDeActivacion`). Cuando viene, el
   * puente se acota con un NÚMERO en vez de con un porcentaje de esta pieza.
   *
   * ⚠️ ES LA CORRECCIÓN QUE PIDE LA LITERATURA (informe del 2026-08-19, §4).
   * El texto decía «como mucho un 15% del metraje del calentamiento», y ese
   * denominador hace que la ACTIVACIÓN CREZCA CON EL TAMAÑO: la variante larga
   * de 2.400 m se llevaba hasta 360 m de trabajo intenso frente a los 240 m de
   * la media de 1.600. Lo que fatiga es la intensidad, no el volumen aeróbico
   * (Tomaras & MacIntosh 2011: los 4 sprints, no los minutos suaves), así que
   * los metros de más de una variante larga tienen que ser SUAVES. Con el tope
   * absoluto —calculado sobre el objetivo POR DEFECTO del peldaño— la activación
   * se queda quieta y solo crece el rodaje.
   */
  topeActivacionM?: number | null,
): string {
  const parts: string[] = [];
  parts.push(
    `Este calentamiento prepara un entreno cuya serie principal va en ${
      mainZone ?? "zona no declarada"
    }${mainVolumeM ? ` (${mainVolumeM} m de trabajo principal)` : ""}.`,
  );
  // La zona del main YA está en esta función: no pasarla era el bug — el
  // nivel calibra la complejidad, pero quien decide la activación es el main.
  parts.push(warmupGuidanceForLevel(levelN, mainZone));

  // La regla de Z1 se dice EXPLÍCITAMENTE, y como prohibición.
  //
  // Antes, la rama del `else` decía que el main "no necesita puente de
  // activación FUERTE" — que es permiso, no prohibición: un modelo que lea eso
  // puede meter un 4x50 Z5 y no habrá desobedecido nada. Su doctrina para Z1 no
  // es "no hace falta", es **"Z1 no lleva"** (dictada el 2026-08-10). Quien
  // decide es `pideActivacion`, de `warmup-doctrine.ts`, que es el único sitio
  // donde vive ese umbral y el que él calibra — no `isHighIntensityZone`, que
  // mide otra cosa (Z4+) y usarlo aquí como si fuera lo mismo metía una segunda
  // versión de la regla.
  //
  // Y aunque lo diga el prompt, se COMPRUEBA después sobre la salida
  // (`comprobarCalentamiento`): pedirlo no es aplicarlo.
  const quiereActivacion = pideActivacion(mainZone);
  if (quiereActivacion === false) {
    parts.push(
      `PROHIBIDO ACTIVAR: el main va en ${mainZone} y Z1 NO LLEVA ACTIVACIÓN — no hay salto que preparar. TODO el calentamiento va en Z1 (a lo sumo algún tramo en Z2). NO emitas ningún segmento con role="preset", ni progresivos que suban de Z2, ni "toques" a zona alta.`,
    );
  } else if (isHighIntensityZone(mainZone)) {
    const tope =
      topeActivacionM != null && topeActivacionM > 0
        ? `Ese puente es BREVE y tiene un TOPE FIJO: como mucho ${topeActivacionM} m de trabajo por encima de Z2, DA IGUAL lo grande que sea esta pieza. Si esta pieza es más larga de lo normal, los metros de más van TODOS en Z1-Z2: lo que fatiga es la intensidad, no el volumen suave.`
        : `Ese puente es BREVE: como mucho un ${Math.round(FRACCION_MAXIMA_DE_ACTIVACION * 100)}% del metraje del calentamiento;`;
    parts.push(
      `PRIMING OBLIGATORIO: el main es de alta intensidad (${mainZone}), así que el calentamiento REMATA con un puente breve hacia esa zona (p.ej. 4x25 progresivos que lleguen a ${mainZone}, o un 100 build). Emítelo como un SEGUNDO segmento con role="preset". ${tope} TODO lo demás va en Z1-Z2. No se entra en frío a un esfuerzo de ${mainZone}.`,
    );
  } else if (quiereActivacion === true) {
    parts.push(
      `El main (${mainZone}) pide activación pero NO es de alta intensidad: basta con rematar en unos progresivos cortos que encuentren el ritmo del main, emitidos como segmento con role="preset". El resto va en Z1-Z2.`,
    );
  } else {
    parts.push(
      `El main no declara zona: quédate en Z1-Z2 y no metas activación por tu cuenta — sin saber qué viene detrás, un puente a zona alta es carga que nadie ha pedido.`,
    );
  }
  return parts.join(" ");
}

/** Brief de coherencia para la vuelta a la calma. */
export function cooldownCoherenceBrief(mainZone: string | null): string {
  return isHighIntensityZone(mainZone)
    ? `Va después de una serie principal de alta intensidad (${mainZone}): TODO en Z1, continuo o en tramos largos, para aclarar lactato. Sin material de carga.`
    : `Va después de una serie principal de intensidad moderada (${mainZone ?? "?"}): Z1 suave, sin material de carga.`;
}

/* ========================================================================== */
/* Propuesta                                                                   */
/* ========================================================================== */

export interface SwimWarmupProposal {
  /** Id estable dentro de la respuesta (para que la card sepa cuál acepta). */
  id: string;
  /** Brief de forma que la generó (la card lo pinta como etiqueta). */
  variant: string;
  variantLabel: string;
  /** Nombre sugerido para guardarla como plantilla. */
  name: string;
  segments: SwimBlockProposal["segments"];
  structure: WorkoutStructure;
  /** Notación legible (lo que se guarda como `custom_description`). */
  text: string;
  totalVolumeM: number;
  rationale: string;
  signature: string;
  warnings: string[];
  citations: Citation[];
  /**
   * La doctrina EJECUTADA sobre esta propuesta (piso de 400 m, activación según
   * la zona del principal, tope de activaciones, orden). No es decorado: es lo
   * único que distingue "el prompt se lo pidió" de "la pieza lo cumple".
   */
  comprobaciones: Comprobacion[];
}

export type WarmupProposalsStatus = "ok" | "faltan_metros";

export interface SwimWarmupProposalsResult {
  status: WarmupProposalsStatus;
  kind: WarmupKind;
  /** Solo si `status === "faltan_metros"`: lo que el agente debe preguntar. */
  question?: string;
  /** Metros usados (los que dio el coach). Null si faltan. */
  metersM: number | null;
  poolLengthM: number;
  mainZone: string | null;
  mainVolumeM: number;
  proposals: SwimWarmupProposal[];
  warnings: string[];
  /** Coste de la TANDA (2-3 llamadas). Null si no se pudo medir ninguna. */
  coste?: CosteAgregado | null;
  /** Milisegundos de la tanda, medidos AQUÍ (las llamadas van en paralelo). */
  latenciaMs?: number;
}

export interface SwimWarmupParams {
  kind?: WarmupKind;
  /** Metros pedidos por el coach. Sin esto → `faltan_metros`. */
  meters_m?: number | null;
  /** Texto libre del coach donde puede venir el metraje ("de unos 600"). */
  instruction?: string | null;
  /** Zona de la serie principal del entreno para el que se calienta. */
  mainZone: string | null;
  /** Volumen (m) del entreno principal (solo informativo/pista). */
  mainVolumeM?: number;
  level_n?: number;
  pool_length_m?: number;
  equipment_available?: SwimEquipment[];
  methodologyCode?: string;
  /** Cuántas propuestas variadas (2-3). Default 3. */
  count?: number;
  /**
   * Esta pieza es la variante CORTA o LARGA de su peldaño, y se sale de la banda
   * a propósito. Se le pasa tal cual al juez para que el aviso de tamaño salga
   * informativo («se sale de tu banda normal, y es a propósito») en vez de como
   * un reproche. Sin esto, TODA variante larga saldría marcada «fuera de banda»
   * — que es justo lo que él pidió que dejara de pasar («incluso más de 2.100»).
   */
  bandaSuperada?: DeclaracionDeBanda | null;
  /**
   * Instrucción de TAMAÑO para el modelo (la que trae la variante). Va aparte
   * del brief de FORMA porque son dos ejes distintos: la forma la elige
   * `WARMUP_VARIANT_BRIEFS` y el volumen, la variante.
   */
  notaDeVariante?: string | null;
  /**
   * Tope ABSOLUTO de metros de activación. Ver `warmupCoherenceBrief`: sin él, la
   * activación crece con el tamaño de la pieza, que es justo lo que la evidencia
   * desaconseja para una variante larga.
   */
  topeActivacionM?: number | null;
  /** Firmas de calentamientos anteriores del coach (anti-repetición). */
  avoid_signatures?: string[];
  /** Objetivo del catálogo para el RAG/estilo. Default "mantenimiento". */
  objective_code?: string;
}

export interface WarmupProposalDeps {
  /** Inyectable en tests: por defecto, el generador de bloques real. */
  generateBlock?: (
    supabase: Db,
    params: SwimBlockParams,
    opts?: {
      timeoutMs?: number;
      modelId?: string;
      usageTool?: string;
      usageUserId?: string | null;
      usageMetadata?: Record<string, unknown> | null;
    },
  ) => Promise<SwimBlockProposal>;
  /** Inyectable en tests: fuente de aleatoriedad de la rotación de briefs. */
  rng?: () => number;
  /** Tool que originó la llamada, para el registro de gasto. */
  usageTool?: string;
  /**
   * Fuerza un modelo concreto (`gpt-5.6-terra` en los harnesses).
   *
   * NO estaba, y era la primera razón por la que este camino no se podía
   * probar en vivo contra un modelo elegido: `generateSwimBlock` acepta
   * `modelId` desde siempre, pero aquí no había por dónde pasárselo.
   */
  modelId?: string;
  /**
   * Usuario al que imputar el gasto. Imprescindible desde `scripts/eval/`:
   * sin contexto de request, `recordAiUsage` se rinde en silencio y la
   * generación no deja rastro en `ai_usage`.
   */
  usageUserId?: string | null;
  /** Metadatos para `ai_usage.metadata` (p.ej. `{ run_id }`), y así poder leer el coste. */
  usageMetadata?: Record<string, unknown> | null;
}

/**
 * Timeout por propuesta. Más holgado que el default del generador (90 s):
 * medido en real, una pieza de calentamiento con gpt-5 tarda 80-120 s y con 90 s
 * se abortaba una de cada tres. Como las tres van EN PARALELO, el coste de
 * esperar es el de la más lenta, no la suma.
 */
const WARMUP_TIMEOUT_MS = 150_000;

/** Nombre por defecto de la plantilla propuesta. */
function proposalName(kind: WarmupKind, meters: number, label: string): string {
  const base = kind === "warmup" ? "Calentamiento" : "Vuelta a la calma";
  return `${base} natación ${meters} m · ${label}`;
}

/**
 * Tolerancia (m) del metraje pedido: el redondeo a piscina puede mover el
 * total. Mismo criterio que el invariante de volumen de la transformación.
 */
export function metersToleranceM(metersM: number, poolLengthM: number): number {
  const pool = poolLengthM === 50 ? 50 : 25;
  return Math.max(pool, Math.round(metersM * 0.05));
}

/**
 * Propone 2-3 calentamientos (o vueltas a la calma) VARIADOS y coherentes con
 * el entreno principal. Ver doc del módulo.
 *
 * Si no hay metros → `status:"faltan_metros"` + `question`, SIN generar nada.
 */
export async function proposeSwimWarmups(
  supabase: Db,
  params: SwimWarmupParams,
  deps: WarmupProposalDeps = {},
): Promise<SwimWarmupProposalsResult> {
  const kind: WarmupKind = params.kind ?? "warmup";
  const poolLengthM = params.pool_length_m ?? 25;
  const levelN = params.level_n ?? 5;
  const mainVolumeM = params.mainVolumeM ?? 0;

  // ── Metros: del parámetro explícito o del texto del coach. NUNCA inventados ──
  const metersM =
    params.meters_m && params.meters_m > 0
      ? params.meters_m
      : extractMetersFromText(params.instruction);

  if (!metersM) {
    return {
      status: "faltan_metros",
      kind,
      question: missingMetersQuestion(kind, mainVolumeM || undefined),
      metersM: null,
      poolLengthM,
      mainZone: params.mainZone,
      mainVolumeM,
      proposals: [],
      warnings: [],
    };
  }

  const count = Math.max(2, Math.min(3, params.count ?? 3));
  const briefs = pickVariantBriefs(kind, count, deps.rng);
  const generateBlock = deps.generateBlock ?? generateSwimBlock;
  const coherence =
    kind === "warmup"
      ? warmupCoherenceBrief(
          params.mainZone,
          levelN,
          mainVolumeM || undefined,
          params.topeActivacionM,
        )
      : cooldownCoherenceBrief(params.mainZone);

  // El catálogo del entrenador manda sobre cualquier doctrina genérica: si
  // tiene piezas suyas para este rol y nivel, el copiloto propone en su idioma.
  const estiloCoach = await coachPiecesStyleBrief(supabase, kind, levelN).catch(() => null);

  const proposals: SwimWarmupProposal[] = [];
  const warnings: string[] = [];
  const tolerance = metersToleranceM(metersM, poolLengthM);

  // El PISO se comprueba también sobre lo PEDIDO, no solo sobre lo generado: si
  // el coach (o el agente en su nombre) pide 300 m, ninguna propuesta podrá
  // cumplir el piso de su metodología y conviene decirlo ANTES de gastar tres
  // llamadas al modelo, no después.
  if (kind === "warmup" && metersM < WARMUP_VOLUME_FLOOR_M) {
    warnings.push(
      `Se han pedido ${metersM} m, por debajo del piso de ${WARMUP_VOLUME_FLOOR_M} m de su metodología (umbral-natacion-z4.md §5): las propuestas saldrán cortas por construcción.`,
    );
  }
  const banda =
    kind === "warmup" ? bandaDeCalentamiento(mainVolumeM, SWIM_WARMUP_SCALING) : null;

  const notesFor = (brief: WarmupVariantBrief) =>
    [
      coherence,
      ...(estiloCoach ? [estiloCoach] : []),
      brief.brief,
      // El eje de TAMAÑO va aparte del de FORMA: son dos cosas distintas y
      // mezclarlas en una sola nota hace que el modelo obedezca una y olvide la
      // otra. Solo aparece cuando la variante lo pide.
      ...(params.notaDeVariante ? [params.notaDeVariante] : []),
      `El metraje TOTAL de esta pieza es ${metersM} m: es el que ha pedido el entrenador, respétalo (solo se admite el redondeo a la piscina de ${poolLengthM} m).`,
      "Tiene que ser DISTINTO de las otras propuestas de esta tanda: otra estructura, otro material, otros estilos.",
    ].join(" ");

  // EN PARALELO, no en cadena. Medido en real: en secuencia, tres piezas con
  // gpt-5 tardaban ~250 s (inservible en un chat) y la tercera llegaba a
  // abortar por timeout. El coste de paralelizar es que el `avoid_signatures`
  // no puede encadenarse entre las tres (cada una sale sin saber de las otras);
  // se asume porque la palanca FUERTE de variedad no es esa lista sino el BRIEF
  // de forma, que sí es distinto por propuesta, y porque las colisiones que
  // queden se cazan igual con la deduplicación por firma de abajo.
  const t0 = Date.now();
  const settled = await Promise.allSettled(
    briefs.map((brief) =>
      generateBlock(
        supabase,
        {
          role: kind,
          // Para warmup/cooldown el generador ya fuerza zona suave; se le pasa la
          // zona del MAIN para que el RAG y los ejemplos vayan a la doctrina de
          // ESE esfuerzo, no a una genérica.
          zone_code: params.mainZone ?? "Z2",
          objective_code: params.objective_code ?? "mantenimiento",
          level_n: levelN,
          pool_length_m: poolLengthM === 50 ? 50 : 25,
          total_volume_m: metersM,
          equipment_available: params.equipment_available,
          avoid_signatures: [...(params.avoid_signatures ?? [])],
          notes: notesFor(brief),
          methodologyCode: params.methodologyCode,
        },
        {
          timeoutMs: WARMUP_TIMEOUT_MS,
          usageTool: deps.usageTool ?? "propose_swim_warmups",
          modelId: deps.modelId,
          usageUserId: deps.usageUserId,
          usageMetadata: deps.usageMetadata,
        },
      ),
    ),
  );

  // Firmas ya vistas: las que trae el coach de llamadas anteriores + las de
  // esta tanda, para no entregar dos piezas iguales.
  const seen = new Set(params.avoid_signatures ?? []);

  for (let i = 0; i < briefs.length; i++) {
    const brief = briefs[i];
    const outcome = settled[i];
    if (outcome.status === "rejected") {
      const err = outcome.reason;
      // Las variantes se piden en paralelo y cada una puede caerse por su
      // cuenta, así que aquí se acumula un aviso por variante fallida. Con la
      // cuenta sin saldo se caían TODAS, y el coach veía el mismo párrafo de
      // facturación en inglés repetido tantas veces como variantes pidió.
      warnings.push(
        mensajeYRegistro("swim.warmup_proposals", err, {
          queIntentaba: `No se pudo generar la variante "${brief.label}"`,
          contexto: { variante: brief.label },
        }),
      );
      continue;
    }
    const block = outcome.value;

    const signature = block.signature || blockSignature(block.segments);
    if (seen.has(signature)) {
      // Variedad REAL: si a pesar del brief sale la misma pieza, se descarta y
      // se avisa — antes que entregar dos iguales.
      warnings.push(
        `Se descartó una propuesta repetida (variante "${brief.label}"): salió idéntica a otra de esta tanda.`,
      );
      continue;
    }
    seen.add(signature);

    const blockWarnings = [...block.warnings];
    const off = Math.abs(block.total_volume_m - metersM);
    if (off > tolerance) {
      blockWarnings.push(
        `Metraje ${block.total_volume_m} m frente a los ${metersM} m pedidos (tolerancia ±${tolerance} m): revísalo antes de guardar.`,
      );
    }

    // ── LA DOCTRINA, EJECUTADA SOBRE LA SALIDA ─────────────────────────────
    // Hasta aquí, la regla de activación y el piso solo VIAJABAN EN EL PROMPT
    // (`warmupCoherenceBrief`). Contárselo al modelo no es comprobarlo: una
    // pieza con activación para un main de Z1 salía sin un solo aviso. Ahora se
    // mide lo que ha devuelto, con los mismos parámetros de `warmup-doctrine.ts`
    // que usa el resolutor al servir las piezas suyas.
    //
    // Se AVISA, no se corrige: en natación la pieza la escribe el generador
    // entera y recortarle una serie aquí sería reescribir una prescripción a
    // medias. En bici/carrera, donde los tramos vienen separados por papel, la
    // de Z1 sí se cae (ver `lib/ai/bike/warmup-proposals.ts`).
    const { comprobaciones, avisos } = comprobarCalentamiento({
      disciplineCode: "natacion",
      measure: "meters",
      mainZone: params.mainZone,
      series: seriesDesdeSegmentosNatacion(block.segments),
      totalCantidad: block.total_volume_m || null,
      objetivo: metersM,
      banda: banda ? { min: banda.min, max: banda.max } : null,
      notaDeBanda: notaDeRatioEnDisputa("natacion"),
      bandaSuperada: params.bandaSuperada ?? null,
    });
    blockWarnings.push(...avisos);

    proposals.push({
      id: `${kind}_${brief.id}`,
      variant: brief.id,
      variantLabel: brief.label,
      name: proposalName(kind, block.total_volume_m || metersM, brief.label),
      segments: block.segments,
      structure: block.structure,
      text: stringifyStructure(block.structure, "natacion"),
      totalVolumeM: block.total_volume_m,
      rationale: block.rationale,
      signature,
      warnings: blockWarnings,
      citations: block.citations,
      comprobaciones,
    });
  }

  if (proposals.length === 0) {
    warnings.push("No se pudo generar ninguna propuesta; inténtalo de nuevo.");
  }

  // ── VARIEDAD DE VERDAD: dos piezas que se LEEN igual no son dos piezas ────
  //
  // Cazado en la primera tanda en vivo (run `warmups-82487`, 2026-08-16): los
  // briefs "Estilos mezclados" y "Patada + movilidad" devolvieron la MISMA
  // notación al carácter — `17x25Z1 r=10" + 3x25Z6 r=45"` — y las dos pasaron
  // el filtro de repetidas. No es un fallo del filtro: `blockSignature` incluye
  // `stroke` y `mode`, que SÍ diferían, mientras que `stringifyStructure` no
  // los emite. O sea, la diferencia existe en el dato y se pierde en lo que el
  // entrenador lee.
  //
  // NO se descarta ninguna: la diferencia de estilo/material es contenido real
  // y tirarla sería destruir información. Lo que no puede pasar es que se le
  // presenten dos piezas idénticas como si fueran variedad — su corrección
  // explícita fue *"si lo haces como dices se volvería muy monótono"*.
  const porTexto = new Map<string, string[]>();
  for (const p of proposals) {
    const clave = p.text.replace(/\s+/g, " ").trim().toLowerCase();
    porTexto.set(clave, [...(porTexto.get(clave) ?? []), p.variantLabel]);
  }
  for (const [, labels] of porTexto) {
    if (labels.length < 2) continue;
    warnings.push(
      `Estas propuestas se LEEN idénticas aunque el modelo las pensó distintas (${labels.join(
        " / ",
      )}): la diferencia está en el estilo/material, que no aparece en la notación. Como variedad, no cuentan como dos.`,
    );
  }

  return {
    status: "ok",
    kind,
    metersM,
    poolLengthM,
    mainZone: params.mainZone,
    mainVolumeM,
    proposals,
    warnings,
    // El coste sale de las N generaciones, no de una: `sumarCostes` dice
    // cuántas se pudieron medir y cuántas no quedaron apuntadas.
    coste: sumarCostes(settled.map((r) => (r.status === "fulfilled" ? r.value.coste : null))),
    latenciaMs: Date.now() - t0,
  };
}
