import { describe, it, expect, vi, beforeEach } from "vitest"

// Mocks para el test de extremo a extremo SIN LLM ni DB: aislamos la generación
// de su modelo y de la búsqueda RAG para verificar que las citas (Fuentes)
// fluyen desde los chunks hasta la propuesta.
const generateObjectMock = vi.fn()
const searchKnowledgeMock = vi.fn()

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
vi.mock("@/lib/knowledge/search", () => ({
  searchKnowledge: (...args: unknown[]) => searchKnowledgeMock(...args),
}))

import {
  generateSwimSession,
  generateSwimBlock,
  SWIM_MODEL_MAX_RETRIES,
  SWIM_SESSION_REASONING_EFFORT,
  SWIM_GEN_MAX_ATTEMPTS,
  type SwimGenParams,
} from "@/lib/ai/swim-generator"
import type { KnowledgeChunk } from "@/lib/knowledge/search"
import {
  assembleSwimStructure,
  normalizeNotation,
  repairBrokenGroupNotation,
  roundSwimDistancesToPool,
  assembleSwimVariation,
  assembleSwimBlock,
  enforceSingleSeriesPerBlock,
  capContinuousUmbral,
  dominantZone,
  mainSignature,
  blockSignature,
  defaultVolumeForLevel,
  defaultBlockVolume,
  blockRoleLabel,
  isHighIntensityZone,
  cooldownRequirementForZone,
  activationForMainZone,
  warmupGuidanceForLevel,
  objectiveMainGuidance,
  correctiveSessionTarget,
  isCorrectiveInflated,
  isBlockVolumeOffTarget,
  equipmentNotAvailable,
  buildSwimPrompt,
  buildSwimVariationPrompt,
  buildSwimBlockPrompt,
  buildSwimBlockVariationPrompt,
  buildSeedSection,
  buildReferenceSection,
  referenceLabel,
  sessionVolumeRangeForLevel,
  enforceWarmupFloor,
  ajustarAlObjetivo,
  unaSolaPrincipal,
  motivoDeLaPrincipalEscrita,
  vueltaMinimaTras,
  SESION_CORTA_PARA_LA_VUELTA_M,
  VUELTA_TRAS_ZONA_DURA_M,
  VUELTA_TRAS_VELOCIDAD_M,
  PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO,
  esDeVueltaALaCalma,
  metrosDeLaVueltaALaCalma,
  VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO,
  DEFICIT_PARA_REGENERAR,
  GRANO_DEL_AJUSTE_M,
  type SwimSegmentMeta,
} from "@/lib/ai/swim-generator"
import {
  isValidStructure,
  type Step,
  type SwimEquipment,
  type WorkoutStructure,
} from "@/lib/workouts/structure"
import { summarizeWorkload } from "@/lib/workouts/progression"
import {
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
  TRIATHLETE_TECHNICAL_EMPHASIS,
  containsCooldownOversell,
} from "@/lib/ai/swim/session-validity"
import { buildBrokenSet, mainPatternForLevel, mainVolumeForLevel } from "@/lib/ai/swim/main-patterns"
import { buildSessionQualityReport } from "@/lib/ai/swim/session-quality-rubric"
import { volumeRangeForLevel } from "@/lib/ai/swim/expert-checks"

/* Helper: recoge todos los pasos interval (recursivo). */
function intervals(steps: Step[]): Step[] {
  const out: Step[] = []
  const visit = (s: Step[]) => {
    for (const step of s) {
      if (step.type === "repeat" && step.children) visit(step.children)
      else if (step.type === "interval") out.push(step)
    }
  }
  visit(steps)
  return out
}

describe("defaultVolumeForLevel", () => {
  it("escala monótono N1 < N10 y satura fuera de rango", () => {
    expect(defaultVolumeForLevel(1)).toBeLessThan(defaultVolumeForLevel(10))
    expect(defaultVolumeForLevel(0)).toBe(defaultVolumeForLevel(1))
    expect(defaultVolumeForLevel(99)).toBe(defaultVolumeForLevel(10))
  })

  it("perfil TRIATLETA (docs/metodologias/umbral-natacion-z4.md §4): N1≈1400, N10≈3700", () => {
    // Recorte de "sesión total" de nadador (N1 1200…N10 4350) a triatleta.
    expect(defaultVolumeForLevel(1)).toBe(1400)
    expect(defaultVolumeForLevel(10)).toBe(3704) // fórmula 1400+(n-1)*256, a <1% de los ~3700 de §4
  })
})

describe("assembleSwimStructure", () => {
  it("parsea segmentos, inyecta stroke/mode/equipment y concatena", () => {
    const out = {
      pool_length_m: 25,
      rationale: "test",
      segments: [
        { role: "warmup" as const, text: "400Z1", stroke: "crol" as const },
        {
          role: "main" as const,
          text: `8x100Z4 r=15"`,
          stroke: "crol" as const,
          mode: "nado" as const,
          equipment: ["palas" as const],
        },
        {
          role: "kick" as const,
          text: "8x50Z2 r=20\"",
          mode: "patada" as const,
          equipment: ["tabla" as const],
        },
        { role: "cooldown" as const, text: "200Z1", stroke: "espalda" as const },
      ],
    }

    const { structure, warnings } = assembleSwimStructure(out)

    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(structure.pool_length_m).toBe(25)

    // Volumen total = 400 + 8*100 + 8*50 + 200 = 1800
    const summary = summarizeWorkload(structure)
    expect(summary.total_distance_m).toBe(1800)

    // El main lleva palas y stroke crol en sus intervals.
    const all = intervals(structure.steps)
    const withPalas = all.filter((s) => s.equipment?.includes("palas"))
    expect(withPalas.length).toBeGreaterThan(0)
    expect(withPalas.every((s) => s.stroke === "crol")).toBe(true)

    // El kick lleva tabla y mode patada.
    const withTabla = all.filter((s) => s.equipment?.includes("tabla"))
    expect(withTabla.length).toBeGreaterThan(0)
    expect(withTabla.every((s) => s.mode === "patada")).toBe(true)
  })

  it("avisa de segmentos no parseables sin romper el resto", () => {
    const out = {
      pool_length_m: 50,
      rationale: "test",
      segments: [
        { role: "warmup" as const, text: "esto no es notación válida @@@" },
        { role: "main" as const, text: "10x100Z4 r=15\"", stroke: "crol" as const },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings.length).toBeGreaterThan(0)
    expect(isValidStructure(structure)).toBe(true)
    // El main válido sí entra: 10*100 = 1000
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000)
  })

  it("normaliza notación con comilla escapada/unicode (no la descarta)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      // El LLM a veces emite la comilla de segundos escapada (r=20\") o unicode.
      segments: [
        { role: "main" as const, text: `8x50Z4 r=20\\"`, stroke: "crol" as const },
        { role: "kick" as const, text: `6x50Z2 c/1’10`, mode: "patada" as const },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings).toHaveLength(0)
    // 8x50 + 6x50 = 700 (los descansos por tiempo no suman distancia)
    expect(summarizeWorkload(structure).total_distance_m).toBe(700)
  })

  it("adjunta la note del segmento al primer paso", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        {
          role: "drill" as const,
          text: "4x50Z2 r=20\"",
          mode: "tecnica" as const,
          note: "puntos muertos",
        },
      ],
    }
    const { structure } = assembleSwimStructure(out)
    expect(JSON.stringify(structure)).toContain("puntos muertos")
  })

  it("redondea las distancias a múltiplo de piscina TAMBIÉN en sesiones/bloques (no solo en la escalera)", () => {
    // 115 no cabe en una piscina de 25 m: debe redondearse a 125 ANTES de parsear.
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [{ role: "main" as const, text: '8x115Z4 r=15"' }],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings).toHaveLength(0)
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000) // 8*125, no 8*115=920
  })

  it("redondea a múltiplo de 50 cuando la piscina del coach es de 50 m", () => {
    const out = {
      pool_length_m: 50,
      rationale: "t",
      segments: [{ role: "main" as const, text: '4x115Z4 r=20"' }],
    }
    const { structure } = assembleSwimStructure(out)
    expect(summarizeWorkload(structure).total_distance_m).toBe(400) // 115→100 (piscina 50m)
  })
})

/* -------------------------------------------------------------------------- */
/* Guarda anti-degenerado (P0): nunca ensamblar/pintar basura ("crol" a secas)  */
/* -------------------------------------------------------------------------- */

describe("assembleSwimStructure — guarda anti-degenerado (interval <=10 m)", () => {
  it("descarta un segmento que colapsa al placeholder basura del parser ('crol' a secas)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [{ role: "main" as const, text: "crol" }],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(structure.steps).toHaveLength(0)
    expect(warnings.some((w) => /no parseable/i.test(w))).toBe(true)
  })

  it("descarta un interval que 'parsea limpio' pero es degenerado (<=10 m no es nadable)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        { role: "cooldown" as const, text: "5" }, // status "parsed" pero 5 m no es una distancia real
        { role: "main" as const, text: '8x100Z4 r=15"' },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings.some((w) => /no parseable/i.test(w))).toBe(true)
    // Solo el main válido entra: 8*100 = 800 (el "5" degenerado no se ensambla).
    expect(summarizeWorkload(structure).total_distance_m).toBe(800)
  })

  it("no confunde una distancia real pequeña (>10 m) con el marcador degenerado", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [{ role: "main" as const, text: '8x25Z4 r=10"' }],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings).toHaveLength(0)
    expect(summarizeWorkload(structure).total_distance_m).toBe(200)
  })
})

/* -------------------------------------------------------------------------- */
/* Endurecimiento de notación (P0): formas que el LLM emite y antes se descartaban */
/* -------------------------------------------------------------------------- */

describe("normalizeNotation (hardening de la notación)", () => {
  // Helper: ¿un texto de segmento ensambla SIN warnings (parseo limpio)?
  const parsesClean = (text: string): boolean =>
    assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "main" as const, text }],
    }).warnings.length === 0

  it("acepta C/ en MAYÚSCULA como salida (caso que falló en el A/B con gpt-5)", () => {
    // "4x(25+25)Z1 C/1'10" se descartaba antes (drill perdido). Ahora parsea.
    expect(parsesClean("4x(25+25)Z1 C/1'10")).toBe(true)
    expect(parsesClean("8x100Z3 C/1'45")).toBe(true)
  })

  it("parsea limpio el trabajo por tramos Nx(A+B) con zona/salida del grupo", () => {
    expect(parsesClean("4x(25+25)Z1 c/1'10")).toBe(true)
    expect(parsesClean("4x(50Z2+50Z3) c/1'20")).toBe(true)
    // Distancia total = 4*(25+25) = 200.
    const { structure } = assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "main" as const, text: "4x(25+25)Z1 c/1'10" }],
    })
    expect(summarizeWorkload(structure).total_distance_m).toBe(200)
  })

  it("tolera espacios sobrantes alrededor de x, (), zona, c/ y r=", () => {
    expect(parsesClean("8 x 100 Z3 c/1'45")).toBe(true)
    expect(parsesClean("4x (25 + 25) Z1 C/ 1'10")).toBe(true)
    expect(parsesClean("8x50Z4 r = 20\"")).toBe(true)
  })

  it("NO rompe las formas canónicas que ya pasaban (anidados, R= de serie)", () => {
    expect(parsesClean("8x100Z3 c/1'45")).toBe(true)
    expect(parsesClean("3x(4x50Z6 c/50\")R=100Z1")).toBe(true)
    expect(parsesClean("2x(3x200Z6 r=100Z1)200Z1")).toBe(true)
    expect(parsesClean("400Z1")).toBe(true)
  })

  it("sigue rechazando texto con PALABRAS dentro de text (deben ir en note/structured)", () => {
    expect(parsesClean("4x(25 derecha+25 izquierda)Z1 c/1'10")).toBe(false)
  })

  it("NATACIÓN: descansos r=/R= redondeados a MÚLTIPLO DE 5 s (reloj de pileta)", () => {
    // Un coach jamás escribe r=12" — el reloj va de 5 en 5.
    expect(normalizeNotation('8x100Z4 r=12"')).toContain('r=10"')
    expect(normalizeNotation('4x50Z4 r=8"')).toContain('r=10"')
    expect(normalizeNotation('6x200Z4 r=18"')).toContain('r=20"')
    expect(normalizeNotation('3x400Z4 R=22"')).toContain('R=20"')
    // Los ya múltiplos de 5 no cambian; el mínimo es 5.
    expect(normalizeNotation('10x50Z4 r=15"')).toContain('r=15"')
    expect(normalizeNotation('20x50Z4 r=3"')).toContain('r=5"')
  })

  it("NATACIÓN: send-off c/M'SS también a múltiplo de 5; R=100Z1 (distancia) intacto", () => {
    expect(normalizeNotation("6x200Z4 c/1'12")).toContain("c/1'10")
    expect(normalizeNotation("6x100Z4 c/1'43")).toContain("c/1'45")
    // R=100Z1 es recuperación por DISTANCIA (sin comilla) → NO se toca.
    expect(normalizeNotation('3x200Z4 r=20" R=100Z1')).toContain("R=100Z1")
  })
})

