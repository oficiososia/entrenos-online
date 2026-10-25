import { describe, it, expect } from "vitest"

import {
  buildStraightSet,
  buildBrokenSet,
  buildCompoundSet,
  buildPyramid,
  buildProgressiveSet,
  mainPatternForLevel,
  mainVolumeForLevel,
  restSecondsForRep,
  pickRepDistance,
  familyForLevel,
  mainFormsFor,
  MAIN_FORMS,
  avoidFromSignatures,
  normalizeMainText,
  buildPaddlesSet,
  buildMixedPaceSet,
  type MainPattern,
} from "@/lib/ai/swim/main-patterns"
import { REST_CEILING_S, zoneRestFloorSeconds, defaultVolumeForLevel } from "@/lib/ai/swim/session-validity"
import { assembleSwimStructure } from "@/lib/ai/swim-generator"
import { runExpertChecks } from "@/lib/ai/swim/expert-checks"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { summarizeWorkload } from "@/lib/workouts/progression"
import { capContinuousUmbral, isHighIntensityZone, topeContinuoDeNado } from "@/lib/ai/swim-generator"
import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Helpers de verificación compartidos por todas las formas                    */
/* -------------------------------------------------------------------------- */

/** El texto debe parsear LIMPIO (status "parsed", sin warnings) — no "partial". */
function expectCleanParse(text: string): WorkoutStructure {
  const r = parseWorkoutDescription(text, "natacion")
  expect(r.status, `esperaba "parsed" para "${text}", warnings: ${r.warnings.join(" | ")}`).toBe("parsed")
  expect(r.structure).toBeTruthy()
  return r.structure!
}

/** Todas las distancias hoja (interval) de la estructura, recursivo. */
function leafIntervalDistances(steps: Step[]): number[] {
  const out: number[] = []
  const visit = (s: Step[]) => {
    for (const step of s) {
      if (step.type === "repeat" && step.children) {
        visit(step.children)
      } else if (step.type === "interval" && typeof step.distance_m === "number") {
        out.push(step.distance_m)
      }
    }
  }
  visit(steps)
  return out
}

/** ¿Toda distancia es múltiplo de `unit` (25 o 50)? */
function allPoolSafe(distances: number[], unit: number): boolean {
  return distances.every((d) => d % unit === 0)
}

/** Suma de distancia en `zone` (recorre repeats con su multiplicador de reps). */
function zoneVolume(structure: WorkoutStructure, zone: string): number {
  let total = 0
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1))
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone) total += s.distance_m * mult
    }
  }
  visit(structure.steps, 1)
  return total
}

/** Verificaciones comunes a CUALQUIER MainPattern devuelto por un builder. */
function expectValidMainPattern(result: MainPattern, zone: string, poolLenM: number) {
  const structure = expectCleanParse(result.text)
  const unit = poolLenM === 50 ? 50 : 25

  // Redondeado a piscina: toda distancia hoja es múltiplo de la piscina.
  expect(allPoolSafe(leafIntervalDistances(structure.steps), unit)).toBe(true)

  // Guarda dura: ningún tramo CONTINUO en Z4+ supera 800 m (doctrina §4).
  if (isHighIntensityZone(zone)) {
    for (const d of leafIntervalDistances(structure.steps)) {
      expect(d).toBeLessThanOrEqual(800)
    }
  }

  // Defensa en profundidad: capContinuousUmbral sobre la estructura ya
  // construida debe ser un NO-OP (si no lo es, el builder dejó pasar un
  // continuo >800m sin fraccionar — bug de construcción).
  expect(result.guardWarnings).toHaveLength(0)
  const capped = capContinuousUmbral(structure, poolLenM)
  expect(capped.warnings).toHaveLength(0)
  expect(capped.structure).toEqual(structure)

  // El volumen reportado coincide con el reparseo real (fuente de verdad).
  expect(result.totalVolumeM).toBe(summarizeWorkload(structure).total_distance_m)

  // TODO el volumen construido cae en la zona pedida (ninguna forma cambia de
  // zona a mitad de camino — regla dura de SWIM_SYSTEM: "la zona NO se cambia").
  expect(zoneVolume(structure, zone)).toBe(result.totalVolumeM)
}

/* -------------------------------------------------------------------------- */
/* buildStraightSet (recto)                                                   */
/* -------------------------------------------------------------------------- */

