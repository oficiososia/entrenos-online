/**
 * rung-generator.test.ts
 *
 * LLM mockeado siempre (nada de llamadas reales). Dos capas:
 * - Unitarias puras sobre `checkHardLaw` / `volumeMatches` / `deriveMechanic`
 *   con estructuras construidas a mano (control total sobre density/
 *   continuity/volumen — sin pasar por el parser).
 * - Integración sobre `findOrGenerateRung` con un Supabase falso (mismo
 *   patrón `chainable`/`makeSupabaseMock` que lib/planning/family-progress.test.ts)
 *   y el LLM mockeado vía `vi.mock("ai")`. Los textos que "genera" el LLM se
 *   miden con el parser REAL (measureHardness/parseWorkoutDescription) para
 *   no dar por buenas cifras calculadas a mano.
 *
 * OJO notación real del parser (lib/workouts/parser.ts): la zona va PEGADA a
 * la cantidad, ANTES de cualquier cláusula `r=`/`R=` — "2x5'Z5 r=1'", NUNCA
 * "2x5' r=1' Z5" (esa forma cuelga la zona del `rest`, no del `interval`, y
 * measureHardness no la considera "en zona").
 */

import { describe, it, expect, vi, beforeEach } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"

const generateObjectMock = vi.fn()
vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}))
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }))
// Mock PARCIAL: solo `modelFor` se stubea. El resto de exports (p. ej.
// `MODEL_KEY_FOR_TASK`, que consume el registro de gasto) tiene que seguir vivo.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}))

