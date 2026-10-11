/**
 * Motor de propagación de familia (F2).
 *
 * Dado el `family_id` de una `workout_families`, deriva y materializa los 10
 * niveles (N1–N10) desde la SEMILLA (`canonical_block_id`). La semilla está
 * anclada en un nivel (`opts.anchorLevel`, default 10): representa ese nivel y
 * se generan todos los demás en AMBAS direcciones (por encima y por debajo). El
 * autor de los entrenos suele ser N8/N6 y no N10, así que anclar en su nivel
 * evita que tenga que mentir marcando N10 (10 niveles mal calibrados) o que su
 * edición no se propague. Siempre materializa los niveles ≠ ancla — no hay
 * familias parciales (decisión cerrada §10 del spec).
 *
 * Qué se respeta y qué no:
 * - Si un block-nivel tiene `level_locked = true` → se salta ese nivel completo.
 * - Si un peldaño concreto tiene `peldano_locked = true` → se conserva ese
 *   peldaño y no se sobrescribe.
 * - Si el peldaño derivado es SUYO —notación propia y no generado por máquina,
 *   ver `esPeldanoDelEntrenador`— se conserva TAMBIÉN, sin necesidad de
 *   candado. Es su decisión textual: «baja el N10 a los peldaños vacíos y a los
 *   generados, pero no pisa lo que escribiste tú». Depender del candado no
 *   servía: hay 9 en toda la base y 0 `level_locked`.
 *
 * LA NOTACIÓN ES SUYA: esta función escala la ESTRUCTURA y NUNCA escribe encima
 * de la `description` de un peldaño derivado. Copiar el texto del ancla al lado
 * de una estructura ya escalada dejaba las dos copias del mismo entreno
 * diciendo cantidades distintas (98,1 % de los peldaños, medido en seco) y
 * destruía las notaciones que el entrenador ya tenía escritas en los niveles
 * derivados. Ver el bloque "LA NOTACIÓN ES SUYA" en el paso 5e para las tres
 * reglas exactas y para las cifras.
 *
 * La regla de escalado que se ESCRIBE proviene EXCLUSIVAMENTE de la familia
 * (`family.scaling_rule`). Si la familia no tiene regla calibrada, la
 * propagación se ABORTA con `code: "no_scaling_rule"` — CERO escrituras — en
 * lugar de caer a `defaultScalingRule(...)` para escribir. Ver "Contención" en
 * el paso 3 de `propagateFamily`.
 *
 * AJUSTE DE ALCANCE (coach, dueño del producto): "los niveles antes de sembrar
 * hay que evaluar si lo que se propone es correcto y variable" — nada se siembra
 * a ciegas, ni siquiera cuando la zona tiene tabla MEDIDA. Por eso el resultado
 * de abortar puede incluir, ADEMÁS del error, una `defaultRuleProposal`: la
 * salida de `defaultScalingRule(...)` ya evaluada contra la semilla REAL,
 * **calculada pero NUNCA persistida ni propagada por esta función** (dry-run).
 * Ver `computeDefaultRuleProposal` para el gating exacto (zona MEDIDA + semilla
 * de verdad escalable). El camino para convertirla en escritura real es el
 * flujo YA existente de propuesta→revisión→aceptación
 * (`app/(app)/library/families/[familyId]/actions.ts::acceptFamilyScalingRule`,
 * el mismo que usa la IA): el caller pasa `defaultRuleProposal.rule` como
 * `rules` ahí — el coach puede editarla primero en el mismo `ProgressionEditor`
 * de siempre, y si la edita queda registrado `progression_proposal_source:
 * "coach"` (mecanismo ya existente, sin cambios en esta tarea).
 *
 * La matemática de resolución reutiliza `resolveWithRule` (refactorizado de
 * `resolveBlockFor` — la regla se pasa como argumento en lugar de leerse de
 * `workout_blocks.progression_rules`).
 *
 * `workout_variations` se regenera vía `generateAllVariations` al final de
 * cada nivel materializado.
 *
 * NOTA: Este módulo es server-only. No importar desde componentes de cliente.
 */

import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { Json } from "@/lib/database.types"
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver"
import { defaultScalingRule } from "@/lib/library/default-scaling-rule"
import { summarizeWorkload } from "@/lib/workouts/progression"
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure"
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics"
import { medirEstructura, desfaseNotacion } from "@/lib/workouts/structure-loss"
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync"

type Db = SupabaseClient<Database>

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export interface PropagateFamilyOptions {
  /**
   * Si se especifica, solo re-deriva estos niveles. El nivel ANCLA nunca se
   * deriva (es la semilla). Por defecto: todos los niveles ≠ ancla.
   *
   * Nota de spec (§4.1): `onlyLevels` solo restringe un re-cómputo parcial,
   * nunca deja una familia con menos de 10 niveles; los niveles no incluidos
   * se crean si no existen (con level_locked=false) o se conservan.
   * En la práctica, se usa para re-derivar un subconjunto eficientemente
   * cuando ya se sabe que el resto está al día.
   */
  onlyLevels?: number[]

  /**
   * Código de metodología del coach/atleta.
   *
   * INERTE para la ESCRITURA: nunca alimenta la regla que se persiste (esa
   * sigue siendo exclusivamente `family.scaling_rule`). SÍ se usa, desde el
   * ajuste de "propuesta revisable", para calcular `defaultRuleProposal` en el
   * resultado de abortar (ver `computeDefaultRuleProposal`) — un dry-run que
   * nunca se escribe. Si no se pasa, la propuesta usa las tablas medias.
   */
  methodologyCode?: string | null

  /**
   * Código de fase actual del macro. Mismo estatus que `methodologyCode`:
   * inerte para la escritura, usado solo para calcular `defaultRuleProposal`.
   */
  phaseCode?: string | null

  /**
   * Nivel en el que está ANCLADA la semilla (el `canonical_block_id`). La
   * estructura semilla representa ESE nivel; se generan todos los demás niveles
   * (por encima y por debajo). Default 10 (comportamiento histórico: N10 es el
   * techo/canónico). El autor de los entrenos suele ser N8/N6, no N10 — anclar
   * en su nivel evita que tenga que mentir marcando N10, o que su edición no se
   * propague. Fuera de 1..10 → se trata como 10 (fallback seguro).
   */
  anchorLevel?: number
}

/**
 * Códigos de error accionables. Permiten que la UI distinga un fallo genérico
 * (reintentar) de una condición que el coach puede resolver.
 *
 * - `no_scaling_rule`: la familia no tiene `scaling_rule` calibrada → no se
 *   propaga nada (ver "Contención" en el paso 3 de `propagateFamily`). Puede
 *   venir acompañado de `defaultRuleProposal` (ver más abajo) cuando hay un
 *   default fiable que el coach puede revisar.
 */
export type PropagateFamilyErrorCode = "no_scaling_rule"

/** Tiers de zona con tabla de escalado MEDIDA (no heurística) en `defaultScalingRule`. */
export type MeasuredZoneTier = "quality" | "highzone" | "neuromuscular"