describe("buildStraightSet (recto)", () => {
  it("construye Nx D Zn r=R válido y dentro del volumen objetivo", () => {
    const result = buildStraightSet(1200, "Z4", 25)
    expect(result.pattern).toBe("recto")
    expectValidMainPattern(result, "Z4", 25)
    expect(Math.abs(result.totalVolumeM - 1200) / 1200).toBeLessThan(0.3)
  })

  it("redondea a piscina de 50m", () => {
    const result = buildStraightSet(1500, "Z2", 50)
    expectValidMainPattern(result, "Z2", 50)
  })

  it("respeta repDistanceM explícito y lo acota a <=800 en Z4+", () => {
    const result = buildStraightSet(3000, "Z5", 25, 1200) // override absurdo a propósito
    expectValidMainPattern(result, "Z5", 25)
    const structure = expectCleanParse(result.text)
    for (const d of leafIntervalDistances(structure.steps)) {
      expect(d).toBeLessThanOrEqual(800)
    }
  })

  it("nunca genera menos de 2 repeticiones (no es un 'continuo' disfrazado)", () => {
    const result = buildStraightSet(150, "Z4", 25)
    const structure = expectCleanParse(result.text)
    expect(structure.steps[0].type).toBe("repeat")
    expect(structure.steps[0].reps).toBeGreaterThanOrEqual(2)
  })
})

/* -------------------------------------------------------------------------- */
/* buildProgressiveSet (progresivo)                                           */
/* -------------------------------------------------------------------------- */

describe("buildProgressiveSet (progresivo)", () => {
  it("misma forma que recto + nota de progresión", () => {
    const straight = buildStraightSet(1200, "Z4", 25, 200)
    const progressive = buildProgressiveSet(1200, "Z4", 25, 200)
    expect(progressive.pattern).toBe("progresivo")
    expect(progressive.text).toBe(straight.text) // misma notación
    expect(progressive.note).toMatch(/progres/i)
    expectValidMainPattern(progressive, "Z4", 25)
  })
})

/* -------------------------------------------------------------------------- */
/* buildBrokenSet (roto)                                                      */
/* -------------------------------------------------------------------------- */

describe("buildBrokenSet (roto)", () => {
  it("construye Nx(A+B)Zn válido, con micro-pausa intra y recuperación de serie", () => {
    const result = buildBrokenSet(1200, "Z4", 25)
    expect(result.pattern).toBe("roto")
    expectValidMainPattern(result, "Z4", 25)

    const structure = expectCleanParse(result.text)
    // Desde c3cfa6f el `R=` tras el grupo entra DENTRO del repeat (el descanso
    // ocurre ENTRE series, no una única vez al final — antes `10x(A+B)R=3'` se
    // medía como si las 10 series fuesen seguidas). La forma esperada pasa de
    // [repeat, rest] a [repeat{…, rest-de-serie}].
    const top = structure.steps[0]
    expect(top.type).toBe("repeat")
    expect(top.reps).toBeGreaterThanOrEqual(2)
    const children = top.children ?? []
    expect(children.filter((c) => c.type === "interval")).toHaveLength(2)
    // Micro-pausa intra Y recuperación de serie: ambas viven en los children.
    expect(children.filter((c) => c.type === "rest").length).toBeGreaterThanOrEqual(2)
    expect(children[children.length - 1]?.type).toBe("rest")
    expect(structure.steps).toHaveLength(1)
  })

  it("dentro del volumen objetivo (±35%, granularidad de bloque roto)", () => {
    const result = buildBrokenSet(1500, "Z4", 25)
    expect(Math.abs(result.totalVolumeM - 1500) / 1500).toBeLessThan(0.35)
  })

  it("acota cada pierna a <=800 en Z4+ aunque se pida un repDistanceM enorme", () => {
    const result = buildBrokenSet(3000, "Z5", 25, { repDistanceM: 1500, breakM: 1000 })
    expectValidMainPattern(result, "Z5", 25)
  })

  it("en zona suave (Z2) no aplica el tope de 800m", () => {
    const result = buildBrokenSet(2000, "Z2", 25, { repDistanceM: 400 })
    expectValidMainPattern(result, "Z2", 25)
  })
})

/* -------------------------------------------------------------------------- */
/* buildCompoundSet (compuesto)                                                */
/* -------------------------------------------------------------------------- */

