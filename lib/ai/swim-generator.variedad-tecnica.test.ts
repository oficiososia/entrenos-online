/**
 * Swim Pro de CALIDAD (18-oct-2026), de extremo a extremo SIN LLM ni BD: el
 * modelo se sustituye por un mock que devuelve una salida fija (a menudo MALA
 * a propósito) y se comprueba lo que el pipeline determinista hace con ella:
 *
 *  1. VARIEDAD del main: peticiones seguidas pasando las firmas anteriores
 *     (como hace el agente con `avoid_signatures`) → formas distintas.
 *  2. CIERRE de la técnica en sesión y bloque: un ejercicio inventado nunca
 *     llega a la card; se sustituye por uno del repertorio y se avisa.
 *  3. TÉCNICA GUARDADA del atleta/grupo → la técnica de la sesión va dirigida
 *     a sus carencias, con el mismo aviso que el bloque de técnica.
 *  4. La técnica NUNCA dentro del principal (decisión del entrenador).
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
  applyMainPattern,
  assembleSwimStructure,
  generateSwimBlock,
  generateSwimSession,
  mainSignature,
  type SwimSegmentMeta,
} from "@/lib/ai/swim-generator"
import { matchDrillsInText } from "@/lib/ai/swim/technique-drills"
import type { Step } from "@/lib/workouts/structure"
import { runExpertChecks } from "@/lib/ai/swim/expert-checks"

function fakeSupabase() {
  const chain = {
    select: () => chain,
    eq: () => Promise.resolve({ data: [], error: null }),
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: () => chain } as any
}

/** Salida del LLM: calentamiento, una técnica INVENTADA, main (se reconstruye) y vuelta a la calma. */
function llmSession(drillNote: string | null = "ejercicio de la gaviota con tensor") {
  return {
    object: {
      pool_length_m: 25,
      rationale: "sesión de prueba",
      segments: [
        { role: "warmup", text: "600Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "drill", text: '6x50Z2 r=20"', stroke: "crol", mode: "tecnica", equipment: null, note: drillNote },
        { role: "main", text: "placeholder (se sobrescribe)", stroke: "crol", mode: "nado", equipment: null, note: null },
        { role: "cooldown", text: "300Z1", stroke: "espalda", mode: "nado", equipment: null, note: null },
      ],
    },
  }
}

beforeEach(() => {
  generateObjectMock.mockReset()
})

describe("variedad del main a través del pipeline", () => {
  it("applyMainPattern + mainSignature: 6 peticiones seguidas con las firmas anteriores → 6 formas distintas", () => {
    const signatures: string[] = []
    const forms: string[] = []
    for (let i = 0; i < 6; i++) {
      const segs = applyMainPattern<SwimSegmentMeta>([{ role: "main", text: "x", stroke: "crol", mode: "nado" }], {
        levelN: 8,
        objectiveCode: "mantenimiento",
        zone: "Z4",
        poolLenM: 25,
        avoidSignatures: [...signatures],
      })
      expect(segs[0].main_form).toBeTruthy()
      forms.push(segs[0].main_form!)
      signatures.push(mainSignature(segs))
    }
    expect(new Set(forms).size).toBe(6)
    // La firma lleva la forma: es lo que permite evitarla aunque cambien los metros.
    expect(signatures.every((s) => /forma=/.test(s))).toBe(true)
  })

  it("generateSwimSession: 4 sesiones seguidas pasando las main_signature → 4 mains distintos, todos sin pegas de realismo", async () => {
    generateObjectMock.mockImplementation(async () => llmSession("catch-up — termina el empuje"))
    const signatures: string[] = []
    const mains = new Set<string>()
    for (let i = 0; i < 4; i++) {
      const p = await generateSwimSession(fakeSupabase(), {
        objective_code: "desarrollo_habilidad",
        zone_code: "Z4",
        level_n: 6,
        avoid_signatures: [...signatures],
      })
      const main = p.segments.find((s) => s.role === "main")!
      mains.add(main.main_form!)
      signatures.push(p.main_signature)
      const issues = runExpertChecks({ structure: p.structure, warnings: [] }, { declaredZone: "Z4", levelN: 6 })
      const graves = issues.filter((x) =>
        ["descanso_corto_zona_alta", "continuo_excesivo_zona_alta", "zona_main_incorrecta", "estructura_invalida"].includes(x.id),
      )
      expect(graves, main.text).toEqual([])
    }
    expect(mains.size).toBe(4)
  })

  it("la forma de palas (alternas desde el 30-oct) lleva el material en la notación de las impares, no en el segmento", () => {
    const segs = applyMainPattern<SwimSegmentMeta>([{ role: "main", text: "x", stroke: "crol", mode: "nado" }], {
      levelN: 6,
      objectiveCode: "mantenimiento",
      zone: "Z4",
      poolLenM: 25,
      // Evita todas las demás formas de N6·Z4 para forzar la de palas.
      avoidSignatures: ["forma=recto forma=recto_distancia forma=progresivo forma=roto forma=descendente forma=mixto forma=escalera forma=css forma=piramide_desc"],
    })
    expect(segs[0].main_form).toBe("palas")
    expect(segs[0].equipment).toEqual([])
    expect(segs[0].mode).toBe("nado")
    // Ensamblada, la mitad de los trozos va con palas y brazada; la otra mitad, a nado y sin nada.
    const { structure } = assembleSwimStructure({ pool_length_m: 25, segments: segs.map((s) => ({ ...s, mode: s.mode as Step["mode"] })) })
    const hojas: Step[] = []
    const visitar = (ss: Step[]) => ss.forEach((s) => (s.type === "repeat" ? visitar(s.children ?? []) : s.type === "interval" && hojas.push(s)))
    visitar(structure.steps)
    expect(hojas.some((h) => h.equipment?.includes("palas") && h.mode === "brazada")).toBe(true)
    expect(hojas.some((h) => !h.equipment?.includes("palas") && h.mode === "nado")).toBe(true)
  })
})

describe("cierre de la técnica en SESIÓN y BLOQUE", () => {
  it("sesión: el ejercicio inventado no llega a la card; se sustituye y se avisa", async () => {
    // Un objeto NUEVO por llamada, como el modelo de verdad: si la sesión se
    // regenera (el reparto se comprueba en duro desde la vuelta 2), el segundo
    // intento no ve el primero ya corregido.
    generateObjectMock.mockImplementation(() => Promise.resolve(llmSession()))
    const p = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
      variety_seed: 3,
    })
    const drill = p.segments.find((s) => s.role === "drill")!
    expect(drill.note).not.toMatch(/gaviota/)
    expect(matchDrillsInText(drill.note)).toHaveLength(1)
    expect(p.warnings.some((w) => /gaviota/.test(w) && /sustituyo/.test(w))).toBe(true)
    expect(p.drill_ids).toEqual([matchDrillsInText(drill.note)[0].id])
    // La nota sustituida viaja también a la ESTRUCTURA (lo que se guarda).
    expect(JSON.stringify(p.structure)).toContain(matchDrillsInText(drill.note)[0].name)
    expect(JSON.stringify(p.structure)).not.toContain("gaviota")
  })

  it("sesión: el prompt ofrece el menú del repertorio y prohíbe inventar", async () => {
    generateObjectMock.mockResolvedValue(llmSession("catch-up"))
    await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 5, variety_seed: 1 })
    const prompt: string = generateObjectMock.mock.calls[0][0].prompt
    expect(prompt).toMatch(/ejercicios del repertorio \(usa SOLO estos\)/)
    expect(prompt).toMatch(/PROHIBIDO inventar/)
  })

  it("bloque de técnica (role drill): mismo cierre", async () => {
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "técnica",
        segments: [
          { role: "drill", text: '8x50Z2 r=20"', stroke: "crol", mode: "tecnica", equipment: null, note: "drills variados de brazada" },
        ],
      },
    })
    const b = await generateSwimBlock(fakeSupabase(), {
      role: "drill",
      zone_code: "Z2",
      objective_code: "mantenimiento",
      level_n: 5,
      variety_seed: 9,
    })
    expect(b.segments).toHaveLength(1)
    expect(matchDrillsInText(b.segments[0].note)).toHaveLength(1)
    expect(b.warnings.some((w) => /drills variados/.test(w))).toBe(true)
    expect(b.drill_ids).toHaveLength(1)
  })

  it("un ejercicio real del repertorio se respeta sin avisos de técnica", async () => {
    generateObjectMock.mockResolvedValue(llmSession("6-1-6 alternando — foco en respirar dentro del giro"))
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 5 })
    expect(p.segments.find((s) => s.role === "drill")!.note).toMatch(/6-1-6/)
    expect(p.warnings.some((w) => /^Técnica:/.test(w))).toBe(false)
    expect(p.drill_ids).toEqual(["seis_uno_seis"])
  })

  it("memoria: avoid_drill_ids saca del menú los ejercicios ya usados en la conversación", async () => {
    // Un objeto NUEVO por llamada: el pipeline reescribe `object.segments` en sitio.
    generateObjectMock.mockImplementation(async () => llmSession())
    const first = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
      variety_seed: 5,
      tecnica_guardada: { carencias: ["patada"], nota: null },
    })
    const second = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
      variety_seed: 5,
      tecnica_guardada: { carencias: ["patada"], nota: null },
      avoid_drill_ids: first.drill_ids,
    })
    expect(second.drill_ids!.some((id) => first.drill_ids!.includes(id)), `${first.drill_ids} / ${second.drill_ids}`).toBe(false)
  })
})