describe("assembleSwimStructure — reparación de fallback (eje2 natación, P0/P1)", () => {
  const parsesClean = (text: string): boolean =>
    assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "main" as const, text }],
    }).warnings.length === 0

  it("REPARA material/modo dentro del text en vez de descartar el segmento entero", () => {
    // "4x50Z2 tabla r=15\"" descartaba el segmento (y si era el main, sesión sin
    // serie principal — P0 del veredicto). El fallback quita la palabra de material.
    expect(parsesClean(`4x50Z2 tabla r=15"`)).toBe(true)
    expect(parsesClean(`8x100Z4 pull_buoy r=15"`)).toBe(true)
    expect(parsesClean(`6x50Z3 palas c/1'10`)).toBe(true)
  })

  it("REPARA sub-series concatenadas sin '+' (inserta el separador)", () => {
    expect(parsesClean(`2x200Z4 r=15" R=100Z1 2x300Z4 r=20"`)).toBe(true)
    expect(parsesClean(`4x25Z3 r=20" 4x50Z4 r=15"`)).toBe(true)
    // distancia suelta seguida de reps: "400Z1 4x50Z2 …" (warmup del lote v2).
    expect(parsesClean(`400Z1 4x50Z2 r=15" 4x25Z2 r=10"`)).toBe(true)
  })

  it("no altera la notación que YA parsea (la reparación solo actúa en fallo)", () => {
    // Un texto limpio no debe cambiar de resultado por existir el fallback.
    expect(parsesClean("6x200Z4 r=15\"")).toBe(true)
    expect(parsesClean("3x(3x100Z4 r=12\")R=100Z1")).toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* repairBrokenGroupNotation (P0 bloqueante): Nx(A+B)Zn r=R con zona+descanso  */
/* compartiendo la cola del grupo — 3/5 sesiones reales juzgadas se bloqueaban */
/* por esta MISMA causa en bloques libres (calentamiento/técnica/pre-serie).   */
/* -------------------------------------------------------------------------- */

describe("repairBrokenGroupNotation (reescribe Nx(A+B)Zn r=R a la forma segura)", () => {
  it("reescribe los 3 casos REALES que bloqueaban sesiones (P0 segmento_no_parseable)", () => {
    // Zona pegada a cada tramo + micro-descanso interno sintetizado
    // (restSecondsForRep del PRIMER tramo) + R= de cola con el valor
    // ORIGINAL preservado tal cual (descanso de RONDA).
    expect(repairBrokenGroupNotation('4x(25+25)Z2 r=10"')).toBe('4x(25Z2 r=10"+25Z2)R=10"')
    expect(repairBrokenGroupNotation('4x(25+25)Z5 r=20"')).toBe('4x(25Z5 r=20"+25Z5)R=20"')
    expect(repairBrokenGroupNotation('4x(25+25)Z2 r=15"')).toBe('4x(25Z2 r=10"+25Z2)R=15"')
  })

  it("los 3 casos REALES parsean limpio tras la reparación: zona conservada, distancias correctas", () => {
    const cases: Array<{ text: string; zone: string }> = [
      { text: '4x(25+25)Z2 r=10"', zone: "Z2" },
      { text: '4x(25+25)Z5 r=20"', zone: "Z5" },
      { text: '4x(25+25)Z2 r=15"', zone: "Z2" },
    ]
    for (const { text, zone } of cases) {
      const { structure, warnings } = assembleSwimStructure({
        pool_length_m: 25,
        segments: [{ role: "main" as const, text }],
      })
      expect(warnings).toHaveLength(0) // ya no "segmento no parseable"
      expect(isValidStructure(structure)).toBe(true)
      // 4 rondas de (25+25) = 200 m, todo en la zona pedida (no se pierde).
      expect(summarizeWorkload(structure).total_distance_m).toBe(200)
      const all = intervals(structure.steps)
      expect(all.length).toBeGreaterThan(0)
      expect(all.every((s) => s.target?.zone === zone)).toBe(true)
    }
  })

  it("aplica el arreglo a CUALQUIER rol, no solo al main (el bug real era en warmup/drill/preset)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        { role: "warmup" as const, text: "300Z1" },
        { role: "drill" as const, text: '4x(25+25)Z2 r=10"', mode: "tecnica" as const },
        { role: "main" as const, text: '8x100Z4 r=15"' },
        { role: "preset" as const, text: '4x(25+25)Z2 r=15"' },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings).toHaveLength(0)
    // 300 (wu) + 200 (drill roto) + 800 (main) + 200 (preset roto) = 1500
    expect(summarizeWorkload(structure).total_distance_m).toBe(1500)
  })

  it("repara el patrón roto también dentro de assembleSwimVariation (trabajo correctivo)", () => {
    const baseMain: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 100, target: { zone: "Z4" } },
            { type: "rest", duration_s: 15 },
          ],
        },
      ],
    }
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [{ role: "kick" as const, text: '4x(25+25)Z2 r=10"', mode: "patada" as const }],
    }
    const { structure, warnings } = assembleSwimVariation(out, baseMain)
    expect(warnings).toHaveLength(0)
    // 800 (main preservado) + 200 (kick roto reparado) = 1000
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000)
  })

  it("generaliza a 3+ tramos y a R= mayúscula en la cola rota", () => {
    expect(repairBrokenGroupNotation('4x(50+50+25)Z4 R=30"')).toBe(
      '4x(50Z4 r=10"+50Z4 r=10"+25Z4)R=30"',
    )
    const { warnings } = assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "main" as const, text: '4x(50+50+25)Z4 R=30"' }],
    })
    expect(warnings).toHaveLength(0)
  })

  it("repara varias apariciones del patrón roto dentro del mismo texto de segmento", () => {
    const text = '300Z1 + 4x(25+25)Z2 r=10" + 4x(50+25)Z4 R=30"'
    const repaired = repairBrokenGroupNotation(text)
    expect(repaired).toContain('4x(25Z2 r=10"+25Z2)R=10"')
    expect(repaired).toContain('4x(50Z4 r=10"+25Z4)R=30"')
    const { warnings } = assembleSwimStructure({
      pool_length_m: 25,
      segments: [{ role: "warmup" as const, text }],
    })
    expect(warnings).toHaveLength(0)
  })

  it("NO toca notación que ya es segura o que no matchea la firma exacta del bug", () => {
    // Ya seguro (c/ tras el grupo, no r=/R=): intacto.
    expect(repairBrokenGroupNotation("4x(25+25)Z1 c/1'10")).toBe("4x(25+25)Z1 c/1'10")
    // Zona sola tras el grupo, sin r=/R=: intacto (bareZoneM ya funciona).
    expect(repairBrokenGroupNotation("4x(25+25)Z1")).toBe("4x(25+25)Z1")
    // Ya trae zona POR TRAMO (no es la firma del bug): intacto.
    expect(repairBrokenGroupNotation('4x(25Z2+25Z2)R=10"')).toBe('4x(25Z2+25Z2)R=10"')
    // Grupo anidado (no es una suma de números desnudos): intacto.
    expect(repairBrokenGroupNotation('3x(4x50Z6 c/50")R=100Z1')).toBe('3x(4x50Z6 c/50")R=100Z1')
    // Texto sin ningún grupo: intacto.
    expect(repairBrokenGroupNotation('8x100Z3 c/1\'45"')).toBe('8x100Z3 c/1\'45"')
  })
})

/* -------------------------------------------------------------------------- */
/* Veto de material (P1): kits imposibles que el A/B detectó (gpt-5)            */
/* -------------------------------------------------------------------------- */

describe("equipmentCoherent (veto de material endurecido)", () => {
  // Réplica PURA de la lógica de scripts/eval/swim-quality-battery.ts para
  // testearla sin LLM ni DB. Debe mantenerse en sync con la batería.
  function equipmentCoherent(structure: WorkoutStructure): boolean {
    let ok = true
    const visit = (steps: Step[]) => {
      for (const s of steps) {
        if (s.type === "repeat" && s.children) visit(s.children)
        else if (s.type === "interval") {
          const eq = s.equipment ?? []
          if (s.mode === "patada" && eq.length > 0 && !eq.includes("tabla")) ok = false
          if (
            s.mode === "brazada" &&
            eq.length > 0 &&
            !eq.includes("pull_buoy") &&
            !eq.includes("palas")
          )
            ok = false
          if (eq.includes("palas") && eq.includes("snorkel")) ok = false
          if (eq.includes("palas") && eq.includes("tabla")) ok = false
          if (eq.includes("pull_buoy") && eq.includes("tabla")) ok = false
          if (eq.length >= 3) ok = false
          if (eq.length > 0 && !s.mode) ok = false
        }
      }
    }
    visit(structure.steps)
    return ok
  }

  const single = (mode: Step["mode"], equipment?: Step["equipment"]): WorkoutStructure => ({
    version: 1,
    steps: [{ type: "interval", distance_m: 100, mode, equipment }],
  })

  it("acepta brazada+palas (sin pull_buoy) — caso legítimo que arreglamos", () => {
    expect(equipmentCoherent(single("brazada", ["palas"]))).toBe(true)
  })

  it("acepta patada+tabla y modo nado limpio", () => {
    expect(equipmentCoherent(single("patada", ["tabla"]))).toBe(true)
    expect(equipmentCoherent(single("nado"))).toBe(true)
  })

  it("veta palas+snorkel en el mismo set", () => {
    expect(equipmentCoherent(single("nado", ["palas", "snorkel"]))).toBe(false)
  })

  it("veta palas+tabla y pull_buoy+tabla (combinaciones imposibles)", () => {
    expect(equipmentCoherent(single("patada", ["palas", "tabla"]))).toBe(false)
    expect(equipmentCoherent(single("brazada", ["pull_buoy", "tabla"]))).toBe(false)
  })

  it("veta ≥3 equipos en una serie (kit imposible del A/B: palas+pull_buoy+tabla)", () => {
    expect(equipmentCoherent(single("nado", ["palas", "pull_buoy", "tabla"]))).toBe(false)
  })

  it("veta material presente con mode ausente/null (kit sin sentido)", () => {
    expect(equipmentCoherent(single(undefined, ["palas"]))).toBe(false)
  })
})

describe("assembleSwimVariation", () => {
  // Entreno base = bloque principal: 8x100 Z4 (=800m en Z4).
  const baseMain: WorkoutStructure = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z4" } },
          { type: "rest", duration_s: 15 },
        ],
      },
    ],
  }

  it("preserva el main (zona + volumen) e inserta correctivo alrededor", () => {
    const out = {
      pool_length_m: 25,
      rationale: "más patada para corregir arrastre de piernas",
      segments: [
        { role: "warmup" as const, text: "300Z1", stroke: "crol" as const },
        {
          role: "kick" as const,
          text: "8x50Z2 r=20\"",
          mode: "patada" as const,
          equipment: ["tabla" as const],
        },
        { role: "cooldown" as const, text: "200Z1" },
      ],
    }

    const { structure, warnings, preserved_main } = assembleSwimVariation(out, baseMain)

    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(preserved_main.zone).toBe("Z4")
    expect(preserved_main.volume_m).toBe(800)

    // El Z4 del main sigue intacto (800m) en la estructura final.
    const summary = summarizeWorkload(structure)
    // total = 300 (wu) + 800 (main) + 8*50 (kick) + 200 (cd) = 1700
    expect(summary.total_distance_m).toBe(1700)

    // El main base sigue siendo un repeat 8x100 dentro de la estructura.
    const hasMainRepeat = structure.steps.some(
      (s) => s.type === "repeat" && s.reps === 8,
    )
    expect(hasMainRepeat).toBe(true)
  })

  it("ignora cualquier segmento 'main' generado (el main lo aporta el base)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        { role: "warmup" as const, text: "200Z1" },
        { role: "main" as const, text: "20x100Z6" }, // debe ignorarse
      ],
    }
    const { structure } = assembleSwimVariation(out, baseMain)
    // 200 (wu) + 800 (base main) = 1000; el 20x100 generado NO entra.
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000)
  })

  it("redondea las distancias del correctivo a múltiplo de piscina antes de parsear", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [{ role: "kick" as const, text: '4x115Z2 r=20"', mode: "patada" as const }],
    }
    const { structure, warnings } = assembleSwimVariation(out, baseMain)
    expect(warnings).toHaveLength(0)
    // 115→125 (piscina 25m): 800 (main) + 4*125 = 1300, no 800+4*115=1260.
    expect(summarizeWorkload(structure).total_distance_m).toBe(1300)
  })
})

