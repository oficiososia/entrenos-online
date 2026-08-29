/**
 * BUSCA o GENERA un peldaño (rung) de una celda del catálogo con una dureza
 * (y, opcionalmente, un volumen) concretos.
 *
 * Contexto: cada celda (disciplina × zona × objetivo × nivel) tiene hasta 10
 * peldaños del coach — mismo trabajo en zona, formas distintas, ordenados de
 * más troceado/blando (1) a más continuo/duro (10). `measureHardness`
 * (lib/workouts/hardness.ts) ya sabe MEDIR esa dureza; este módulo resuelve el
 * problema inverso: "necesito un entreno de esta celda con esta dureza (y,
 * si se pide, este volumen)".
 *
 * Protocolo (doctrina-escalera.md):
 *   1. BUSCAR primero en el catálogo real de la celda. Nunca se genera si ya
 *      hay un peldaño (del coach o ya generado antes) que sirve.
 *   2. GENERAR con el LLM (`modelFor("workout_variation")`) si no hay nada
 *      dentro de tolerancia, con la mecánica de LOS HERMANOS + la ley dura
 *      de la doctrina §2 inyectadas como restricciones duras del prompt.
 *   3. MEDIR lo generado (parser → measureHardness) y VERIFICAR dureza +
 *      volumen + ley dura. Reintenta ajustando el prompt con el error medido;
 *      si agota los intentos, devuelve el MEJOR intento marcado como
 *      fuera-de-objetivo — nunca lo hace pasar por bueno.
 *   4. Devuelve una PROPUESTA. Cero escrituras en BD.
 *
 * ── Volumen: "mismo volumen que los hermanos" es el caso MAYORITARIO, no ley
 * absoluta (corrección del coach, 2026-08-02: "puede cambiar algo el volumen
 * si el entrenador quiere subir en repes cortas"). Hay una tercera mecánica
 * real en su catálogo — la R3 del histórico, "+~20% por peldaño" — donde el
 * TRABAJO crece y el resto de la forma se mantiene: ciclismo/Z7/mantenimiento
 * `4x40"Z7 R'=3'` → `4x50"Z7 R'=3'` (descanso FIJO, el trabajo sube) y
 * ciclismo/Z4/N10 `16x1' R'=1'` → `15x2' R'=2'` (16' a 30' en zona). Por eso
 * `volumen` es un parámetro explícito: por defecto `{modo:'igual'}` mantiene
 * el volumen del ancla (los hermanos / `workout_blocks.zone_volume_*`); con
 * `{modo:'objetivo', valor}` el caller pide un volumen distinto y TODO el
 * pipeline (búsqueda, prompt, verificación) apunta a ESE valor, no al ancla.
 *
 * ── Ley dura verificada estructuralmente (subset comprobable de doctrina §2):
 *   - <30 repeticiones SIEMPRE (summarizeWorkload().total_reps).
 *   - Tope de tramo continuo por zona×disciplina (tabla de la doctrina; bici
 *     Z4 distingue llano/puerto por el `modifier` del target — "el contexto
 *     manda", doctrina §2.1).
 *   - La dimensión (s vs m) debe ser la del ancla.
 * El resto de la ley dura (descanso acoplado creciente con la pieza, jamás
 * ritmo embebido) se impone como restricción del PROMPT pero no se valida
 * estructuralmente aquí: son propiedades de FORMA sin una comprobación
 * numérica limpia sobre un único peldaño suelto (a diferencia del recorrido
 * de una escalera completa, que sí lo valida scripts/eval/hardness-validate.ts).
 * Si se detectan violaciones sistemáticas en producción, promocionar a
 * validador de código es el siguiente paso natural.
 *
 * ── La SIEMBRA en BD no vive aquí: este módulo NUNCA escribe. Quien guarda
 * una propuesta (lib/ai/alternative-tools.ts) la cuelga con el modelo de la
 * migración 20260804193000: `variation_index NULL` + `parent_workout_id` =
 * el peldaño semilla + `source='llm_variation'` — una alternativa COLGADA
 * que no ocupa índice de la espina (los 1..10 son del coach) hasta que el
 * coach la promociona. (El plan viejo de "variation_index a partir de 11"
 * quedó descartado con ese modelo.)
 */

import { generateObject } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import type { Database } from "@/lib/database.types";
import { topeContinuidadZ1 } from "@/lib/periodization/doctrina-z1";
import type { BaseFunction } from "@/lib/periodization/session-objective";
import {
  measureHardness,
  DEFAULT_HARDNESS_WEIGHTS,
  type HardnessMetrics,
} from "@/lib/workouts/hardness";
import { classifyProgressionMechanic } from "@/lib/workouts/hardness-metrics";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;
type Unit = "s" | "m";

/* ========================================================================== */
/* Tipos públicos                                                             */
/* ========================================================================== */

/**
 * Coordenada de celda. Nombres alineados con el resto del catálogo
 * (`CellCoord` en lib/library/catalog-cell-core.ts, `ColumnParams`/`LadderParams`
 * en lib/ai/catalog-generators.ts) para que una celda se identifique igual en
 * todo el codebase.
 */
export interface RungCoordinate {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
}

/** Subconjunto de la coordenada que necesita la ley dura (disciplina + zona). */
type DisciplineZone = Pick<RungCoordinate, "discipline_code" | "zone_code">;

/**
 * Petición de volumen en zona. `valor` (si se da) va en la unidad DOMINANTE
 * de la celda — segundos si es un entreno de tiempo, metros si es de
 * distancia; la misma unidad que devuelve `measureHardness(...).unit`. El
 * módulo la deriva de los hermanos / `workout_blocks.zone_volume_*`, así que
 * el caller no necesita adivinarla si no la conoce de antemano.
 */
export interface RungVolumeRequest {
  /**
   * 'igual' (default): mantiene el volumen en zona de la celda — el caso
   * MAYORITARIO del Excel del coach.
   * 'objetivo': apunta al `valor` dado en vez del ancla (mecánica "volumen",
   * ver `deriveMechanic`) — el coach SÍ hace esto (R3 del histórico).
   */
  modo: "igual" | "objetivo";
  /** Requerido si modo='objetivo'. Debe ser > 0. */
  valor?: number;
}

export interface FindOrGenerateRungParams extends RungCoordinate {
  /** Dureza objetivo ∈ [0,1] (ver measureHardness().hardness). */
  durezaObjetivo: number;
  /** Tolerancia ± sobre durezaObjetivo. Default `DEFAULT_HARDNESS_TOLERANCE`. */
  tolerancia?: number;
  /** Volumen en zona pedido. Default `{ modo: 'igual' }`. */
  volumen?: RungVolumeRequest;
  /**
   * Tolerancia RELATIVA de volumen para buscar y verificar. Default
   * `DEFAULT_VOLUME_TOLERANCE_RATIO` (5%). `generate_workout_alternative`
   * pide 3% ("volumen igual ±3%"): más estricto que el default de celda.
   */
  volumeToleranceRatio?: number;
  /**
   * Workouts que la BÚSQUEDA de reutilización debe ignorar. El caso real:
   * "hazme una alternativa a ESTE peldaño" — el peldaño semilla cumple su
   * propia dureza/volumen por definición y sin excluirlo la búsqueda lo
   * devolvería siempre. Siguen contando para mecánica y referencias de estilo.
   */
  excludeWorkoutIds?: readonly number[];
  /** Ancla el estilo/RAG a una metodología activa (coherencia con catalog-generators.ts; hoy sin uso, reservado). */
  methodologyCode?: string;
}