/**
 * Propuesta de escalado DEFAULT (determinista), calculada en modo DRY-RUN: esta
 * función NUNCA la persiste ni la usa para escribir — solo la calcula y la
 * adjunta al resultado para que un caller la muestre al coach como punto de
 * partida editable.
 *
 * Solo aparece cuando (ver `computeDefaultRuleProposal`):
 * 1. La zona de la familia cae en un tier con tabla MEDIDA sobre entrenos
 *    reales del entrenador (`tier`: calidad Z4-Z5 n=50, o alta/neuromuscular
 *    Z6-Z8 n=148) — NUNCA para aeróbico (Z1-Z2) ni umbral (Z3): esas tablas son
 *    heurísticas sin validar y `defaultScalingRule` seguiría produciendo una
 *    escalera no contrastada con datos.
 * 2. La semilla REAL (el peldaño canónico) es de verdad escalable: produce al
 *    menos 2 valores distintos entre los 9 niveles derivados. Si la estructura
 *    no tiene ningún peldaño parseado, o no tiene `interval`s medibles (p.ej.
 *    una estructura solo de `ramp`), los 9 niveles saldrían IDÉNTICOS al N10 —
 *    mostrar eso como "propuesta de 10 niveles" sería más engañoso que no
 *    proponer nada, así que se omite.
 *
 * Cómo convertirla en escritura real (reutiliza el flujo YA existente de
 * propuesta→revisión→aceptación, el mismo que usa la IA — no inventar uno
 * nuevo): pasar `proposal.rule` como `rules` a
 * `acceptFamilyScalingRule({ familyId, rules })`
 * (`app/(app)/library/families/[familyId]/actions.ts`). Esa acción persiste la
 * regla, dispara `propagateFamily` de verdad, y dispone ya del mismo
 * `ProgressionEditor` que usan las propuestas de IA para que el coach la edite
 * antes de aceptar — si la edita, queda registrado
 * `progression_proposal_source: "coach"` (mecanismo existente, sin cambios).
 */
export interface DefaultRuleProposal {
  /** La regla calculada — lista para pasar como `rules` a `acceptFamilyScalingRule`. */
  rule: ProgressionRules
  /** Código de zona usado para elegir la tabla (p.ej. "Z4"). */
  zoneCode: string
  /** Tier de la tabla MEDIDA aplicada. */
  tier: MeasuredZoneTier
  /** Nivel ancla usado para renormalizar la regla (el mismo que la propagación real usaría). */
  anchorLevel: number
  /**
   * Cuántos valores DISTINTOS produce esta escalera en los 9 niveles derivados,
   * ya cuantizados a la unidad legible (múltiplos de 25 m de piscina, series
   * enteras — ver `quantizeForDimension` en `block-resolver.ts`).
   *
   * El gate solo descarta la propuesta con 1 valor (escalera muerta), pero 2-3
   * tampoco son 9 peldaños reales: sobre semillas pequeñas el redondeo funde
   * niveles contiguos. Se expone para que la UI lo AVISE antes de aceptar en vez
   * de que el coach lo descubra con los 10 niveles ya sembrados.
   */
  distinctValues: number
}

/**
 * Motivo por el que una familia NO recibe propuesta default. Cada código es un
 * GATE deliberado (ver `DefaultRuleProposal`), no un fallo técnico: el caller lo
 * traduce a lenguaje de coach en vez de pintarlo como error.
 *
 * - `zone_unknown`        — no se pudo leer `zones.code` de la familia.
 * - `zone_not_measured`   — Z1–Z3: tabla heurística sin validar → calibración manual.
 * - `seed_not_measurable` — el canónico no tiene ningún peldaño con estructura.
 * - `ladder_collapses`    — los 9 niveles derivados saldrían con el MISMO valor.
 */
export type DefaultRuleProposalBlockedReason =
  | "zone_unknown"
  | "zone_not_measured"
  | "seed_not_measurable"
  | "ladder_collapses"

/** Resultado del dry-run: propuesta revisable, o el gate exacto que la impide. */
export type DefaultRuleProposalOutcome =
  | { ok: true; proposal: DefaultRuleProposal }
  | { ok: false; reason: DefaultRuleProposalBlockedReason }

/** Entrada de `evaluateDefaultRuleProposal` (lo que el caller debe haber leído ya). */
export interface DefaultRuleProposalParams {
  /** `workout_families.zone_id` — determina qué tabla aplica y si está MEDIDA. */
  zoneId: number
  /** Peldaños del canónico ordenados por `variation_index` (la semilla es el 1º con estructura). */
  peldanos: Array<{ structure: Json | null }>
  /** Nivel que representa la semilla. DEBE ser el mismo que usará la propagación al aceptar. */
  anchorLevel: number
  methodologyCode?: string | null
  phaseCode?: string | null
}

/**
 * Peldaño derivado que se queda con una notación que ya NO describe su
 * estructura — y que la propagación deja tal cual porque el texto es del
 * entrenador y no se reescribe (ver "LA NOTACIÓN ES SUYA" en el paso 5e).
 *
 * Aparece cuando el peldaño derivado YA existía con texto propio y el escalado
 * cambia la estructura de al lado. No se toca nada suyo, pero tampoco se calla:
 * el caller lo pinta para que él decida si reescribe ese texto.
 */
export interface NotacionDesfasada {
  /** Nivel derivado donde vive el peldaño. */
  levelN: number
  /** `workouts.variation_index` del peldaño. */
  variationIndex: number
  /** La notación que se CONSERVA (la suya), para que la reconozca en el aviso. */
  texto: string
  /** "Tu texto dice 2 h 50 min y la estructura, 1 h 25 min." */
  resumen: string
}

/**
 * ¿ESTE PELDAÑO DERIVADO LO ESCRIBIÓ ÉL?
 *
 * Su decisión sobre el botón «Bajar a todos los niveles» (2026-09-15), textual:
 * *«Respetarlos — como ahora al guardar. Baja el N10 a los peldaños vacíos y a
 * los generados, pero no pisa lo que escribiste tú.»* Traducido a los dos
 * campos que la fila tiene: se ESCRIBE si el peldaño está vacío **o** lo
 * escribió la máquina; se RESPETA si tiene notación **y** no es de máquina.
 *
 * Hasta hoy lo único que respetaba la propagación era `peldano_locked`, y hay
 * **9 candados en toda la base** (todos en natación·Z2·desarrollo_generico) y
 * **cero** `level_locked`. O sea: «lo tuyo» dependía de un candado que
 * prácticamente nadie tiene puesto. Medido el 2026-09-15 sobre la base real
 * (`scripts/eval/_bajada-recuento.ts` y `_bajada-dano.ts`):
 *
 *   · 119 peldaños derivados viven hoy en las 14 familias calibradas; 9 con
 *     candado → 110 sin él, y **43 de esos 110 son SUYOS** por esta señal
 *     (23 `coach_imported` + 20 `unknown`).
 *   · Pulsando el botón con el código anterior, 32 peldaños suyos se
 *     reescribían y a **17** les cambiaba de verdad la estructura: su texto
 *     pasaba a no describir sus propios pasos.
 *   · Y cada reescritura los marcaba `source: "machine_generated"`, con lo que
 *     dejaban de ser suyos para siempre — la segunda pasada ya no los habría
 *     protegido ni con esta señal. Ese lavado es la razón de que el guardia
 *     vaya ANTES de cualquier escritura.
 *
 * POR QUÉ NO BASTA `description` SOLA: protegería 119 de 119 hoy (y 2.047 de
 * 2.047 cuando él calibre las 30 familias que faltan) — la propagación dejaría
 * de tocar un solo peldaño existente. Y por qué no basta `source` sola: un
 * peldaño vacío es un hueco, no una obra suya; rellenarlo es lo que él pidió.
 *
 * POR QUÉ `unknown` CUENTA COMO SUYO: son 22 filas, todas en natación·Z4
 * (`desarrollo_habilidad` y `desarrollo_progresion`), con notación coherente
 * suya del tipo `475m continuo Z4`. Ante la duda, la fila que no sabe decir
 * quién la escribió se trata como suya: equivocarse hacia el respeto cuesta 20
 * peldaños de propagación, y hacia el otro lado cuesta su trabajo.
 */