/* -------------------------------------------------------------------------- */
/* Nits P2 del entrenador-juez: cooldown escalado, progresión, variedad         */
/* -------------------------------------------------------------------------- */

describe("guardas de volumen en la variación (P0/P1 juez)", () => {
  it("correctiveSessionTarget acota el presupuesto correctivo sobre el main", () => {
    const t = correctiveSessionTarget(400)
    expect(t).toBeGreaterThanOrEqual(400 + 800)
    expect(t).toBeLessThanOrEqual(400 + 2000)
    expect(correctiveSessionTarget(400, 8)).toBeLessThanOrEqual(400 + 2000)
  })

  it("isCorrectiveInflated detecta el inflado >3x el main", () => {
    expect(isCorrectiveInflated(4610, 400)).toBe(true) // caso real del juez
    expect(isCorrectiveInflated(1400, 400)).toBe(false) // main + 1000 correctivo
    expect(isCorrectiveInflated(1000, 0)).toBe(false) // sin main → no aplica
  })

  it("isBlockVolumeOffTarget marca desvío >40% del bloque base", () => {
    expect(isBlockVolumeOffTarget(800, 400)).toBe(true) // 2x
    expect(isBlockVolumeOffTarget(480, 400)).toBe(false) // +20%
    expect(isBlockVolumeOffTarget(400, 0)).toBe(false)
  })
})

describe("equipmentNotAvailable (cross-check de material)", () => {
  const withEquip = (equipment: SwimEquipment[]): WorkoutStructure => ({
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 4,
        children: [{ type: "interval", distance_m: 100, mode: "nado", equipment }],
      },
    ],
  })

  it("sin lista disponible no reporta nada (no restringido)", () => {
    expect(equipmentNotAvailable(withEquip(["palas"]), undefined)).toEqual([])
    expect(equipmentNotAvailable(withEquip(["palas"]), [])).toEqual([])
  })

  it("reporta el equipo usado que no está en la lista disponible", () => {
    expect(equipmentNotAvailable(withEquip(["palas"]), ["pull_buoy"])).toEqual(["palas"])
  })

  it("no reporta si todo el material usado está autorizado", () => {
    expect(equipmentNotAvailable(withEquip(["palas"]), ["palas", "tabla"])).toEqual([])
  })
})

describe("isHighIntensityZone", () => {
  it("marca Z4+ como alta intensidad y Z1-Z3 como no", () => {
    expect(isHighIntensityZone("Z4")).toBe(true)
    expect(isHighIntensityZone("z6")).toBe(true)
    expect(isHighIntensityZone("Z4-Z5")).toBe(true)
    expect(isHighIntensityZone("Z2")).toBe(false)
    expect(isHighIntensityZone("Z3")).toBe(false)
    expect(isHighIntensityZone(null)).toBe(false)
    expect(isHighIntensityZone(undefined)).toBe(false)
  })
})

describe("cooldownRequirementForZone", () => {
  it("escala la vuelta a la calma al pico de intensidad del main", () => {
    // Vuelta 4: tras Z6+ son 400.
    expect(cooldownRequirementForZone("Z6")).toContain("≥400 m")
    expect(cooldownRequirementForZone("Z4")).toContain("300-400")
    expect(cooldownRequirementForZone("Z2")).toContain("150-200")
    expect(cooldownRequirementForZone(null)).toContain("150-200")
  })

  it("el rationale es HONESTO (aclarado de lactato), nunca sobrevende lesión/agujetas (Van Hooren & Peake 2018)", () => {
    expect(cooldownRequirementForZone("Z6")).toMatch(/lactato/i)
    expect(containsCooldownOversell(cooldownRequirementForZone("Z6"))).toBe(false)
    expect(containsCooldownOversell(cooldownRequirementForZone("Z2"))).toBe(false)
  })
})

describe("warmupGuidanceForLevel — la zona del main manda sobre la activación", () => {
  it("mismo atleta, Z2 vs Z4: la guía NO puede ser la misma", () => {
    // El bug: dependía solo del nivel, así que un Z2 continuo y un 8x200 Z4
    // recibían la misma entrada palabra por palabra.
    expect(warmupGuidanceForLevel(5, "Z2")).not.toBe(warmupGuidanceForLevel(5, "Z4"))
  })

  it("por debajo de VT1 (Z1-Z2) no se añade activación: los primeros largos YA son la rampa", () => {
    expect(activationForMainZone("Z1")).toBeNull()
    expect(activationForMainZone("Z2")).toBeNull()
  })

  it("entre umbrales (Z3-Z4) basta con encontrar el ritmo", () => {
    expect(activationForMainZone("Z4")).toMatch(/progresivos cortos/i)
  })

  it("por encima de VT2 (Z5-Z6) hacen falta toques reales o se pierde la primera serie", () => {
    expect(activationForMainZone("Z6")).toMatch(/cinética del VO2|toques REALES/i)
  })

  it("en neuromuscular (Z7-Z8) se enciende el sistema nervioso, no se acumula lactato", () => {
    expect(activationForMainZone("Z8")).toMatch(/recuperación COMPLETA/i)
    expect(activationForMainZone("Z8")).not.toMatch(/lactato(?!.*sin)/i)
  })

  it("sin zona declarada no inventa activación", () => {
    expect(activationForMainZone(null)).toBeNull()
    expect(activationForMainZone("")).toBeNull()
  })
})

describe("warmupGuidanceForLevel", () => {
  it("escala el calentamiento al nivel: bajo corto, alto completo y ascendente", () => {
    expect(warmupGuidanceForLevel(2)).toMatch(/CORTO/i)
    expect(warmupGuidanceForLevel(5)).toMatch(/3 fases/i)
    expect(warmupGuidanceForLevel(9)).toMatch(/ASCENDENTE/i)
    // Todos piden estructura progresiva, nunca un calentamiento plano.
    expect(warmupGuidanceForLevel(2)).toMatch(/activaci[oó]n|t[eé]cnica/i)
  })

  it("satura fuera de rango como el resto de helpers por nivel", () => {
    expect(warmupGuidanceForLevel(0)).toBe(warmupGuidanceForLevel(1))
    expect(warmupGuidanceForLevel(99)).toBe(warmupGuidanceForLevel(10))
  })

  it("impone el TECHO de calentamiento (NUEVO, Neiva 2015 — antes solo había piso) en las 3 bandas de nivel", () => {
    for (const level of [2, 5, 9]) {
      const guidance = warmupGuidanceForLevel(level)
      expect(guidance).toMatch(/TECHO/i)
      expect(guidance).toContain(`${Math.round(WARMUP_VOLUME_SHARE_CEILING * 100)}%`)
    }
  })
})

describe("objectiveMainGuidance", () => {
  it("exige progresión real en desarrollo_progresion", () => {
    const g = objectiveMainGuidance("desarrollo_progresion")
    expect(g).toBeTruthy()
    expect(g).toMatch(/PROGRESI[OÓ]N/i)
  })

  it("exige variedad en mantenimiento", () => {
    const g = objectiveMainGuidance("mantenimiento")
    expect(g).toBeTruthy()
    expect(g).toMatch(/VARIEDAD/i)
  })

  it("no aporta matiz para objetivos genéricos", () => {
    expect(objectiveMainGuidance("desarrollo_generico")).toBeNull()
    expect(objectiveMainGuidance("desarrollo_activar")).toBeNull()
  })
})

describe("buildSwimPrompt (cableado de los nits)", () => {
  const base = {
    objective_code: "desarrollo_generico",
    zone_code: "Z2",
    level_n: 5,
  }

  it("inyecta la guía de progresión cuando el objetivo es desarrollo_progresion", () => {
    const prompt = buildSwimPrompt(
      { ...base, objective_code: "desarrollo_progresion" },
      2500,
      25,
      [],
      [],
    )
    expect(prompt).toMatch(/PROGRESI[OÓ]N REAL/i)
  })

  it("escala la vuelta a la calma al main Z4+ en la tarea", () => {
    const prompt = buildSwimPrompt({ ...base, zone_code: "Z6" }, 2500, 25, [], [])
    expect(prompt).toContain("≥400 m")
    expect(buildSwimPrompt({ ...base, zone_code: "Z4" }, 2500, 25, [], [])).toContain("300-400")
  })

  it("inyecta la guía de calentamiento estructurado escalada al nivel", () => {
    const low = buildSwimPrompt({ ...base, level_n: 2 }, 1500, 25, [], [])
    expect(low).toMatch(/## Calentamiento/i)
    expect(low).toMatch(/CORTO/i)
    const high = buildSwimPrompt({ ...base, level_n: 9 }, 4000, 25, [], [])
    expect(high).toMatch(/## Calentamiento/i)
    expect(high).toMatch(/ASCENDENTE/i)
  })

  it("no inyecta la sección de calentamiento si include_warmup es false", () => {
    const prompt = buildSwimPrompt({ ...base, include_warmup: false }, 2500, 25, [], [])
    expect(prompt).not.toMatch(/## Calentamiento/i)
  })

  it("no inyecta guía de objetivo para uno genérico", () => {
    const prompt = buildSwimPrompt(base, 2500, 25, [], [])
    expect(prompt).not.toMatch(/Enfoque de la serie principal/)
  })

  it("sin seed NO inyecta sección de plantilla", () => {
    const prompt = buildSwimPrompt(base, 2500, 25, [], [])
    expect(prompt).not.toMatch(/Entreno PLANTILLA/i)
  })

  it("con seed inyecta la plantilla como base prioritaria (genera uno NUEVO)", () => {
    const prompt = buildSwimPrompt(
      { ...base, seed: { description: "8x100Z3 c/1'40 + 4x50Z4" } },
      2500,
      25,
      [],
      [],
    )
    expect(prompt).toMatch(/Entreno PLANTILLA del coach/i)
    expect(prompt).toContain("8x100Z3 c/1'40 + 4x50Z4")
    expect(prompt).toMatch(/NO lo copies literal/i)
    // La sección de plantilla va ANTES de los ejemplos del catálogo (prioridad).
    expect(prompt.indexOf("Entreno PLANTILLA")).toBeLessThan(
      prompt.indexOf("Sets reales del coach"),
    )
  })
})

describe("buildSeedSection", () => {
  it("devuelve cadena vacía si no hay seed o está vacío", () => {
    expect(buildSeedSection(undefined)).toBe("")
    expect(buildSeedSection({ description: "   " })).toBe("")
  })

  it("instruye a generar uno NUEVO inspirado, sin copiar literal", () => {
    const s = buildSeedSection({ description: "10x100Z2" })
    expect(s).toContain("10x100Z2")
    expect(s).toMatch(/NUEVO/i)
    expect(s).toMatch(/RESPETANDO los par[aá]metros/i)
  })
})

describe("buildSwimVariationPrompt (cooldown escalado al pico)", () => {
  const params = { baseStructure: { version: 1 as const, steps: [] }, focus: "patada" }

  it("pide cooldown largo si el main base es Z4+", () => {
    const prompt = buildSwimVariationPrompt(params, "8x100Z4", "Z4", 800, 2000, 25, [], [])
    expect(prompt).toContain("300-400")
  })

  it("pide cooldown corto si el main base es suave", () => {
    const prompt = buildSwimVariationPrompt(params, "8x100Z2", "Z2", 800, 2000, 25, [], [])
    expect(prompt).toContain("150-200")
    expect(prompt).not.toContain("300-400")
  })

  it("inyecta el volumen total objetivo (tope anti-inflado)", () => {
    const prompt = buildSwimVariationPrompt(params, "8x100Z4", "Z4", 800, 2400, 25, [], [])
    expect(prompt).toContain("2400")
    expect(prompt).toContain("2,5")
  })
})

/* -------------------------------------------------------------------------- */
/* Granularidad de BLOQUE: una sola pieza reutilizable                          */
/* -------------------------------------------------------------------------- */

describe("defaultBlockVolume", () => {
  it("escala con el nivel y el main es el bloque más voluminoso", () => {
    expect(defaultBlockVolume("main", 1)).toBeLessThan(defaultBlockVolume("main", 10))
    expect(defaultBlockVolume("warmup", 1)).toBeLessThan(defaultBlockVolume("warmup", 10))
    // Un main siempre pesa más que un calentamiento del mismo nivel.
    expect(defaultBlockVolume("main", 5)).toBeGreaterThan(defaultBlockVolume("warmup", 5))
    expect(defaultBlockVolume("main", 5)).toBeGreaterThan(defaultBlockVolume("cooldown", 5))
  })
})

describe("blockRoleLabel", () => {
  it("da una etiqueta legible para cada rol", () => {
    expect(blockRoleLabel("warmup")).toMatch(/calentamiento/i)
    expect(blockRoleLabel("kick")).toMatch(/patada/i)
    expect(blockRoleLabel("main")).toMatch(/principal/i)
  })
})

describe("assembleSwimBlock", () => {
  it("ensambla un calentamiento de 1-2 segmentos válido (Z1)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "calentamiento progresivo",
      segments: [
        { role: "warmup" as const, text: "400Z1", stroke: "crol" as const },
        {
          role: "drill" as const,
          text: "4x50Z2 r=20\"",
          mode: "tecnica" as const,
          note: "puntos muertos",
        },
      ],
    }
    const { structure, warnings } = assembleSwimBlock(out, "warmup")
    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    // 400 + 4*50 = 600
    expect(summarizeWorkload(structure).total_distance_m).toBe(600)
  })

  it("ensambla un main suelto válido e inyecta material/estilo", () => {
    const out = {
      pool_length_m: 25,
      rationale: "serie principal Z4",
      segments: [
        {
          role: "main" as const,
          text: `8x100Z4 r=15"`,
          stroke: "crol" as const,
          mode: "nado" as const,
          equipment: ["palas" as const],
        },
      ],
    }
    const { structure, warnings } = assembleSwimBlock(out, "main")
    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(summarizeWorkload(structure).total_distance_m).toBe(800)
    const all = intervals(structure.steps)
    expect(all.every((s) => s.stroke === "crol")).toBe(true)
    expect(all.every((s) => s.equipment?.includes("palas"))).toBe(true)
  })

  it("ensambla un cooldown suelto válido (Z1)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "vuelta a la calma",
      segments: [{ role: "cooldown" as const, text: "200Z1", stroke: "espalda" as const }],
    }
    const { structure, warnings } = assembleSwimBlock(out, "cooldown")
    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(summarizeWorkload(structure).total_distance_m).toBe(200)
  })

  it("descarta segmentos 'main' colados en un bloque que NO es main (no se desborda a sesión)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "warmup que se intentó desbordar",
      segments: [
        { role: "warmup" as const, text: "300Z1" },
        { role: "main" as const, text: "10x100Z6" }, // debe descartarse en un bloque warmup
      ],
    }
    const { structure, warnings } = assembleSwimBlock(out, "warmup")
    expect(warnings.length).toBeGreaterThan(0)
    // Solo el warmup entra: 300 (el 10x100 main NO).
    expect(summarizeWorkload(structure).total_distance_m).toBe(300)
  })
})