describe("técnica guardada → técnica dirigida en la sesión", () => {
  it("las carencias guardadas de la atleta mandan en los ejercicios, con el aviso de siempre", async () => {
    generateObjectMock.mockResolvedValue(llmSession("patada de lado"))
    const p = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
      variety_seed: 2,
      tecnica_guardada: { carencias: ["respiracion"], nota: "respira solo a la derecha" },
      tecnica_de: "Ana",
    })
    const drill = p.segments.find((s) => s.role === "drill")!
    const used = matchDrillsInText(drill.note)
    expect(used).toHaveLength(1)
    expect(used[0].carencias).toContain("respiracion")
    expect(p.warnings).toContain("No has dicho qué trabajar: uso lo guardado de Ana (Respiración).")
    const prompt: string = generateObjectMock.mock.calls[0][0].prompt
    expect(prompt).toMatch(/Carencias a atacar \(guardadas de Ana\): Respiración/)
  })

  it("si el coach nombra una carencia en las notas, manda lo que dice (sin aviso de guardadas)", async () => {
    generateObjectMock.mockResolvedValue(llmSession("inventado"))
    const p = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
      variety_seed: 2,
      notes: "tiene la patada floja",
      tecnica_guardada: { carencias: ["respiracion"], nota: null },
      tecnica_de: "Ana",
    })
    const used = matchDrillsInText(p.segments.find((s) => s.role === "drill")!.note)
    expect(used[0].carencias).toContain("patada")
    expect(p.warnings.some((w) => /uso lo guardado/.test(w))).toBe(false)
  })

  it("sin nada guardado ni dicho, la técnica no se dirige (menú variado) y no hay aviso", async () => {
    generateObjectMock.mockResolvedValue(llmSession("catch-up"))
    const p = await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 5 })
    expect(p.warnings.some((w) => /uso lo guardado/.test(w))).toBe(false)
    expect(p.segments.find((s) => s.role === "drill")!.note).toMatch(/catch-up/)
  })
})