export function esPeldanoDelEntrenador(p: {
  description?: string | null
  source?: string | null
}): boolean {
  const tieneNotacion = (p.description ?? "").trim().length > 0
  return tieneNotacion && p.source !== "machine_generated"
}

export type PropagateFamilyResult =
  | {
      ok: true
      levelsWritten: number
      levelsSkipped: number
      /**
       * Peldaños derivados que NO se han tocado porque el escalado no producía
       * estructura y escribirla habría vaciado la que ya tenían. Cero en el
       * caso normal; si sube, la regla de escalado no está resolviendo y hay
       * algo que mirar — pero nunca a costa de perder el peldaño.
       */
      peldanosPreservados?: number
      /**
       * Peldaños derivados que se han saltado por tener `peldano_locked`.
       *
       * El motor ya los respetaba (paso 5e, `continue`), pero no los CONTABA, y
       * sin la cuenta `levelsWritten` puede felicitar por un no-op: cuenta
       * niveles RECORRIDOS, no peldaños cambiados. Medido el 2026-08-30, hoy hay
       * exactamente una celda con candados —natación·Z2·desarrollo_generico, con
       * UN peldaño por nivel y los nueve de N1…N9 bloqueados—, así que bajar su
       * N10 recorre nueve niveles, los cuenta como escritos y no cambia una sola
       * fila. Quien enseñe el resultado tiene que poder decirlo.
       */
      peldanosBloqueados?: number
      /**
       * Peldaños derivados CREADOS sin notación, porque la del ancla ya no
       * describía la estructura escalada de ese nivel y copiarla habría sido
       * escribir una cantidad al lado de otra. El hueco es deliberado y se ve en
       * pantalla: esa notación la escribe él.
       */
      peldanosSinNotacion?: number
      /**
       * PELDAÑOS SUYOS QUE NO SE HAN TOCADO — SIN NECESIDAD DE CANDADO.
       *
       * Los que `esPeldanoDelEntrenador` reconoce como escritos por él: tienen
       * notación propia y no los generó la máquina. Antes se reescribía su
       * estructura (y se los marcaba `machine_generated`) salvo que llevaran
       * `peldano_locked`, que en toda la base son 9. Ahora se saltan enteros.
       *
       * Se CUENTA aparte de `peldanosBloqueados` a propósito: un candado es una
       * decisión explícita suya y esto no lo es, así que quien enseñe el
       * resultado tiene que poder decir «no he tocado N cosas tuyas» sin fingir
       * que él las había protegido.
       */
      peldanosDelEntrenador?: number
      /**
       * Peldaños existentes cuya notación (suya, intacta) deja de cuadrar con la
       * estructura recién escalada. Ver `NotacionDesfasada`. Ausente si está vacío.
       */
      notacionesDesfasadas?: NotacionDesfasada[]
    }
  | {
      ok: false
      error: string
      code?: PropagateFamilyErrorCode
      /** Ver `DefaultRuleProposal`. Ausente si la zona es heurística o la semilla no es escalable. */
      defaultRuleProposal?: DefaultRuleProposal
    }

/**
 * Mensaje único para el caso "familia sin regla de escalado calibrada".
 * Se expone para que la UI pueda mostrarlo tal cual (y para los tests).
 */
export const NO_SCALING_RULE_MESSAGE =
  "Esta familia no tiene regla de escalado, así que no se puede propagar. " +
  "Calíbrala y vuelve a intentarlo."

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Clasifica una zona en su tier de fiabilidad para `defaultScalingRule`.
 *
 * Espejo INTENCIONAL — no import — de la clasificación privada
 * `getZoneTier`/`LEVEL_FACTORS_*` de `lib/library/default-scaling-rule.ts`
 * (ese fichero no se toca en esta tarea y no exporta el tier). Si esa tabla
 * cambia allí, esta clasificación debe revisarse en conjunto.
 *
 * - Z1/Z2 (aeróbico) y Z3 (umbral) → `null`: heurística NO validada (sin
 *   datos suficientes del entrenador). NUNCA se propone un default aquí.
 * - Z4/Z5 (calidad) → `"quality"`: MEDIDO, n=50 grupos / 5 familias.
 * - Z6 (alta) y Z7/Z8 (neuromuscular) → `"highzone"`/`"neuromuscular"`:
 *   MEDIDO, n=148 grupos / 16 familias / 3 disciplinas (comparten tabla).
 */
function measuredTierForZone(zoneCode: string): MeasuredZoneTier | null {
  switch (zoneCode) {
    case "Z4":
    case "Z5":
      return "quality"
    case "Z6":
      return "highzone"
    case "Z7":
    case "Z8":
      return "neuromuscular"
    default:
      return null
  }
}

/**
 * Calcula (DRY-RUN, sin escribir nada) la propuesta de escalado default para
 * una familia sin `scaling_rule`, gateada por fiabilidad — ver `DefaultRuleProposal`.
 *
 * Rechaza (`ok: false` + `reason`, ver `DefaultRuleProposalBlockedReason`) cuando:
 * - La zona no tiene tabla MEDIDA (`measuredTierForZone` → null) → `zone_not_measured`.
 * - No hay ningún peldaño canónico con estructura parseada (nada que medir)
 *   → `seed_not_measurable`.
 * - La semilla no es de verdad escalable: los 9 niveles derivados colapsarían
 *   al MISMO `computed_value` (semilla sin `interval`s medibles — p.ej.
 *   ramp-only — sale con `computed_value: 0` en los 9 vía el guard de
 *   `resolveWithRule`; ver ese fichero) → `ladder_collapses`. Nótese que 2-3
 *   valores distintos SÍ se deja pasar a propósito: es el comportamiento MEDIDO
 *   y esperado de las zonas altas (escalonan de 2 en 2 niveles) y de semillas
 *   pequeñas cuantizadas a la unidad legible más cercana (25 m de piscina,
 *   series enteras) — verificado empíricamente contra las familias reales
 *   bloqueadas antes de cablear este gate. Ese recuento viaja en
 *   `proposal.distinctValues` para que la UI lo AVISE antes de aceptar.
 *
 * El motivo existe para la SUPERFICIE (el coach necesita saber por qué no hay
 * propuesta); la propagación solo necesita saber si la hay — ver el adaptador
 * `computeDefaultRuleProposal` justo debajo.
 */