/**
 * Mecánica dominante de una celda, derivada del recorrido de sus hermanos
 * (ver `deriveMechanic`). Cuatro palancas reales del coach + el caso sin
 * señal:
 * - `densidad`      — mueve el descanso (estrangula/da aire).
 * - `consolidacion` — junta/parte piezas (nº y tamaño de repeticiones).
 * - `volumen`       — cambia el TRABAJO total en zona (R3 del histórico).
 * - `mixta`         — varias palancas se mueven a la vez.
 * - `PLANA`         — los hermanos no muestran recorrido en ninguna dimensión
 *                     (celda con <2 peldaños medibles, o degenerada).
 */
export type RungMechanic = "densidad" | "consolidacion" | "volumen" | "mixta" | "PLANA";

/** Métrica mínima de un hermano necesaria para derivar la mecánica de su celda. */
export interface RungSiblingMetric {
  /** `workouts.variation_index` (el nº de peldaño, 1 = más fraccionado). */
  variationIndex: number;
  metrics: HardnessMetrics;
}

/** Resultado de comprobar la ley dura estructural sobre una pieza generada. */
export interface HardLawCheck {
  /** Vacío si cumple. Cada entrada es una violación concreta y legible. */
  violations: string[];
}

export interface RungProposal {
  origen: "catalogo" | "generado";
  /** Solo cuando origen='catalogo': el `workouts.id` reutilizado. */
  workoutId?: number;
  texto: string;
  structure: WorkoutStructure;
  metrics: HardnessMetrics;
  /** |metrics.hardness - durezaObjetivo|. */
  desviacion: number;
  /**
   * Avisos honestos: fuera-de-objetivo tras agotar reintentos, volumen que no
   * cuadra, ley dura incumplida en el mejor intento, o notas informativas
   * (p.ej. mecánica "volumen" con volumen fijado). Vacío si todo cuadró.
   */
  avisos: string[];
}

/* ========================================================================== */
/* Constantes calibradas (expuestas para poder ajustarlas con datos)          */
/* ========================================================================== */

/**
 * Tolerancia por defecto de dureza. `hardnessToRung` (hardness.ts) reparte
 * [0,1] en 10 peldaños de ~0,111 de ancho cada uno. ±0,08 es ~72% de un
 * peldaño: bastante holgado para no relanzar el LLM por ruido de medición,
 * pero por debajo del ancho de un peldaño entero para no devolver el peldaño
 * VECINO haciéndolo pasar por el pedido. Ajustable por llamada.
 */
export const DEFAULT_HARDNESS_TOLERANCE = 0.08;

/**
 * Tolerancia relativa de volumen en zona. El volumen real se redondea
 * (piscina de 25 m, segundos enteros), así que exigir igualdad exacta
 * rechazaría hermanos válidos por ruido de redondeo; 5% cubre ese redondeo
 * sin dejar pasar un volumen materialmente distinto.
 */
export const DEFAULT_VOLUME_TOLERANCE_RATIO = 0.05;

/**
 * Intentos totales por defecto (1 inicial + reintentos). La misión pide
 * "máx 2-3" reintentos; 3 intentos totales (1+2) es el extremo bajo de ese
 * rango — prioriza coste/latencia; subirlo a 4 (1+3) es un cambio de una
 * constante si el histórico demuestra que hace falta.
 */
export const DEFAULT_MAX_ATTEMPTS = 3;

// El umbral de "apenas se mueve" (0.02) vive en classifyProgressionMechanic
// (lib/workouts/hardness-metrics.ts), que es de donde sale también la columna
// workout_blocks.progression_mechanic — aquí se delega en esa regla.

/**
 * Umbral de cambio de volumen entre el 1er y el ÚLTIMO peldaño que delata la
 * mecánica "volumen" (corrección del coach, 2026-08-02): evidencia real
 * ciclismo/Z7/mantenimiento `4x40"→4x50"` (descanso fijo) y ciclismo/Z4/N10
 * `16x1'→15x2'` (16'→30', +~87%); ambos muy por encima de este umbral, que se
 * fija conservador (~15%) para no confundir ruido de redondeo con progresión.
 */
const VOLUME_MECHANIC_RATIO = 0.15;

/** Doctrina §2.2: "<30 repeticiones SIEMPRE". */
const MAX_REPS = 30;

/**
 * Tope de tramo continuo por disciplina×zona (doctrina §2.1, techos
 * observados). `sClimb` es el tope alternativo en contexto de puerto/cuesta
 * (solo bici Z4: "60' en puerto / 2' en llano — el contexto manda"),
 * detectado vía `hasClimbContext` sobre el `target.modifier` del paso.
 *
 * ── Z4 NADO: la fila que faltaba (añadida 2026-08-15) ───────────────────────
 * `doctrina-escalera.md` §2.1 dejaba Z4 nado en "muestra corta", y este
 * comprobador leyó ese hueco como "sin tope": `continuousCapFor` devolvía
 * `null` y `checkHardLaw` callaba ante un `1x1700Z4` de natación. Pero el hueco
 * era de ESE documento, no del sistema: `docs/metodologias/umbral-natacion-z4.md`
 * §4 («Máximo CONTINUO en umbral — constraint DURA del sistema») sí lo mide, y
 * su regla (a) es literal: *un tramo continuo de Z4 en un main repetible ≤ ~800
 * m* (Nikitakis 2019 sobre `10x200` a CS; el continuo a CS acumula más lactato
 * y 30-40% no completa 30 min). Un «—» en una tabla de doctrina significa NO
 * MEDIDO, no SIN LÍMITE.
 *
 * Lo que ese documento dice y aquí NO se codifica, a propósito: su regla (b),
 * «por encima de ~600 m continuos → fraccionar». Prescribe una ACCIÓN, no un
 * rechazo, y `checkHardLaw` solo tiene canal de rechazo — meterla como
 * violación contradiría el límite duro de 800 del propio documento y dejaría
 * fuera de la ley un tramo que el documento admite. Si hace falta que se vea,
 * lo que falta es un canal de AVISO, y esa es una decisión del entrenador.
 * Medido el 2026-08-15 sobre los 22 peldaños de natación·Z4 del catálogo
 * medibles en metros: **0** caen entre 600 y 800 m, así que hoy codificar la
 * regla (b) no cambiaría ni una fila.
 *
 * Lo que sí hay: **10 de esos 22** llevan un tramo continuo POR ENCIMA de 800 m
 * (`975m continuo Z4` … `1900m continuo Z4`, workouts 3563/3566/3568/3569/3570
 * y 3574/3576/3579/3580/3581). Este comprobador solo mira texto GENERADO, así
 * que no los invalida — pero son justo la forma que la regla (a) prohíbe como
 * *main repetible*, y la regla (c) del mismo documento sí admite como
 * TEST/referencia (`T30`, `1x1500`). Cuál de las dos cosas son es una lectura
 * suya, no del validador.
 *
 * Z3 nado sigue sin tope: ningún documento lo mide todavía.
 */
const CONTINUOUS_CAP: Record<
  DisciplineCode,
  Partial<Record<string, { s?: number; sClimb?: number; m?: number; fuente?: string }>>
> = {
  natacion: {
    Z4: { m: 800, fuente: "umbral-natacion-z4.md §4, regla (a)" },
    Z5: { m: 400 },
    Z6: { m: 100 },
    Z7: { m: 100 },
    Z8: { m: 75 },
  },
  ciclismo: {
    Z4: { s: 120, sClimb: 3600 },
    Z5: { s: 900 },
    Z6: { s: 1200 },
    Z7: { s: 50 },
    Z8: { s: 30 },
  },
  carrera: {
    Z4: { m: 15000 },
    Z5: { s: 300 },
    Z6: { m: 400 },
    Z7: { s: 110 },
    Z8: { m: 500 },
  },
};