describe("la técnica NO va en el principal (decisión del entrenador, 18-oct-2026)", () => {
  /** El modelo hace las tres cosas prohibidas: main como técnica, ejercicio en su nota y técnica DESPUÉS del main. */
  function llmTecnicaEnElMain() {
    return {
      object: {
        pool_length_m: 25,
        rationale: "sesión con técnica mal colocada",
        segments: [
          { role: "warmup", text: "600Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
          { role: "main", text: "placeholder", stroke: "crol", mode: "tecnica", equipment: null, note: "catch-up a ritmo de umbral" },
          { role: "drill", text: '4x50Z2 r=20"', stroke: "crol", mode: "tecnica", equipment: null, note: "puño cerrado" },
          { role: "cooldown", text: "300Z1", stroke: "espalda", mode: "nado", equipment: null, note: null },
        ],
      },
    }
  }

  // Ejercicio de técnica = del repertorio y en mode "tecnica". El material
  // («brazos con palas» de la forma de palas) sí puede ir en el principal.
  const sinTecnica = (seg: SwimSegmentMeta) => {
    expect(seg.mode).not.toBe("tecnica")
    expect(matchDrillsInText(seg.note).filter((d) => d.mode === "tecnica"), seg.note).toEqual([])
  }

  it("sesión completa: el principal sale limpio y la técnica queda ANTES de él, dirigida a las carencias", async () => {
    generateObjectMock.mockImplementation(async () => llmTecnicaEnElMain())
    const p = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 6,
      variety_seed: 4,
      tecnica_guardada: { carencias: ["agarre_codo_caido"], nota: null },
      tecnica_de: "Ana",
    })
    const roles = p.segments.map((s) => s.role)
    const iMain = roles.indexOf("main")
    const iDrill = roles.indexOf("drill")
    expect(iDrill).toBeGreaterThan(-1)
    expect(iDrill).toBeLessThan(iMain)
    sinTecnica(p.segments[iMain])
    // Los ejercicios dirigidos a la carencia están en la técnica previa, no en el main.
    expect(matchDrillsInText(p.segments[iDrill].note)[0].carencias).toContain("agarre_codo_caido")
    // Y en la ESTRUCTURA (lo que se guarda), ningún paso del main lleva técnica.
    const mainSteps = JSON.stringify(p.structure.steps.slice(-3))
    expect(mainSteps).not.toMatch(/catch-up/)
    expect(p.warnings.some((w) => /Técnica fuera del principal/.test(w))).toBe(true)
  })

  it("bloque de serie principal: sale limpio de técnica (puede llevar material, no ejercicios)", async () => {
    generateObjectMock.mockImplementation(async () => ({
      object: {
        pool_length_m: 25,
        rationale: "main",
        segments: [
          { role: "main", text: "placeholder", stroke: "crol", mode: "tecnica", equipment: null, note: "6-1-6 entre repes" },
        ],
      },
    }))
    const b = await generateSwimBlock(fakeSupabase(), {
      role: "main",
      zone_code: "Z4",
      objective_code: "mantenimiento",
      level_n: 6,
      variety_seed: 8,
      tecnica_guardada: { carencias: ["respiracion"], nota: null },
    })
    expect(b.segments).toHaveLength(1)
    sinTecnica(b.segments[0])
    expect(b.drill_ids).toEqual([])
  })

  it("el prompt de la sesión lo dice: técnica antes del principal, nunca dentro", async () => {
    generateObjectMock.mockImplementation(async () => llmSession("catch-up"))
    await generateSwimSession(fakeSupabase(), { objective_code: "mantenimiento", zone_code: "Z4", level_n: 5, variety_seed: 1 })
    const { system, prompt } = generateObjectMock.mock.calls[0][0]
    expect(system).toMatch(/TÉCNICA FUERA DEL PRINCIPAL/)
    expect(prompt).toMatch(/NUNCA dentro de la serie principal/)
  })
})

describe("la nota del main es la de la forma (vuelta 1 del bucle: la prosa contradecía la serie)", () => {
  it("la nota del modelo («progresión de distancias») no sobrevive sobre la forma construida", () => {
    const segs = applyMainPattern<SwimSegmentMeta>(
      [{ role: "main", text: '5x300Z1 r=25"', stroke: "crol", mode: "nado", note: "progresión de distancias manteniendo técnica" }],
      { levelN: 4, objectiveCode: "mantenimiento", zone: "Z1", poolLenM: 25 },
    )
    expect(segs[0].note).not.toMatch(/progresión de distancias/)
    expect(segs[0].note).toBeTruthy()
  })
})