/* -------------------------------------------------------------------------- */
/* REGRESIÓN: dos SERIES ALTERNATIVAS apiladas en UNA pieza (bloque #514)      */
/* -------------------------------------------------------------------------- */

/**
 * Payload REAL que produjo el bloque `workout_blocks` #514 (natación Z4 ·
 * desarrollo_progresion · N5): dos series principales alternativas apiladas
 * como pasos secuenciales, con la disyuntiva SOLO en las notas. Para el motor
 * (summarizeWorkload/ECO/TSS) eran 12x100 + 16x50 = 2000 m de Z4: dosis doble
 * silenciosa.
 */
function stackedAlternativesPayload() {
  return {
    pool_length_m: 25,
    rationale: "serie de umbral con dos variantes",
    segments: [
      {
        role: "main" as const,
        text: `12x100Z4 r=15"`,
        stroke: "crol" as const,
        mode: "nado" as const,
        equipment: ["snorkel" as const],
        note: "Variante con snorkel para fijar la posición; elige UNA de las dos variantes.",
      },
      {
        role: "main" as const,
        text: "16x50Z4 c/0'55",
        stroke: "crol" as const,
        mode: "nado" as const,
        equipment: null,
        note: "Alternativa sin material; elige UNA de las dos variantes.",
      },
    ],
  }
}

describe("enforceSingleSeriesPerBlock — una pieza = UNA serie", () => {
  it("bloque #514: colapsa las dos alternativas a UNA (la que no depende de material) y avisa", () => {
    const { segments, warnings } = enforceSingleSeriesPerBlock(
      stackedAlternativesPayload().segments,
      "main",
    )
    expect(segments).toHaveLength(1)
    // Sobrevive la variante SIN material (reutilizable por cualquier atleta).
    expect(segments[0].text).toBe("16x50Z4 c/0'55")
    expect(segments[0].equipment ?? null).toBeNull()
    // La nota ya no le pide al coach elegir entre dos cosas que no están.
    expect(segments[0].note ?? "").not.toMatch(/elige|variante|alternativa/i)
    // La descartada queda TRAZADA (los warnings llegan al chat vía la tool).
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/12x100Z4/)
    expect(warnings[0]).toMatch(/dosis doble/i)
  })

  it("es idempotente: una segunda pasada sobre su propia salida no toca nada", () => {
    const first = enforceSingleSeriesPerBlock(stackedAlternativesPayload().segments, "main")
    const second = enforceSingleSeriesPerBlock(first.segments, "main")
    expect(second.segments).toEqual(first.segments)
    expect(second.warnings).toHaveLength(0)
  })

  it("dos mains apilados SIN palabras de alternativa: se queda con el PRIMERO (regla estructural)", () => {
    const { segments, warnings } = enforceSingleSeriesPerBlock(
      [
        { role: "main" as const, text: `8x100Z4 r=15"`, equipment: ["palas" as const] },
        { role: "main" as const, text: `6x200Z4 r=20"` },
      ],
      "main",
    )
    expect(segments).toHaveLength(1)
    expect(segments[0].text).toBe(`8x100Z4 r=15"`)
    expect(warnings[0]).toMatch(/Segunda serie principal descartada/i)
  })

  it("todas las alternativas con material: se queda con la PRIMERA", () => {
    const { segments } = enforceSingleSeriesPerBlock(
      [
        { role: "drill" as const, text: "8x50Z2 r=20\"", equipment: ["aletas" as const], note: "Variante con aletas; elige una." },
        { role: "drill" as const, text: "6x50Z2 r=20\"", equipment: ["snorkel" as const], note: "Variante con snorkel; elige una." },
      ],
      "drill",
    )
    expect(segments).toHaveLength(1)
    expect(segments[0].text).toBe("8x50Z2 r=20\"")
  })

  it("NO toca una pieza legítima de 2 segmentos (calentamiento = soltar + drill)", () => {
    const segments = [
      { role: "warmup" as const, text: "400Z1" },
      { role: "drill" as const, text: `4x50Z2 r=20"`, note: "variante de puntos muertos" },
    ]
    const result = enforceSingleSeriesPerBlock(segments, "warmup")
    expect(result.segments).toEqual(segments)
    expect(result.warnings).toHaveLength(0)
  })

  it("prioriza el ROL del bloque: un bloque 'main' nunca se queda con el drill alternativo", () => {
    const { segments } = enforceSingleSeriesPerBlock(
      [
        { role: "drill" as const, text: `8x50Z2 r=20"`, note: "Alternativa sin material; elige una." },
        {
          role: "main" as const,
          text: `10x100Z4 r=15"`,
          equipment: ["palas" as const],
          note: "Variante con palas; elige una de las dos.",
        },
      ],
      "main",
    )
    expect(segments).toHaveLength(1)
    expect(segments[0].role).toBe("main")
  })

  it("un ÚNICO segmento marcado como variante no dispara nada (describe esa pieza)", () => {
    const segments = [
      { role: "pull" as const, text: `6x100Z2 r=20"`, equipment: ["palas" as const], note: "Variante con palas." },
    ]
    const result = enforceSingleSeriesPerBlock(segments, "pull")
    expect(result.segments).toEqual(segments)
    expect(result.warnings).toHaveLength(0)
  })
})

describe("assembleSwimBlock — alternativas apiladas (regresión #514)", () => {
  it("el volumen de la pieza refleja SOLO la serie superviviente (800 m, no 2000)", () => {
    const { structure, warnings } = assembleSwimBlock(stackedAlternativesPayload(), "main")
    // Antes: 12*100 + 16*50 = 2000 m de Z4 (dosis doble). Ahora: solo 16x50.
    expect(summarizeWorkload(structure).total_distance_m).toBe(800)
    // UNA sola serie de primer nivel en la estructura guardable.
    expect(structure.steps.filter((s) => s.type === "repeat")).toHaveLength(1)
    // Y ni rastro del material de la variante descartada.
    expect(intervals(structure.steps).some((s) => s.equipment?.includes("snorkel"))).toBe(false)
    expect(warnings.some((w) => /Alternativa apilada descartada/i.test(w))).toBe(true)
  })
})

describe("blockSignature", () => {
  it("usa TODOS los segmentos del bloque (no filtra por main)", () => {
    const segs: SwimSegmentMeta[] = [
      { role: "kick", text: "8x50 Z2 r=20\"", mode: "patada" },
    ]
    const sig = blockSignature(segs)
    expect(sig).toContain("8x50z2")
  })

  it("dos bloques distintos producen firmas distintas", () => {
    const a = blockSignature([{ role: "warmup", text: "400Z1", stroke: "crol" }])
    const b = blockSignature([{ role: "warmup", text: "600Z1", stroke: "espalda" }])
    expect(a).not.toBe(b)
  })
})

describe("buildSwimBlockPrompt", () => {
  const base = {
    role: "drill" as const,
    zone_code: "Z2",
    objective_code: "desarrollo_habilidad",
    level_n: 5,
  }

  it("pide SOLO un bloque del rol y prohíbe generar una sesión", () => {
    const prompt = buildSwimBlockPrompt(base, 300, 25, [], [])
    expect(prompt).toMatch(/UNA pieza reutilizable/i)
    expect(prompt).toMatch(/role="drill"/)
    expect(prompt).toMatch(/NO generes una sesi[oó]n/i)
  })

  it("fuerza zona suave para warmup/cooldown", () => {
    const wu = buildSwimBlockPrompt({ ...base, role: "warmup", zone_code: "Z4" }, 400, 25, [], [])
    expect(wu).toMatch(/Z1-Z2/)
  })

  it("mantiene la zona pedida para el main", () => {
    const main = buildSwimBlockPrompt({ ...base, role: "main", zone_code: "Z5" }, 1400, 25, [], [])
    expect(main).toContain("Z5")
  })

  it("con seed inyecta la plantilla prioritaria también en el bloque", () => {
    const prompt = buildSwimBlockPrompt(
      { ...base, role: "main", zone_code: "Z4", seed: { description: "6x100Z4 r=15\"" } },
      1400,
      25,
      [],
      [],
    )
    expect(prompt).toMatch(/Entreno PLANTILLA del coach/i)
    expect(prompt).toContain("6x100Z4")
  })
})

describe("buildSwimBlockVariationPrompt (preserva rol e intención)", () => {
  const params = {
    baseStructure: { version: 1 as const, steps: [] },
    role: "warmup" as const,
    focus: "con aletas",
  }

  it("declara el rol a preservar y el cambio pedido", () => {
    const prompt = buildSwimBlockVariationPrompt(params, "400Z1", "Z1", 400, 25, [], [])
    expect(prompt).toMatch(/role="warmup"/)
    expect(prompt).toContain("con aletas")
    expect(prompt).toMatch(/preservando rol e intenci[oó]n/i)
    expect(prompt).toMatch(/NO generes una sesi[oó]n/i)
  })
})

describe("dominantZone", () => {
  it("devuelve la zona con más distancia", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z1" } },
        { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
      ],
    }
    expect(dominantZone(s)).toBe("Z4")
  })
})

describe("mainSignature", () => {
  it("solo usa segmentos main y normaliza espacios/mayúsculas", () => {
    const segs: SwimSegmentMeta[] = [
      { role: "warmup", text: "400 Z1" },
      { role: "main", text: "8x100 Z4  r=15\"", stroke: "crol" },
    ]
    const sig = mainSignature(segs)
    expect(sig).toContain("8x100z4")
    expect(sig).toContain("crol")
    expect(sig).not.toContain("400")
  })

  it("dos sesiones con distinto main producen firmas distintas", () => {
    const a = mainSignature([{ role: "main", text: "8x100Z4", stroke: "crol" }])
    const b = mainSignature([{ role: "main", text: "4x200Z4", stroke: "espalda" }])
    expect(a).not.toBe(b)
  })
})