/* ========================================================================== */
/* Ley dura (helpers puros, exportados para test directo)                    */
/* ========================================================================== */

/**
 * ¿Algún paso lleva un `modifier` de puerto/cuesta? (doctrina §2.1, bici Z4).
 *
 * EXPORTADA (2026-08-16) porque el tope continuo de bici Z4 depende de ella
 * («60' en puerto / 2' en llano — el contexto manda») y quien pregunta por el
 * tope desde fuera —la matriz de una celda— tiene las estructuras de sus
 * peldaños pero no puede reimplementar esta detección sin fabricar la segunda
 * copia de una regla de doctrina.
 */
export function hasClimbContext(structure: WorkoutStructure): boolean {
  let found = false;
  const visit = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children) visit(s.children);
      const mod = s.target?.modifier;
      if (mod && /puerto|cuesta|subida|climb/i.test(mod)) found = true;
    }
  };
  visit(structure.steps ?? []);
  return found;
}

/** El tope de tramo continuo de una zona, con la fuente que lo respalda. */
export interface TopeContinuo {
  /** El tope, en la unidad pedida (`s` o `m`). */
  cap: number;
  /** El documento del que sale. Viaja con el número, nunca por separado. */
  fuente: string;
}

/**
 * EL LECTOR LIMPIO DE `CONTINUOUS_CAP` — el único, y ahora exportado.
 *
 * La fuente viaja con el número porque no todas las filas vienen del mismo
 * sitio: la de Z4 nado es de `umbral-natacion-z4.md` §4 y el resto de
 * `doctrina-escalera.md` §2.1. El mensaje de violación citaba §2.1 para todas —
 * una cita falsa en la mitad de los casos en cuanto se añadió la primera fila
 * de otra procedencia.
 *
 * ── Por qué se exporta (2026-08-16) ─────────────────────────────────────────
 * `lib/library/matriz-celda.ts` medía el techo de pieza de una celda como «el
 * tramo más largo que ÉL escribe aquí», y su propio comentario declaraba que la
 * tabla de doctrina existía pero «su lector no está exportado y desde aquí no se
 * puede consultar». Consecuencia medida: la matriz **nunca podía proponer nada
 * más continuo de lo que él ya había escrito**, aunque la doctrina lo permitiera.
 * En natación·Z4 su tope son 800 m y una celda suya con piezas de hasta 400 se
 * quedaba en 400: la medición se había convertido en techo.
 *
 * Firma con `climbContext` como BOOLEANO y no con la estructura: el contexto de
 * puerto es una propiedad de la CELDA (todos sus peldaños), no del entreno
 * suelto que se esté mirando. Quien tenga una estructura lo deriva con
 * `hasClimbContext`, que también está exportada.
 *
 * ── LA Z1 ENTRA POR ARRIBA, Y POR FUNCIÓN (2026-08-29) ─────────────────────
 * La tabla de aquí empieza en Z4: `continuousCapFor("natacion","Z1","m")`
 * devolvía `null`, o sea «sin tope», y por ahí se coló el `4800m continuo Z1`
 * del N10 — **4× el tirón más largo que el entrenador escribe en dos
 * temporadas** (1.200 m). Su Z1 no lleva un tope único, porque él no firma uno:
 * «un rodaje suave admite más continuo que una sesión con intención». Por eso
 * el tope de Z1 vive en `doctrina-z1.ts`, indexado por FUNCIÓN, y se consulta
 * ANTES que esta tabla. En bici y carrera no hay entrada de Z1 a propósito: el
 * continuo largo es su forma normal (83/87 y 51/51 de sus sesiones fáciles van
 * sin partir), y poner un tope ahí sería el tope de volumen con otro nombre.
 */
export function continuousCapFor(
  disc: DisciplineCode,
  zone: string,
  unit: Unit,
  climbContext = false,
  baseFunction?: BaseFunction | null,
): TopeContinuo | null {
  if (zone.toUpperCase() === "Z1") {
    const z1 = topeContinuidadZ1(disc, unit, baseFunction);
    return z1 ? { cap: z1.cap, fuente: z1.fuente } : null;
  }
  const entry = CONTINUOUS_CAP[disc]?.[zone.toUpperCase()];
  if (!entry) return null;
  const cap =
    unit === "s"
      ? entry.sClimb && climbContext
        ? entry.sClimb
        : (entry.s ?? null)
      : (entry.m ?? null);
  if (cap == null) return null;
  return { cap, fuente: entry.fuente ?? "doctrina §2.1" };
}

/**
 * Comprueba el subconjunto ESTRUCTURALMENTE verificable de la ley dura (§2):
 * repeticiones, tope de tramo continuo, dimensión = la del ancla. Ver nota
 * del docblock del módulo sobre lo que queda fuera (descanso acoplado, ritmo
 * embebido: restricciones de prompt, no de código).
 */
export function checkHardLaw(
  structure: WorkoutStructure,
  metrics: HardnessMetrics,
  coord: DisciplineZone,
  anchorUnit: Unit,
): HardLawCheck {
  const violations: string[] = [];

  const totalReps = summarizeWorkload(structure).total_reps;
  if (totalReps >= MAX_REPS) {
    violations.push(`${totalReps} repeticiones — la ley dura exige <${MAX_REPS} SIEMPRE (doctrina §2.2)`);
  }

  if (metrics.unit && metrics.unit !== anchorUnit) {
    violations.push(`dimensión "${metrics.unit}" no coincide con la del ancla ("${anchorUnit}") — doctrina §2.7`);
  }

  if (metrics.unit) {
    const tope = continuousCapFor(
      coord.discipline_code,
      coord.zone_code,
      metrics.unit,
      hasClimbContext(structure),
    );
    if (tope != null && metrics.longestBoutSeconds > tope.cap) {
      violations.push(
        `tramo continuo de ${metrics.longestBoutSeconds}${metrics.unit} supera el tope de ${tope.cap}${metrics.unit} ` +
          `para ${coord.discipline_code}/${coord.zone_code} (${tope.fuente})`,
      );
    }
  }

  return { violations };
}

/* ========================================================================== */
/* Guardarraíl de MECÁNICA (distancia de repetición legal desde el ancla)      */
/* ========================================================================== */

/**
 * Longitud de piscina por defecto cuando la estructura no la declara (el parser
 * hoy nunca rellena `pool_length_m`). 25 es la piscina estándar del catálogo y
 * la MÁS permisiva: cualquier distancia legal en una piscina de 50 (múltiplo de
 * 50) es también múltiplo de 25, así que asumir 25 nunca rechaza de más un
 * entreno de 50 m. Solo se usa para la comprobación de "múltiplo de piscina" del
 * guardarraíl de mecánica en NATACIÓN.
 */
export const DEFAULT_POOL_LENGTH_M = 25;

/**
 * Distancias de trabajo (en metros) de una estructura: cada `interval` que NO es
 * `rest`, con su `distance_m`. Es la materia prima de la mecánica: el conjunto
 * de "distancias de repetición" de un peldaño. Los descansos NO cuentan (la
 * mecánica no valida el descanso). Se ignoran los pasos en tiempo (`duration_s`):
 * el guardarraíl de mecánica es para celdas de DISTANCIA (ver `checkMechanic`).
 *
 * NO expande los `repeat`: recorre cada nodo `interval` una vez. La mecánica se
 * juzga por el CONJUNTO de distancias distintas (`16x1000` aporta un solo `1000`),
 * no por cuántas veces se repite cada una — quien lo consume deduplica con `Set`.
 */