export async function evaluateDefaultRuleProposal(
  supabase: Db,
  params: DefaultRuleProposalParams,
): Promise<DefaultRuleProposalOutcome> {
  const { data: zone } = await supabase
    .from("zones")
    .select("code")
    .eq("id", params.zoneId)
    .maybeSingle()

  const zoneCode = zone?.code
  if (!zoneCode) return { ok: false, reason: "zone_unknown" }

  const tier = measuredTierForZone(zoneCode)
  if (!tier) return { ok: false, reason: "zone_not_measured" }

  const seedPeldano = params.peldanos.find((p) => p.structure != null)
  if (!seedPeldano) return { ok: false, reason: "seed_not_measurable" }

  const rule = defaultScalingRule(
    zoneCode,
    params.methodologyCode ?? null,
    params.phaseCode ?? null,
    params.anchorLevel,
  )

  const distinctValues = new Set<number>()
  for (let n = 1; n <= 10; n++) {
    if (n === params.anchorLevel) continue
    const resolved = resolveWithRule(seedPeldano.structure, n, 1, rule)
    distinctValues.add(resolved.computed_value)
  }
  if (distinctValues.size <= 1) return { ok: false, reason: "ladder_collapses" }

  return {
    ok: true,
    proposal: {
      rule,
      zoneCode,
      tier,
      anchorLevel: params.anchorLevel,
      distinctValues: distinctValues.size,
    },
  }
}

/**
 * Adaptador fino sobre `evaluateDefaultRuleProposal` para el guard de
 * `propagateFamily`, que solo distingue "hay propuesta" de "no hay" (el motivo
 * lo consume la SUPERFICIE, no la propagación). Se conserva para no tocar el
 * guard: misma firma y mismo comportamiento que antes de exponer los motivos.
 */
async function computeDefaultRuleProposal(
  supabase: Db,
  params: DefaultRuleProposalParams,
): Promise<DefaultRuleProposal | undefined> {
  const outcome = await evaluateDefaultRuleProposal(supabase, params)
  return outcome.ok ? outcome.proposal : undefined
}

/**
 * Lee o crea el block-nivel para (familyId, levelId, discipline/zone/objective/owner).
 * Devuelve el block_id del nivel y el flag `level_locked`.
 */
async function upsertDerivedBlock(
  supabase: Db,
  params: {
    familyId: string
    disciplineId: number
    zoneId: number
    objectiveId: number
    levelId: number
    ownerUserId: string | null
  },
): Promise<{ block_id: number; level_locked: boolean } | null> {
  // Intentar leer el block existente
  const { data: existing } = await supabase
    .from("workout_blocks")
    .select("id, level_locked")
    .eq("discipline_id", params.disciplineId)
    .eq("zone_id", params.zoneId)
    .eq("objective_id", params.objectiveId)
    .eq("level_id", params.levelId)
    .maybeSingle()

  if (existing) {
    return { block_id: existing.id, level_locked: existing.level_locked }
  }

  // No existe: crear el block derivado
  const { data: created, error } = await supabase
    .from("workout_blocks")
    .insert({
      family_id: params.familyId,
      discipline_id: params.disciplineId,
      zone_id: params.zoneId,
      objective_id: params.objectiveId,
      level_id: params.levelId,
      owner_user_id: params.ownerUserId,
      level_locked: false,
    })
    .select("id, level_locked")
    .single()

  if (error || !created) return null
  return { block_id: created.id, level_locked: created.level_locked }
}

/* -------------------------------------------------------------------------- */
/* Preview de borrado (dry-run, solo lectura)                                  */
/* -------------------------------------------------------------------------- */

/** Un peldaño derivado que `propagateFamily` BORRARÍA (paso 5d) si corriera ahora. */
export interface PendingPeldanoDeletion {
  /** Nivel derivado donde vive el peldaño en riesgo. */
  levelN: number
  /** `workouts.variation_index` del peldaño — no existe en la semilla (ancla). */
  variationIndex: number
  /** Notación del peldaño, para que el coach lo reconozca en el aviso. */
  text: string
}

export interface PropagationDeletionPreview {
  deletions: PendingPeldanoDeletion[]
}

/**
 * DRY-RUN de solo lectura (CERO escrituras): calcula EXACTAMENTE qué peldaños
 * borraría `propagateFamily` en su paso 5d si se ejecutara ahora mismo con este
 * ancla — para que un caller (el diálogo "Adaptar a todos los niveles") pueda
 * ENSEÑAR la pérdida ANTES de que el coach confirme, en vez de que ocurra en
 * silencio como hoy.
 *
 * Un peldaño derivado se pierde cuando, en su nivel:
 * - el nivel NO está `level_locked` (si lo está, TODO el nivel se salta — 5b,
 *   nada se toca ahí, así que nada de él puede perderse), Y
 * - su `variation_index` NO existe en el ancla (5d), Y
 * - el propio peldaño NO está `peldano_locked` (la ÚNICA salvaguarda real —
 *   5d la respeta explícitamente: SÍ protege).
 *
 * Espejo deliberado de las lecturas de `propagateFamily` (mismas tablas,
 * mismos filtros) pero SIN depender de que exista ya una fila
 * `workout_families`: trabaja directo sobre la coordenada + el bloque ancla,
 * así puede llamarse ANTES de `resolveOrCreateFamily` (que si la familia no
 * existía la CREARÍA — un efecto que un preview no debe disparar) y antes de
 * que la familia tenga `scaling_rule` calibrada.
 */
export async function previewPropagationDeletions(
  supabase: Db,
  params: {
    disciplineId: number
    zoneId: number
    objectiveId: number
    ownerUserId: string
    /** Bloque de la semilla (el nivel ancla) — sus peldaños son la verdad. */
    anchorBlockId: number
    anchorLevel: number
  },
): Promise<PropagationDeletionPreview> {
  // Peldaños del ancla (la semilla real) — mismo filtro que canonicalPeldanos
  // en propagateFamily: solo la ESPINA (variation_index no nulo).
  const { data: anchorPeldanos } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", params.anchorBlockId)
    .not("variation_index", "is", null)

  const anchorVariationIndexes = new Set(
    (anchorPeldanos ?? []).map((p) => p.variation_index),
  )

  // Todos los niveles 1..10 salvo el ancla.
  const { data: allLevelRows } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .lte("n", 10)
    .order("n", { ascending: true })

  const otherLevels = (allLevelRows ?? []).filter((l) => l.n !== params.anchorLevel)
  if (otherLevels.length === 0) return { deletions: [] }

  // Los blocks derivados que YA existen para esta coordenada (los que no
  // existen todavía no pueden perder nada: se crearán vacíos).
  const { data: blocks } = await supabase
    .from("workout_blocks")
    .select("id, level_id, level_locked")
    .eq("discipline_id", params.disciplineId)
    .eq("zone_id", params.zoneId)
    .eq("objective_id", params.objectiveId)
    .eq("owner_user_id", params.ownerUserId)
    .in(
      "level_id",
      otherLevels.map((l) => l.id),
    )

  const levelNById = new Map(otherLevels.map((l) => [l.id, l.n]))
  const levelNByBlockId = new Map<number, number>()
  const blockIdsToCheck: number[] = []
  for (const b of blocks ?? []) {
    if (b.level_locked) continue // 5b: nivel entero fijado, se salta -> nada se toca ahí
    const levelN = levelNById.get(b.level_id)
    if (levelN == null) continue
    levelNByBlockId.set(b.id, levelN)
    blockIdsToCheck.push(b.id)
  }
  if (blockIdsToCheck.length === 0) return { deletions: [] }

  const { data: derivedPeldanos } = await supabase
    .from("workouts")
    .select("block_id, variation_index, description, peldano_locked")
    .in("block_id", blockIdsToCheck)
    .not("variation_index", "is", null)

  const deletions: PendingPeldanoDeletion[] = []
  for (const p of derivedPeldanos ?? []) {
    if (p.peldano_locked) continue // salvaguarda real: SÍ protege (ver 5d)
    const vi = p.variation_index
    if (vi == null) continue // ya filtrado por la query; defensivo para TS
    if (anchorVariationIndexes.has(vi)) continue
    const levelN = levelNByBlockId.get(p.block_id)
    if (levelN == null) continue
    deletions.push({
      levelN,
      variationIndex: vi,
      text: (p.description ?? "").trim() || `Peldaño ${vi}`,
    })
  }

  deletions.sort((a, b) => b.levelN - a.levelN || a.variationIndex - b.variationIndex)
  return { deletions }
}