/* -------------------------------------------------------------------------- */
/* Ola 2: filtro de deporte en el RAG + emisión de citas (Fuentes)             */
/* -------------------------------------------------------------------------- */

/** Supabase falso: `from().select().eq()` resuelve sin ejemplos (no es el foco). */
function fakeSupabase() {
  const chain = {
    select: () => chain,
    eq: () => Promise.resolve({ data: [], error: null }),
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: () => chain } as any
}

function ragChunk(overrides: Partial<KnowledgeChunk> = {}): KnowledgeChunk {
  return {
    id: "c1",
    documentId: "doc-natacion-1",
    documentTitle: "Doctrina de natación",
    content: "El trabajo de técnica precede a la serie principal.",
    heading: "Técnica antes del main",
    category: "general",
    methodologyCode: null,
    sportCode: "swimming",
    similarity: 0.61,
    documentEdition: null,
    documentEffectiveOn: null,
    ...overrides,
  }
}

describe("generateSwimSession — filtro de deporte + citas", () => {
  beforeEach(() => {
    generateObjectMock.mockReset()
    searchKnowledgeMock.mockReset()
    // Salida mínima del LLM: un main válido y parseable.
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "sesión de prueba",
        segments: [
          { role: "main", text: '8x100Z4 r=15"', stroke: "crol", mode: "nado", equipment: null, note: null },
        ],
      },
    })
  })

  it("ancla la búsqueda RAG al deporte de natación (sport='swimming')", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    const params: SwimGenParams = {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    }
    await generateSwimSession(fakeSupabase(), params)

    expect(searchKnowledgeMock).toHaveBeenCalledTimes(1)
    const [, options] = searchKnowledgeMock.mock.calls[0]
    expect(options).toMatchObject({ sport: "swimming" })
    // Sin metodología activa → no se ancla a ninguna (queda undefined).
    expect(options.methodology).toBeUndefined()
  })

  it("propaga la metodología activa al RAG cuando se conoce", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
      methodologyCode: "polarized_80_20",
    })
    const [, options] = searchKnowledgeMock.mock.calls[0]
    expect(options).toMatchObject({ sport: "swimming", methodology: "polarized_80_20" })
  })

  it("la propuesta lleva citas construidas desde los chunks del RAG", async () => {
    searchKnowledgeMock.mockResolvedValue([
      ragChunk({ id: "a", documentId: "doc-1", heading: "Base", similarity: 0.5 }),
      ragChunk({ id: "b", documentId: "doc-2", heading: "Pico", similarity: 0.7 }),
    ])
    const proposal = await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    expect(proposal.citations).toHaveLength(2)
    expect(proposal.citations[0]).toMatchObject({
      documentId: "doc-1",
      documentTitle: "Doctrina de natación",
      heading: "Base",
    })
    expect(proposal.citations[0].quote).toContain("técnica")
  })

  it("sin chunks del RAG, las citas son una lista vacía (no rompe)", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    const proposal = await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    expect(proposal.citations).toEqual([])
  })

  it("un segmento no parseable NO aparece en los segments devueltos (solo lo aceptado)", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    // El LLM cuela un segmento con palabras dentro de "text" (no parsea) junto a
    // un main válido. La card solo debe pintar lo que entró en la estructura.
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "mezcla de válido + basura",
        segments: [
          { role: "warmup", text: "esto no es notación @@@", stroke: null, mode: null, equipment: null, note: null },
          { role: "main", text: '8x100Z4 r=15"', stroke: "crol", mode: "nado", equipment: null, note: null },
        ],
      },
    })
    const proposal = await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    // Solo el main aceptado entra en segments; el warmup basura no.
    expect(proposal.segments).toHaveLength(1)
    expect(proposal.segments[0].role).toBe("main")
    expect(proposal.segments.some((s) => s.text.includes("@@@"))).toBe(false)
    // Y se avisó del segmento descartado.
    expect(proposal.warnings.some((w) => /no parseable/i.test(w))).toBe(true)
  })

  it("avisa si la estructura usa material fuera del disponible (cross-check)", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "main con palas no disponibles",
        segments: [
          { role: "main", text: '8x100Z4 r=15"', stroke: "crol", mode: "brazada", equipment: ["palas"], note: null },
        ],
      },
    })
    const proposal = await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
      equipment_available: ["pull_buoy"], // palas NO está disponible
    })
    expect(proposal.warnings.some((w) => /fuera del disponible/i.test(w))).toBe(true)
  })

  it("el seed/plantilla entra en el prompt que recibe el LLM", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
      seed: { description: "12x50Z3 c/0'55 PLANTILLA-MARCA" },
    })
    const [callArgs] = generateObjectMock.mock.calls
    const promptArg = (callArgs[0] as { prompt: string }).prompt
    expect(promptArg).toMatch(/Entreno PLANTILLA del coach/i)
    expect(promptArg).toContain("12x50Z3 c/0'55 PLANTILLA-MARCA")
  })

  it("inyecta el conocimiento de referencia con su IDENTIFICADOR legible y la orden de citarlo", async () => {
    searchKnowledgeMock.mockResolvedValue([
      ragChunk({
        documentTitle: "Manual de natación",
        heading: "Técnica antes del main",
        content: "El trabajo de técnica precede a la serie principal.",
      }),
    ])
    await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    const [callArgs] = generateObjectMock.mock.calls
    const promptArg = (callArgs[0] as { prompt: string; system: string })
    // El fragmento lleva título · heading como identificador citable.
    expect(promptArg.prompt).toContain("[Manual de natación · Técnica antes del main]")
    // La tarea pide citar textualmente cuando se apoya en el conocimiento.
    expect(promptArg.prompt).toMatch(/c[ií]talo en el rationale|c[ií]talo textualmente/i)
    // El system prompt instruye a citar la fuente, sin inventarla.
    expect(promptArg.system).toMatch(/C[IÍ]TALO/)
    expect(promptArg.system).toMatch(/NUNCA inventes fuentes/i)
  })

  it("el SWIM_SYSTEM impone los límites de umbral Z4 validados en §4 (volumen, fraccionado, descanso)", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    const [callArgs] = generateObjectMock.mock.calls
    const system = (callArgs[0] as { system: string }).system
    // (a) tope de volumen EN Z4 (perfil triatleta, ~2000 m).
    expect(system).toMatch(/2000 ?m/)
    // (b) prohibido el continuo >800 m: se entrena fraccionado.
    expect(system).toMatch(/FRACCIONADO/)
    expect(system).toMatch(/800 ?m/)
    // (c) el descanso escala con la distancia de la repe.
    expect(system).toContain("100→10-20")
    expect(system).toContain("200→15-25")
    expect(system).toContain("400→25-35")
    expect(system).toContain("600→40-45")
  })

  it("el SWIM_SYSTEM empuja hacia MÁS técnica para el triatleta (Assíria-Costa 2025) y no sobrevende la vuelta a la calma (Van Hooren & Peake 2018)", async () => {
    searchKnowledgeMock.mockResolvedValue([])
    await generateSwimSession(fakeSupabase(), {
      objective_code: "desarrollo_generico",
      zone_code: "Z4",
      level_n: 5,
    })
    const [callArgs] = generateObjectMock.mock.calls
    const system = (callArgs[0] as { system: string }).system
    // (a) foco técnico del triatleta, verbatim (fuente de verdad session-validity.ts).
    expect(system).toContain(TRIATHLETE_TECHNICAL_EMPHASIS)
    // (b) instrucción explícita de NO sobrevender la vuelta a la calma.
    expect(system).toMatch(/NUNCA la vendas.*lesion|previniera lesiones/i)
    expect(system).toMatch(/Van Hooren/i)
    // El propio SWIM_SYSTEM (instrucción, no ejemplo generado) menciona
    // "lesiones"/"agujetas" solo para PROHIBIRLO — containsCooldownOversell
    // haría falso positivo aquí a propósito (matching de subcadena, no
    // negación), así que no se usa ese helper sobre el system prompt entero.
  })
})

/* -------------------------------------------------------------------------- */
/* Anti-cuelgue: cota de tiempo, tope de reintentos y auto-reparación acotada    */
/* -------------------------------------------------------------------------- */

describe("generateSwimSession — anti-cuelgue (timeout / reintentos / degradación)", () => {
  const validMainObject = {
    pool_length_m: 25,
    rationale: "sesión válida",
    segments: [
      { role: "main", text: '8x100Z4 r=15"', stroke: "crol", mode: "nado", equipment: null, note: null },
    ],
  }
  // Salida SIN serie principal (ningún segmento role "main") → 0 m en la zona
  // principal (applyMainPattern solo construye el main si el LLM emitió uno) →
  // el generador la rechaza y (con cota) reintenta o degrada. Es el caso
  // BLOQUEANTE real: "el main no parseó/derivó".
  const invalidMainObject = {
    pool_length_m: 25,
    rationale: "sin serie principal",
    segments: [
      { role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
    ],
  }

  const params: SwimGenParams = {
    objective_code: "desarrollo_generico",
    zone_code: "Z4",
    level_n: 5,
  }

  beforeEach(() => {
    generateObjectMock.mockReset()
    searchKnowledgeMock.mockReset()
    searchKnowledgeMock.mockResolvedValue([])
  })

  it("aplica el tope de reintentos del SDK y el esfuerzo de razonamiento (anti-latencia)", async () => {
    generateObjectMock.mockResolvedValue({ object: validMainObject })
    await generateSwimSession(fakeSupabase(), params)
    const [callArgs] = generateObjectMock.mock.calls
    const arg = callArgs[0] as {
      maxRetries?: number
      providerOptions?: { anthropic?: { effort?: string } }
      abortSignal?: AbortSignal
    }
    // Cota dura de reintentos del SDK (evita apilar backoff de retry-after).
    expect(arg.maxRetries).toBe(SWIM_MODEL_MAX_RETRIES)
    // El esfuerzo de la sesión (la causa raíz de la latencia de gpt-5: con
    // `low`, 50-139 s por llamada medidos el 30-oct-2026; se usaba `minimal`).
    // Con Claude Opus 5.5 el mínimo es `low` (el pensamiento no se apaga).
    expect(arg.providerOptions?.anthropic?.effort).toBe(SWIM_SESSION_REASONING_EFFORT)
    expect(SWIM_SESSION_REASONING_EFFORT).toBe("low")
    // Y siempre lleva señal de aborto (la que dispara la cota de tiempo).
    expect(arg.abortSignal).toBeInstanceOf(AbortSignal)
  })

  it("en TIMEOUT aborta y degrada con un error CLARO (no se cuelga indefinidamente)", async () => {
    // El modelo nunca responde; solo se resuelve cuando el AbortController
    // dispara. Simula gpt-5 'pensando' más allá del presupuesto de tiempo.
    generateObjectMock.mockImplementation(
      (args: { abortSignal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          const signal = args.abortSignal
          if (!signal) return
          if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"))
          signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          )
        }),
    )

    // Presupuesto minúsculo (1 ms) para no esperar 75 s reales en el test.
    await expect(
      generateSwimSession(fakeSupabase(), params, { timeoutMs: 1 }),
    ).rejects.toThrow(/presupuesto de .* s\) y he cortado la espera/i)
  })

  it("AUTO-REPARA: si el primer intento sale inválido, reintenta y entrega el válido", async () => {
    generateObjectMock
      .mockResolvedValueOnce({ object: invalidMainObject })
      .mockResolvedValueOnce({ object: validMainObject })

    const proposal = await generateSwimSession(fakeSupabase(), params)
    // Un reintento interno (2 llamadas), NO delegado al agente.
    expect(generateObjectMock).toHaveBeenCalledTimes(2)
    expect(proposal.main_zone_volume_m).toBeGreaterThan(0)
    expect(proposal.segments.some((s) => s.role === "main")).toBe(true)
  })

  it("COTA DURA: si SIEMPRE sale inválido, degrada con error claro tras N intentos (nunca bucle sin fin)", async () => {
    generateObjectMock.mockResolvedValue({ object: invalidMainObject })

    await expect(generateSwimSession(fakeSupabase(), params)).rejects.toThrow(
      /0 m en la zona principal.*intentos/i,
    )
    // Exactamente la cota, ni una llamada más: no hay bucle infinito.
    expect(generateObjectMock).toHaveBeenCalledTimes(SWIM_GEN_MAX_ATTEMPTS)
  })
})

/* -------------------------------------------------------------------------- */
/* Cita inline en el rationale: identificador de la fuente + orden de citar     */
/* -------------------------------------------------------------------------- */