export function collectWorkDistances(structure: WorkoutStructure): number[] {
  const out: number[] = [];
  const visit = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children) visit(s.children);
      if (s.type === "rest") continue;
      if (typeof s.distance_m === "number" && s.distance_m > 0) out.push(s.distance_m);
    }
  };
  visit(structure.steps ?? []);
  return out;
}

/**
 * Distancias de repetición LEGALES derivadas del ancla (el catálogo real de la
 * celda: coach + ya generado). Una distancia `d` de un peldaño generado es legal
 * si, para ALGUNA distancia `A` del ancla:
 *   (a) `d === A`           — mecánica (a): quitar repeticiones, distancia intacta.
 *   (b) `A % d === 0`       — mecánica (b): PARTIR la serie del ancla en trozos
 *                             enteros y coherentes (mitad/cuarto/…). Ej.: 1000→500
 *                             sí (1000%500=0); 1000→700 NO (1000%700≠0).
 * En NATACIÓN, además, un SPLIT (b) debe ser múltiplo de la longitud de piscina
 * (`poolLengthM`): no se puede nadar 333 m en una piscina de 25/50. La distancia
 * IGUAL (a) no exige el múltiplo — si el coach la usa, es legal por definición.
 *
 * `anchorDistances` es el CONJUNTO de distancias de trabajo del ancla (sin
 * repetir); vacío ⇒ no hay ancla de distancia contra la que medir y `isLegalRepDistance`
 * no puede afirmar nada (devuelve true: no bloquea lo que no puede juzgar).
 */
export function isLegalRepDistance(
  d: number,
  anchorDistances: ReadonlySet<number>,
  isSwim: boolean,
  poolLengthM: number,
): boolean {
  if (anchorDistances.size === 0) return true;
  if (anchorDistances.has(d)) return true; // mecánica (a): distancia intacta
  for (const anchor of anchorDistances) {
    if (anchor % d === 0) {
      // mecánica (b): split entero. En natación, además, múltiplo de piscina.
      if (!isSwim || d % poolLengthM === 0) return true;
    }
  }
  return false;
}

/** Resultado del guardarraíl de mecánica sobre una pieza generada. */
export interface MechanicCheck {
  /** Vacío si toda distancia de repetición deriva legalmente del ancla. */
  violations: string[];
}

/**
 * GUARDARRAÍL DETERMINISTA DE MECÁNICA. Rechaza cualquier distancia de
 * repetición del peldaño generado que no derive legalmente del ancla
 * (ver `isLegalRepDistance`). Es la red que `measureHardness` no tiende: la
 * dureza mide densidad/continuidad y no distingue un `9x700` de un `9x1000` en
 * la misma zona, así que una distancia ILEGAL (700 desde 1000) pasaba el filtro
 * de dureza y llegaba al catálogo (deriva verificada de gpt-5-nano, A/B
 * ab-variation-mini-vs-nano.md).
 *
 * Solo aplica a celdas de DISTANCIA (`anchorUnit === "m"`): partir metros en
 * trozos coherentes es la mecánica (b) del coach. En celdas de TIEMPO, "partir"
 * es continuo (1'30" en cualquier reparto) y no hay una noción de "distancia de
 * repetición ilegal" — se devuelve sin violaciones.
 */
export function checkMechanic(
  structure: WorkoutStructure,
  anchorDistances: ReadonlySet<number>,
  anchorUnit: Unit,
  discipline: DisciplineCode,
  poolLengthM: number = DEFAULT_POOL_LENGTH_M,
): MechanicCheck {
  const violations: string[] = [];
  if (anchorUnit !== "m" || anchorDistances.size === 0) return { violations };

  const isSwim = discipline === "natacion";
  const legalList = [...anchorDistances].sort((a, b) => a - b).join(", ");
  const seen = new Set<number>();
  for (const d of collectWorkDistances(structure)) {
    if (seen.has(d)) continue;
    seen.add(d);
    if (!isLegalRepDistance(d, anchorDistances, isSwim, poolLengthM)) {
      violations.push(
        `distancia de repetición ${d} m no deriva del ancla: no es ninguna de sus distancias ` +
          `[${legalList}] ni un troceo entero de ellas` +
          (isSwim ? ` (múltiplo de piscina ${poolLengthM} m)` : "") +
          ` — mecánica (b) es PARTIR (1000→500 sí, 1000→700 NO), no restar metros`,
      );
    }
  }
  return { violations };
}

/** ¿`measured` está a menos de `toleranceRatio` (relativo) de `target`? */
export function volumeMatches(
  measured: number,
  target: number,
  toleranceRatio: number = DEFAULT_VOLUME_TOLERANCE_RATIO,
): boolean {
  if (target <= 0) return measured === 0;
  return Math.abs(measured - target) / target <= toleranceRatio;
}

/* ========================================================================== */
/* Mecánica de la celda (derivada de los hermanos)                            */
/* ========================================================================== */

/**
 * Deriva la mecánica dominante de una celda a partir del RECORRIDO de sus
 * hermanos — misma regla que `scripts/eval/hardness-validate.ts` para
 * densidad/continuidad (rango máx-mín de cada dimensión; PLANA si ambas
 * rangos < 0,02; domina la que tenga rango >1,5x la otra; si no, "mixta").
 *
 * Añade una CUARTA mecánica, "volumen" (corrección del coach, 2026-08-02):
 * a diferencia de densidad/continuidad, el volumen no se mide por RANGO
 * completo sino comparando el PRIMER y el ÚLTIMO peldaño — igual que la R3
 * del histórico ("+~20% por peldaño") — para no dejar que un hermano
 * intermedio ruidoso tape la señal. Solo se declara "volumen" cuando ADEMÁS
 * densidad y continuidad apenas se mueven (si no, esa celda ya tiene una
 * mecánica de forma real y el volumen que fluctúe de más es secundario).
 */
export function deriveMechanic(siblings: RungSiblingMetric[]): RungMechanic {
  if (siblings.length === 0) return "PLANA";

  const byRung = [...siblings].sort((a, b) => a.variationIndex - b.variationIndex);
  const dens = byRung.map((s) => s.metrics.density);
  const cont = byRung.map((s) => s.metrics.continuity);
  const vols = byRung.map((s) => s.metrics.zoneSeconds);

  // La clasificación densidad/consolidación/mixta/plana es la MISMA regla que
  // persiste `workout_blocks.progression_mechanic` — se delega en el módulo
  // común en vez de reimplementarla. Tener dos copias de una regla de doctrina
  // es justamente el fallo que este proyecto lleva una semana pagando: divergen
  // en silencio y nadie se entera hasta que un plan sale raro.
  const base = classifyProgressionMechanic(dens, cont);

  // Encima de la regla común, la CUARTA palanca que el resto del sistema aún
  // no distingue: el coach a veces deja quietos descanso y fragmentación y
  // sube el TRABAJO (`4x40"R'=3'` → `4x50"R'=3'`; `16x1'` → `15x2'`). Es la R3
  // del histórico. Solo se declara cuando la forma NO se mueve: si ya hay
  // mecánica de forma, el volumen que fluctúe es secundario.
  if (base === "plana") {
    const first = vols[0]!;
    const last = vols[vols.length - 1]!;
    const volumeChangeRatio = first > 0 ? Math.abs(last - first) / first : 0;
    if (volumeChangeRatio > VOLUME_MECHANIC_RATIO) return "volumen";
    return "PLANA";
  }
  return base;
}

/* ========================================================================== */
/* Acceso a catálogo (lecturas propias — sin depender de catalog-cell-core.ts,        */
/* que otro agente está editando ahora mismo)                                 */
/* ========================================================================== */

