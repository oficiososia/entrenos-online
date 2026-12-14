/**
 * El REPARTO de la sesión de swim-pro (vuelta 2 del bucle de mejora,
 * 30-oct-2026, `docs/specs/swim-pro/referencias-y-rubrica.md`), de extremo a
 * extremo SIN LLM ni BD:
 *
 *  1. La principal se localiza por el segmento `main`, no por su zona: en un
 *     día de Z1 todo es Z1 (S03: la principal «al 100 %», 2900 m para 2500).
 *  2. La vuelta a la calma de 200-400 m; el volumen a ±5 %.
 *  3. Principal fuera de peso: se regenera con el motivo. Calentamiento > 35 %
 *     y material de carga: se REPARAN sin otra llamada (vuelta 5).
 *  4. El relleno se junta («200 Z1» + «200 Z1», «4x(25Z2 + 25Z2)») y el
 *     estilo de la forma no lo cambia el del modelo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

const generateObjectMock = vi.fn()

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}))
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }))
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}))
vi.mock("@/lib/knowledge/search", () => ({ searchKnowledge: vi.fn(async () => []) }))

import {
  ajustarAlObjetivo,
  applyMainPattern,
  generateSwimSession,
  rangoDeLaPrincipal,
  repartoParaElPrompt,
  seguirLaPrincipal,
  serieComplementaria,
  SWIM_RETRY_MIN_REMAINING_MS,
  VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO,
  VUELTA_MAXIMA_M,
  type SwimSegmentMeta,
} from "@/lib/ai/swim-generator"
import { summarizeWorkload } from "@/lib/workouts/progression"
import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

function fakeSupabase() {
  const chain = {
    select: () => chain,
    eq: () => Promise.resolve({ data: [], error: null }),
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: () => chain } as any
}

const z1 = (m: number, extra: Partial<Step> = {}): Step => ({ type: "interval", distance_m: m, target: { zone: "Z1" }, stroke: "crol", ...extra })
const total = (s: WorkoutStructure) => summarizeWorkload(s).total_distance_m

beforeEach(() => {
  generateObjectMock.mockReset()
})

describe("la principal por lo que ES (el segmento main), no por su zona", () => {
  const main: Step = { type: "repeat", reps: 4, children: [z1(200, { mode: "brazada", equipment: ["pull_buoy", "palas"] }), { type: "rest", duration_s: 20 }, z1(200)] }

  it("rangoDeLaPrincipal: con los pasos del main, en un día de Z1 la principal es solo el main", () => {
    const steps = [z1(400), z1(200, { stroke: "estilos" }), main, z1(200, { stroke: "estilos" }), z1(200)]
    expect(rangoDeLaPrincipal(steps, new Set([main]), "Z1")).toEqual({ inicio: 2, fin: 2 })
    // Por la zona, toda la sesión (lo de antes de la vuelta 2).
    expect(rangoDeLaPrincipal(steps, null, "Z1")).toEqual({ inicio: 0, fin: 4 })
  })

  it("seguirLaPrincipal: uno a uno se sigue; si cambia el número de pasos, no", () => {
    const antes = [z1(400), main]
    const despues = antes.map((s) => ({ ...s }))
    expect([...seguirLaPrincipal(antes, despues, new Set([main]))!]).toEqual([despues[1]])
    expect(seguirLaPrincipal(antes, [despues[1]!], new Set([main]))).toBeNull()
  })

  it("S03: un día de Z1 de 2900 m para 2500 ya se recorta a ±5 % sin tocar la principal", () => {
    const s: WorkoutStructure = { version: 1, steps: [z1(800), z1(200, { stroke: "estilos" }), main, z1(200, { stroke: "estilos" }), z1(300)] } // 3100
    const sinPrincipal = ajustarAlObjetivo(s, 2500, "Z1")
    expect(sinPrincipal.motivo).toMatch(/sobran/) // antes: no había marco que recortar
    const r = ajustarAlObjetivo(s, 2500, "Z1", new Set([main]))
    expect(Math.abs(total(r.structure) - 2500) / 2500).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
    expect(r.motivo).toBeNull()
    expect([...r.principal!][0]).toEqual(main)
  })
})

describe("la vuelta a la calma: de 200 a 400 m", () => {
  const main: Step = { type: "repeat", reps: 5, children: [{ type: "interval", distance_m: 400, target: { zone: "Z2" } }, { type: "rest", duration_s: 30 }] } // 2000

  it("S02: «650 Z1» al final se queda en 400 y lo que falta va al calentamiento", () => {
    const s: WorkoutStructure = { version: 1, steps: [z1(600), z1(200, { mode: "tecnica" }), main, z1(650)] } // 3450
    const r = ajustarAlObjetivo(s, 3450, "Z2", new Set([main]))
    const ultimo = r.structure.steps[r.structure.steps.length - 1]!
    expect(ultimo.distance_m).toBeLessThanOrEqual(VUELTA_MAXIMA_M)
    expect(Math.abs(total(r.structure) - 3450) / 3450).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
  })

  it("al faltar volumen, la vuelta no pasa de 400: el resto, al soltar", () => {
    const s: WorkoutStructure = { version: 1, steps: [z1(400), main, z1(300)] } // 2700
    const r = ajustarAlObjetivo(s, 3300, "Z2", new Set([main]))
    expect(r.structure.steps[r.structure.steps.length - 1]!.distance_m).toBeLessThanOrEqual(VUELTA_MAXIMA_M)
    expect(Math.abs(total(r.structure) - 3300) / 3300).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
  })
})

describe("applyMainPattern: el estilo de la forma no lo cambia el del modelo", () => {
  it("el modelo pone «espalda» en el main → la forma va a crol (su ESP/EST, en la notación)", () => {
    const segs = applyMainPattern<SwimSegmentMeta>([{ role: "main", text: "x", stroke: "espalda", mode: "nado" }], {
      levelN: 6,
      objectiveCode: "mantenimiento",
      zone: "Z2",
      poolLenM: 25,
    })
    expect(segs[0].stroke).toBe("crol")
  })
  it("con énfasis de estilo pedido, ese estilo", () => {
    const segs = applyMainPattern<SwimSegmentMeta>([{ role: "main", text: "x", stroke: "crol", mode: "nado" }], {
      levelN: 6,
      objectiveCode: "mantenimiento",
      zone: "Z2",
      poolLenM: 25,
      strokeFocus: "espalda",
    })
    expect(segs[0].stroke).toBe("espalda")
  })
})

describe("generateSwimSession: el reparto se repara sin otra llamada; se regenera lo que no tiene arreglo", () => {
  const salida = (warmup: string, extra: Array<Record<string, unknown>> = []) => ({
    object: {
      pool_length_m: 25,
      rationale: "prueba",
      segments: [
        { role: "warmup", text: warmup, stroke: "crol", mode: "nado", equipment: null, note: null },
        ...extra,
        { role: "main", text: "placeholder", stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "cooldown", text: "300Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
      ],
    },
  })

  it("calentamiento por encima del 35 % → se recorta y sus metros van detrás de la principal, en UNA llamada", async () => {
    generateObjectMock.mockImplementation(() => Promise.resolve(salida("1500Z1")))
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 6, total_volume_m: 3000 })
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
    expect(p.warnings.some((w) => /^Calentamiento de \d+ m .*recortado a \d+ m/.test(w))).toBe(true)
    expect(p.warnings.some((w) => /Sin corregir|el calentamiento se come/.test(w))).toBe(false)
    const primero = p.structure.steps[0]!
    expect((primero.distance_m ?? 0) / p.total_volume_m).toBeLessThanOrEqual(0.35)
    expect(Math.abs(p.total_volume_m - 3000) / 3000).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
  })

  it("aletas y palas a la vez, y palas antes de Z4 → fuera las palas, en UNA llamada", async () => {
    generateObjectMock.mockImplementation(() =>
      Promise.resolve(salida("300Z1", [{ role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", equipment: ["aletas", "palas"], note: null }])),
    )
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 6, total_volume_m: 2400 })
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
    expect(p.warnings.some((w) => /^Material que sobraba, fuera: palas con aletas/.test(w))).toBe(true)
    expect(JSON.stringify(p.structure)).not.toMatch(/palas/)
  })

  it("si el reintento no llega, se entrega la del primer intento con su motivo (no se tira)", async () => {
    // Le faltan más del 15 % de los metros: eso sí se regenera; el reintento revienta.
    generateObjectMock.mockResolvedValueOnce(salida("300Z1")).mockRejectedValueOnce(new Error("se cayó el servicio"))
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 6, total_volume_m: 9000 })
    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(p.warnings.some((w) => /Sin corregir tras 1 intento: la sesión suma/.test(w))).toBe(true)
    expect(p.warnings.some((w) => /El reintento no ha llegado \(se cayó el servicio\)/.test(w))).toBe(true)
    expect(p.main_zone_volume_m).toBeGreaterThan(0)
  })

  it("sin presupuesto para el reintento, no lo lanza: entrega la primera", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      const inicio = Date.now()
      generateObjectMock.mockImplementation(() => {
        // La primera llamada se come casi todo el presupuesto de la sesión.
        vi.setSystemTime(inicio + 10_000 - SWIM_RETRY_MIN_REMAINING_MS + 1)
        return Promise.resolve(salida("300Z1"))
      })
      const p = await generateSwimSession(
        fakeSupabase(),
        { objective_code: "mantenimiento", zone_code: "Z4", level_n: 6, total_volume_m: 9000 },
        { timeoutMs: 10_000 },
      )
      expect(generateObjectMock).toHaveBeenCalledTimes(1)
      expect(p.warnings.some((w) => /Sin corregir tras 1 intento/.test(w))).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it("una sesión bien repartida sale al primer intento, con el relleno junto", async () => {
    generateObjectMock.mockImplementation(() =>
      Promise.resolve(salida("400Z1", [
        { role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "preset", text: '4x(25Z2 r=10"+25Z2 r=10")', stroke: "crol", mode: "nado", equipment: null, note: null },
      ])),
    )
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z2", level_n: 6, total_volume_m: 3000 })
    expect(generateObjectMock).toHaveBeenCalledTimes(1)
    expect(p.warnings.some((w) => /^Relleno junto: .*400 \+ 400 Z1 → 800.*4x\(25Z2 \+ 25Z2\) → 8x25Z2/.test(w))).toBe(true)
    const primeros = p.structure.steps.slice(0, 2)
    expect(primeros[0]).toMatchObject({ type: "interval", target: { zone: "Z1" } })
    expect(primeros[1]).toMatchObject({ type: "repeat", reps: 8 })
    expect(Math.abs(p.total_volume_m - 3000) / 3000).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
  })
})

describe("repartoParaElPrompt: el presupuesto de metros que ve el modelo", () => {
  it("Z6 N5 2800 m: la dosis es pequeña → calentamiento ≤ 35 % y una complementaria después", () => {
    const t = repartoParaElPrompt(2800, 5, "Z6")
    expect(t).toMatch(/como mucho 950 m/)
    expect(t).toMatch(/complementaria aeróbica DESPUÉS de la principal ≈ \d+ m \(Z2 o menos, por debajo de Z6/)
  })
  it("Z2 N6 3000 m: la principal se lleva hasta 2/3 y no hace falta complementaria", () => {
    expect(repartoParaElPrompt(3000, 6, "Z2")).toMatch(/Sin serie complementaria/)
  })
})

describe("serieComplementaria: la que pone el sistema", () => {
  it("600 m en Z4 → 6x100 Z2 a pull con su descanso", () => {
    expect(serieComplementaria(600, "Z4")).toEqual({
      type: "repeat",
      reps: 6,
      children: [
        { type: "interval", distance_m: 100, target: { zone: "Z2" }, stroke: "crol", mode: "brazada", equipment: ["pull_buoy"] },
        { type: "rest", duration_s: 15 },
      ],
    })
  })
  it("en un día de Z1 va en Z1; sin pull, a nado; 150 m en trozos de 50", () => {
    const s = serieComplementaria(150, "Z1", ["aletas"])!
    expect(s.reps).toBe(3)
    expect(s.children![0]).toMatchObject({ distance_m: 50, target: { zone: "Z1" }, mode: "nado" })
  })
  it("menos de 2 repeticiones: null", () => {
    expect(serieComplementaria(50, "Z2")).toBeNull()
  })
})

describe("ajustarAlObjetivo: el calentamiento no pasa del 35 %", () => {
  const main: Step = { type: "repeat", reps: 8, children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }, { type: "rest", duration_s: 15 }] } // 800

  it("al faltar volumen, lo que no cabe delante va a una complementaria detrás", () => {
    const s: WorkoutStructure = { version: 1, steps: [z1(600), main, z1(300)] } // 1700
    const r = ajustarAlObjetivo(s, 3000, "Z4", new Set([main]))
    const i = r.structure.steps.findIndex((x) => x.type === "repeat" && x.reps === 8)
    expect(r.structure.steps[0]!.distance_m! / total(r.structure)).toBeLessThanOrEqual(0.35)
    expect(r.structure.steps[i + 1]).toMatchObject({ type: "repeat", children: [{ target: { zone: "Z2" }, equipment: ["pull_buoy"] }, { type: "rest" }] })
    expect(Math.abs(total(r.structure) - 3000) / 3000).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
  })

  it("un calentamiento largo se recorta sin bajar el total", () => {
    const s: WorkoutStructure = { version: 1, steps: [z1(1400), main, z1(300)] } // 2500
    const r = ajustarAlObjetivo(s, 2500, "Z4", new Set([main]))
    expect(r.structure.steps[0]!.distance_m! / total(r.structure)).toBeLessThanOrEqual(0.35)
    expect(total(r.structure)).toBe(2500)
    expect(r.warnings.some((w) => /^Calentamiento de 1400 m/.test(w))).toBe(true)
  })
})