/* -------------------------------------------------------------------------- */
/* Función principal                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Propaga la familia identificada por `familyId`, derivando los niveles ≠ ancla
 * desde la semilla (`opts.anchorLevel`, default 10).
 *
 * @param familyId - UUID de la familia en `workout_families`.
 * @param supabase - Cliente Supabase (server con cookies o service-role).
 * @param opts     - Opciones opcionales (filtro de niveles, metodología, fase,
 *                   nivel ancla).
 *
 * Algoritmo (spec §4.2):
 * 1. Carga la familia + semilla (canonical_block_id) + sus workouts ordenados.
 * 2. Exige que la familia tenga `scaling_rule` calibrada. Si no la tiene,
 *    ABORTA sin escribir nada (`code: "no_scaling_rule"`).
 * 3. Para cada nivel L en 1..10 salvo el ancla (o el subconjunto en onlyLevels):
 *    a. Si level_locked → saltar.
 *    b. Si no existe el block → crearlo.
 *    c. Para cada peldaño canónico:
 *       - Si peldano_locked → conservar.
 *       - Si no: calcular estructura escalada con resolveWithRule + upsert.
 *         La `description` NUNCA se sobrescribe (ver "LA NOTACIÓN ES SUYA"):
 *         al crear se copia la del ancla solo si sigue siendo cierta, y si no
 *         el peldaño nace sin texto.
 *    d. Borrar peldaños del nivel cuyo variation_index ya no existe en la semilla.
 *    e. Actualizar targets del block-nivel.
 *    f. Set derived_from_canonical_at = now().
 * 4. Para cada nivel tocado: generar workout_variations (generateAllVariations).
 */