interface CellIds {
  disciplineId: number;
  zoneId: number;
  objectiveId: number;
  levelId: number;
}

async function resolveCoordinateIds(supabase: Db, coord: RungCoordinate): Promise<CellIds | null> {
  const { data: discRow } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", coord.discipline_code)
    .maybeSingle();
  if (!discRow) return null;

  const [{ data: zoneRow }, { data: objRow }, { data: levelRow }] = await Promise.all([
    supabase.from("zones").select("id").eq("code", coord.zone_code).eq("discipline_id", discRow.id).maybeSingle(),
    supabase.from("objectives").select("id").eq("code", coord.objective_code).maybeSingle(),
    supabase.from("athlete_levels").select("id").eq("n", coord.level_n).maybeSingle(),
  ]);
  if (!zoneRow || !objRow || !levelRow) return null;

  return {
    disciplineId: discRow.id,
    zoneId: zoneRow.id,
    objectiveId: objRow.id,
    levelId: levelRow.id,
  };
}

interface SiblingRow {
  workoutId: number;
  /**
   * Peldaño de la espina (1..10) o NULL si es una alternativa COLGADA
   * (migración 20260804193000). Las colgadas SÍ participan en la BÚSQUEDA
   * (reutilizar antes que regenerar — "el copiloto las encuentra a todas")
   * pero NO en la mecánica de la celda, que es propiedad de la espina.
   */
  variationIndex: number | null;
  description: string;
  structure: WorkoutStructure | null;
  /**
   * `workouts.source IS NULL`.
   *
   * OJO — esto NO es "autoría del coach", aunque el nombre lo sugiera y así se
   * documentó hasta el 2026-08-13. `lib/library/version-lineage.ts` lo midió y
   * lo refutó: de las 3.064 filas con `source` NULL, 90 las sembraron dos
   * migraciones de este repo. NULL nunca quiso decir "suyo"; quiere decir
   * "nadie lo apuntó".
   *
   * Se deja el criterio VIEJO a propósito. Cambiarlo hoy a `isCoachOwn()`
   * empeoraría el desempate: mientras
   * `supabase/migrations/PROPUESTA_NO_APLICADA_workouts_source_backfill.sql`
   * siga sin aplicarse, las 2.974 filas que él SÍ escribió siguen en NULL y
   * pasarían en bloque a contar como "generado". El cambio de criterio va
   * atado a ese backfill, y es decisión del entrenador.
   */
  isCoach: boolean;
}

interface CellRow {
  zoneVolumeSeconds: number | null;
  zoneVolumeMeters: number | null;
  siblings: SiblingRow[];
}

async function fetchCell(supabase: Db, coord: RungCoordinate): Promise<CellRow | null> {
  const ids = await resolveCoordinateIds(supabase, coord);
  if (!ids) return null;

  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, zone_volume_seconds, zone_volume_meters, workouts(id, description, structure, variation_index, source)",
    )
    .eq("discipline_id", ids.disciplineId)
    .eq("zone_id", ids.zoneId)
    .eq("objective_id", ids.objectiveId)
    .eq("level_id", ids.levelId)
    .maybeSingle();
  if (error || !data) return null;

  // El tipado de Supabase para la relación inversa `workouts` (desde
  // workout_blocks) no siempre infiere bien el array anidado con este patrón
  // de select; se valida campo a campo, mismo patrón que
  // lib/planning/workout-selector.ts y scripts/eval/hardness-validate.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = data as any;
  const workoutRows = (Array.isArray(row.workouts) ? row.workouts : []) as Array<{
    id: number;
    description: string | null;
    structure: unknown;
    variation_index: number | null;
    source: string | null;
  }>;

  const siblings: SiblingRow[] = workoutRows
    .map((w) => ({
      workoutId: w.id,
      variationIndex: w.variation_index ?? null,
      description: (w.description ?? "").trim(),
      // Cast directo (no isValidStructure): measureHardness ya es defensivo
      // ante forma inesperada (mismo patrón que hardness-validate.ts) y esto
      // es dato histórico de confianza, no salida fresca del LLM.
      structure: (w.structure ?? null) as WorkoutStructure | null,
      isCoach: w.source == null,
    }))
    // Espina primero por índice; colgadas (índice NULL) al final, por id.
    .sort((a, b) =>
      (a.variationIndex ?? Infinity) - (b.variationIndex ?? Infinity) ||
      a.workoutId - b.workoutId,
    );

  return {
    zoneVolumeSeconds: (row.zone_volume_seconds ?? null) as number | null,
    zoneVolumeMeters: (row.zone_volume_meters ?? null) as number | null,
    siblings,
  };
}

interface SiblingMeasured extends SiblingRow {
  metrics: HardnessMetrics;
}

function measurableSiblings(siblings: SiblingRow[], zoneCode: string): SiblingMeasured[] {
  return siblings
    .map((s) => ({ ...s, metrics: measureHardness(s.structure, { targetZone: zoneCode }) }))
    .filter((s): s is SiblingMeasured => s.metrics.measurable);
}

/* ========================================================================== */
/* Volumen: ancla (de los hermanos) y resolución del volumen pedido           */
/* ========================================================================== */

interface VolumeAnchor {
  amount: number;
  unit: Unit;
}

/**
 * Ancla de volumen de la celda. El canónico `workout_blocks.zone_volume_*`
 * manda SOLO si está en la MISMA unidad que el contenido real de la celda:
 * en carrera el Excel canoniza la coordenada en minutos ("36′") pero los
 * entrenos se escriben en METROS (18x500 → 9000) — anclar a 2160 s ahí hacía
 * que la búsqueda nunca reutilizara (comparaba 2160 s contra 9000 m), que la
 * generación escribiera peldaños en minutos para una celda de metros y que la
 * verificación los diera por buenos (cazado en probe en vivo 2026-08-05,
 * block 18). Con hermanos medibles, su unidad define la de la celda; el
 * canónico en esa unidad es fuente de verdad, el canónico en la OTRA unidad
 * es solo la coordenada del Excel. Sin hermanos medibles, el canónico que
 * exista; la mediana de los hermanos como último recurso (robusta a un
 * hermano suelto mal parseado).
 */
function deriveAnchorVolume(cell: CellRow, measured: SiblingMeasured[]): VolumeAnchor | null {
  const siblingUnit = measured.length > 0 ? measured[0]!.metrics.unit : null;

  if (siblingUnit === "s" && cell.zoneVolumeSeconds != null && cell.zoneVolumeSeconds > 0) {
    return { amount: cell.zoneVolumeSeconds, unit: "s" };
  }
  if (siblingUnit === "m" && cell.zoneVolumeMeters != null && cell.zoneVolumeMeters > 0) {
    return { amount: cell.zoneVolumeMeters, unit: "m" };
  }
  if (siblingUnit) {
    const amounts = measured.map((m) => m.metrics.zoneSeconds).sort((a, b) => a - b);
    return { amount: amounts[Math.floor(amounts.length / 2)]!, unit: siblingUnit };
  }
  if (cell.zoneVolumeSeconds != null && cell.zoneVolumeSeconds > 0) {
    return { amount: cell.zoneVolumeSeconds, unit: "s" };
  }
  if (cell.zoneVolumeMeters != null && cell.zoneVolumeMeters > 0) {
    return { amount: cell.zoneVolumeMeters, unit: "m" };
  }
  return null;
}