describe("buildCompoundSet (compuesto)", () => {
  it("construye Nx(Mx D)Zn anidado y válido", () => {
    const result = buildCompoundSet(1600, "Z6", 25)
    expect(result.pattern).toBe("compuesto")
    expectValidMainPattern(result, "Z6", 25)

    const structure = expectCleanParse(result.text)
    const outer = structure.steps[0]
    expect(outer.type).toBe("repeat")
    const inner = outer.children?.[0]
    expect(inner?.type).toBe("repeat") // anidamiento real: repeat DENTRO de repeat
    // Desde c3cfa6f el `R=` tras el bloque entra DENTRO del repeat exterior
    // (descanso ENTRE series, ver el test de buildBrokenSet).
    expect(outer.children?.[outer.children.length - 1]?.type).toBe("rest")
    expect(structure.steps).toHaveLength(1)
  })

  it("respeta outerReps/innerReps/innerDistanceM explícitos", () => {
    const result = buildCompoundSet(0, "Z6", 25, { outerReps: 3, innerReps: 4, innerDistanceM: 100 })
    expect(result.totalVolumeM).toBe(3 * 4 * 100)
  })

  it("acota innerDistanceM a <=800 en Z4+ aunque se pida uno enorme", () => {
    const result = buildCompoundSet(4000, "Z7", 25, { innerDistanceM: 1000, innerReps: 2, outerReps: 2 })
    expectValidMainPattern(result, "Z7", 25)
  })
})

/* -------------------------------------------------------------------------- */
/* buildPyramid (pirámide asc/desc/diamante)                                   */
/* -------------------------------------------------------------------------- */

describe("buildPyramid (pirámide)", () => {
  it("descendente: escalones ordenados de mayor a menor", () => {
    const result = buildPyramid(2000, "Z4", 25, "desc")
    expect(result.pattern).toBe("piramide")
    expectValidMainPattern(result, "Z4", 25)
    const structure = expectCleanParse(result.text)
    const legs = structure.steps.filter((s) => s.type === "interval").map((s) => s.distance_m!)
    expect(legs.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < legs.length; i++) expect(legs[i]).toBeLessThanOrEqual(legs[i - 1])
  })

  it("ascendente: escalones ordenados de menor a mayor", () => {
    const result = buildPyramid(2000, "Z4", 25, "asc")
    const structure = expectCleanParse(result.text)
    const legs = structure.steps.filter((s) => s.type === "interval").map((s) => s.distance_m!)
    for (let i = 1; i < legs.length; i++) expect(legs[i]).toBeGreaterThanOrEqual(legs[i - 1])
  })

  it("diamante: sube hasta un pico único y baja simétrico", () => {
    const result = buildPyramid(2400, "Z3", 25, "diamante")
    expectValidMainPattern(result, "Z3", 25)
    const structure = expectCleanParse(result.text)
    const legs = structure.steps.filter((s) => s.type === "interval").map((s) => s.distance_m!)
    expect(legs.length % 2).toBe(1) // nº impar de tramos (sube+pico+baja)
    const mid = (legs.length - 1) / 2
    expect(legs[mid]).toBe(Math.max(...legs)) // el pico está en el centro
    // Simetría: la mitad ascendente es el espejo de la descendente.
    for (let i = 0; i < mid; i++) expect(legs[i]).toBe(legs[legs.length - 1 - i])
  })

  it("GUARDA DURA (doctrina): una pirámide en Z4 NUNCA genera un escalón como 1000/800/600/400 — ningún escalón >800m", () => {
    // Volumen deliberadamente grande para tentar al selector a usar escalones largos.
    const result = buildPyramid(5000, "Z4", 25, "desc")
    const structure = expectCleanParse(result.text)
    for (const s of structure.steps) {
      if (s.type === "interval") expect(s.distance_m).toBeLessThanOrEqual(800)
    }
    expectValidMainPattern(result, "Z4", 25)
  })

  it("en zona suave (Z1) SÍ permite escalones largos (sin tope de 800m)", () => {
    const result = buildPyramid(4500, "Z1", 25, "desc")
    const structure = expectCleanParse(result.text)
    const legs = structure.steps.filter((s) => s.type === "interval").map((s) => s.distance_m!)
    expect(Math.max(...legs)).toBeGreaterThan(800)
  })

  it("hay recuperación (R=) entre cada escalón", () => {
    const result = buildPyramid(1500, "Z4", 25, "desc")
    const structure = expectCleanParse(result.text)
    const rests = structure.steps.filter((s) => s.type === "rest")
    const legs = structure.steps.filter((s) => s.type === "interval")
    expect(rests.length).toBe(legs.length - 1)
  })
})

/* -------------------------------------------------------------------------- */
/* mainVolumeForLevel                                                          */
/* -------------------------------------------------------------------------- */

