/**
 * PISCINA DE 50 en Swim Pro (17-oct-2026, decisión del entrenador: «hay que
 * tener en cuenta para qué piscina se planifica, de 25 o 50»), de extremo a
 * extremo SIN LLM ni BD. El modelo se sustituye por una salida llena de
 * distancias de 25 —el calentamiento, la técnica y la vuelta a la calma
 * incluidos, también las que NO llevan zona— y se comprueba que en piscina de
 * 50 TODA distancia de lo que sale es múltiplo de 50. La regla es la de
 * `lib/workouts/piscina.ts` (la misma de «Pide un entreno»).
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

import { assembleSwimStructure, generateSwimBlock, generateSwimSession } from "@/lib/ai/swim-generator"
import { proposeSwimWarmups } from "@/lib/ai/swim/warmup-proposals"
import { distanciasDeLaEstructura } from "@/lib/workouts/piscina"

function fakeSupabase() {
  const chain = {
    select: () => chain,
    eq: () => Promise.resolve({ data: [], error: null }),
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: () => chain } as any
}

/** Salida del modelo con distancias de 25 por todas partes (algunas sin zona). */
function llmEnVeinticinco() {
  return {
    object: {
      pool_length_m: 25,
      rationale: "sesión de prueba",
      segments: [
        { role: "warmup", text: '300Z1 + 4x25Z2 r=10"', stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "drill", text: '8x25Z2 r=15"', stroke: "crol", mode: "tecnica", equipment: null, note: "catch-up" },
        { role: "main", text: "placeholder (se sobrescribe)", stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "cooldown", text: "175Z1", stroke: "espalda", mode: "nado", equipment: null, note: null },
      ],
    },
  }
}

beforeEach(() => {
  generateObjectMock.mockReset()
  generateObjectMock.mockImplementation(async () => llmEnVeinticinco())
})

describe("piscina de 50: assembleSwimStructure", () => {
  it("calentamiento, técnica y vuelta a la calma de 50 en 50 aunque el texto traiga 25 (con o sin zona)", () => {
    const { structure } = assembleSwimStructure({
      pool_length_m: 50,
      segments: [
        { role: "warmup", text: "300Z1 + 4x25 r=10\"", stroke: "crol", mode: "nado" },
        { role: "drill", text: "8x25 r=15\"", stroke: "crol", mode: "tecnica" },
        { role: "main", text: "8x125Z4 r=20\"", stroke: "crol", mode: "nado" },
        { role: "cooldown", text: "175Z1", stroke: "espalda", mode: "nado" },
      ],
    } as never)
    const d = distanciasDeLaEstructura(structure.steps)
    expect(d.length).toBeGreaterThan(3)
    expect(d.filter((x) => x % 50 !== 0), d.join(",")).toEqual([])
  })

  it("con piscina de 25 no toca lo que ya era de 25", () => {
    const { structure } = assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "drill", text: "8x25Z2 r=15\"", stroke: "crol", mode: "tecnica" }],
    } as never)
    expect(distanciasDeLaEstructura(structure.steps)).toEqual([25])
  })
})

describe("piscina de 50: generateSwimSession", () => {
  for (const [level_n, zone_code] of [[1, "Z2"], [5, "Z4"], [8, "Z4"], [10, "Z6"]] as const) {
    it(`N${level_n} ${zone_code}: toda distancia de la sesión es múltiplo de 50`, async () => {
      const p = await generateSwimSession(fakeSupabase(), {
        objective_code: "desarrollo_habilidad",
        zone_code,
        level_n,
        pool_length_m: 50,
      })
      const d = distanciasDeLaEstructura(p.structure.steps)
      expect(p.structure.pool_length_m).toBe(50)
      expect(d.length).toBeGreaterThan(3)
      expect(d.filter((x) => x % 50 !== 0), d.join(",")).toEqual([])
    })
  }

  it("con piscina de 25 sigue siendo de 25 (el 25 de la técnica se queda)", async () => {
    const p = await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_habilidad",
      zone_code: "Z4",
      level_n: 5,
      pool_length_m: 25,
    })
    expect(distanciasDeLaEstructura(p.structure.steps).some((x) => x % 50 !== 0)).toBe(true)
  })
})

describe("piscina de 50: generateSwimBlock (calentamiento, técnica y vuelta a la calma sueltos)", () => {
  for (const role of ["warmup", "drill", "cooldown"] as const) {
    it(`${role}: toda distancia es múltiplo de 50`, async () => {
      generateObjectMock.mockImplementation(async () => ({
        object: {
          pool_length_m: 25,
          rationale: "bloque de prueba",
          segments: [{ role, text: role === "warmup" ? '300Z1 + 4x25Z2 r=10"' : role === "drill" ? '8x25Z2 r=15"' : "175Z1", stroke: "crol", mode: "nado", equipment: null, note: null }],
        },
      }))
      const p = await generateSwimBlock(fakeSupabase(), {
        role,
        zone_code: "Z2",
        objective_code: "mantenimiento",
        level_n: 5,
        pool_length_m: 50,
        total_volume_m: 400,
      })
      const d = distanciasDeLaEstructura(p.structure.steps)
      expect(d.length).toBeGreaterThan(0)
      expect(d.filter((x) => x % 50 !== 0), d.join(",")).toEqual([])
    })
  }
})

describe("piscina de 50: propuestas de calentamiento y de vuelta a la calma", () => {
  for (const kind of ["warmup", "cooldown"] as const) {
    it(`${kind}: todas las propuestas van de 50 en 50`, async () => {
      generateObjectMock.mockImplementation(async () => ({
        object: {
          pool_length_m: 25,
          rationale: "pieza de prueba",
          segments: [
            { role: kind, text: kind === "warmup" ? '300Z1 + 4x25Z2 r=10"' : "175Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
          ],
        },
      }))
      const r = await proposeSwimWarmups(fakeSupabase(), { kind, meters_m: 600, mainZone: "Z4", pool_length_m: 50, count: 2 })
      expect(r.poolLengthM).toBe(50)
      expect(r.proposals.length).toBeGreaterThan(0)
      for (const prop of r.proposals) {
        const d = distanciasDeLaEstructura(prop.structure.steps)
        expect(d.filter((x) => x % 50 !== 0), d.join(",")).toEqual([])
      }
    })
  }
})