export async function propagateFamily(
  familyId: string,
  supabase: Db,
  opts: PropagateFamilyOptions = {},
): Promise<PropagateFamilyResult> {
  // ── 1. Cargar familia ────────────────────────────────────────────────────
  const { data: family, error: familyErr } = await supabase
    .from("workout_families")
    .select("id, canonical_block_id, scaling_rule, discipline_id, zone_id, objective_id, owner_user_id")
    .eq("id", familyId)
    .single()

  if (familyErr || !family) {
    return { ok: false, error: `Familia ${familyId} no encontrada: ${familyErr?.message ?? "sin datos"}` }
  }

  if (!family.canonical_block_id) {
    return { ok: false, error: `Familia ${familyId} no tiene canonical_block_id (N10). No se puede propagar.` }
  }

  // ── 2. Cargar el canónico (N10) y sus peldaños ──────────────────────────
  const { data: canonical, error: canonErr } = await supabase
    .from("workout_blocks")
    .select("id, structure, level_id")
    .eq("id", family.canonical_block_id)
    .single()

  if (canonErr || !canonical) {
    return { ok: false, error: `Block canónico ${family.canonical_block_id} no encontrado.` }
  }

  // Solo la ESPINA del canónico: la propagación replica peldaños indexados.
  // Las alternativas colgadas (variation_index NULL, migración 20260804193000)
  // no se propagan — y sin este filtro, además, el paso 5d las tomaría por
  // "peldaños que ya no existen en la semilla" y las BORRARÍA en los niveles
  // derivados.
  const { data: canonicalPeldanos, error: peldErr } = await supabase
    .from("workouts")
    .select("id, variation_index, description, structure, structure_status")
    .eq("block_id", canonical.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true })

  if (peldErr) {
    return { ok: false, error: `Error leyendo peldaños del canónico: ${peldErr.message}` }
  }

  const peldanos = canonicalPeldanos ?? []
  const canonicalVariationIndexes = new Set(peldanos.map((p) => p.variation_index))

  // ── 3. Resolver regla de escalado ────────────────────────────────────────
  // Nivel ANCLA de la semilla (default 10 = comportamiento histórico). Se sanea
  // a 1..10; cualquier otra cosa cae a 10 (fallback seguro).
  const anchorLevel =
    opts.anchorLevel != null && opts.anchorLevel >= 1 && opts.anchorLevel <= 10
      ? opts.anchorLevel
      : 10

  // CONTENCIÓN (riesgo de pérdida de datos, medido):
  // Aquí antes se caía a `defaultScalingRule(zone, methodology, phase, anchor)`
  // cuando la familia no tenía regla, para ESCRIBIR con ella. Ese default en
  // modo absoluto emitía un `by_level.base` con REFERENCE_VALUE inventado que
  // `resolveWithRule` aplicaba DIRECTAMENTE sobre la estructura — la estructura
  // semilla nunca entraba en el cálculo. Consecuencias reales: `8x100`, `4x1'` y
  // `14x50` colapsaban a la MISMA escalera; `10x200 Z2` (2.000 m) salía como
  // `10x3600` = 36.000 m; `4x10'` en bici salía como 4 h de Z2. Propagar en ese
  // estado sobrescribe los entrenos reales del entrenador con valores
  // genéricos, así que se corta el camino: sin regla calibrada NO se escribe
  // nada, NUNCA — ni con la tabla MEDIDA de `defaultScalingRule` (modo
  // relativo, ya arreglado) de por medio. Eso sigue siendo cierto tras el
  // ajuste de alcance de más abajo: lo único que cambia es que el resultado
  // puede llevar una PROPUESTA calculada (dry-run) para que el coach la revise
  // — nunca una escritura.
  //
  // AJUSTE DE ALCANCE (coach): "los niveles antes de sembrar hay que evaluar si
  // lo que se propone es correcto y variable" — ni siquiera con tabla MEDIDA se
  // siembra a ciegas. `computeDefaultRuleProposal` calcula (sin escribir) lo
  // que `defaultScalingRule` propondría, SOLO si la zona es de tabla MEDIDA
  // (calidad Z4-Z5 / alta-neuromuscular Z6-Z8 — nunca aeróbico/umbral, sin
  // validar) Y la semilla real produce una escalera de verdad diferenciada
  // (no un N1..N9 idéntico al N10, p.ej. por ser una estructura ramp-only sin
  // `interval`s medibles). Convertirla en escritura real es responsabilidad del
  // caller, vía el flujo YA existente de propuesta→revisión→aceptación
  // (`acceptFamilyScalingRule`) — ver `DefaultRuleProposal`.
  //
  // Este guard va ANTES de cualquier escritura: los pasos 1–2 son lecturas, el
  // cálculo de la propuesta es OTRA lectura (`zones` + cómputo puro en
  // memoria), y la primera escritura de esta función ocurre en el paso 5 (que
  // ya no se alcanza en esta rama).
  if (!family.scaling_rule) {
    const defaultRuleProposal = await computeDefaultRuleProposal(supabase, {
      zoneId: family.zone_id,
      peldanos,
      anchorLevel,
      methodologyCode: opts.methodologyCode,
      phaseCode: opts.phaseCode,
    })
    return {
      ok: false,
      error: NO_SCALING_RULE_MESSAGE,
      code: "no_scaling_rule",
      ...(defaultRuleProposal ? { defaultRuleProposal } : {}),
    }
  }

  const effectiveRule = family.scaling_rule as unknown as ProgressionRules

  // ── 4. Leer los niveles derivables (1..10 salvo el ancla) ────────────────
  // La semilla vive en `anchorLevel` y NO se re-deriva; el resto se genera en
  // AMBAS direcciones (por encima y por debajo del ancla). Con anchorLevel = 10
  // esto equivale a N1..N9 (comportamiento histórico).
  const { data: allLevelRows, error: levelErr } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .lte("n", 10)
    .order("n", { ascending: true })

  if (levelErr || !allLevelRows?.length) {
    return { ok: false, error: `No se pudieron leer athlete_levels: ${levelErr?.message ?? "sin datos"}` }
  }

  const levelRows = allLevelRows.filter((l) => l.n !== anchorLevel)

  // Filtrar por onlyLevels si se especifica
  const levelsToDerive = opts.onlyLevels
    ? levelRows.filter((l) => opts.onlyLevels!.includes(l.n))
    : levelRows

  let levelsWritten = 0
  let levelsSkipped = 0
  /** Ver `PropagateFamilyResult.peldanosPreservados`. */
  let peldanosPreservados = 0
  /** Ver `PropagateFamilyResult.peldanosBloqueados`. */
  let peldanosBloqueados = 0
  /** Ver `PropagateFamilyResult.peldanosSinNotacion`. */
  let peldanosSinNotacion = 0
  /** Ver `PropagateFamilyResult.peldanosDelEntrenador`. */
  let peldanosDelEntrenador = 0
  /** Ver `PropagateFamilyResult.notacionesDesfasadas`. */
  const notacionesDesfasadas: NotacionDesfasada[] = []
  let canonicalLinked = false
  const now = new Date().toISOString()

  // Zona de la familia (código "Z7"): los peldaños derivados se miden con la
  // zona de su CELDA para que el trabajo sin etiqueta herede (P0-5 — ver
  // lib/workouts/hardness.ts, canInheritZone). Una sola lectura para todos
  // los niveles: la familia comparte zona por definición.
  const { data: famZoneRow } = await supabase
    .from("zones")
    .select("code")
    .eq("id", family.zone_id)
    .maybeSingle()
  const familyZoneCode: string | undefined = famZoneRow?.code ?? undefined

  // ── 5. Derivar cada nivel ─────────────────────────────────────────────────
  for (const levelRow of levelsToDerive) {
    // 5a. Upsert / leer el block-nivel derivado
    const blockInfo = await upsertDerivedBlock(supabase, {
      familyId,
      disciplineId: family.discipline_id,
      zoneId: family.zone_id,
      objectiveId: family.objective_id,
      levelId: levelRow.id,
      ownerUserId: family.owner_user_id ?? null,
    })

    if (!blockInfo) {
      // No se pudo crear/leer el block: saltar este nivel
      levelsSkipped++
      continue
    }

    /* LA SEMILLA NUNCA SE DERIVA A SÍ MISMA — red de seguridad del ancla.
     *
     * `levelsToDerive` excluye el nivel ANCLA, no el bloque CANÓNICO, y hoy los
     * dos coinciden solo por un accidente: `resolveAuthorAnchorLevel` busca la
     * ficha de atleta del dueño del catálogo, no la encuentra, y cae al
     * `return 10`. Medido el 2026-09-15: hay 28 filas en `athletes` y 61 en
     * `athlete_discipline_levels` (de N3 a N8), y el dueño del catálogo
     * (9388b85d…) NO está entre ellas. El día que la tenga —rellenar su perfil
     * es un arco abierto— el ancla pasaría a ser su nivel y N10, que es donde
     * vive la semilla, entraría en la lista de niveles a DERIVAR: el motor
     * reescribiría el entreno original con el valor que la regla dice para N10.
     *
     * Y las reglas dicen que la referencia es N10, no el nivel del autor: las 2
     * familias en modo `relative` llevan `N10.base = 1` (N8 = 0,72 y 0,806), y
     * las 12 absolutas tienen en N10 su valor máximo. Un factor de 1 es la
     * definición de «éste es el nivel semilla».
     *
     * Qué nivel es el ancla sigue siendo decisión suya. Que la semilla no se
     * sobrescriba a sí misma, no: eso no lo pide ninguna doctrina. Hoy esta
     * rama es inerte (ancla = 10 = nivel del canónico).
     */
    if (blockInfo.block_id === canonical.id) {
      levelsSkipped++
      continue
    }

    // 5b. Si level_locked → saltar
    if (blockInfo.level_locked) {
      levelsSkipped++
      continue
    }

    // 5c. Leer peldaños existentes de este nivel derivado (para lock check)
    // Espejo del filtro de arriba: las colgadas del nivel derivado no son
    // peldaños — ni se pisan ni se borran por la sincronización de la espina.
    // `description` entra en la lectura porque ahora MANDA: la notación del
    // peldaño derivado es suya y decide si se puede escribir algo encima (nunca)
    // y si el escalado la deja desfasada (hay que decirlo). Ver el paso 5e.
    const { data: derivedPeldanos } = await supabase
      .from("workouts")
      .select("id, variation_index, peldano_locked, structure, description, source")
      .eq("block_id", blockInfo.block_id)
      .not("variation_index", "is", null)

    const derivedPeldanoMap = new Map(
      (derivedPeldanos ?? []).map((p) => [p.variation_index, p]),
    )

    // 5d. Borrar peldaños derivados cuyo variation_index ya no existe en N10
    //     (salvo locked)
    for (const [vi, dp] of derivedPeldanoMap.entries()) {
      if (!canonicalVariationIndexes.has(vi) && !dp.peldano_locked) {
        await supabase.from("workouts").delete().eq("id", dp.id)
      }
    }

    // 5e. Upsert cada peldaño derivado desde el canónico
    let derivedTargetDuration: number | null = null
    let derivedTargetVolume: number | null = null

    for (const cp of peldanos) {
      const existing = derivedPeldanoMap.get(cp.variation_index)

      // peldano_locked → conservar sin tocar. Se CUENTA, además de
      // respetarse: sin la cuenta, nueve peldaños intocados se presentan como
      // «nueve niveles generados». Ver `peldanosBloqueados`.
      if (existing?.peldano_locked) {
        peldanosBloqueados++
        continue
      }

      /* ── LO SUYO SE RESPETA AUNQUE NO LLEVE CANDADO ──────────────────────
       *
       * Su decisión sobre el botón: «baja el N10 a los peldaños vacíos y a los
       * generados, pero no pisa lo que escribiste tú». Un peldaño derivado con
       * notación propia que no escribió la máquina ES suyo, y hasta aquí lo
       * único que lo salvaba era `peldano_locked` — 9 filas en toda la base.
       *
       * El guardia va ANTES de escalar y de escribir por dos razones, no una:
       * la obvia (no se le pisa la estructura) y la que no se ve — el UPDATE de
       * más abajo marca `source: "machine_generated"`, así que una sola pasada
       * convertía sus peldaños en «de máquina» y a partir de ahí ninguna señal
       * podía volver a distinguirlos. Ver `esPeldanoDelEntrenador` para las
       * cifras de las dos caras.
       *
       * Lo que esto NO cubre, dicho aquí para que no se dé por cubierto: el
       * paso 5d sigue BORRANDO peldaños derivados cuyo `variation_index` ya no
       * existe en la semilla, sean suyos o no (hoy, 2 peldaños, los dos suyos).
       * Ahí quien avisa es el diálogo, que los enumera y exige confirmación
       * aparte — el camino silencioso de `catalog-cell-actions.ts` no.
       */
      if (existing && esPeldanoDelEntrenador(existing)) {
        peldanosDelEntrenador++
        continue
      }

      // Calcular la estructura escalada para este nivel
      // Usamos week=1 como base (el meso-incremento lo maneja el motor, no la familia)
      const resolved = resolveWithRule(
        cp.structure as Json | null,
        levelRow.n,
        1,
        effectiveRule,
      )

      // Calcular targets del peldaño base (peldaño 1) para el block-nivel
      if (cp.variation_index === 1 || (peldanos[0] && cp.variation_index === peldanos[0].variation_index)) {
        if (resolved.structure && isValidStructure(resolved.structure as unknown)) {
          const summary = summarizeWorkload(resolved.structure as unknown as Parameters<typeof summarizeWorkload>[0])
          if (summary.total_distance_m > 0) derivedTargetVolume = Math.round(summary.total_distance_m)
          if (summary.total_duration_s > 0) derivedTargetDuration = Math.round(summary.total_duration_s)
        }
      }

      // GUARDAR NO DESTRUYE (ver lib/workouts/structure-loss.ts). El `??
      // { version: 1, steps: [] }` de aquí abajo es un relleno: cuando el
      // escalado no produce estructura, escribía una VACÍA encima de la que el
      // peldaño derivado ya tenía. Eso no es propagar, es borrar — y sin decir
      // nada. Que un nivel derivado mida MENOS que otro es normal (para eso
      // está la regla de escalado), así que aquí no se compara volumen: se
      // corta el único caso que nunca es intencionado, el vacío sobre lo lleno.
      const escaladoVacio =
        !resolved.structure ||
        !isValidStructure(resolved.structure as unknown) ||
        medirEstructura(resolved.structure as unknown as WorkoutStructure).pasos === 0
      if (
        existing &&
        escaladoVacio &&
        medirEstructura(existing.structure as unknown as WorkoutStructure).pasos > 0
      ) {
        peldanosPreservados++
        continue
      }

      const estructuraEscrita = (resolved.structure ?? { version: 1, steps: [] }) as Json

      /* ── LA NOTACIÓN ES SUYA — NUNCA SE ESCRIBE ENCIMA ──────────────────
       *
       * Decisión del entrenador (2026-08-18): «hay que hacer dos campos, uno
       * para la descripción y otro para los bloques, así es compatible con TP y
       * con intervals». O sea: `description` y `structure` no compiten por ser
       * la verdad, conviven a propósito — la descripción es SU texto (lo que él
       * lee, y lo que viaja como descripción a TrainingPeaks e intervals.icu) y
       * la estructura son los pasos que van al reloj. Los dos se publican.
       *
       * Consecuencia directa para esta función: la propagación sabe escalar la
       * ESTRUCTURA (para eso es la regla), pero NO puede producir una notación
       * suya para otro nivel. Antes lo fingía: copiaba `cp.description` —el
       * texto del ancla, sin escalar— al lado de la estructura YA escalada.
       * Medido en seco el 2026-08-18 sobre la base real
       * (`scripts/eval/_propagacion-mina.ts` (archivo 2026-10-11-scripts-versionados)), eso dejaba:
       *
       *   · 203 de 207 peldaños (98,1 %) con el texto diciendo una cantidad y la
       *     estructura otra — hoy, solo con las 14 familias YA calibradas;
       *   · 435 de 456 (95,4 %) en cuanto se calibren las 29 que faltan;
       *   · y 117 notaciones SUYAS destruidas: los niveles derivados que hoy
       *     tienen texto propio y CORRECTO (`85' continuo Z2` con 85' al lado)
       *     pasaban a decir `170' continuo Z2` con 85' al lado. Los 117 estaban
       *     cuadrados antes de propagar.
       *
       * Reescribir su notación desde la estructura queda DESCARTADO por él (y
       * medido: el texto redibujado difiere del suyo en el 73,3 % de los
       * peldaños y se come sus alternativas tipo `o 200Z1`). Así que las únicas
       * salidas honestas son no escribir texto, o escribirlo marcado — y marcarlo
       * hoy no tiene dónde: `structure_status` solo admite
       * parsed/partial/manual/unparsed y ninguno significa "heredado del ancla,
       * sin revisar". Se aplica la primera:
       *
       *   1. Un peldaño que YA existe NUNCA pierde su notación (ni la suya ni la
       *      que hubiera). `description` sale del UPDATE.
       *   2. Al CREAR uno, la notación del ancla solo se copia si SIGUE SIENDO
       *      CIERTA para ese nivel (la estructura escalada mide lo mismo). Si no,
       *      se crea sin texto: el hueco se ve en pantalla y lo escribe él.
       *   3. Si al escalar la estructura la notación existente deja de cuadrar,
       *      no se toca — pero tampoco se calla: sale en `notacionesDesfasadas`.
       *
       * `desfaseNotacion` (lib/workouts/structure-loss.ts) es SIMÉTRICO a
       * propósito, al revés que `perdidaAlGuardar`: aquí crecer miente igual que
       * encoger, y el freno de guardado solo mira si se encoge.
       */
      const anclaSigueValiendo =
        desfaseNotacion(
          cp.structure as unknown as WorkoutStructure | null,
          estructuraEscrita as unknown as WorkoutStructure | null,
        ) === null

      const peldanoPayload = {
        block_id: blockInfo.block_id,
        variation_index: cp.variation_index,
        // `description` es NOT NULL en la tabla: "sin notación" se escribe como
        // cadena vacía, que es lo que la escalera pinta como hueco.
        description: anclaSigueValiendo ? cp.description : "",
        structure: estructuraEscrita,
        // ABIERTO (decisión suya, y necesita migración): con la notación vacía,
        // `parsed` no describe nada — no se ha leído ningún texto, la estructura
        // viene de la regla de escalado. Ninguno de los cuatro valores permitidos
        // (parsed/partial/manual/unparsed) dice "escalada por regla, sin
        // notación". Se deja como estaba para no cambiar el vocabulario por la
        // puerta de atrás; el arreglo es un valor nuevo o una columna propia.
        structure_status: cp.structure_status ?? "parsed",
        peldano_locked: false,
      }

      // D4.3: métricas de dureza DERIVADAS de la estructura ESCALADA de ESTE
      // nivel (no de la semilla): cada nivel tiene su propia dosis, así que
      // recalculamos por peldaño derivado, no copiamos las del canónico.
      // Con la zona de la celda: el trabajo mudo hereda (P0-5).
      const hardnessPatch = computeWorkoutHardnessPatch(
        peldanoPayload.structure as unknown as WorkoutStructure | null,
        { cellZone: familyZoneCode },
      )

      // PROCEDENCIA `machine_generated`: la propagación ESCALA el canónico del
      // entrenador por una regla (factores por nivel) — es decir, se inventa
      // números que él no ha escrito. No es `machine_composed`: componer es
      // pegar piezas suyas LITERALES, sin estirar ni encoger nada. Esta ruta
      // dejaba `source` en NULL, que es como la familia natación·Z3 acabó
      // pareciendo suya (bloques 524-532, corregidos a mano el 2026-08-12 por
      // la migración 20260812120000 catorce días después de sembrarse).
      if (existing) {
        const textoExistente = (existing.description ?? "").trim()

        // La estructura que había es el respaldo de la notación que hay: si la
        // nueva mide distinto, ese texto deja de describir este peldaño. No se
        // toca (es suyo) pero se reporta. Comparar estructura contra estructura
        // —y no re-leer el texto— evita las falsas alarmas de la notación que el
        // lector no sabe leer, y da la MISMA cuenta: 19 casos hoy, 28 con las
        // reglas que faltan (medido en `scripts/eval/_propagacion-mina.ts` (archivo 2026-10-11-scripts-versionados) por
        // los dos caminos).
        if (textoExistente) {
          const desfase = desfaseNotacion(
            existing.structure as unknown as WorkoutStructure | null,
            estructuraEscrita as unknown as WorkoutStructure | null,
          )
          if (desfase) {
            notacionesDesfasadas.push({
              levelN: levelRow.n,
              variationIndex: cp.variation_index as number,
              texto: textoExistente,
              resumen: desfase.resumen,
            })
          }
        }

        await supabase.from("workouts").update({
          // `description` NO va aquí: la notación del peldaño derivado es suya.
          // Solo se RELLENA si está vacía y la del ancla sigue siendo cierta —
          // llenar un hueco no es sobrescribir. Y `structure_status` tampoco se
          // pisa: califica a la notación que no estamos tocando (si esa fila era
          // `manual`, seguirlo diciendo es lo correcto).
          ...(textoExistente === "" && anclaSigueValiendo
            ? { description: cp.description, structure_status: cp.structure_status ?? "parsed" }
            : {}),
          structure: peldanoPayload.structure as never,
          peldano_locked: false,
          source: "machine_generated",
          ...hardnessPatch,
        }).eq("id", existing.id)
      } else {
        if (!anclaSigueValiendo) peldanosSinNotacion++
        await supabase.from("workouts").insert({
          ...peldanoPayload,
          structure: peldanoPayload.structure as never,
          source: "machine_generated",
          ...hardnessPatch,
        })
      }
    }

    // D4.3: mecánica dominante de la escalera de ESTE nivel derivado — una
    // vez por nivel tocado (no por peldaño). Best-effort: ver
    // lib/library/block-hardness-sync.ts (no deshace los peldaños ya escritos
    // si este paso falla).
    await syncBlockLadderMechanic(supabase, blockInfo.block_id)

    /* 5f. Targets y `derived_from_canonical_at` del block-nivel.
     *
     * UN TARGET QUE NO SE HA CALCULADO NO SE ESCRIBE. `derivedTarget*` se
     * calcula a partir del peldaño base de ESTE nivel, y ese peldaño puede no
     * llegar a escribirse: con candado, preservado por escalado vacío, o —desde
     * hoy— por ser suyo. Cuando eso pasa, las dos variables siguen en `null` y
     * el UPDATE metía `null` encima de los targets que el bloque YA tenía. No
     * es teórico: en natación·Z2·desarrollo_generico los nueve niveles
     * derivados tienen UN peldaño y los nueve están bloqueados, así que bajar
     * su N10 les vaciaba `target_duration_seconds` y `target_volume_meters` sin
     * decir nada. Es el mismo principio que "guardar no destruye": escribir
     * vacío encima de lo lleno nunca es lo que se pedía.
     */
    await supabase
      .from("workout_blocks")
      .update({
        family_id: familyId,
        derived_from_canonical_at: now,
        ...(derivedTargetDuration != null
          ? { target_duration_seconds: derivedTargetDuration }
          : {}),
        ...(derivedTargetVolume != null ? { target_volume_meters: derivedTargetVolume } : {}),
      })
      .eq("id", blockInfo.block_id)

    // 5g. Asegurar que family_id está seteado en la semilla (canónico) también.
    //     Una sola vez, en la primera iteración NO saltada. Antes se ligaba a
    //     n===1, pero con anclaje N1 puede ser la propia semilla (excluida) o
    //     estar locked; un flag lo hace robusto a cualquier nivel ancla.
    if (!canonicalLinked) {
      await supabase
        .from("workout_blocks")
        .update({ family_id: familyId })
        .eq("id", canonical.id)
        .is("family_id", null)
      canonicalLinked = true
    }

    levelsWritten++
  }

  // ── 6. Regenerar workout_variations para los niveles tocados ──────────────
  // Se importa dinámicamente para evitar circular deps (variation-cache importa
  // block-resolver, que ahora exporta resolveWithRule).
  // generateAllVariations regenera para TODOS los niveles × semanas del block,
  // lo cual es idempotente (upsert).
  //
  // Nota: solo lo hacemos si se escribieron bloques (evitar trabajo innecesario).
  if (levelsWritten > 0) {
    try {
      const { generateAllVariations } = await import("@/lib/library/variation-cache")

      // Regenerar el canónico
      await generateAllVariations(canonical.id)

      // Regenerar los bloques derivados escritos
      for (const levelRow of levelsToDerive) {
        const { data: blockRow } = await supabase
          .from("workout_blocks")
          .select("id, level_locked")
          .eq("family_id", familyId)
          .eq("level_id", levelRow.id)
          .maybeSingle()
        if (blockRow && !blockRow.level_locked) {
          await generateAllVariations(blockRow.id)
        }
      }
    } catch (_err) {
      // generateAllVariations es best-effort: no fallamos la propagación si falla.
      // El caller puede reintentar la regeneración de caché por separado.
    }
  }

  // CONSTANCIA, no solo aviso. `notacionesDesfasadas` viaja en el resultado para
  // que el diálogo lo pinte, pero hoy ninguno de los tres callers
  // (adapt-levels-actions, catalog-cell-actions, acceptFamilyScalingRule) lo
  // lee todavía — y una contradicción que solo existe en un valor de retorno
  // que nadie mira es una contradicción en silencio. Hasta que la superficie lo
  // muestre, queda en el log del servidor: es el único rastro persistente que
  // esta función puede dejar sin tocar el esquema.
  if (notacionesDesfasadas.length > 0) {
    console.warn(
      `[propagateFamily] familia ${familyId}: ${notacionesDesfasadas.length} notación(es) del entrenador ` +
        `quedan diciendo otra cantidad que su estructura recién escalada. No se ha tocado ninguna. ` +
        notacionesDesfasadas
          .map((n) => `N${n.levelN}/peldaño ${n.variationIndex}: ${n.resumen}`)
          .join(" · "),
    )
  }

  return {
    ok: true,
    levelsWritten,
    levelsSkipped,
    ...(peldanosPreservados > 0 ? { peldanosPreservados } : {}),
    ...(peldanosBloqueados > 0 ? { peldanosBloqueados } : {}),
    ...(peldanosSinNotacion > 0 ? { peldanosSinNotacion } : {}),
    ...(peldanosDelEntrenador > 0 ? { peldanosDelEntrenador } : {}),
    ...(notacionesDesfasadas.length > 0 ? { notacionesDesfasadas } : {}),
  }
}