describe("referenceLabel / buildReferenceSection (cita inline en la prosa)", () => {
  it("compone el identificador legible 'Título · Heading'", () => {
    expect(
      referenceLabel({ documentTitle: "Doctrina", heading: "Taper", content: "x" }),
    ).toBe("Doctrina · Taper")
    // Si falta uno, usa lo que haya.
    expect(referenceLabel({ documentTitle: "Doctrina", heading: null, content: "x" })).toBe(
      "Doctrina",
    )
    expect(referenceLabel({ heading: "Taper", content: "x" })).toBe("Taper")
  })

  it("renderiza cada fragmento con su identificador y la orden de citar", () => {
    const section = buildReferenceSection([
      { documentTitle: "Manual", heading: "Patada", content: "Usa tabla para aislar la patada." },
    ])
    expect(section).toContain("=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===")
    expect(section).toContain("### [Manual · Patada]")
    expect(section).toContain("Usa tabla para aislar la patada.")
    // Instrucción de cita textual sin inventar fuentes.
    expect(section).toMatch(/C[IÍ]TALO/)
    expect(section).toMatch(/NO inventes fuentes/i)
  })

  it("devuelve cadena vacía (y por tanto NO pide citar) si no hay conocimiento", () => {
    expect(buildReferenceSection([])).toBe("")
    // Un prompt sin RAG no debe arrastrar la orden de citar.
    const prompt = buildSwimPrompt(
      { objective_code: "desarrollo_generico", zone_code: "Z2", level_n: 5 },
      2500,
      25,
      [],
      [],
    )
    expect(prompt).not.toMatch(/cita.*rationale|conocimiento de referencia/i)
  })

  it("acepta el título personalizado de la sección (variantes técnico/metodológico)", () => {
    const section = buildReferenceSection(
      [{ documentTitle: "T", heading: "H", content: "c" }],
      "CONOCIMIENTO TÉCNICO DE REFERENCIA",
    )
    expect(section).toContain("=== CONOCIMIENTO TÉCNICO DE REFERENCIA ===")
  })
})

describe("roundSwimDistancesToPool — distancias SIEMPRE nadables (múltiplos de piscina)", () => {
  it("redondea distancias in-nadables al múltiplo de 25 (piscina 25)", () => {
    expect(roundSwimDistancesToPool("20x115Z6", 25)).toBe("20x125Z6")
    expect(roundSwimDistancesToPool('10x230Z6 r=45"', 25)).toBe('10x225Z6 r=45"')
    expect(roundSwimDistancesToPool("5x460Z4", 25)).toBe("5x450Z4")
  })

  it("no toca distancias ya válidas, reps, tiempos ni la zona", () => {
    expect(roundSwimDistancesToPool("16x1000Z4 r=1'30", 25)).toBe("16x1000Z4 r=1'30")
    // reps (antes de x) y send-off/rest (sin zona detrás) intactos
    expect(roundSwimDistancesToPool('8x50Z2 r=20" c/1\'10', 25)).toBe('8x50Z2 r=20" c/1\'10')
  })

  it("redondea recuperación por distancia (R=NNNZ1) y respeta sets compuestos", () => {
    expect(roundSwimDistancesToPool("3x(200Z6 r=100Z1 + 8x50Z6)", 25)).toBe(
      "3x(200Z6 r=100Z1 + 8x50Z6)",
    )
    expect(roundSwimDistancesToPool("R=115Z1", 25)).toBe("R=125Z1")
  })

  it("piscina de 50 m → redondea a múltiplos de 50", () => {
    expect(roundSwimDistancesToPool("20x115Z6", 50)).toBe("20x100Z6")
    expect(roundSwimDistancesToPool("10x75Z4", 50)).toBe("10x100Z4")
  })
})

/* -------------------------------------------------------------------------- */
/* Tope de CONTINUO en Z4+ (el umbral se entrena FRACCIONADO, doctrina §4)      */
/* -------------------------------------------------------------------------- */

describe("capContinuousUmbral (tope DURO de continuo en zona dura, §4)", () => {
  // Construye la estructura de un único segmento "main" reutilizando el
  // ensamblador real (así el test cubre la forma EXACTA que produce el parser,
  // incluida la envoltura repeat{reps:1} de notación tipo "1xNNNZn").
  const mainStructure = (text: string, poolLen = 25) =>
    assembleSwimStructure({
      pool_length_m: poolLen,
      segments: [{ role: "main" as const, text }],
    }).structure

  it("1x1600Z4 → fraccionado (4x400 r=30\", el caso canónico del doc)", () => {
    const structure = mainStructure("1x1600Z4")
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)

    expect(warnings.length).toBeGreaterThan(0)
    // Limpio: sin anidar un "1x(4x400…)" redundante alrededor.
    expect(capped.steps).toHaveLength(1)
    const top = capped.steps[0]
    expect(top.type).toBe("repeat")
    expect(top.reps).toBe(4)
    const child = top.children?.[0]
    expect(child?.type).toBe("interval")
    expect(child?.distance_m).toBe(400)
    expect(child?.target?.zone).toBe("Z4")
    // El descanso del tramo de 400m es 30" (tabla §4).
    const restStep = top.children?.[1]
    expect(restStep?.type).toBe("rest")
    expect(restStep?.duration_s).toBe(30)
    // Volumen total en Z4 preservado (mismo estímulo, ahora fraccionado).
    expect(summarizeWorkload(capped).total_distance_m).toBe(1600)
  })

  it("1x400Z4 se queda (≤800m, no hace falta fraccionar)", () => {
    const structure = mainStructure("1x400Z4")
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)
    expect(warnings).toHaveLength(0)
    expect(capped).toEqual(structure)
  })

  it("1x1000Z1 (suave) NO se toca — el tope solo aplica a Z4+", () => {
    const structure = mainStructure("1000Z1")
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)
    expect(warnings).toHaveLength(0)
    expect(capped).toEqual(structure)
  })

  it("2x800Z4 (ya fraccionado) NO se toca — las reps ya están dentro de un repeat real", () => {
    const structure = mainStructure('2x800Z4 r=30"')
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)
    expect(warnings).toHaveLength(0)
    expect(capped).toEqual(structure)
  })

  it("2x900Z4 NO se toca aunque cada tramo supere 800m — reps>1 real protege el contenido", () => {
    // Distingue el caso de arriba (reps=1, transparente) de un reps>1 real:
    // aquí cada pierna es de 900m pero YA está repartida en 2 reps con descanso.
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            { type: "interval", distance_m: 900, target: { zone: "Z4" } },
            { type: "rest", duration_s: 30 },
          ],
        },
      ],
    }
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)
    expect(warnings).toHaveLength(0)
    expect(capped).toEqual(structure)
  })

  it("redondea el fragmento resultante al múltiplo de la piscina del coach (50 m)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 1500, target: { zone: "Z5" } }],
    }
    const { structure: capped } = capContinuousUmbral(structure, 50)
    const top = capped.steps[0]
    expect(top.type).toBe("repeat")
    const child = top.children?.[0]
    expect(child?.distance_m).toBeGreaterThanOrEqual(200)
    expect(child?.distance_m).toBeLessThanOrEqual(400)
    expect((child?.distance_m ?? 0) % 50).toBe(0)
  })

  it("preserva stroke/mode/equipment/note del tramo original en cada fragmento", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "interval",
          distance_m: 1200,
          target: { zone: "Z4" },
          stroke: "crol",
          equipment: ["pull_buoy"],
          note: "ritmo CSS",
        },
      ],
    }
    const { structure: capped } = capContinuousUmbral(structure, 25)
    const child = capped.steps[0].children?.[0]
    expect(child?.stroke).toBe("crol")
    expect(child?.equipment).toEqual(["pull_buoy"])
    expect(child?.note).toBe("ritmo CSS")
  })

  it("no toca una estructura con múltiples segmentos si ninguno es un continuo Z4+ (warmup+main+cooldown)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 400, target: { zone: "Z1" } },
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 100, target: { zone: "Z4" } },
            { type: "rest", duration_s: 15 },
          ],
        },
        { type: "interval", distance_m: 200, target: { zone: "Z1" } },
      ],
    }
    const { structure: capped, warnings } = capContinuousUmbral(structure, 25)
    expect(warnings).toHaveLength(0)
    expect(capped).toEqual(structure)
  })
})

/* -------------------------------------------------------------------------- */
/* Imponer volumen-en-rango y piso de calentamiento (post-ensamblado)          */
/* -------------------------------------------------------------------------- */

describe("sessionVolumeRangeForLevel — MISMO criterio que el juez (expert-checks.volumeRangeForLevel)", () => {
  it("coincide EXACTO con volumeRangeForLevel para varios niveles (no se inventa un modelo nuevo)", () => {
    for (const n of [1, 3, 5, 8, 10]) {
      expect(sessionVolumeRangeForLevel(n)).toEqual(volumeRangeForLevel(n))
    }
  })
})

describe("enforceWarmupFloor (piso de calentamiento, §2)", () => {
  it("calentamiento corto (200m < 400m) se extiende con el mínimo necesario en Z1 justo antes del main", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z1" }, stroke: "crol" },
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 100, target: { zone: "Z4" } },
            { type: "rest", duration_s: 15 },
          ],
        },
        { type: "interval", distance_m: 300, target: { zone: "Z1" } },
      ],
    }
    const beforeTotal = summarizeWorkload(structure).total_distance_m
    const { structure: fixed, warnings } = enforceWarmupFloor(structure, "Z4", 25)

    expect(warnings.length).toBeGreaterThan(0)
    // Vuelta 2 (30-oct-2026): lo de justo antes ya es nado suave, así que se
    // ALARGA (200 → 400) en vez de poner otro «200 Z1» detrás (S10).
    expect(fixed.steps).toHaveLength(3)
    expect(fixed.steps[0]).toMatchObject({ distance_m: 400, target: { zone: "Z1" } })
    expect(fixed.steps[1]).toMatchObject({ type: "repeat", reps: 8 })
    expect(fixed.steps[2]).toMatchObject({ distance_m: 300, target: { zone: "Z1" } })
    expect(summarizeWorkload({ version: 1, steps: fixed.steps.slice(0, 1) }).total_distance_m).toBe(WARMUP_VOLUME_FLOOR_M)
    // El volumen total de la sesión creció EXACTAMENTE lo añadido (+200) — no se tocó nada más.
    expect(summarizeWorkload(fixed).total_distance_m).toBe(beforeTotal + 200)
  })

  it("si lo de antes no es nado suave suelto (técnica), se inserta un trozo nuevo justo antes del main", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "repeat", reps: 4, children: [{ type: "interval", distance_m: 50, target: { zone: "Z2" }, mode: "tecnica" }, { type: "rest", duration_s: 15 }] },
        { type: "repeat", reps: 8, children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }, { type: "rest", duration_s: 15 }] },
      ],
    }
    const { structure: fixed } = enforceWarmupFloor(structure, "Z4", 25)
    expect(fixed.steps).toHaveLength(3)
    expect(fixed.steps[1]).toMatchObject({ type: "interval", distance_m: 200, target: { zone: "Z1" } })
  })

  it("con los pasos de la principal, el calentamiento es lo de antes de ELLA (día de Z1: no se añade nada si ya llega)", () => {
    const main: Step = { type: "repeat", reps: 4, children: [{ type: "interval", distance_m: 300, target: { zone: "Z1" } }, { type: "rest", duration_s: 20 }] }
    const structure: WorkoutStructure = { version: 1, steps: [{ type: "interval", distance_m: 400, target: { zone: "Z1" } }, main, { type: "interval", distance_m: 200, target: { zone: "Z1" } }] }
    // Por la zona, el calentamiento de un día de Z1 medía 0 m (S03: «+400 m suaves»).
    expect(enforceWarmupFloor(structure, "Z1", 25).warnings).toHaveLength(1)
    expect(enforceWarmupFloor(structure, "Z1", 25, new Set([main])).warnings).toEqual([])
  })

  it("redondea lo añadido a múltiplo de piscina (25m) cuando el hueco no cae exacto", () => {
    // Falta 400-180=220m, que NO es múltiplo de 25 → redondea a 225m (roundSwimDistancesToPool).
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 180, target: { zone: "Z1" } },
        { type: "interval", distance_m: 300, target: { zone: "Z4" } },
      ],
    }
    const { structure: fixed } = enforceWarmupFloor(structure, "Z4", 25)
    expect(fixed.steps[0]).toMatchObject({ distance_m: 180 + 225, target: { zone: "Z1" } })
  })

  it("redondea a múltiplo de 50 cuando la piscina del coach es de 50m", () => {
    // Falta 400-130=270m → redondea a 250m (múltiplo de 50 más cercano).
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 130, target: { zone: "Z1" } },
        { type: "interval", distance_m: 400, target: { zone: "Z5" } },
      ],
    }
    const { structure: fixed } = enforceWarmupFloor(structure, "Z5", 50)
    expect(fixed.steps[0]).toMatchObject({ distance_m: 130 + 250 })
  })

  it("calentamiento YA en el piso o por encima → no-op", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 450, target: { zone: "Z1" } },
        { type: "interval", distance_m: 300, target: { zone: "Z4" } },
      ],
    }
    const { structure: fixed, warnings } = enforceWarmupFloor(structure, "Z4", 25)
    expect(warnings).toHaveLength(0)
    expect(fixed).toEqual(structure)
  })

  it("exactamente en el piso (400m) → no-op (no se pasa de largo)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 400, target: { zone: "Z1" } },
        { type: "interval", distance_m: 300, target: { zone: "Z4" } },
      ],
    }
    const { warnings } = enforceWarmupFloor(structure, "Z4", 25)
    expect(warnings).toHaveLength(0)
  })

  it("sin mainZone → no-op (no hay denominador contra el que medir el piso)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 100, target: { zone: "Z1" } }],
    }
    const { structure: fixed, warnings } = enforceWarmupFloor(structure, undefined, 25)
    expect(warnings).toHaveLength(0)
    expect(fixed).toEqual(structure)
  })
})