import {
  findOrGenerateRung,
  deriveMechanic,
  checkHardLaw,
  checkMechanic,
  collectWorkDistances,
  continuousCapFor,
  isLegalRepDistance,
  volumeMatches,
  DEFAULT_HARDNESS_TOLERANCE,
  DEFAULT_MAX_ATTEMPTS,
  type RungCoordinate,
  type RungSiblingMetric,
} from "@/lib/ai/rung-generator"
import { measureHardness } from "@/lib/workouts/hardness"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { TOPE_Z4_BICI_LLANO_S } from "@/lib/workouts/tope-continuo"
import type { Database } from "@/lib/database.types"
import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Fixtures: estructuras construidas a mano (control exacto de density/       */
/* continuity/volumen — sin pasar por el parser)                              */
/* -------------------------------------------------------------------------- */

/** repeat(reps){ interval(pieceSeconds,zone) [; rest(restSeconds)] } — ciclismo (segundos). */
function timeStructure(reps: number, pieceSeconds: number, restSeconds: number, zone = "Z5"): WorkoutStructure {
  const children: Step[] = [{ type: "interval", duration_s: pieceSeconds, target: { zone } }]
  if (restSeconds > 0) children.push({ type: "rest", duration_s: restSeconds, target: { zone: "Z1" } })
  return { version: 1, steps: [{ type: "repeat", reps, children }] }
}

// Tres peldaños al MISMO volumen (600s en zona) con dureza baja/media/alta.
const SIB_LOW = timeStructure(10, 60, 60) // 10x60" r=60": zona=600 recup=600 dens=.5 cont=.1 -> dureza .22
const SIB_MID = timeStructure(2, 300, 60) // 2x5' r=1': zona=600 recup=120 dens=.833 cont=.5 -> dureza .6
const SIB_HIGH = timeStructure(1, 600, 0) // 1x10' continuo: dens=1 cont=1 -> dureza 1.0

const HARD_LOW = measureHardness(SIB_LOW, { targetZone: "Z5" })
const HARD_MID = measureHardness(SIB_MID, { targetZone: "Z5" })
const HARD_HIGH = measureHardness(SIB_HIGH, { targetZone: "Z5" })

const COORD: RungCoordinate = {
  discipline_code: "ciclismo",
  zone_code: "Z5",
  objective_code: "umbral",
  level_n: 5,
}

/** repeat(reps){ interval(distMeters,zone) ; rest(restSeconds en tiempo) } — carrera/natación (metros). */
function distStructure(
  reps: number,
  distMeters: number,
  restSeconds: number,
  zone = "Z4",
  poolLengthM?: number,
): WorkoutStructure {
  const children: Step[] = [{ type: "interval", distance_m: distMeters, target: { zone } }]
  if (restSeconds > 0) children.push({ type: "rest", duration_s: restSeconds, target: { zone: "Z1" } })
  const s: WorkoutStructure = { version: 1, steps: [{ type: "repeat", reps, children }] }
  if (poolLengthM) s.pool_length_m = poolLengthM
  return s
}

const COORD_RUN_Z4: RungCoordinate = {
  discipline_code: "carrera",
  zone_code: "Z4",
  objective_code: "desarrollo_habilidad",
  level_n: 5,
}

const COORD_SWIM_Z5: RungCoordinate = {
  discipline_code: "natacion",
  zone_code: "Z5",
  objective_code: "umbral",
  level_n: 5,
}

/* -------------------------------------------------------------------------- */
/* Fake Supabase (mismo patrón que lib/planning/family-progress.test.ts)      */
/* -------------------------------------------------------------------------- */

function chainable(value: unknown) {
  const obj: Record<string, unknown> = {}
  for (const m of ["select", "eq", "maybeSingle"]) obj[m] = () => obj
  obj.then = (resolve: (v: unknown) => unknown) => Promise.resolve(value).then(resolve)
  return obj
}

function idRow(id: number) {
  return { data: { id }, error: null }
}

interface SiblingFixture {
  id: number
  variationIndex: number
  description: string
  structure: WorkoutStructure | null
  source: string | null // null = coach
}

function sib(
  id: number,
  variationIndex: number,
  description: string,
  structure: WorkoutStructure,
  source: string | null = null,
): SiblingFixture {
  return { id, variationIndex, description, structure, source }
}

/** Supabase falso para una única celda (la que resuelve resolveCoordinateIds + fetchCell). */
function supabaseForCell(
  siblings: SiblingFixture[],
  zoneVolumeSeconds: number | null = null,
): SupabaseClient<Database> {
  const tableResponses: Record<string, unknown> = {
    disciplines: idRow(1),
    zones: idRow(10),
    objectives: idRow(100),
    athlete_levels: idRow(1000),
    // Los bloques del nivel (una lista: con un segundo bloque, dos).
    workout_blocks: {
      data: [
        {
          id: 999,
          zone_volume_seconds: zoneVolumeSeconds,
          zone_volume_meters: null,
          workouts: siblings.map((s) => ({
            id: s.id,
            description: s.description,
            structure: s.structure,
            variation_index: s.variationIndex,
            source: s.source,
          })),
        },
      ],
      error: null,
    },
  }
  const from = vi.fn((table: string) => chainable(tableResponses[table] ?? { data: null, error: null }))
  return { from } as unknown as SupabaseClient<Database>
}

function mockLlmText(text: string) {
  generateObjectMock.mockResolvedValueOnce({ object: { text, rationale: "test" } })
}

beforeEach(() => {
  generateObjectMock.mockReset()
})

/* ========================================================================== */
/* Unitarias puras: volumeMatches                                             */
/* ========================================================================== */

describe("volumeMatches", () => {
  it("acepta dentro del 5% relativo por defecto", () => {
    expect(volumeMatches(600, 600)).toBe(true)
    expect(volumeMatches(620, 600)).toBe(true) // +3.3%
    expect(volumeMatches(580, 600)).toBe(true) // -3.3%
  })

  it("rechaza fuera del 5%", () => {
    expect(volumeMatches(700, 600)).toBe(false) // +16.7%
    expect(volumeMatches(400, 600)).toBe(false)
  })

  it("acepta un toleranceRatio explícito distinto", () => {
    expect(volumeMatches(900, 600, 0.5)).toBe(true) // +50%, con tolerancia 50%
  })
})

/* ========================================================================== */
/* Unitarias puras: deriveMechanic                                            */
/* ========================================================================== */

describe("deriveMechanic", () => {
  function metric(variationIndex: number, m: ReturnType<typeof measureHardness>): RungSiblingMetric {
    return { variationIndex, metrics: m }
  }

  it("PLANA cuando no hay hermanos medibles", () => {
    expect(deriveMechanic([])).toBe("PLANA")
  })

  it("PLANA cuando density/continuity/volumen apenas se mueven", () => {
    const a = metric(1, measureHardness(timeStructure(4, 100, 50), { targetZone: "Z5" }))
    const b = metric(2, measureHardness(timeStructure(4, 100, 50), { targetZone: "Z5" }))
    expect(deriveMechanic([a, b])).toBe("PLANA")
  })

  it("densidad cuando el recupero se mueve mucho más que la continuidad", () => {
    // Mismo nº de piezas y mismo tamaño de pieza (continuidad constante):
    // solo cambia el descanso -> densidad sube, continuidad plana.
    const a = metric(1, measureHardness(timeStructure(5, 100, 100), { targetZone: "Z5" }))
    const b = metric(2, measureHardness(timeStructure(5, 100, 20), { targetZone: "Z5" }))
    expect(deriveMechanic([a, b])).toBe("densidad")
  })

  it("consolidacion cuando se juntan piezas sin apenas tocar el descanso relativo", () => {
    const a = metric(1, HARD_LOW) // 10x60 r=60
    const b = metric(10, HARD_HIGH) // 1x600 continuo
    expect(deriveMechanic([a, b])).toBe("consolidacion")
  })

  it("volumen cuando 1er vs último peldaño cambia >15% de trabajo con density/continuity planas (corrección coach 2026-08-02)", () => {
    // Misma FORMA (mismo reps, misma proporción pieza:descanso) a dos escalas
    // de volumen distintas: density y continuity salen IDÉNTICAS (son
    // invariantes de escala), solo cambia el volumen absoluto.
    const small = timeStructure(3, 200, 60) // 600s
    const big = timeStructure(3, 300, 90) // 900s, misma proporción 200:60=300:90
    const mSmall = measureHardness(small, { targetZone: "Z5" })
    const mBig = measureHardness(big, { targetZone: "Z5" })
    expect(mSmall.density).toBeCloseTo(mBig.density, 6)
    expect(mSmall.continuity).toBeCloseTo(mBig.continuity, 6)
    expect(mBig.zoneSeconds).toBeGreaterThan(mSmall.zoneSeconds * 1.15)

    const a = metric(1, mSmall)
    const b = metric(10, mBig)
    expect(deriveMechanic([a, b])).toBe("volumen")
  })

  it("mixta cuando densidad y continuidad se mueven de forma comparable", () => {
    const a = metric(1, HARD_LOW)
    const b = metric(5, HARD_MID)
    // HARD_LOW->HARD_MID mueve density (.5->.833) y continuity (.1->.5); ningún
    // rango domina al otro por >1.5x -> mixta.
    expect(deriveMechanic([a, b])).toBe("mixta")
  })

  it("ordena por variationIndex antes de comparar 1er/último (no depende del orden de entrada)", () => {
    const small = measureHardness(timeStructure(3, 200, 60), { targetZone: "Z5" })
    const big = measureHardness(timeStructure(3, 300, 90), { targetZone: "Z5" })
    // Pasados en orden INVERSO (el de mayor variationIndex primero en el array).
    expect(deriveMechanic([metric(10, big), metric(1, small)])).toBe("volumen")
  })
})

/* ========================================================================== */
/* Unitarias puras: checkHardLaw                                              */
/* ========================================================================== */

describe("checkHardLaw", () => {
  it("no viola nada con una estructura conforme", () => {
    const s = timeStructure(5, 100, 60) // 5 reps, 100s < tope Z5 (900s), <30 reps
    const m = measureHardness(s, { targetZone: "Z5" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z5" }, "s")
    expect(check.violations).toEqual([])
  })

  it("rechaza >=30 repeticiones SIEMPRE (doctrina §2.2)", () => {
    const s = timeStructure(40, 15, 15) // 40 repeticiones
    const m = measureHardness(s, { targetZone: "Z5" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z5" }, "s")
    expect(check.violations.some((v) => v.includes("40 repeticiones"))).toBe(true)
  })

  it("rechaza un tramo continuo por encima del tope de la zona (bici Z4 llano = su 20', 16-oct)", () => {
    const s = timeStructure(1, 1500, 0, "Z4") // pieza única de 25' en Z4, sin contexto de puerto
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z4" }, "s")
    expect(check.violations.some((v) => v.includes("tramo continuo") && v.includes("corpus_sesiones"))).toBe(true)
  })

  it("su `2x16' Z4 en llano` ya no viola el tope (antes 2', hoy su tramo más largo)", () => {
    const s = timeStructure(2, 960, 240, "Z4")
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z4" }, "s")
    expect(check.violations).toEqual([])
    expect(continuousCapFor("ciclismo", "Z4", "s")?.cap).toBe(TOPE_Z4_BICI_LLANO_S)
    expect(continuousCapFor("ciclismo", "Z4", "s", true)).toEqual({ cap: 3600, fuente: "doctrina §2.1" })
  })

  it("el contexto de puerto/cuesta sube el tope de Z4 bici (doctrina §2.1: 'el contexto manda')", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 300, target: { zone: "Z4", modifier: "puerto 5%" } }],
    }
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z4" }, "s")
    expect(check.violations).toEqual([])
  })

  it("rechaza cuando la dimensión medida no es la del ancla", () => {
    const s = timeStructure(5, 100, 60)
    const m = measureHardness(s, { targetZone: "Z5" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z5" }, "m")
    expect(check.violations.some((v) => v.includes("dimensión"))).toBe(true)
  })

  /* ---------------------------------------------------------------------- */
  /* Z4 de NATACIÓN — la fila que faltaba en CONTINUOUS_CAP                  */
  /*                                                                        */
  /* `doctrina-escalera.md` §2.1 la dejaba en «muestra corta» y este         */
  /* comprobador leía ese hueco como «sin tope»: `continuousCapFor` devolvía */
  /* null y checkHardLaw callaba ante un `1x1700Z4` de nado. El techo sí     */
  /* está medido, en `docs/metodologias/umbral-natacion-z4.md` §4 (regla a): */
  /* un tramo continuo de Z4 en un main repetible ≤ ~800 m.                  */
  /* ---------------------------------------------------------------------- */

  /** Estructura de natación desde texto REAL, con el parser de verdad. */
  function nado(texto: string): WorkoutStructure {
    const p = parseWorkoutDescription(texto, "natacion")
    if (p.status !== "parsed" || !p.structure) throw new Error(`no parsea "${texto}" (${p.status})`)
    return p.structure as WorkoutStructure
  }

  it("rechaza un continuo de Z4 nado por encima de 800 m (umbral-natacion-z4.md §4, regla (a))", () => {
    const s = nado("1x1700Z4")
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z4" }, "m")
    expect(check.violations.some((v) => v.includes("tramo continuo"))).toBe(true)
    expect(check.violations.some((v) => v.includes("800 m"))).toBe(true)
  })

  /* ---------------------------------------------------------------------- */
  /* Z1 de NATACIÓN — el hueco por el que entró el «4800m continuo»          */
  /*                                                                        */
  /* CONTINUOUS_CAP empieza en Z4, así que `continuousCapFor(...,"Z1",...)`  */
  /* devolvía null: NINGÚN continuo de Z1 podía violar la ley, midiera 2.400 */
  /* o 48.000 m. El catálogo tiene hoy un `4800m continuo Z1` en el N10 —    */
  /* CUATRO VECES el tirón más largo que el entrenador escribe en dos        */
  /* temporadas (1.200 m, `3x1200`, 2024-08-21). El tope vive ahora en       */
  /* `doctrina-z1.ts`, indexado por FUNCIÓN, porque él no firma uno único:   */
  /* «un rodaje suave admite más continuo que una sesión con intención».     */
  /* ---------------------------------------------------------------------- */

  it("rechaza el 4800m continuo de Z1 nado: es 4x su tirón más largo medido (1.200 m)", () => {
    const s = nado("1x4800Z1")
    const m = measureHardness(s, { targetZone: "Z1" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z1" }, "m")
    expect(check.violations.some((v) => v.includes("tramo continuo"))).toBe(true)
    expect(check.violations.some((v) => v.includes("1200 m"))).toBe(true)
  })

  it("...y su 3x1200 con descanso pasa: el tope es SU máximo observado, no uno más estrecho", () => {
    // OJO — el descanso va EXPLÍCITO a propósito. `3x1200` a secas (que es como
    // él lo escribe) se mide como UN tramo continuo de 3.600 m, porque sin
    // descanso entre repeticiones eso es literalmente lo que es. Su notación
    // omite el descanso de rutina, así que la ley dura solo puede aplicarse
    // sobre estructura con el descanso puesto — no sobre su texto crudo.
    const s = nado("3x1200Z1 r=1'")
    const m = measureHardness(s, { targetZone: "Z1" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z1" }, "m")
    expect(check.violations).toEqual([])
  })

  it("bici y carrera NO tienen tope de continuidad en Z1: el continuo largo es su forma normal", () => {
    // 83 de sus 87 sesiones de Z1 de bici son un número de minutos y nada más;
    // un tope aquí sería el tope de volumen con otro nombre.
    expect(continuousCapFor("ciclismo", "Z1", "s")).toBeNull()
    expect(continuousCapFor("carrera", "Z1", "s")).toBeNull()
    expect(continuousCapFor("natacion", "Z1", "m")?.cap).toBe(1200)
  })

  it("...y la condición PUEDE ser falsa: 800 m clavados pasan (el documento dice ≤ ~800, no < 800)", () => {
    const s = nado("1x800Z4")
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z4" }, "m")
    expect(check.violations).toEqual([])
  })

  it("el mismo volumen FRACCIONADO no toca el tope: lo que se acota es el tramo, no la sesión", () => {
    const s = nado(`4x400Z4 r=30"`) // 1600 m en cuatro trozos de 400
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z4" }, "m")
    expect(check.violations).toEqual([])
  })

  it("Z3 de nado sigue SIN tope: ningún documento lo mide, y no se inventa uno", () => {
    const s = nado("1x1700Z3")
    const m = measureHardness(s, { targetZone: "Z3" })
    const check = checkHardLaw(s, m, { discipline_code: "natacion", zone_code: "Z3" }, "m")
    expect(check.violations).toEqual([])
  })
})

/* ========================================================================== */
/* Unitarias puras: guardarraíl de mecánica                                   */
/* ========================================================================== */

describe("collectWorkDistances", () => {
  it("recoge las distancias de trabajo, ignora los descansos (no expande reps: dedup vía Set aguas arriba)", () => {
    const s = distStructure(16, 1000, 90) // 16x1000 r=1'30" (descanso en tiempo, no en metros)
    expect(collectWorkDistances(s)).toEqual([1000])
  })

  it("multi-distancia: recoge cada distancia distinta", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 2500, target: { zone: "Z5" } },
        { type: "interval", distance_m: 2000, target: { zone: "Z5" } },
        { type: "interval", distance_m: 1500, target: { zone: "Z5" } },
      ],
    }
    expect(new Set(collectWorkDistances(s))).toEqual(new Set([2500, 2000, 1500]))
  })
})

describe("isLegalRepDistance", () => {
  const anchor = new Set([1000])

  it("mecánica (a): la distancia intacta del ancla es legal", () => {
    expect(isLegalRepDistance(1000, anchor, false, 25)).toBe(true)
  })

  it("mecánica (b): un divisor entero (mitad/cuarto/quinto) es legal", () => {
    expect(isLegalRepDistance(500, anchor, false, 25)).toBe(true)
    expect(isLegalRepDistance(250, anchor, false, 25)).toBe(true)
    expect(isLegalRepDistance(200, anchor, false, 25)).toBe(true)
  })

  it("700 desde 1000 es ILEGAL (no divide entero): la deriva de nano", () => {
    expect(isLegalRepDistance(700, anchor, false, 25)).toBe(false)
  })

  it("natación: un divisor que NO es múltiplo de piscina se rechaza", () => {
    // 1000/3 no es entero; probamos un anchor donde el divisor existe pero no
    // cuadra con la piscina: ancla 300, split 100 (múltiplo de 25 y 50) vs 60.
    const swimAnchor = new Set([300])
    expect(isLegalRepDistance(100, swimAnchor, true, 50)).toBe(true) // 300/3, y 100 múltiplo de 50
    expect(isLegalRepDistance(60, swimAnchor, true, 50)).toBe(false) // 300/5 entero, pero 60 no es múltiplo de 50
  })

  it("sin ancla de distancia no bloquea nada", () => {
    expect(isLegalRepDistance(700, new Set<number>(), false, 25)).toBe(true)
  })
})

describe("checkMechanic", () => {
  const anchor = new Set([1000])

  it("estilo coach (500 y 1000 desde ancla 1000) NO viola", () => {
    const coach = distStructure(10, 500, 60, "Z4") // 10x500Z4
    expect(checkMechanic(coach, anchor, "m", "carrera").violations).toEqual([])
    const coach1000 = distStructure(9, 1000, 90, "Z4")
    expect(checkMechanic(coach1000, anchor, "m", "carrera").violations).toEqual([])
  })

  it("estilo nano (700 desde ancla 1000) es RECHAZADO", () => {
    const nano = distStructure(9, 700, 90, "Z4") // 9x700Z4: 700 no divide 1000
    const check = checkMechanic(nano, anchor, "m", "carrera")
    expect(check.violations.length).toBeGreaterThan(0)
    expect(check.violations[0]).toContain("700")
  })

  it("celda de TIEMPO: no aplica (unit 's' → sin violaciones)", () => {
    const s = timeStructure(3, 200, 60)
    expect(checkMechanic(s, anchor, "s", "ciclismo").violations).toEqual([])
  })

  it("natación: split no-múltiplo de piscina se rechaza", () => {
    const swimAnchor = new Set([300])
    const bad = distStructure(5, 60, 30, "Z5") // 5x60: 300/5 entero pero 60 no múltiplo de 50
    expect(checkMechanic(bad, swimAnchor, "m", "natacion", 50).violations.length).toBeGreaterThan(0)
    const good = distStructure(3, 100, 30, "Z5") // 3x100: 300/3, 100 múltiplo de 50
    expect(checkMechanic(good, swimAnchor, "m", "natacion", 50).violations).toEqual([])
  })

  it("los descansos NO disparan el guardarraíl (aunque su distancia sea ilegal)", () => {
    // Trabajo legal (500 desde 1000) + un descanso EN METROS de 700 (ilegal si
    // se validara). El descanso no debe contar.
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 500, target: { zone: "Z4" } },
            { type: "rest", distance_m: 700, target: { zone: "Z1" } },
          ],
        },
      ],
    }
    expect(checkMechanic(s, anchor, "m", "carrera").violations).toEqual([])
  })
})