describe("mainVolumeForLevel", () => {
  it("Z4 ancla el punto medio de la tabla triatleta (doc §4): N1≈475, N10≈1900", () => {
    expect(mainVolumeForLevel(1, "Z4")).toBe(475)
    expect(mainVolumeForLevel(10, "Z4")).toBe(1900)
  })

  it("escala monótono con el nivel dentro de la misma zona", () => {
    expect(mainVolumeForLevel(1, "Z4")).toBeLessThan(mainVolumeForLevel(10, "Z4"))
  })

  it("nunca supera el tope de 2000m en zona Z4+ ", () => {
    for (let n = 1; n <= 10; n++) {
      expect(mainVolumeForLevel(n, "Z4")).toBeLessThanOrEqual(2000)
      expect(mainVolumeForLevel(n, "Z6")).toBeLessThanOrEqual(2000)
    }
  })

  it("zonas suaves toleran más volumen que Z4 al mismo nivel", () => {
    expect(mainVolumeForLevel(5, "Z1")).toBeGreaterThan(mainVolumeForLevel(5, "Z4"))
  })

  it("zonas muy intensas toleran menos volumen que Z4 al mismo nivel", () => {
    expect(mainVolumeForLevel(5, "Z8")).toBeLessThan(mainVolumeForLevel(5, "Z4"))
  })

  it("satura fuera de rango N1-N10", () => {
    expect(mainVolumeForLevel(0, "Z4")).toBe(mainVolumeForLevel(1, "Z4"))
    expect(mainVolumeForLevel(99, "Z4")).toBe(mainVolumeForLevel(10, "Z4"))
  })
})

/* -------------------------------------------------------------------------- */
/* restSecondsForRep                                                           */
/* -------------------------------------------------------------------------- */

describe("restSecondsForRep", () => {
  it("Z4 (umbral) ancla la tabla citada: 100->15, 200->20, 400->30", () => {
    expect(restSecondsForRep(100, "Z4")).toBe(15)
    expect(restSecondsForRep(200, "Z4")).toBe(20)
    expect(restSecondsForRep(400, "Z4")).toBe(30)
  })

  it("Z4 es la banda MÁS densa (menor descanso) frente a Z3/Z5 a igual distancia (doctrina §2)", () => {
    expect(restSecondsForRep(200, "Z4")).toBeLessThan(restSecondsForRep(200, "Z5"))
    expect(restSecondsForRep(200, "Z4")).toBeLessThanOrEqual(restSecondsForRep(200, "Z3"))
  })

  it("siempre múltiplo de 5s (reloj de piscina) y minimo 5s", () => {
    for (const d of [25, 50, 75, 100, 133, 200, 333, 400, 600, 800]) {
      const r = restSecondsForRep(d, "Z4")
      expect(r % 5).toBe(0)
      expect(r).toBeGreaterThanOrEqual(5)
    }
  })

  it("crece con la distancia dentro de la misma zona", () => {
    expect(restSecondsForRep(100, "Z4")).toBeLessThan(restSecondsForRep(400, "Z4"))
  })

  it("Z5-Z8 (NUEVO, estructura-sesion-validez.md §3.1): descanso claramente mayor que Z4, no heurística plana", () => {
    // F1a dejaba esto anclado solo en Z4 (Z5 salía en 20" para un 100, muy
    // corto para VO2max/sobre-umbral). Ahora escala con el sistema
    // energético (Buchheit & Laursen 2013, Bogdanis 1995/1996).
    expect(restSecondsForRep(100, "Z5")).toBeGreaterThan(restSecondsForRep(100, "Z4") * 2)
    expect(restSecondsForRep(100, "Z6")).toBeGreaterThan(restSecondsForRep(100, "Z5"))
    expect(restSecondsForRep(25, "Z8")).toBeGreaterThan(restSecondsForRep(25, "Z7"))
  })
})

/* -------------------------------------------------------------------------- */
/* Efecto end-to-end en la notación construida: "4x100Z5" vs "4x100Z4"        */
/* -------------------------------------------------------------------------- */