describe("ajustarAlObjetivo (el volumen a los metros pedidos sin tocar la principal, vuelta 1 del bucle)", () => {
  const escalera: Step = {
    type: "repeat",
    reps: 3,
    children: [
      { type: "interval", distance_m: 100, target: { zone: "Z3" }, stroke: "crol" },
      { type: "rest", duration_s: 15 },
      { type: "interval", distance_m: 200, target: { zone: "Z3" }, stroke: "crol" },
      { type: "rest", duration_s: 20 },
      { type: "interval", distance_m: 300, target: { zone: "Z3" }, stroke: "crol" },
    ],
  } // 1800 m
  const sesion = (antes: number, despues: number): WorkoutStructure => ({
    version: 1,
    steps: [
      { type: "interval", distance_m: antes, target: { zone: "Z1" }, stroke: "crol" },
      escalera,
      { type: "interval", distance_m: despues, target: { zone: "Z1" }, stroke: "crol" },
    ],
  })
  const principal = (s: WorkoutStructure) => s.steps.find((x) => x.type === "repeat")

  it("dentro del margen (±3 %) → no toca nada", () => {
    const s = sesion(600, 400) // 2800
    const r = ajustarAlObjetivo(s, 2850, "Z3")
    expect(r.structure).toEqual(s)
    expect(r.warnings).toHaveLength(0)
    expect(r.motivo).toBeNull()
  })

  it("le sobra (S04: 3500 para 3200) → recorta el marco en múltiplos de 50 y la escalera sigue 100-200-300", () => {
    const r = ajustarAlObjetivo(sesion(1200, 700), 3200, "Z3") // 3700
    const total = summarizeWorkload(r.structure).total_distance_m
    expect(Math.abs(total - 3200) / 3200).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
    expect(principal(r.structure)).toEqual(escalera)
    for (const s of r.structure.steps) if (s.type === "interval") expect((s.distance_m ?? 0) % GRANO_DEL_AJUSTE_M).toBe(0)
    expect(r.motivo).toBeNull()
    expect(r.warnings.some((w) => /frente a los 3200 pedidos/.test(w))).toBe(true)
  })

  it("le falta poco (S06: 2950 para 3100) → añade suave mitad al soltar y mitad a la vuelta, sin regenerar", () => {
    const r = ajustarAlObjetivo(sesion(600, 400), 3150, "Z3") // 2800, −11 %
    const total = summarizeWorkload(r.structure).total_distance_m
    expect(Math.abs(total - 3150) / 3150).toBeLessThanOrEqual(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO)
    expect(principal(r.structure)).toEqual(escalera)
    expect(r.motivo).toBeNull()
  })

  it(`le falta más del ${DEFICIT_PARA_REGENERAR * 100} % → rellena pero da el motivo para regenerar`, () => {
    const r = ajustarAlObjetivo(sesion(400, 300), 3500, "Z3") // 2500, −29 %
    expect(r.motivo).toMatch(/le faltan/)
  })

  it("tras Z4 la vuelta a la calma llega a 300 m", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 600, target: { zone: "Z1" }, stroke: "crol" },
        { type: "repeat", reps: 10, children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }, { type: "rest", duration_s: 15 }] },
        { type: "interval", distance_m: 100, target: { zone: "Z1" }, stroke: "crol" },
      ],
    }
    const r = ajustarAlObjetivo(s, 2000, "Z4")
    expect(vueltaMinimaTras("Z4")).toBe(300)
    const ultimo = r.structure.steps[r.structure.steps.length - 1]!
    expect(ultimo.distance_m).toBeGreaterThanOrEqual(300)
  })

  it(`vuelta 3: en una sesión de menos de ${SESION_CORTA_PARA_LA_VUELTA_M} m, tras Z4 basta con 200`, () => {
    expect(vueltaMinimaTras("Z4", 1900)).toBe(200)
    expect(vueltaMinimaTras("Z4", 2500)).toBe(300)
    expect(vueltaMinimaTras("Z2", 4000)).toBe(200)
  })

  it("vuelta 3 (S04): una principal de Z3 con picos de Z4 también pide 300 m de vuelta", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 800, target: { zone: "Z1" }, stroke: "crol" },
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 300, target: { zone: "Z3" } },
            { type: "rest", duration_s: 20 },
            { type: "interval", distance_m: 100, target: { zone: "Z4" } },
            { type: "rest", duration_s: 20 },
          ],
        },
        { type: "interval", distance_m: 100, target: { zone: "Z1" }, stroke: "crol" },
      ],
    }
    const r = ajustarAlObjetivo(s, 2500, "Z3")
    expect(metrosDeLaVueltaALaCalma(r.structure.steps)).toBeGreaterThanOrEqual(300)
    expect(r.warnings.some((w) => /tras Z4/.test(w))).toBe(true)
  })

  it("vuelta 3 (S06): una complementaria de patada al final no es vuelta a la calma", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 900, target: { zone: "Z1" }, stroke: "crol" },
        { type: "repeat", reps: 12, children: [{ type: "interval", distance_m: 50, target: { zone: "Z6" } }, { type: "rest", duration_s: 30 }] },
        { type: "repeat", reps: 4, children: [{ type: "interval", distance_m: 100, target: { zone: "Z1" }, mode: "patada" }, { type: "rest", duration_s: 10 }] },
      ],
    }
    expect(metrosDeLaVueltaALaCalma(s.steps)).toBe(0)
    const r = ajustarAlObjetivo(s, 2200, "Z6")
    const ultimo = r.structure.steps[r.structure.steps.length - 1]!
    expect(ultimo.type).toBe("interval")
    expect(ultimo.mode ?? "nado").toBe("nado")
    expect(metrosDeLaVueltaALaCalma(r.structure.steps)).toBeGreaterThanOrEqual(300)
  })

  it("vuelta 3: la espalda suave del final sí es vuelta a la calma; el pull no", () => {
    expect(esDeVueltaALaCalma({ type: "interval", distance_m: 200, target: { zone: "Z1" }, stroke: "espalda" })).toBe(true)
    expect(esDeVueltaALaCalma({ type: "interval", distance_m: 200, target: { zone: "Z1" }, mode: "brazada", equipment: ["pull_buoy"] })).toBe(false)
    expect(esDeVueltaALaCalma({ type: "interval", distance_m: 200, target: { zone: "Z3" } })).toBe(false)
  })
})

describe("unaSolaPrincipal (vuelta 1 del bucle: un único bloque principal)", () => {
  it("S08: fuera los bloques de Z6 que el modelo añadió detrás de la serie construida", () => {
    const segs = [
      { role: "warmup" as const, text: "200Z1" },
      { role: "preset" as const, text: '4x25Z6 r=45"' },
      { role: "main" as const, text: '6x(25Z6+25Z1+50Z6+50Z1)R=40"' },
      { role: "main" as const, text: "2x(6x50Z6 r=1')R=200Z1" },
      { role: "pull" as const, text: "4x75Z6 r=2'" },
      { role: "cooldown" as const, text: "200Z1" },
    ]
    const r = unaSolaPrincipal(segs, "Z6")
    expect(r.segments.map((s) => s.text)).toEqual(["200Z1", '4x25Z6 r=45"', '6x(25Z6+25Z1+50Z6+50Z1)R=40"', "200Z1"])
    expect(r.warnings.join(" ")).toMatch(/Una sola serie principal/)
  })

  it("lo suave de después se queda (pull en Z2 tras un main de Z4)", () => {
    const segs = [
      { role: "main" as const, text: '5x200Z4 r=20"' },
      { role: "pull" as const, text: '4x100Z2 r=15"' },
    ]
    expect(unaSolaPrincipal(segs, "Z4").segments).toHaveLength(2)
  })

  it("S02: en un día de Z1 lo escrito por encima pasa a Z1", () => {
    const segs = [
      { role: "preset" as const, text: '4x(25Z2+25Z3)R=10"' },
      { role: "main" as const, text: '4x(300Z1 r=25"+300Z1 ESP)' },
    ]
    const r = unaSolaPrincipal(segs, "Z1")
    expect(r.segments[0]!.text).toBe('4x(25Z1+25Z1)R=10"')
    expect(r.warnings.join(" ")).toMatch(/Día de Z1/)
  })
})

describe("motivoDeLaPrincipalEscrita (la principal que no sale de una forma)", () => {
  it("S02: 5x300Z1 plano → el motivo del mínimo", () => {
    expect(motivoDeLaPrincipalEscrita('5x300Z1 r=25"', "Z1", 4)).toMatch(/es plana/)
  })
  it("anidada y con cambio de distancia → vale", () => {
    expect(motivoDeLaPrincipalEscrita('3x(100Z4 r=15"+200Z4 r=20")R=30"', "Z4", 6)).toBeNull()
  })
  it("S11: 100 en Z6 con 10\" → un umbral rotulado como Z6", () => {
    expect(motivoDeLaPrincipalEscrita('3x(50Z6 r=10"+100Z6 r=10")R=60"', "Z6", 8)).toMatch(/es un umbral/)
  })
})

/* -------------------------------------------------------------------------- */
/* generateSwimSession — el juez queda LIMPIO tras el ensamblado (F: volumen   */
/* dentro de rango + piso de calentamiento, impuesto de forma determinista)    */
/* -------------------------------------------------------------------------- */