/* ========================================================================== */
/* Integración: findOrGenerateRung                                            */
/* ========================================================================== */

describe("findOrGenerateRung — BUSCAR en catálogo", () => {
  it("encuentra el peldaño existente cuya dureza cae dentro de tolerancia", async () => {
    const supabase = supabaseForCell([
      sib(1, 1, "10x60\"Z5 r=60\"", SIB_LOW),
      sib(2, 5, "2x5'Z5 r=1'", SIB_MID),
      sib(3, 10, "1x10'Z5", SIB_HIGH),
    ])

    const result = await findOrGenerateRung(supabase, {
      ...COORD,
      durezaObjetivo: HARD_MID.hardness, // exacto -> desviación 0, cae en cualquier tolerancia
    })

    expect(result.origen).toBe("catalogo")
    expect(result.workoutId).toBe(2)
    expect(result.desviacion).toBeCloseTo(0, 6)
    expect(generateObjectMock).not.toHaveBeenCalled()
  })

  it("no encuentra nada dentro de tolerancia y genera en su lugar (no elige el más cercano fuera de banda)", async () => {
    const supabase = supabaseForCell([sib(1, 1, "10x60\"Z5 r=60\"", SIB_LOW), sib(2, 10, "1x10'Z5", SIB_HIGH)])

    // Objetivo a medio camino de ambos, bien fuera de +-0.08 de cualquiera.
    const target = (HARD_LOW.hardness + HARD_HIGH.hardness) / 2
    expect(Math.abs(target - HARD_LOW.hardness)).toBeGreaterThan(DEFAULT_HARDNESS_TOLERANCE)
    expect(Math.abs(target - HARD_HIGH.hardness)).toBeGreaterThan(DEFAULT_HARDNESS_TOLERANCE)

    mockLlmText("2x5'Z5 r=1'") // el LLM aporta lo que el catálogo no tiene

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: target })

    expect(result.origen).toBe("generado")
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
  })

  it("DESEMPATE: a igual distancia, gana el del coach (source IS NULL) sobre uno generado", async () => {
    // Mismo hermano exacto duplicado dos veces: mismo hardness -> desviación
    // idéntica para ambos. El generado se lista PRIMERO a propósito, para que
    // el test demuestre que el desempate reordena de verdad (no gana "el
    // primero del array").
    const supabase = supabaseForCell([
      sib(77, 6, "2x5'Z5 r=1' (variación)", SIB_MID, "llm_variation"),
      sib(42, 5, "2x5'Z5 r=1'", SIB_MID, null), // coach
    ])

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: HARD_MID.hardness })

    expect(result.origen).toBe("catalogo")
    expect(result.workoutId).toBe(42)
  })
})