/**
 * Resuelve el volumen en zona OBJETIVO para esta llamada: el del ancla si
 * `volumen` no se pasa o pide 'igual'; el `valor` dado (en la unidad del
 * ancla) si pide 'objetivo'. Lanza si no hay ancla (celda sin ningún hermano
 * medible ni `zone_volume_*`: no se puede saber ni el volumen a mantener ni
 * la unidad en la que interpretar un `valor` explícito — una celda así está
 * fuera de alcance de este módulo, ver docblock).
 */
function resolveTargetVolume(request: RungVolumeRequest | undefined, anchor: VolumeAnchor | null): VolumeAnchor {
  if (!request || request.modo === "igual") {
    if (!anchor) {
      throw new Error(
        "findOrGenerateRung: no se pudo derivar el volumen en zona de la celda " +
          "(sin hermanos medibles ni zone_volume_* backfileado).",
      );
    }
    return anchor;
  }
  if (request.valor == null || !(request.valor > 0)) {
    throw new Error("findOrGenerateRung: volumen.modo='objetivo' requiere volumen.valor > 0.");
  }
  if (!anchor) {
    throw new Error(
      "findOrGenerateRung: no se pudo derivar la unidad de la celda (sin hermanos medibles); " +
        "no se puede interpretar volumen.valor sin saber si es segundos o metros.",
    );
  }
  return { amount: request.valor, unit: anchor.unit };
}

/* ========================================================================== */
/* 1. BUSCAR primero                                                          */
/* ========================================================================== */

interface CatalogCandidate {
  sibling: SiblingMeasured;
  desviacion: number;
}

/**
 * Busca el hermano existente (coach o ya generado) cuya dureza esté más
 * cerca del objetivo, filtrando primero por volumen (debe cuadrar con
 * `targetVolume`) y dureza dentro de tolerancia. Desempate: gana SIEMPRE el
 * del coach (`isCoach`) sobre uno generado a igual distancia.
 */
function searchCatalog(
  measured: SiblingMeasured[],
  durezaObjetivo: number,
  tolerancia: number,
  targetVolume: VolumeAnchor,
  volumeToleranceRatio: number = DEFAULT_VOLUME_TOLERANCE_RATIO,
): CatalogCandidate | null {
  const candidates = measured
    .filter((m) => volumeMatches(m.metrics.zoneSeconds, targetVolume.amount, volumeToleranceRatio))
    .map((sibling) => ({ sibling, desviacion: Math.abs(sibling.metrics.hardness - durezaObjetivo) }))
    .filter((c) => c.desviacion <= tolerancia);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (Math.abs(a.desviacion - b.desviacion) > 1e-9) return a.desviacion - b.desviacion;
    const aCoach = a.sibling.isCoach ? 0 : 1;
    const bCoach = b.sibling.isCoach ? 0 : 1;
    return aCoach - bCoach;
  });

  return candidates[0]!;
}

/* ========================================================================== */
/* 2. GENERAR — prompt                                                        */
/* ========================================================================== */

const RungOutputSchema = z.object({
  text: z.string().min(1).max(400),
  // Requerido, no .optional(): el modo estricto de structured outputs de
  // OpenAI exige TODAS las propiedades en `required` y rechaza el esquema
  // entero si falta una — un .optional() aquí rompe la llamada con
  // "Missing 'rationale'" antes de generar nada (cazado en probe en vivo
  // 2026-08-05; los tests no lo ven porque mockean el LLM). El prompt ya
  // pide siempre "un rationale de 1 frase".
  rationale: z.string().max(400),
});

function formatAmount(amount: number, unit: Unit): string {
  return `${Math.round(amount)}${unit === "m" ? " m" : " s"}`;
}

const MECHANIC_GUIDANCE: Record<RungMechanic, string> = {
  densidad:
    "Esta celda progresa por DENSIDAD: mueve el DESCANSO (estrangúlalo para subir dureza, dale aire para bajarla). No cambies el trabajo por pieza ni el número de repeticiones.",
  consolidacion:
    "Esta celda progresa por CONSOLIDACIÓN: junta piezas (menos repeticiones, más largas) para subir dureza, o pártelas (más repeticiones, más cortas) para bajarla. No cambies el descanso en la misma proporción.",
  volumen:
    "Esta celda progresa por VOLUMEN (mecánica real del coach, R3 del histórico: +~20% por peldaño): cambia el TRABAJO total en zona (más/menos repeticiones o más/menos distancia/duración por pieza), manteniendo el patrón de descanso de los hermanos.",
  mixta:
    "Esta celda combina palancas: puedes tocar tanto el descanso como el tamaño/número de piezas, lo que mejor te sirva para cuadrar la dureza.",
  PLANA:
    "Los hermanos de esta celda no muestran un patrón de progresión claro. Prioriza tocar la CONTINUIDAD (juntar/partir piezas): es la que más pesa en cómo el coach percibe la dureza (0,7 de la mezcla, ver más abajo).",
};

const RUNG_SYSTEM = `Eres un entrenador de triatlón experto. Generas UN peldaño nuevo dentro de una celda YA EXISTENTE del catálogo (misma zona, mismo objetivo, mismo nivel): una pieza más de su escalera de dificultad, con la dureza y el volumen que se te piden.

NOTACIÓN (formato abreviado del coach, respétalo EXACTAMENTE):
- "4x500Z4 r=1'" = 4 repeticiones de 500m en Z4, recupero 1 minuto.
- Repeticiones anidadas: "2x(3x200Z6 r=100Z1)R=200Z1".
- Usa ' para minutos y " para segundos (ej. 1'30" = 90s). "c/45"" = salida cada 45s (natación). "PZ6" = potencia zona 6 (ciclismo).
- Distingue r= (recupero intra-repetición) de R= (recupero de serie).
- Incluye SIEMPRE el prefijo "Nx", incluso para una sola pieza continua (ej. "1x20'Z4", no "20'Z4").

LEY DURA (doctrina §2 — no negociable, se verifica después de generar):
- Menos de 30 repeticiones SIEMPRE.
- No superes el tope de tramo continuo en zona que se te da en la tarea.
- La dimensión (metros vs minutos/segundos) es la del ancla que se te da: no la cambies.
- El peldaño es ZONA-RELATIVO: nunca metas un ritmo/pace concreto, solo la zona.
- La ZONA y el OBJETIVO se mantienen fijos: no los cambies.

MECÁNICA DE LA DISTANCIA (celdas de metros — se verifica después de generar):
Tienes DOS palancas para cambiar la distancia de repetición, y solo dos:
  (a) QUITAR/AÑADIR repeticiones enteras, con la MISMA distancia por serie (16x1000 → 9x1000).
  (b) PARTIR la serie del ancla en trozos COHERENTES: mitad, cuarto, quinto… — un
      divisor ENTERO de una distancia del ancla, y en natación además múltiplo de
      la piscina. 1000 → 500 SÍ (1000/2). 1000 → 250 SÍ (1000/4). 1000 → 700 NO
      (700 no divide 1000: no sale de partir nada). (b) es PARTIR, NUNCA restar metros.

ESTILO (doctrina §4, "el coach edita una isla"): parte de los hermanos que se
te dan como referencia y cambia SOLO lo necesario para tocar dureza/volumen.
No reinventes la sesión ni cambies su estilo de notación.

Devuelve SOLO el bloque principal (nada de calentamiento ni vuelta a la calma) + un rationale de 1 frase.`;