describe("generateSwimSession — impone volumen-en-rango y piso de calentamiento", () => {
  beforeEach(() => {
    generateObjectMock.mockReset()
    searchKnowledgeMock.mockReset()
    searchKnowledgeMock.mockResolvedValue([])
  })

  it("calentamiento corto (200m) + trabajo accesorio excesivo → la propuesta REAL ya no dispara volumen_fuera_de_rango ni calentamiento_insuficiente en el juez", async () => {
    // El LLM propone un calentamiento corto y un bloque "pull" desproporcionado;
    // el main se sobrescribe por applyMainPattern (F1, determinista) así que el
    // texto que se mockea aquí para "main" es irrelevante.
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "sesión con calentamiento corto y exceso de volumen accesorio",
        segments: [
          { role: "warmup", text: "200Z1", stroke: "crol", mode: null, equipment: null, note: null },
          { role: "main", text: "placeholder (se sobrescribe)", stroke: "crol", mode: "nado", equipment: null, note: null },
          {
            role: "pull",
            text: '20x100Z2 r=15"',
            stroke: "crol",
            mode: "brazada",
            equipment: ["pull_buoy"],
            note: null,
          },
          { role: "cooldown", text: "200Z1", stroke: "crol", mode: null, equipment: null, note: null },
        ],
      },
    })

    const params: SwimGenParams = {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 3,
    }

    const proposal = await generateSwimSession(fakeSupabase(), params)

    // --- Sanity del escenario: SIN los dos guardas nuevos, el juez SÍ marcaría
    // ambos issues (si esto fallara, el test de arriba sería vacuo). Se
    // reconstruye la sesión "cruda" con el MISMO main determinista real
    // (mainPatternForLevel) que usa el pipeline, para no adivinar el texto.
    const realMain = mainPatternForLevel({ levelN: 3, objective: "mantenimiento", zone: "Z4", poolLenM: 25 })
    const rawAssembled = assembleSwimStructure({
      pool_length_m: 25,
      segments: [
        { role: "warmup", text: "200Z1" },
        { role: "main", text: realMain.text },
        { role: "pull", text: '20x100Z2 r=15"' },
        { role: "cooldown", text: "200Z1" },
      ],
    })
    const rawCapped = capContinuousUmbral(rawAssembled.structure, 25)
    const rawReport = buildSessionQualityReport(
      { structure: rawCapped.structure, warnings: [] },
      { declaredZone: "Z4", levelN: 3 },
    )
    expect(rawReport.validez.issues.some((i) => i.id === "volumen_fuera_de_rango")).toBe(true)
    expect(rawReport.validez.issues.some((i) => i.id === "calentamiento_insuficiente")).toBe(true)

    // --- La propuesta REAL (post-fix, generateSwimSession completo) ya no
    // dispara NINGUNO de los dos issues en el juez.
    const report = buildSessionQualityReport(
      { structure: proposal.structure, warnings: [] },
      { declaredZone: "Z4", levelN: 3 },
    )
    expect(report.validez.issues.some((i) => i.id === "volumen_fuera_de_rango")).toBe(false)
    expect(report.validez.issues.some((i) => i.id === "calentamiento_insuficiente")).toBe(false)

    // El volumen final cae DENTRO del rango del nivel (mismo criterio que el juez).
    const { min, max } = sessionVolumeRangeForLevel(3)
    expect(proposal.total_volume_m).toBeGreaterThanOrEqual(min)
    expect(proposal.total_volume_m).toBeLessThanOrEqual(max)

    // Trazabilidad: la corrección determinista queda anotada en los avisos
    // (visible para el coach), no es un cambio silencioso.
    expect(proposal.warnings.some((w) => /Calentamiento de \d+ m por debajo del piso/.test(w))).toBe(true)
    expect(proposal.warnings.some((w) => /Volumen \d+ m frente a los \d+ pedidos/.test(w))).toBe(true)
  })

  it("BLOQUE #514 (dos series alternativas apiladas): la propuesta REAL sale con UNA sola serie", async () => {
    // Payload exacto del bug reproducido en vivo (ver stackedAlternativesPayload).
    generateObjectMock.mockResolvedValue({ object: stackedAlternativesPayload() })

    const proposal = await generateSwimBlock(fakeSupabase(), {
      role: "main",
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      level_n: 5,
      pool_length_m: 25,
    })

    // UNA sola serie principal en la pieza guardable (antes: dos apiladas).
    expect(proposal.structure.steps.filter((s) => s.type === "repeat")).toHaveLength(1)

    // El volumen refleja SOLO esa serie: el main lo reconstruye applyMainPattern
    // (determinista) sobre la variante superviviente, no la suma de las dos.
    const built = mainPatternForLevel({
      levelN: 5,
      objective: "desarrollo_progresion",
      zone: "Z4",
      poolLenM: 25,
    })
    expect(proposal.total_volume_m).toBe(built.totalVolumeM)
    expect(proposal.total_volume_m).toBeLessThan(2000) // antes: 12x100 + 16x50 = 2000

    // La variante descartada era la que dependía de material: no queda rastro.
    expect(intervals(proposal.structure.steps).some((s) => s.equipment?.includes("snorkel"))).toBe(
      false,
    )

    // Trazabilidad para el coach (los warnings viajan en el resultado de la tool).
    expect(proposal.warnings.some((w) => /Alternativa apilada descartada/i.test(w))).toBe(true)
  })

  it("sesión ya sana (calentamiento y volumen ya en rango) → no añade avisos de corrección", async () => {
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "sesión ya bien dimensionada",
        segments: [
          { role: "warmup", text: "600Z1", stroke: "crol", mode: null, equipment: null, note: null },
          { role: "main", text: "placeholder (se sobrescribe)", stroke: "crol", mode: "nado", equipment: null, note: null },
          { role: "cooldown", text: "400Z1", stroke: "crol", mode: null, equipment: null, note: null },
        ],
      },
    })
    const proposal = await generateSwimSession(fakeSupabase(), {
      objective_code: "mantenimiento",
      zone_code: "Z4",
      level_n: 5,
    })
    expect(proposal.warnings.some((w) => /Calentamiento de \d+ m por debajo del piso/.test(w))).toBe(false)
    expect(proposal.warnings.some((w) => /fuera del rango N\d+/.test(w))).toBe(false)

    const report = buildSessionQualityReport(
      { structure: proposal.structure, warnings: [] },
      { declaredZone: "Z4", levelN: 5 },
    )
    expect(report.validez.issues.some((i) => i.id === "volumen_fuera_de_rango")).toBe(false)
    expect(report.validez.issues.some((i) => i.id === "calentamiento_insuficiente")).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* generateSwimBlock — el volumen objetivo del COACH dimensiona el main        */
/* -------------------------------------------------------------------------- */

describe("generateSwimBlock — el objetivo de volumen del coach llega al patrón del main", () => {
  /** Aviso no bloqueante que disparaba contra la PROPIA generación del sistema. */
  const OFF_TARGET = /se aleja >30% del objetivo/i

  beforeEach(() => {
    generateObjectMock.mockReset()
    searchKnowledgeMock.mockReset()
    searchKnowledgeMock.mockResolvedValue([])
    // El texto del main lo reescribe applyMainPattern (determinista): lo que
    // devuelva el LLM aquí es irrelevante para el volumen resultante.
    generateObjectMock.mockResolvedValue({
      object: {
        pool_length_m: 25,
        rationale: "serie principal de umbral",
        segments: [
          {
            role: "main",
            text: "placeholder (se sobrescribe)",
            stroke: "crol",
            mode: "nado",
            equipment: null,
            note: null,
          },
        ],
      },
    })
  })

  it("objetivo 800 m → el main sale a ~800 m (±cuantización de piscina), no al volumen del nivel", async () => {
    const proposal = await generateSwimBlock(fakeSupabase(), {
      role: "main",
      zone_code: "Z4",
      objective_code: "mantenimiento",
      level_n: 2,
      pool_length_m: 25,
      total_volume_m: 800,
    })

    // ±25 m = la unidad de piscina: el patrón CUANTIZA a distancias nadables,
    // no clava el número al metro.
    expect(Math.abs(proposal.total_volume_m - 800)).toBeLessThanOrEqual(25)
    expect(proposal.warnings.some((w) => OFF_TARGET.test(w))).toBe(false)

    // No vacuo: sin cablear el objetivo, el patrón caía al volumen del NIVEL
    // (mainVolumeForLevel N2/Z4 = 600 m), que es OTRO número. (Desde la vuelta
    // 2 la forma construida con 600 también sale a 800 — el CSS lleva como
    // mínimo 3 trozos por bloque —, así que se compara con la dosis misma.)
    expect(mainVolumeForLevel(2, "Z4")).not.toBe(proposal.total_volume_m)
  })

  it("bug real (N5 Z4: objetivo 800 m salía a 1200 m) → el aviso >30% ya no dispara contra la propia generación", async () => {
    // Escenario ANTES del cableado: el patrón se dimensionaba con el volumen
    // del nivel e IGNORABA el objetivo del coach → 8x(100+50) = 1200 m para un
    // objetivo de 800, y el aviso de abajo señalaba a la propia generación.
    const previo = mainPatternForLevel({
      levelN: 5,
      objective: "mantenimiento",
      zone: "Z4",
      poolLenM: 25,
    })
    expect(Math.abs(previo.totalVolumeM - 800) / 800).toBeGreaterThan(0.3)

    const proposal = await generateSwimBlock(fakeSupabase(), {
      role: "main",
      zone_code: "Z4",
      objective_code: "mantenimiento",
      level_n: 5,
      pool_length_m: 25,
      total_volume_m: 800,
    })

    // El main lo construye el MISMO patrón, ya dimensionado al objetivo.
    const conObjetivo = mainPatternForLevel({
      levelN: 5,
      objective: "mantenimiento",
      zone: "Z4",
      poolLenM: 25,
      targetVolumeM: 800,
    })
    expect(proposal.total_volume_m).toBe(conObjetivo.totalVolumeM)
    expect(proposal.total_volume_m).not.toBe(previo.totalVolumeM)
    expect(Math.abs(proposal.total_volume_m - 800) / 800).toBeLessThanOrEqual(0.3)
    expect(proposal.warnings.some((w) => OFF_TARGET.test(w))).toBe(false)
  })

  it("SIN objetivo del coach → volumen IDÉNTICO al de antes (mainVolumeForLevel, regresión)", async () => {
    const proposal = await generateSwimBlock(fakeSupabase(), {
      role: "main",
      zone_code: "Z4",
      objective_code: "mantenimiento",
      level_n: 5,
      pool_length_m: 25,
    })

    const previo = mainPatternForLevel({
      levelN: 5,
      objective: "mantenimiento",
      zone: "Z4",
      poolLenM: 25,
    })
    expect(proposal.total_volume_m).toBe(previo.totalVolumeM)
  })
})

describe("vuelta 4 del bucle de swim-pro", () => {
  it(`la vuelta a la calma: ${VUELTA_TRAS_ZONA_DURA_M} tras Z4-Z5, ${VUELTA_TRAS_VELOCIDAD_M} tras Z6+ (un escalón menos en sesión corta)`, () => {
    expect(vueltaMinimaTras("Z3")).toBe(200)
    expect(vueltaMinimaTras("Z4")).toBe(VUELTA_TRAS_ZONA_DURA_M)
    expect(vueltaMinimaTras("Z5", 3000)).toBe(VUELTA_TRAS_ZONA_DURA_M)
    expect(vueltaMinimaTras("Z6", 3000)).toBe(VUELTA_TRAS_VELOCIDAD_M)
    expect(vueltaMinimaTras("Z8")).toBe(VUELTA_TRAS_VELOCIDAD_M)
    expect(vueltaMinimaTras("Z6", 1800)).toBe(VUELTA_TRAS_ZONA_DURA_M)
  })

  it("tras una principal de Z6, el ajuste lleva la vuelta suave del final a 400 m", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 800, target: { zone: "Z1" }, stroke: "crol" },
        { type: "repeat", reps: 3, children: [{ type: "repeat", reps: 4, children: [{ type: "interval", distance_m: 50, target: { zone: "Z6" } }, { type: "rest", duration_s: 40 }] }, { type: "interval", distance_m: 100, target: { zone: "Z1" } }] },
        { type: "interval", distance_m: 600, target: { zone: "Z2" }, stroke: "crol", equipment: ["pull_buoy"], mode: "brazada" },
        { type: "interval", distance_m: 200, target: { zone: "Z1" }, stroke: "crol" },
      ],
    }
    const r = ajustarAlObjetivo(s, 2700, "Z6")
    expect(metrosDeLaVueltaALaCalma(r.structure.steps)).toBeGreaterThanOrEqual(VUELTA_TRAS_VELOCIDAD_M)
  })

  it(`lo de antes de la principal no pasa de su zona + ${PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO} (S05: Z3-Z7 antes de Z3)`, () => {
    const segs = [
      { role: "warmup" as const, text: '400Z1' },
      { role: "preset" as const, text: '8x50Z7 r=20"' },
      { role: "main" as const, text: '3x(200Z3 r=20"+150Z3 r=15"+100Z3)R=25"' },
      { role: "cooldown" as const, text: '300Z1' },
    ]
    const r = unaSolaPrincipal(segs, "Z3")
    expect(r.segments[1]!.text).toBe('8x50Z4 r=20"')
    expect(r.segments[2]!.text).toBe(segs[2]!.text)
    expect(r.warnings.join(" ")).toMatch(/como mucho Z4/)
    // Lo que ya cumple, intacto (misma referencia).
    const bien = [{ role: "preset" as const, text: '4x50Z4 r=15"' }, { role: "main" as const, text: '4x100Z3 r=15"' }]
    expect(unaSolaPrincipal(bien, "Z3").segments[0]).toBe(bien[0])
  })

  it("la principal escrita en Z4: el mismo 100 repetido se rechaza; la que sube a un pico, no", () => {
    expect(motivoDeLaPrincipalEscrita('4x(3x100Z4 r=15"+100Z1 ESP)R=25"', "Z4", 8)).toMatch(/no tiene pico ni progresión/)
    expect(motivoDeLaPrincipalEscrita('4x(2x100Z4 r=15"+100Z5 r=35"+100Z1 ESP)R=25"', "Z4", 8)).toBeNull()
  })

  it("la principal escrita fuera de su zona (±1) se rechaza", () => {
    expect(motivoDeLaPrincipalEscrita('3x(100Z3 r=15"+200Z6 r=40"+300Z6)R=60"', "Z3", 7)).toMatch(/se pidió Z3/)
  })
})