describe("findOrGenerateRung — GENERAR", () => {
  it("genera cuando no hay nada cerca en el catálogo", async () => {
    const supabase = supabaseForCell([sib(1, 1, "10x60\"Z5 r=60\"", SIB_LOW), sib(2, 10, "1x10'Z5", SIB_HIGH)])

    const text = "2x5'Z5 r=1'"
    const parsed = parseWorkoutDescription(text, "ciclismo")
    expect(parsed.status).toBe("parsed")
    const measured = measureHardness(parsed.structure, { targetZone: "Z5" })
    expect(measured.measurable).toBe(true)

    mockLlmText(text)

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: measured.hardness })

    expect(result.origen).toBe("generado")
    expect(result.texto).toBe(text)
    expect(result.desviacion).toBeCloseTo(0, 6)
    expect(result.avisos).toEqual([])
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
  })

  it("rechaza y reintenta cuando lo generado cae fuera de tolerancia, y acepta el reintento bueno", async () => {
    const supabase = supabaseForCell([sib(1, 1, "10x60\"Z5 r=60\"", SIB_LOW), sib(2, 10, "1x10'Z5", SIB_HIGH)])

    const badText = "10x60\"Z5 r=60\"" // mismo volumen (600s) que el ancla, pero muy fraccionado
    const goodText = "2x5'Z5 r=1'"
    const goodMeasured = measureHardness(parseWorkoutDescription(goodText, "ciclismo").structure, { targetZone: "Z5" })
    const badMeasured = measureHardness(parseWorkoutDescription(badText, "ciclismo").structure, { targetZone: "Z5" })
    expect(Math.abs(badMeasured.hardness - goodMeasured.hardness)).toBeGreaterThan(DEFAULT_HARDNESS_TOLERANCE)

    mockLlmText(badText)
    mockLlmText(goodText)

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: goodMeasured.hardness })

    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(result.origen).toBe("generado")
    expect(result.texto).toBe(goodText)
    expect(result.avisos).toEqual([])
  })

  it("devuelve el mejor intento MARCADO como fuera-de-objetivo tras agotar los reintentos", async () => {
    const supabase = supabaseForCell([sib(1, 1, "10x60\"Z5 r=60\"", SIB_LOW), sib(2, 10, "1x10'Z5", SIB_HIGH)])

    const alwaysText = "2x5'Z5 r=1'" // válido y conforme, pero lejos del objetivo pedido
    const measured = measureHardness(parseWorkoutDescription(alwaysText, "ciclismo").structure, { targetZone: "Z5" })
    const farTarget = measured.hardness > 0.5 ? 0 : 1 // maximiza la distancia, siempre fuera de tolerancia
    expect(Math.abs(measured.hardness - farTarget)).toBeGreaterThan(DEFAULT_HARDNESS_TOLERANCE)

    generateObjectMock.mockResolvedValue({ object: { text: alwaysText, rationale: "test" } })

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: farTarget })

    expect(generateObjectMock).toHaveBeenCalledTimes(DEFAULT_MAX_ATTEMPTS)
    expect(result.origen).toBe("generado")
    expect(result.desviacion).toBeGreaterThan(DEFAULT_HARDNESS_TOLERANCE)
    expect(result.avisos.some((a) => a.includes("fuera_de_objetivo"))).toBe(true)
  })

  it("respeta la ley dura: un generado con >=30 repeticiones se rechaza AUNQUE su dureza y volumen cuadren", async () => {
    // Hermanos del catálogo lejos del objetivo (fuerzan generación, nunca un
    // acierto de catálogo con la dureza que se pide a continuación).
    const supabase = supabaseForCell([sib(1, 5, "2x5'Z5 r=1'", SIB_MID), sib(2, 10, "1x10'Z5", SIB_HIGH)])

    const badLawText = '40x15"Z5 r=15"' // 40 repeticiones: viola doctrina §2.2
    const badParsed = parseWorkoutDescription(badLawText, "ciclismo")
    expect(badParsed.status).toBe("parsed") // se parsea bien; lo que falla es la LEY, no el parser
    const badMeasured = measureHardness(badParsed.structure, { targetZone: "Z5" })
    expect(badMeasured.zoneSeconds).toBeCloseTo(HARD_LOW.zoneSeconds, 0) // mismo volumen que el ancla (600s)

    const goodText = "10x60\"Z5 r=60\"" // conforme (10 reps, mismo volumen), dureza cercana pero no idéntica

    mockLlmText(badLawText)
    mockLlmText(goodText)

    // Objetivo = la dureza EXACTA del intento malo: si la ley no se
    // comprobase, badLawText cuadraría a la primera (desviación 0, volumen
    // exacto) y el test fallaría devolviéndolo. Que gane el intento 2 (peor
    // ajuste de dureza, pero conforme) prueba que la ley pesa más que el ajuste.
    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: badMeasured.hardness })

    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(result.texto).toBe(goodText)
    expect(result.avisos.every((a) => !a.includes("ley_dura"))).toBe(true)
  })

  it("guardarraíl de mecánica: un estilo coach (500/1000 desde ancla 1000) PASA", async () => {
    // Celda carrera Z4 en METROS. Ancla = las distancias de los hermanos (1000).
    // Hermanos lejos del objetivo para forzar generación.
    const anchor16 = distStructure(16, 1000, 90, "Z4") // 16x1000 (N10, dureza ~0.06)
    const anchor7 = distStructure(7, 1000, 90, "Z4") // 7x1000 (dureza ~0.14)
    const supabase = supabaseForCell([
      sib(1, 10, '16x1000Z4 r=1\'30"', anchor16),
      sib(2, 5, '7x1000Z4 r=1\'30"', anchor7),
    ])

    // Generado estilo coach: 10x500 (mecánica b legal: 1000/2), volumen 5000 m
    // = igual que el ancla (mediana 7000? — no: usamos volumen del ancla). Para
    // que cuadre volumen, generamos 10x500 = 5000 y pedimos ese volumen objetivo.
    const goodText = '10x500Z4 r=1\'30"'
    const goodStruct = parseWorkoutDescription(goodText, "carrera").structure!
    const goodMeasured = measureHardness(goodStruct, { targetZone: "Z4" })
    expect(goodMeasured.unit).toBe("m")

    mockLlmText(goodText)

    const result = await findOrGenerateRung(supabase, {
      ...COORD_RUN_Z4,
      durezaObjetivo: goodMeasured.hardness,
      volumen: { modo: "objetivo", valor: goodMeasured.zoneSeconds },
    })

    expect(result.origen).toBe("generado")
    expect(result.texto).toBe(goodText)
    expect(result.avisos.every((a) => !a.includes("mecanica_ilegal"))).toBe(true)
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
  })

  it("guardarraíl de mecánica: un estilo nano (700 desde ancla 1000) es RECHAZADO y reintenta", async () => {
    const anchor16 = distStructure(16, 1000, 90, "Z4")
    const anchor7 = distStructure(7, 1000, 90, "Z4")
    const supabase = supabaseForCell([
      sib(1, 10, '16x1000Z4 r=1\'30"', anchor16),
      sib(2, 5, '7x1000Z4 r=1\'30"', anchor7),
    ])

    const badText = '9x700Z4 r=1\'30"' // 700 no divide 1000: distancia de repetición ILEGAL
    const goodText = '9x500Z4 r=1\'30"' // 500 = 1000/2: legal; mismo volumen 4500 m
    const goodStruct = parseWorkoutDescription(goodText, "carrera").structure!
    const goodMeasured = measureHardness(goodStruct, { targetZone: "Z4" })

    // El intento malo mide la MISMA dureza y volumen que el bueno (ambos c≈d≈,
    // 4500 m): sin el guardarraíl de mecánica, 9x700 cuadraría a la primera.
    const badStruct = parseWorkoutDescription(badText, "carrera").structure!
    const badMeasured = measureHardness(badStruct, { targetZone: "Z4" })
    expect(badMeasured.zoneSeconds).toBe(6300) // 9x700
    expect(goodMeasured.zoneSeconds).toBe(4500) // 9x500

    mockLlmText(badText)
    mockLlmText(goodText)

    const result = await findOrGenerateRung(supabase, {
      ...COORD_RUN_Z4,
      durezaObjetivo: goodMeasured.hardness,
      volumen: { modo: "objetivo", valor: goodMeasured.zoneSeconds }, // 4500 m
    })

    // Intento 1 (9x700) falla por MECÁNICA (700 ilegal) aunque el volumen no
    // cuadre también — lo que importa es que NO se acepta y se reintenta.
    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(result.texto).toBe(goodText)
    expect(result.avisos.every((a) => !a.includes("mecanica_ilegal"))).toBe(true)
  })

  it("guardarraíl de mecánica: si el nano NUNCA corrige, se devuelve el mejor MARCADO como mecanica_ilegal", async () => {
    const anchor16 = distStructure(16, 1000, 90, "Z4")
    const anchor7 = distStructure(7, 1000, 90, "Z4")
    const supabase = supabaseForCell([
      sib(1, 10, '16x1000Z4 r=1\'30"', anchor16),
      sib(2, 5, '7x1000Z4 r=1\'30"', anchor7),
    ])

    const badText = '9x700Z4 r=1\'30"' // ilegal en TODOS los intentos
    const badStruct = parseWorkoutDescription(badText, "carrera").structure!
    const badMeasured = measureHardness(badStruct, { targetZone: "Z4" })

    generateObjectMock.mockResolvedValue({ object: { text: badText, rationale: "test" } })

    const result = await findOrGenerateRung(supabase, {
      ...COORD_RUN_Z4,
      durezaObjetivo: badMeasured.hardness,
      volumen: { modo: "objetivo", valor: badMeasured.zoneSeconds }, // 6300 m: cuadra el volumen, solo falla la mecánica
    })

    expect(generateObjectMock).toHaveBeenCalledTimes(DEFAULT_MAX_ATTEMPTS)
    expect(result.origen).toBe("generado")
    expect(result.avisos.some((a) => a.includes("mecanica_ilegal"))).toBe(true)
  })

  it("guardarraíl de mecánica en NATACIÓN: un split no-múltiplo de piscina se rechaza y reintenta", async () => {
    // Celda natación Z5 en metros, piscina de 50. Ancla = 300 (hermanos).
    const anchorA = distStructure(6, 300, 60, "Z5", 50) // 6x300 (piscina 50)
    const anchorB = distStructure(4, 300, 60, "Z5", 50)
    const supabase = supabaseForCell([
      sib(1, 1, "6x300Z5 r=1'", anchorA),
      sib(2, 10, "4x300Z5 r=1'", anchorB),
    ])

    const badText = "5x60Z5 r=1'" // 300/5 entero PERO 60 no es múltiplo de 50 → ilegal en natación
    const goodText = "9x100Z5 r=1'" // 300/3, 100 múltiplo de 50 → legal; 900 m
    const goodStruct = parseWorkoutDescription(goodText, "natacion").structure!
    const goodMeasured = measureHardness(goodStruct, { targetZone: "Z5" })
    expect(goodMeasured.unit).toBe("m")

    mockLlmText(badText)
    mockLlmText(goodText)

    const result = await findOrGenerateRung(supabase, {
      ...COORD_SWIM_Z5,
      durezaObjetivo: goodMeasured.hardness,
      volumen: { modo: "objetivo", valor: goodMeasured.zoneSeconds }, // 900 m
    })

    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(result.texto).toBe(goodText)
    expect(result.avisos.every((a) => !a.includes("mecanica_ilegal"))).toBe(true)
  })

  it("mecánica 'volumen' con volumen fijo: avisa que aproxima con densidad/continuidad", async () => {
    // Hermanos con la MISMA forma a dos volúmenes distintos (mecánica
    // "volumen"): density/continuity idénticas, solo cambia el volumen.
    const small = timeStructure(3, 200, 60) // 600s, dureza .4641
    const big = timeStructure(3, 300, 90) // 900s, misma forma -> misma dureza .4641
    const supabase = supabaseForCell([sib(1, 1, "3x200\"Z5 r=60\"", small), sib(2, 10, "3x300\"Z5 r=1'30\"", big)])

    // Dureza que NINGÚN hermano tiene (ambos ~.4641): fuerza a generar y así
    // se ejercita el aviso de mecánica en vez de un acierto de catálogo.
    const genText = "1x15'Z5" // continuo, dureza 1.0
    const genParsed = parseWorkoutDescription(genText, "ciclismo")
    expect(genParsed.status).toBe("parsed")
    const genMeasured = measureHardness(genParsed.structure, { targetZone: "Z5" })
    expect(genMeasured.zoneSeconds).toBeCloseTo(900, 0) // cuadra con el ancla (mediana de 600/900)

    mockLlmText(genText)

    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: genMeasured.hardness })

    expect(result.origen).toBe("generado")
    expect(result.avisos.some((a) => a.includes("mecanica_volumen_con_volumen_fijo"))).toBe(true)
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
  })
})