describe("buildStraightSet — descanso Z5 vs Z4 en la notación real emitida", () => {
  it('un "4x100Z5" construido sale con descanso CLARAMENTE mayor que un "4x100Z4" (mismo repDistanceM=100, mismo volumen objetivo)', () => {
    const z4 = buildStraightSet(400, "Z4", 25, 100)
    const z5 = buildStraightSet(400, "Z5", 25, 100)
    expectValidMainPattern(z4, "Z4", 25)
    expectValidMainPattern(z5, "Z5", 25)

    expect(z4.text).toMatch(/^4x100Z4 r=\d+"$/)
    expect(z5.text).toMatch(/^4x100Z5 r=\d+"$/)

    const restZ4 = Number(/r=(\d+)"/.exec(z4.text)![1])
    const restZ5 = Number(/r=(\d+)"/.exec(z5.text)![1])
    expect(restZ4).toBe(15) // ancla doctrina §4/§5
    expect(restZ5).toBeGreaterThan(restZ4 * 2) // antes salía 20" (insuficiente); ahora 35"
  })
})

/* -------------------------------------------------------------------------- */
/* pickRepDistance                                                             */
/* -------------------------------------------------------------------------- */

describe("pickRepDistance", () => {
  it("devuelve siempre un múltiplo de la piscina", () => {
    for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      expect(pickRepDistance(zone, 1000, 25) % 25).toBe(0)
      expect(pickRepDistance(zone, 1000, 50) % 50).toBe(0)
    }
  })

  it("deja un nº de repeticiones razonable (ni 1 ni cientos)", () => {
    const dist = pickRepDistance("Z4", 1200, 25)
    const reps = Math.round(1200 / dist)
    expect(reps).toBeGreaterThanOrEqual(2)
    expect(reps).toBeLessThanOrEqual(20)
  })
})

/* -------------------------------------------------------------------------- */
/* familyForLevel                                                              */
/* -------------------------------------------------------------------------- */

describe("familyForLevel", () => {
  it("N1-N3 -> solo recto", () => {
    expect(familyForLevel(1)).toEqual(["recto"])
    expect(familyForLevel(3)).toEqual(["recto"])
  })

  it("N4-N6 -> roto/progresivo", () => {
    expect(familyForLevel(4)).toEqual(["roto", "progresivo"])
    expect(familyForLevel(6)).toEqual(["roto", "progresivo"])
  })

  it("N7-N10 -> compuesto/piramide", () => {
    expect(familyForLevel(7)).toEqual(["compuesto", "piramide"])
    expect(familyForLevel(10)).toEqual(["compuesto", "piramide"])
  })
})

/* -------------------------------------------------------------------------- */
/* mainPatternForLevel — selección por nivel x objetivo                        */
/* -------------------------------------------------------------------------- */

describe("mainPatternForLevel", () => {
  it("N2 (recto) siempre, sea cual sea el objetivo", () => {
    for (const objective of ["desarrollo_progresion", "desarrollo_habilidad", "mantenimiento", "desarrollo_activar"]) {
      const result = mainPatternForLevel({ levelN: 2, objective, zone: "Z2" })
      // N1-N3: "progresivo" es aceptable para desarrollo_progresion (misma
      // notación que recto, solo cambia la nota); el resto debe ser recto puro.
      expect(["recto", "progresivo"]).toContain(result.pattern)
      expectValidMainPattern(result, "Z2", 25)
    }
  })

  it("N5 + desarrollo_habilidad -> roto", () => {
    const result = mainPatternForLevel({ levelN: 5, objective: "desarrollo_habilidad", zone: "Z4" })
    expect(result.pattern).toBe("roto")
    expectValidMainPattern(result, "Z4", 25)
  })

  it("N5 + desarrollo_progresion -> progresivo (piramide no está en la familia N4-N6)", () => {
    const result = mainPatternForLevel({ levelN: 5, objective: "desarrollo_progresion", zone: "Z4" })
    expect(result.pattern).toBe("progresivo")
  })

  it("N8 + desarrollo_progresion -> piramide ASCENDENTE", () => {
    const result = mainPatternForLevel({ levelN: 8, objective: "desarrollo_progresion", zone: "Z4" })
    expect(result.pattern).toBe("piramide")
    const structure = expectCleanParse(result.text)
    const legs = structure.steps.filter((s) => s.type === "interval").map((s) => s.distance_m!)
    for (let i = 1; i < legs.length; i++) expect(legs[i]).toBeGreaterThanOrEqual(legs[i - 1])
  })

  it("N9 (sin objetivo de progresión) -> compuesto o piramide (familia N7-N10)", () => {
    const result = mainPatternForLevel({ levelN: 9, objective: "desarrollo_activar", zone: "Z5" })
    expect(["compuesto", "piramide"]).toContain(result.pattern)
    expectValidMainPattern(result, "Z5", 25)
  })

  it("mantenimiento esquiva avoidPatterns dentro de la familia del nivel", () => {
    const result = mainPatternForLevel({
      levelN: 8,
      objective: "mantenimiento",
      zone: "Z4",
      avoidPatterns: ["compuesto"],
    })
    expect(result.pattern).toBe("piramide")
  })

  it("el volumen del MAIN nunca supera el 70% del volumen total de sesión del nivel", () => {
    for (let n = 1; n <= 10; n++) {
      for (const zone of ["Z1", "Z4", "Z8"]) {
        const result = mainPatternForLevel({ levelN: n, objective: "mantenimiento", zone })
        // defaultVolumeForLevel(n) = 1400 + (n-1)*256 (import indirecto vía swim-generator)
        const sessionTotal = 1400 + (n - 1) * 256
        expect(result.totalVolumeM).toBeLessThanOrEqual(Math.round(sessionTotal * 0.7) * 1.15) // margen por redondeo a piscina/reps
      }
    }
  })

  it("respeta targetVolumeM explícito cuando se pasa", () => {
    const result = mainPatternForLevel({ levelN: 5, objective: "mantenimiento", zone: "Z4", targetVolumeM: 900 })
    expect(Math.abs(result.totalVolumeM - 900) / 900).toBeLessThan(0.35)
  })

  it("nunca produce un tramo >800m en Z4+ para NINGUNA combinación nivel x objetivo (matriz completa)", () => {
    const objectives = ["desarrollo_progresion", "desarrollo_habilidad", "desarrollo_activar", "mantenimiento"]
    for (let n = 1; n <= 10; n++) {
      for (const objective of objectives) {
        const result = mainPatternForLevel({ levelN: n, objective, zone: "Z4" })
        const structure = expectCleanParse(result.text)
        for (const d of leafIntervalDistances(structure.steps)) {
          expect(d).toBeLessThanOrEqual(800)
        }
      }
    }
  })
})

/* -------------------------------------------------------------------------- */
/* VARIEDAD (18-oct-2026): varias formas válidas por (nivel, zona)              */
/* -------------------------------------------------------------------------- */

/**
 * Validez de un main según `session-validity.ts` + el juez experto: parsea y
 * se ensambla, distancias de piscina, ningún tramo >800 m en Z4+, todo
 * descanso entre el piso de la zona y el techo de 60 s, volumen en zona >0 (y
 * ≤2000 m en Z4+), main ≤70% de la sesión del nivel, y el juez no le pone
 * ninguna pega de realismo (descanso corto en zona alta, continuo excesivo,
 * material incoherente).
 */
function expectValidQualityMain(result: MainPattern, zone: string, levelN: number, poolLenM = 25) {
  const structure = expectCleanParse(result.text)
  const unit = poolLenM === 50 ? 50 : 25
  expect(allPoolSafe(leafIntervalDistances(structure.steps), unit), result.text).toBe(true)
  if (isHighIntensityZone(zone)) {
    for (const d of leafIntervalDistances(structure.steps)) expect(d, result.text).toBeLessThanOrEqual(800)
  }
  const rests: number[] = []
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children)
      else if (s.type === "rest" && typeof s.duration_s === "number") rests.push(s.duration_s)
    }
  }
  visit(structure.steps)
  expect(rests.length, `${result.formId}: sin descansos`).toBeGreaterThan(0)
  for (const r of rests) {
    expect(r, `${result.formId} ${result.text}`).toBeGreaterThanOrEqual(zoneRestFloorSeconds(zone))
    expect(r, `${result.formId} ${result.text}`).toBeLessThanOrEqual(REST_CEILING_S)
  }
  const inZone = zoneVolume(structure, zone)
  expect(inZone, `${result.formId}: sin volumen en ${zone}`).toBeGreaterThan(0)
  if (isHighIntensityZone(zone)) expect(inZone, `${result.formId} N${levelN} ${zone} piscina ${poolLenM}: ${result.text}`).toBeLessThanOrEqual(2000)
  expect(result.totalVolumeM, `${result.formId} N${levelN} ${zone} piscina ${poolLenM}: ${result.text}`).toBeLessThanOrEqual(
    Math.round(defaultVolumeForLevel(levelN) * 0.7) * 1.15,
  )
  expect(result.guardWarnings).toHaveLength(0)

  const assembled = assembleSwimStructure({
    pool_length_m: poolLenM,
    segments: [
      { role: "main", text: result.text, stroke: "crol", mode: result.mode ?? "nado", equipment: result.equipment ?? null },
    ],
  })
  expect(assembled.warnings, result.text).toEqual([])
  const issues = runExpertChecks({ structure: assembled.structure, warnings: [] })
  const realismo = issues.filter((i) =>
    ["descanso_corto_zona_alta", "continuo_excesivo_zona_alta", "material_incoherente"].includes(i.id),
  )
  expect(realismo, `${result.formId} ${result.text}`).toEqual([])
}

