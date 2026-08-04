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
vi.mock("ai", () => ({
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
  volumeMatches,
  DEFAULT_HARDNESS_TOLERANCE,
  DEFAULT_MAX_ATTEMPTS,
  type RungCoordinate,
  type RungSiblingMetric,
} from "@/lib/ai/rung-generator"
import { measureHardness } from "@/lib/workouts/hardness"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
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
    workout_blocks: {
      data: {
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

  it("rechaza un tramo continuo por encima del tope de la zona (bici Z4 llano = 120s)", () => {
    const s = timeStructure(1, 300, 0, "Z4") // pieza única de 300s en Z4, sin contexto de puerto
    const m = measureHardness(s, { targetZone: "Z4" })
    const check = checkHardLaw(s, m, { discipline_code: "ciclismo", zone_code: "Z4" }, "s")
    expect(check.violations.some((v) => v.includes("tramo continuo"))).toBe(true)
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