describe("findOrGenerateRung — volumen.modo='objetivo'", () => {
  it("ignora un hermano con la dureza exacta pero volumen distinto, y genera al volumen pedido", async () => {
    const anchorStruct = timeStructure(3, 200, 60) // 600s
    const anchorMetrics = measureHardness(anchorStruct, { targetZone: "Z5" })
    const supabase = supabaseForCell([sib(1, 1, "3x200\"Z5 r=60\"", anchorStruct)], null)

    const objetivoText = "3x5'Z5 r=1'30\"" // misma forma, 900s (proporcional: 300:90 = 200:60)
    const objetivoParsed = parseWorkoutDescription(objetivoText, "ciclismo")
    expect(objetivoParsed.status).toBe("parsed")
    const objetivoMeasured = measureHardness(objetivoParsed.structure, { targetZone: "Z5" })
    expect(objetivoMeasured.zoneSeconds).toBeGreaterThan(anchorMetrics.zoneSeconds * 1.3)
    // Misma forma proporcional -> misma dureza que el ancla (invariante de escala).
    expect(objetivoMeasured.hardness).toBeCloseTo(anchorMetrics.hardness, 6)

    mockLlmText(objetivoText)

    const result = await findOrGenerateRung(supabase, {
      ...COORD,
      durezaObjetivo: anchorMetrics.hardness, // IDÉNTICA al hermano -> si el volumen no filtrase, sería catálogo
      volumen: { modo: "objetivo", valor: objetivoMeasured.zoneSeconds },
    })

    // El hermano tiene la dureza EXACTA pero el volumen equivocado: debe generar, no reutilizarlo.
    expect(result.origen).toBe("generado")
    expect(result.metrics.zoneSeconds).toBeCloseTo(objetivoMeasured.zoneSeconds, 0)
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
  })

  it("modo='igual' (default) mantiene el volumen del ancla cuando no se pide volumen explícito", async () => {
    const supabase = supabaseForCell([sib(1, 5, "2x5'Z5 r=1'", SIB_MID)])
    const result = await findOrGenerateRung(supabase, { ...COORD, durezaObjetivo: HARD_MID.hardness })
    expect(result.origen).toBe("catalogo")
    expect(result.metrics.zoneSeconds).toBeCloseTo(HARD_MID.zoneSeconds, 6)
  })

  it("lanza si modo='objetivo' no trae un valor > 0", async () => {
    const supabase = supabaseForCell([sib(1, 5, "2x5'Z5 r=1'", SIB_MID)])
    await expect(
      findOrGenerateRung(supabase, {
        ...COORD,
        durezaObjetivo: HARD_MID.hardness,
        volumen: { modo: "objetivo" },
      }),
    ).rejects.toThrow(/valor > 0/)
  })
})

describe("findOrGenerateRung — errores de coordenada", () => {
  it("lanza un error claro si la celda no existe", async () => {
    const emptyBlock: SupabaseClient<Database> = {
      from: vi.fn((table: string) => {
        if (table === "workout_blocks") return chainable({ data: null, error: null })
        return chainable(idRow(1))
      }),
    } as unknown as SupabaseClient<Database>

    await expect(findOrGenerateRung(emptyBlock, { ...COORD, durezaObjetivo: 0.5 })).rejects.toThrow(
      /no existe la celda/,
    )
  })
})