function buildRungPrompt(
  params: FindOrGenerateRungParams,
  mechanic: RungMechanic,
  targetVolume: VolumeAnchor,
  references: SiblingMeasured[],
  feedback: string | null,
  anchorDistances: ReadonlySet<number>,
): string {
  const referencesSection =
    references.length === 0
      ? "(sin hermanos parseables en esta celda — usa la notación estándar del coach)"
      : references
          .map(
            (r) =>
              `- ${r.variationIndex != null ? `Peldaño ${r.variationIndex}` : "Alternativa colgada"} (${r.isCoach ? "coach" : "generado"}, dureza ${r.metrics.hardness.toFixed(2)}, volumen ${formatAmount(r.metrics.zoneSeconds, r.metrics.unit ?? targetVolume.unit)}): "${r.description}"`,
          )
          .join("\n");

  let prompt = `## Celda
- Disciplina: ${params.discipline_code} · Zona: ${params.zone_code} (fija) · Objetivo: ${params.objective_code} · Nivel: N${params.level_n}

## Hermanos de esta celda (referencia de estilo — edita UNA isla)
${referencesSection}

## Mecánica de esta celda
${MECHANIC_GUIDANCE[mechanic]}

## Lo que se pide
- Dureza objetivo: ${params.durezaObjetivo.toFixed(2)} en escala [0,1]. dureza = ${DEFAULT_HARDNESS_WEIGHTS.density}·densidad + ${DEFAULT_HARDNESS_WEIGHTS.continuity}·continuidad (pesa MÁS juntar piezas [continuidad] que recortar descanso [densidad]).
- Volumen en zona objetivo: ${formatAmount(targetVolume.amount, targetVolume.unit)} EXACTOS (${targetVolume.unit === "m" ? "distancia" : "tiempo"} — usa esa dimensión).
`;

  if (targetVolume.unit === "m" && anchorDistances.size > 0) {
    const anchorList = [...anchorDistances].sort((a, b) => a - b).join(", ");
    prompt += `- Distancias del ancla: [${anchorList}] m. La distancia por serie que uses debe ser UNA de ellas, o un troceo ENTERO de una de ellas (divisor exacto${params.discipline_code === "natacion" ? ", y múltiplo de la piscina" : ""}). NO inventes una distancia intermedia (ej.: desde 1000, usa 1000/500/250/200, NUNCA 700).\n`;
  }

  if (feedback) {
    prompt += `\n## Tu intento anterior no cuadró — corrígelo\n${feedback}\n`;
  }

  prompt += `\n## Tarea\nGenera el texto del peldaño + un rationale de 1 frase.`;
  return prompt;
}

/* ========================================================================== */
/* 3. MEDIR Y VERIFICAR                                                       */
/* ========================================================================== */

interface VerifyOutcome {
  structure: WorkoutStructure;
  metrics: HardnessMetrics;
  desviacion: number;
  volumeOk: boolean;
  lawViolations: string[];
  mechanicViolations: string[];
  ok: boolean;
}

/**
 * Contexto de mecánica para la verificación de un intento: el conjunto de
 * distancias de trabajo del ANCLA (catálogo real de la celda) y la longitud de
 * piscina. Vacío `anchorDistances` (celda de tiempo o sin distancias de trabajo)
 * ⇒ el guardarraíl de mecánica no bloquea nada.
 */
interface MechanicContext {
  anchorDistances: ReadonlySet<number>;
  poolLengthM: number;
}

type VerifyResult = { outcome: VerifyOutcome; feedback: string } | { parseError: string };

function verifyAttempt(
  text: string,
  coord: RungCoordinate,
  durezaObjetivo: number,
  tolerancia: number,
  targetVolume: VolumeAnchor,
  mechanicCtx: MechanicContext,
  volumeToleranceRatio: number = DEFAULT_VOLUME_TOLERANCE_RATIO,
): VerifyResult {
  const parsed = parseWorkoutDescription(text, coord.discipline_code);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return { parseError: `No se pudo interpretar "${text}" (status=${parsed.status}). Usa la notación estándar exacta.` };
  }

  const structure = parsed.structure;
  const metrics = measureHardness(structure, { targetZone: coord.zone_code });
  if (!metrics.measurable || !metrics.unit) {
    return {
      parseError: `"${text}" se parseó pero no se pudo medir su dureza (sin trabajo medible en zona ${coord.zone_code}).`,
    };
  }

  const desviacion = Math.abs(metrics.hardness - durezaObjetivo);
  const volumeOk = volumeMatches(metrics.zoneSeconds, targetVolume.amount, volumeToleranceRatio);
  const law = checkHardLaw(structure, metrics, coord, targetVolume.unit);
  // Guardarraíl de mecánica: ninguna distancia de repetición ilegal (no derivada
  // del ancla). measureHardness no lo ve — un 9x700 y un 9x1000 miden dureza
  // parecida — así que sin esta comprobación la deriva pasaría el filtro.
  const mechanic = checkMechanic(
    structure,
    mechanicCtx.anchorDistances,
    targetVolume.unit,
    coord.discipline_code,
    mechanicCtx.poolLengthM,
  );
  const ok =
    desviacion <= tolerancia && volumeOk && law.violations.length === 0 && mechanic.violations.length === 0;

  const feedbackParts: string[] = [];
  if (!volumeOk) {
    feedbackParts.push(
      `Volumen en zona: pedí ${formatAmount(targetVolume.amount, targetVolume.unit)} y diste ` +
        `${formatAmount(metrics.zoneSeconds, metrics.unit)}. Ajusta repeticiones o tamaño de pieza para cuadrar el volumen EXACTO.`,
    );
  }
  if (desviacion > tolerancia) {
    feedbackParts.push(
      metrics.hardness < durezaObjetivo
        ? `Dureza: pedí ${durezaObjetivo.toFixed(2)} y diste ${metrics.hardness.toFixed(2)} (te quedaste corto). Sube dureza: menos trozos (más continuidad) y/o menos descanso (más densidad).`
        : `Dureza: pedí ${durezaObjetivo.toFixed(2)} y diste ${metrics.hardness.toFixed(2)} (te pasaste). Baja dureza: más trozos (menos continuidad) y/o más descanso (menos densidad).`,
    );
  }
  if (law.violations.length > 0) {
    feedbackParts.push(`Ley dura incumplida: ${law.violations.join("; ")}.`);
  }
  if (mechanic.violations.length > 0) {
    feedbackParts.push(`Mecánica ilegal: ${mechanic.violations.join("; ")}.`);
  }

  return {
    outcome: {
      structure,
      metrics,
      desviacion,
      volumeOk,
      lawViolations: law.violations,
      mechanicViolations: mechanic.violations,
      ok,
    },
    feedback: feedbackParts.join(" "),
  };
}

/** Compara dos intentos para quedarse con el "mejor" cuando ninguno cuadra del todo: cumplir ley+volumen+mecánica SIEMPRE gana sobre estar más cerca en dureza (nunca se cuela un 40x400 ni un 9x700 solo porque su dureza casualmente encajaba). */
function isBetterAttempt(a: VerifyOutcome, b: VerifyOutcome): boolean {
  const aCompliant = a.volumeOk && a.lawViolations.length === 0 && a.mechanicViolations.length === 0;
  const bCompliant = b.volumeOk && b.lawViolations.length === 0 && b.mechanicViolations.length === 0;
  if (aCompliant !== bCompliant) return aCompliant;
  return a.desviacion < b.desviacion;
}

/* ========================================================================== */
/* Orquestador público                                                        */
/* ========================================================================== */