describe("mainPatternForLevel — variedad real (formas distintas, todas válidas)", () => {
  const CASOS: Array<[number, string, string]> = [
    [5, "Z4", "mantenimiento"],
    [8, "Z4", "desarrollo_progresion"],
    [6, "Z5", "desarrollo_habilidad"],
    [9, "Z6", "desarrollo_activar"],
    [7, "Z3", "mantenimiento"],
    [10, "Z2", "mantenimiento"],
    [2, "Z4", "mantenimiento"],
  ]

  for (const [levelN, zone, objective] of CASOS) {
    it(`N${levelN} ${zone} ${objective}: peticiones seguidas evitando lo propuesto → nunca repite forma y todas son válidas`, () => {
      const forms = mainFormsFor({ levelN, objective, zone })
      const seen: string[] = []
      for (let i = 0; i < forms.length; i++) {
        const p = mainPatternForLevel({ levelN, objective, zone, avoidForms: [...seen] })
        expect(seen, `repitió ${p.formId}`).not.toContain(p.formId)
        expectValidQualityMain(p, zone, levelN)
        seen.push(p.formId)
      }
      // Calidad = más de una forma en todos los niveles (N1-N3 incluidos).
      expect(new Set(seen).size).toBeGreaterThanOrEqual(levelN <= 3 ? 3 : 6)
    })
  }

  it("TODA forma del catálogo es válida en TODA zona y nivel en que se ofrece (piscina 25 y 50)", () => {
    for (const pool of [25, 50]) {
      for (let n = 1; n <= 10; n++) {
        for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
          const seen: string[] = []
          for (let i = 0; i < mainFormsFor({ levelN: n, objective: "mantenimiento", zone }).length; i++) {
            const p = mainPatternForLevel({ levelN: n, objective: "mantenimiento", zone, poolLenM: pool, avoidForms: [...seen] })
            expectValidQualityMain(p, zone, n, pool)
            seen.push(p.formId)
          }
        }
      }
    }
  })

  it("las formas nuevas existen donde deben: pirámides, descendente, mixto, escalera, palas, estilos", () => {
    const z4n8 = mainFormsFor({ levelN: 8, objective: "mantenimiento", zone: "Z4" }).map((f) => f.id)
    for (const id of ["piramide_desc", "piramide_asc", "piramide_diamante", "descendente", "mixto", "escalera", "palas", "roto", "compuesto"]) {
      expect(z4n8).toContain(id)
    }
    for (const zone of ["Z2", "Z3"]) {
      expect(mainFormsFor({ levelN: 6, objective: "mantenimiento", zone }).map((f) => f.id), zone).toContain("estilos")
    }
  })

  it("19-oct-2026: sin respaldo en su histórico, no existen la forma `aletas` ni `estilos` en Z5", () => {
    expect(MAIN_FORMS.map((f) => f.id)).not.toContain("aletas")
    expect(MAIN_FORMS.find((f) => f.id === "estilos")!.zones).toEqual(["Z2", "Z3"])
    for (const zone of ["Z5", "Z6", "Z7"]) {
      for (let n = 1; n <= 10; n++) {
        const ids = mainFormsFor({ levelN: n, objective: "desarrollo_activar", zone }).map((f) => f.id)
        expect(ids, `${zone} N${n}`).not.toContain("aletas")
        if (zone === "Z5") expect(ids, `${zone} N${n}`).not.toContain("estilos")
      }
    }
    // Ningún main generado en Z6-Z7 lleva aletas.
    for (let seed = 0; seed < 30; seed++) {
      const p = mainPatternForLevel({ levelN: 8, objective: "desarrollo_activar", zone: "Z6", seed })
      expect(p.equipment ?? []).not.toContain("aletas")
    }
  })

  it("el techo de complejidad se respeta: un N2 no recibe compuesto, pirámide, roto, mixto ni escalera", () => {
    const kinds = mainFormsFor({ levelN: 2, objective: "mantenimiento", zone: "Z4" }).map((f) => f.kind)
    for (const k of ["compuesto", "piramide", "roto", "mixto", "escalera"]) expect(kinds).not.toContain(k)
  })

  it("sin semilla ni nada que evitar, la forma es la de siempre (retrocompatible)", () => {
    expect(mainPatternForLevel({ levelN: 5, objective: "desarrollo_habilidad", zone: "Z4" }).formId).toBe("roto")
    expect(mainPatternForLevel({ levelN: 8, objective: "desarrollo_progresion", zone: "Z4" }).formId).toBe("piramide_asc")
    expect(mainPatternForLevel({ levelN: 2, objective: "mantenimiento", zone: "Z4" }).formId).toBe("recto")
  })

  it("determinista con semilla: misma semilla → misma forma; semillas distintas → formas distintas", () => {
    const base = { levelN: 8, objective: "mantenimiento", zone: "Z4" }
    expect(mainPatternForLevel({ ...base, seed: 42 })).toEqual(mainPatternForLevel({ ...base, seed: 42 }))
    const forms = new Set(Array.from({ length: 30 }, (_, i) => mainPatternForLevel({ ...base, seed: i }).formId))
    expect(forms.size).toBeGreaterThanOrEqual(5)
  })

  it("evitar por NOTACIÓN (firma sin forma) también cambia el main", () => {
    const first = mainPatternForLevel({ levelN: 5, objective: "mantenimiento", zone: "Z4" })
    const next = mainPatternForLevel({ levelN: 5, objective: "mantenimiento", zone: "Z4", avoidTexts: [first.text] })
    expect(normalizeMainText(next.text)).not.toBe(normalizeMainText(first.text))
  })

  it("avoidFromSignatures lee la forma y la notación de las firmas de las tools", () => {
    const r = avoidFromSignatures(['4x(200z4r=20"+100z4)r=25"|crol|nado|forma=roto', '8x100z4r=15"|crol'])
    expect(r.forms).toEqual(["roto"])
    expect(r.texts).toContain('4x(200z4r=20"+100z4)r=25"')
    expect(r.texts).toContain('8x100z4r=15"')
  })

  it("si TODAS las formas están evitadas, repite antes que fallar", () => {
    const all = mainFormsFor({ levelN: 2, objective: "mantenimiento", zone: "Z4" }).map((f) => f.id)
    const p = mainPatternForLevel({ levelN: 2, objective: "mantenimiento", zone: "Z4", avoidForms: all })
    expect(all).toContain(p.formId)
  })

  it("material: sin palas en la lista del coach no sale la forma de palas; con ella, sí (y la impone)", () => {
    const sinPalas = mainFormsFor({ levelN: 6, objective: "mantenimiento", zone: "Z4", equipmentAvailable: ["tabla"] })
    expect(sinPalas.map((f) => f.id)).not.toContain("palas")
    const conPalas = mainFormsFor({ levelN: 6, objective: "mantenimiento", zone: "Z4", equipmentAvailable: ["palas"] })
    expect(conPalas.map((f) => f.id)).toContain("palas")
    const palas = buildPaddlesSet(900, "Z4", 25)
    expect(palas.equipment).toEqual(["palas"])
    expect(palas.mode).toBe("brazada")
  })

  it("con énfasis de estilo (espalda) no se propone el mixto de estilos", () => {
    const ids = mainFormsFor({ levelN: 6, objective: "mantenimiento", zone: "Z3", strokeFocus: "espalda" }).map((f) => f.id)
    expect(ids).not.toContain("estilos")
  })

  it("mixto ritmo+suave: el tramo suave va en Z1 y el de calidad en la zona pedida (su «25 Z8 - 25Z1»)", () => {
    const p = buildMixedPaceSet(800, "Z5", 25)
    expect(p.text).toMatch(/Z5\+\d+Z1\)/)
    expectValidQualityMain(p, "Z5", 6)
  })
})

describe("tope continuo de nado por zona: el de la ley dura (rescate del 16-oct)", () => {
  it("cada zona Z4+ con SU tope, no 800 para todas", () => {
    expect(topeContinuoDeNado("Z4")).toBe(800)
    expect(topeContinuoDeNado("Z5")).toBe(400)
    expect(topeContinuoDeNado("Z6")).toBe(100)
    expect(topeContinuoDeNado("Z2")).toBeNull()
  })

  it("la pirámide no se ofrece donde sus escalones no caben bajo el tope (Z8)", () => {
    const piramide = MAIN_FORMS.find((f) => f.id === "piramide_desc")!
    expect(piramide.build(600, "Z8", 25)).toBeNull()
    expect(piramide.build(1600, "Z4", 25)).not.toBeNull()
  })

  it("un continuo de Z5 por encima de su tope (400 m) se fracciona", () => {
    const parsed = parseWorkoutDescription("600Z5", "natacion")
    const r = capContinuousUmbral(parsed.structure!, 25)
    expect(r.warnings.join()).toMatch(/Continuo de 600 m en Z5/)
  })
})