export async function findOrGenerateRung(
  supabase: Db,
  params: FindOrGenerateRungParams,
  opts: {
    timeoutMs?: number;
    maxAttempts?: number;
    /** `ai_usage.tool` con el que imputar cada intento (verbo del copiloto). */
    usageTool?: string | null;
    /**
     * Metadatos de imputación que se mezclan en `ai_usage.metadata` de CADA
     * intento. Sirven para poder PREGUNTARLE a la BD cuánto costó un trabajo
     * concreto (p.ej. `{ seed_run_id }` para el testigo de una columna) en vez
     * de estimarlo. `attempt` se escribe siempre al final y no es pisable.
     */
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<RungProposal> {
  const tolerancia = params.tolerancia ?? DEFAULT_HARDNESS_TOLERANCE;
  const volumeToleranceRatio = params.volumeToleranceRatio ?? DEFAULT_VOLUME_TOLERANCE_RATIO;
  const maxAttempts = opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

  const cell = await fetchCell(supabase, params);
  if (!cell) {
    throw new Error(
      `findOrGenerateRung: no existe la celda ${params.discipline_code}/${params.zone_code}/${params.objective_code}/N${params.level_n} en el catálogo.`,
    );
  }

  const measured = measurableSiblings(cell.siblings, params.zone_code);
  const anchor = deriveAnchorVolume(cell, measured);
  const targetVolume = resolveTargetVolume(params.volumen, anchor);

  // 1. BUSCAR primero — nunca se genera si hay material (coach o ya generado,
  //    incluidas las alternativas COLGADAS de la celda) que sirve. Los ids
  //    excluidos (p.ej. la semilla de "hazme una alternativa a ESTE") no
  //    cuentan como material reutilizable.
  const excluded = new Set(params.excludeWorkoutIds ?? []);
  const searchable = excluded.size > 0 ? measured.filter((m) => !excluded.has(m.workoutId)) : measured;
  const hit = searchCatalog(searchable, params.durezaObjetivo, tolerancia, targetVolume, volumeToleranceRatio);
  if (hit) {
    return {
      origen: "catalogo",
      workoutId: hit.sibling.workoutId,
      texto: hit.sibling.description,
      structure: hit.sibling.structure!,
      metrics: hit.sibling.metrics,
      desviacion: hit.desviacion,
      avisos: [],
    };
  }

  // 2. GENERAR — no hay nada dentro de tolerancia/volumen.
  //    La MECÁNICA de la celda se deriva SOLO de la espina (peldaños con
  //    índice): las colgadas cuelgan de peldaños sueltos y su primer/último
  //    falsearía la comparación de recorrido (doctrina: la escalera es del
  //    coach).
  const spineMeasured = measured.filter(
    (s): s is SiblingMeasured & { variationIndex: number } => s.variationIndex != null,
  );
  const mechanic = deriveMechanic(spineMeasured);
  const avisos: string[] = [];
  if (mechanic === "volumen" && (params.volumen?.modo ?? "igual") === "igual") {
    avisos.push(
      "mecanica_volumen_con_volumen_fijo: esta celda progresa normalmente por volumen, pero se pidió mantenerlo fijo — se aproxima la dureza tocando densidad/continuidad.",
    );
  }

  const references = [...measured]
    .sort((a, b) => Math.abs(a.metrics.hardness - params.durezaObjetivo) - Math.abs(b.metrics.hardness - params.durezaObjetivo))
    .slice(0, 3);

  // ANCLA de mecánica: el conjunto de distancias de trabajo del catálogo real de
  // la celda (coach + ya generado). De ahí derivan las distancias de repetición
  // LEGALES (misma distancia, o troceo entero coherente — ver checkMechanic).
  // Solo tiene sentido en celdas de DISTANCIA (unit 'm'); en tiempo queda vacío.
  const anchorDistances: ReadonlySet<number> =
    targetVolume.unit === "m"
      ? new Set(measured.flatMap((s) => (s.structure ? collectWorkDistances(s.structure) : [])))
      : new Set<number>();
  // Longitud de piscina: la que declare cualquier hermano medible; si ninguno la
  // declara (el parser hoy no la rellena), el default permisivo (25).
  const poolLengthM =
    measured.find((s) => typeof s.structure?.pool_length_m === "number")?.structure?.pool_length_m ??
    DEFAULT_POOL_LENGTH_M;
  const mechanicCtx: MechanicContext = { anchorDistances, poolLengthM };

  const controller = new AbortController();
  // workout_variation es un modelo "mini" (structured output acotado, ver
  // model-config.ts); 90s cubre hasta `maxAttempts` llamadas secuenciales con
  // margen (mismo orden de magnitud que el timeout de la escalera completa
  // en catalog-generators.ts, que hace un trabajo comparable de una sola vez).
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000);

  let best: (VerifyOutcome & { texto: string }) | null = null;
  let feedback: string | null = null;
  const attemptAvisos: string[] = [];

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const prompt = buildRungPrompt(params, mechanic, targetVolume, references, feedback, anchorDistances);
      const attemptStartedAt = Date.now();
      const { object, usage } = await generateObject({
        model: modelFor("workout_variation"),
        schema: RungOutputSchema,
        system: RUNG_SYSTEM,
        prompt,
        abortSignal: controller.signal,
      });

      // Un registro POR INTENTO: cada reintento es una llamada real que se paga.
      // `usageMetadata` lleva la imputación del trabajo que lo pidió (p.ej. el
      // `seed_run_id` del testigo de una columna) para que el coste se pueda
      // LEER de `ai_usage` en vez de estimarse.
      await recordAiUsage({
        task: "workout_variation",
        tool: opts.usageTool ?? null,
        usage,
        supabase,
        durationMs: Date.now() - attemptStartedAt,
        metadata: { ...(opts.usageMetadata ?? {}), attempt },
      });

      const text = object.text.trim();
      const verified = verifyAttempt(
        text,
        params,
        params.durezaObjetivo,
        tolerancia,
        targetVolume,
        mechanicCtx,
        volumeToleranceRatio,
      );

      if ("parseError" in verified) {
        attemptAvisos.push(`intento ${attempt}: ${verified.parseError}`);
        feedback = verified.parseError;
        continue;
      }

      const { outcome, feedback: nextFeedback } = verified;
      const candidate = { ...outcome, texto: text };
      if (!best || isBetterAttempt(candidate, best)) best = candidate;

      if (outcome.ok) {
        return {
          origen: "generado",
          texto: text,
          structure: outcome.structure,
          metrics: outcome.metrics,
          desviacion: outcome.desviacion,
          avisos,
        };
      }
      feedback = nextFeedback;
    }
  } finally {
    clearTimeout(timer);
  }

  if (!best) {
    throw new Error(
      `findOrGenerateRung: el LLM no produjo ningún texto interpretable tras ${maxAttempts} intentos. ${attemptAvisos.join(" ")}`,
    );
  }

  // Se agotaron los intentos sin cuadrar del todo: se devuelve el MEJOR
  // intento (ley+volumen primero, dureza como desempate — ver isBetterAttempt)
  // marcado con honestidad, nunca como si hubiera cuadrado.
  const finalAvisos = [...avisos, ...attemptAvisos];
  if (best.desviacion > tolerancia) {
    finalAvisos.push(
      `fuera_de_objetivo: desviación ${best.desviacion.toFixed(3)} > tolerancia ${tolerancia} tras ${maxAttempts} intentos.`,
    );
  }
  if (!best.volumeOk) {
    finalAvisos.push("volumen_fuera_de_objetivo: el mejor intento no cuadra el volumen en zona pedido.");
  }
  if (best.lawViolations.length > 0) {
    finalAvisos.push(`ley_dura_incumplida: ${best.lawViolations.join("; ")}`);
  }
  if (best.mechanicViolations.length > 0) {
    finalAvisos.push(`mecanica_ilegal: ${best.mechanicViolations.join("; ")}`);
  }

  return {
    origen: "generado",
    texto: best.texto,
    structure: best.structure,
    metrics: best.metrics,
    desviacion: best.desviacion,
    avisos: finalAvisos,
  };
}
