/**
 * eco-load.test.ts — Tests para el módulo de carga ECO semanal multidisciplina.
 *
 * Estos tests demuestran las propiedades fundamentales del modelo ECO:
 * (a) El factor de disciplina escala linealmente (carrera = 2× bici en ECO).
 * (b) Las zonas altas pesan exponencialmente más que las zonas bajas.
 * (c) Una semana multidisciplina tiene un reparto ECO muy diferente al de horas.
 */

import { describe, it, expect } from "vitest"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import { weeklyEcoLoad, plannedEcoFromZonePct } from "@/lib/planning/eco-load"

/** ECO de UNA sesión, por el camino vivo: una semana con esa única sesión. */
function ecoDeUnaSesion(
  structure: WorkoutStructure | null | undefined,
  disciplineCode: string,
  fallbackZone?: string,
): number {
  return weeklyEcoLoad([{ structure, disciplineCode, fallbackZone }]).totalEco
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** 1 hora continua en Z2 (valor Z2 = 2). */
const oneHourZ2: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 3600 }],
}

/** 3 horas continuas en Z2 (valor Z2 = 2). */
const threeHoursZ2: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 10800 }],
}

/** 30 min en Z5 (valor Z5 = 12): alta intensidad. */
const thirtyMinZ5: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z5" }, duration_s: 1800 }],
}

/** 30 min en Z6 (valor Z6 = 20): muy alta intensidad. */
const thirtyMinZ6: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z6" }, duration_s: 1800 }],
}

/** Sin zona: debe caer al fallbackZone si se proporciona. */
const unzonedHour: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", duration_s: 3600 }],
}

/* -------------------------------------------------------------------------- */
/* ECO de una sesión                                                           */
/* -------------------------------------------------------------------------- */

describe("ECO de una sesión (weeklyEcoLoad con una sola)", () => {
  it("devuelve 0 para estructura nula", () => {
    expect(ecoDeUnaSesion(null, "carrera")).toBe(0)
    expect(ecoDeUnaSesion(undefined, "ciclismo")).toBe(0)
  })

  it("1h Z2 carrera (factor 1.0): 60 min × 2 × 1.0 = 120 ECO", () => {
    expect(ecoDeUnaSesion(oneHourZ2, "carrera")).toBe(120)
  })

  it("1h Z2 ciclismo (factor 0.5): 60 min × 2 × 0.5 = 60 ECO", () => {
    expect(ecoDeUnaSesion(oneHourZ2, "ciclismo")).toBe(60)
  })

  it("1h Z2 natacion (factor 0.75): 60 min × 2 × 0.75 = 90 ECO", () => {
    expect(ecoDeUnaSesion(oneHourZ2, "natacion")).toBe(90)
  })

  it("usa fallbackZone para pasos sin zona explícita", () => {
    // Sin fallback: los pasos van a "unzoned" (sin valor ECO → 0)
    expect(ecoDeUnaSesion(unzonedHour, "carrera")).toBe(0)
    // Con fallback Z2: 60 min × 2 × 1.0 = 120
    expect(ecoDeUnaSesion(unzonedHour, "carrera", "Z2")).toBe(120)
  })
})

/* -------------------------------------------------------------------------- */
/* (a) Factor de disciplina — propiedad clave del modelo ECO                  */
/* -------------------------------------------------------------------------- */

describe("factor de disciplina (a)", () => {
  it("1h carrera = EXACTAMENTE 2× la misma 1h en bici", () => {
    const ecoRun = ecoDeUnaSesion(oneHourZ2, "carrera")  // 120
    const ecoBike = ecoDeUnaSesion(oneHourZ2, "ciclismo") // 60
    expect(ecoRun).toBe(2 * ecoBike)
  })

  it("ratio carrera:natacion:ciclismo es 1.0 : 0.75 : 0.5", () => {
    const ecoRun = ecoDeUnaSesion(oneHourZ2, "carrera")   // 120
    const ecoSwim = ecoDeUnaSesion(oneHourZ2, "natacion") // 90
    const ecoBike = ecoDeUnaSesion(oneHourZ2, "ciclismo") // 60
    expect(ecoSwim / ecoRun).toBeCloseTo(0.75, 5)
    expect(ecoBike / ecoRun).toBeCloseTo(0.5, 5)
  })

  it("horas idénticas → ECO diferente según disciplina", () => {
    // No son iguales aunque el tiempo sea el mismo
    const ecoRun = ecoDeUnaSesion(oneHourZ2, "carrera")
    const ecoBike = ecoDeUnaSesion(oneHourZ2, "ciclismo")
    expect(ecoRun).not.toBe(ecoBike)
  })
})

/* -------------------------------------------------------------------------- */
/* (b) Ponderación exponencial por zona                                        */
/* -------------------------------------------------------------------------- */

describe("ponderación exponencial por zona (b)", () => {
  // Valores por zona = la Tabla 2 publicada de Cejuela-Anta & Esteve-Lanao
  // 2011 (Z1..Z8 = 1, 2, 3, 4, 6, 9, 15, 50), decisión del 21-oct-2026. Antes
  // la escala inventada daba Z5 = 12 y Z6 = 20.
  it("Z6 pesa 9× más que Z1 por minuto (9 vs 1)", () => {
    // 30 min Z1 carrera: 30 × 1 × 1.0 = 30 ECO
    const thirtyMinZ1: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z1" }, duration_s: 1800 }],
    }
    const ecoZ1 = ecoDeUnaSesion(thirtyMinZ1, "carrera") // 30
    const ecoZ6 = ecoDeUnaSesion(thirtyMinZ6, "carrera") // 30 × 9 = 270
    expect(ecoZ6 / ecoZ1).toBeCloseTo(9, 1) // ratio de valores: 9 / 1 = 9
  })

  it("misma duración: Z5 pesa más que Z2 (exponencial)", () => {
    // 30 min Z2 carrera: 30 × 2 = 60
    const thirtyMinZ2: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 1800 }],
    }
    const ecoZ2 = ecoDeUnaSesion(thirtyMinZ2, "carrera") // 60
    const ecoZ5 = ecoDeUnaSesion(thirtyMinZ5, "carrera") // 30 × 6 = 180
    expect(ecoZ5).toBeGreaterThan(ecoZ2 * 2)              // Z5 > 2× Z2 (exponencial)
    expect(ecoZ5).toBe(180)
    expect(ecoZ2).toBe(60)
  })

  it("30 min Z6 carrera = 270 ECO (30 min × 9 × 1.0)", () => {
    expect(ecoDeUnaSesion(thirtyMinZ6, "carrera")).toBe(270)
  })
})

/* -------------------------------------------------------------------------- */
/* weeklyEcoLoad                                                               */
/* -------------------------------------------------------------------------- */

describe("weeklyEcoLoad", () => {
  it("semana vacía → todo ceros", () => {
    const r = weeklyEcoLoad([])
    expect(r.totalEco).toBe(0)
    expect(r.byDiscipline).toEqual({})
    expect(r.byZone).toEqual({})
  })

  it("una sesión: totalEco = byDiscipline = byZone", () => {
    const r = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: "carrera" },
    ])
    expect(r.totalEco).toBe(120)
    expect(r.byDiscipline.carrera).toBe(120)
    expect(r.byZone.Z2).toBe(120)
  })

  it("agrega varias sesiones y desglosa por disciplina", () => {
    const r = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: "carrera" },   // 120
      { structure: oneHourZ2, disciplineCode: "ciclismo" },  // 60
      { structure: oneHourZ2, disciplineCode: "natacion" },  // 90
    ])
    expect(r.totalEco).toBe(270) // 120 + 60 + 90
    expect(r.byDiscipline.carrera).toBe(120)
    expect(r.byDiscipline.ciclismo).toBe(60)
    expect(r.byDiscipline.natacion).toBe(90)
  })

  it("byZone acumula ECO correcto por zona entre disciplinas", () => {
    // Carrera 1h Z2 = 120 ECO Z2; Bici 1h Z2 = 60 ECO Z2 → total Z2 = 180
    const r = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: "carrera" },
      { structure: oneHourZ2, disciplineCode: "ciclismo" },
    ])
    expect(r.byZone.Z2).toBe(180)
  })

  it("sesión con estructura nula contribuye 0", () => {
    const r = weeklyEcoLoad([
      { structure: null, disciplineCode: "carrera" },
      { structure: oneHourZ2, disciplineCode: "ciclismo" },
    ])
    expect(r.totalEco).toBe(60) // solo la bici
    expect(r.byDiscipline.carrera).toBe(0)
    expect(r.byDiscipline.ciclismo).toBe(60)
  })

  it("usa fallbackZone de la sesión para pasos sin zona", () => {
    const r = weeklyEcoLoad([
      { structure: unzonedHour, disciplineCode: "carrera", fallbackZone: "Z2" },
    ])
    expect(r.totalEco).toBe(120) // 60 min × Z2(2) × carrera(1.0)
  })
})

/* -------------------------------------------------------------------------- */
/* (c) El reparto de ECO no es el de horas                                     */
/* -------------------------------------------------------------------------- */

describe("reparto de ECO por disciplina frente al de horas (c)", () => {
  it("3h bici + 1h carrera: 75/25 en horas, 60/40 en ECO", () => {
    const r = weeklyEcoLoad([
      { structure: threeHoursZ2, disciplineCode: "ciclismo" }, // 180 min × 2 × 0.5
      { structure: oneHourZ2, disciplineCode: "carrera" }, // 60 min × 2 × 1.0
    ])
    expect(r.byDiscipline.ciclismo).toBe(180)
    expect(r.byDiscipline.carrera).toBe(120)
    expect((r.byDiscipline.ciclismo / r.totalEco) * 100).toBeCloseTo(60, 1)
    expect((r.byDiscipline.carrera / r.totalEco) * 100).toBeCloseTo(40, 1)
  })

  it("3h bici + 2h carrera: en horas manda la bici, en ECO la carrera", () => {
    const twoHoursZ2: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 7200 }],
    }
    const r = weeklyEcoLoad([
      { structure: threeHoursZ2, disciplineCode: "ciclismo" },
      { structure: twoHoursZ2, disciplineCode: "carrera" },
    ])
    expect(r.byDiscipline.ciclismo).toBe(180)
    expect(r.byDiscipline.carrera).toBe(240)
  })

  it("dos sesiones de la misma disciplina se suman en una sola entrada", () => {
    const r = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: "carrera" },
      { structure: threeHoursZ2, disciplineCode: "carrera" },
    ])
    expect(r.byDiscipline).toEqual({ carrera: 480 })
  })
})

describe("ECO consciente de la duración real (corrige natación)", () => {
  const swim: WorkoutStructure = {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z2" }, distance_m: 2000 }],
  }

  it("natación (por metros) sin duración real aporta ECO 0", () => {
    expect(weeklyEcoLoad([{ structure: swim, disciplineCode: "natacion" }]).totalEco).toBe(0)
  })

  it("con plannedDurationSeconds, la natación cuenta ECO", () => {
    // 45 min × valor_Z2(2) × factor_natacion(0.75) = 67.5 → 68
    const r = weeklyEcoLoad([
      { structure: swim, disciplineCode: "natacion", plannedDurationSeconds: 2700 },
    ])
    expect(r.totalEco).toBe(68)
    expect(r.byZone.Z2).toBe(68)
    expect(r.byDiscipline.natacion).toBe(68)
  })
})

/* -------------------------------------------------------------------------- */
/* plannedEcoFromZonePct                                                       */
/* -------------------------------------------------------------------------- */

describe("plannedEcoFromZonePct", () => {
  // Reparto de zonas tipico fase base (cejuela):
  //   Z1 18% Z2 70% Z3 7% Z4 3% Z5 2%
  const basePct = { Z1: 18, Z2: 70, Z3: 7, Z4: 3, Z5: 2 }

  it("entrada vacía → todo ceros", () => {
    const r = plannedEcoFromZonePct({}, basePct)
    expect(r.totalEco).toBe(0)
    expect(r.byDiscipline).toEqual({})
    expect(r.byZone).toEqual({})
  })

  it("zonePct vacío → todo ceros", () => {
    const r = plannedEcoFromZonePct({ carrera: 3600 }, {})
    expect(r.totalEco).toBe(0)
  })

  it("1h carrera pura en Z2 (100%) = 60 min × 2 × 1.0 = 120", () => {
    const r = plannedEcoFromZonePct({ carrera: 3600 }, { Z2: 100 })
    expect(r.totalEco).toBe(120)
    expect(r.byDiscipline.carrera).toBe(120)
  })

  it("1h ciclismo pura en Z2 (100%) = 60 min × 2 × 0.5 = 60", () => {
    const r = plannedEcoFromZonePct({ ciclismo: 3600 }, { Z2: 100 })
    expect(r.totalEco).toBe(60)
    expect(r.byDiscipline.ciclismo).toBe(60)
  })

  it("carrera pesa mas que bici a horas iguales (factor disciplina)", () => {
    const sameHours = 3 * 3600 // 3h en segundos
    const rRun = plannedEcoFromZonePct({ carrera: sameHours }, basePct)
    const rBike = plannedEcoFromZonePct({ ciclismo: sameHours }, basePct)
    expect(rRun.totalEco).toBeGreaterThan(rBike.totalEco)
    // El ratio analitico es exactamente 2 (factor 1.0 vs 0.5).
    // Tras redondear por disciplina los enteros pueden diferir en 1.
    expect(rRun.totalEco / rBike.totalEco).toBeCloseTo(2, 0)
  })

  it("escenario realista triatlon M base: nat 4h + bici 8h + carr 3h con TID base", () => {
    // Presupuesto: natacion 4h, ciclismo 8h, carrera 3h
    // TID base cejuela aprox: Z1 18% Z2 70% Z3 7% Z4 3% Z5 2%
    const hours = {
      natacion: 4 * 3600,   // 14400 s
      ciclismo: 8 * 3600,   // 28800 s
      carrera: 3 * 3600,    // 10800 s
    }
    const r = plannedEcoFromZonePct(hours, basePct)

    // Carrera (3h × factor 1.0) debe pesar mas por hora que bici (8h × 0.5)
    const ecoPerHourRun = r.byDiscipline.carrera! / 3
    const ecoPerHourBike = r.byDiscipline.ciclismo! / 8
    expect(ecoPerHourRun).toBeGreaterThan(ecoPerHourBike)

    // El total debe ser suma de las tres disciplinas — salvo el redondeo: el
    // total se redondea una vez y cada disciplina por su cuenta. Con la tabla
    // publicada (21-oct-2026) sale 365,4 + 487,2 + 365,4 = 1.218,0 contra
    // 365 + 487 + 365 = 1.217. Con la escala vieja cuadraba por casualidad.
    const suma = r.byDiscipline.natacion! + r.byDiscipline.ciclismo! + r.byDiscipline.carrera!
    expect(Math.abs(r.totalEco - suma)).toBeLessThanOrEqual(1)

    // byZone debe tener las mismas zonas del TID
    expect(Object.keys(r.byZone).sort()).toEqual(["Z1", "Z2", "Z3", "Z4", "Z5"].sort())

    // Z2 debe ser la zona dominante (70% del tiempo)
    const maxZoneEco = Math.max(...Object.values(r.byZone))
    expect(r.byZone.Z2).toBe(maxZoneEco)

    // Coherencia: carrera 3h pesa mas que natacion 4h (factor 1.0 vs 0.75)
    // carrera = 3h × factor1.0; natacion = 4h × factor0.75
    // Si TID igual: 3×1.0=3 vs 4×0.75=3 → deben ser iguales
    // (ambos valen 3 unidades de factor-hora). ±1 por el redondeo: con la
    // tabla publicada (21-oct-2026) los dos salen 365,4 y el coma flotante
    // puede caer a un lado u otro del entero.
    expect(Math.abs(r.byDiscipline.carrera! - r.byDiscipline.natacion!)).toBeLessThanOrEqual(1)
  })

  it("resultado es entero (redondeo)", () => {
    // Z1 18% sobre 3600s = 648s = 10.8 min × 1 (Z1) × 1.0 = 10.8 → redondeado
    const r = plannedEcoFromZonePct({ carrera: 3600 }, basePct)
    expect(Number.isInteger(r.totalEco)).toBe(true)
    for (const v of Object.values(r.byDiscipline)) {
      expect(Number.isInteger(v)).toBe(true)
    }
    for (const v of Object.values(r.byZone)) {
      expect(Number.isInteger(v)).toBe(true)
    }
  })

  it("zona desconocida (no ECO_ZONE_VALUE) no aporta eco ni tira error", () => {
    const r = plannedEcoFromZonePct({ carrera: 3600 }, { ZDESCONOCIDA: 100 })
    expect(r.totalEco).toBe(0)
    expect(r.byDiscipline.carrera).toBe(0)
  })

  it("disciplina con 0 segundos no aporta (no divide por cero)", () => {
    const r = plannedEcoFromZonePct({ carrera: 0, ciclismo: 3600 }, { Z2: 100 })
    expect(r.byDiscipline.carrera).toBeUndefined()
    expect(r.byDiscipline.ciclismo).toBe(60)
  })
})

/* -------------------------------------------------------------------------- */
/* BRICK: reparto de ECO por SEGMENTO (transiciones-bricks.md §3.2)            */
/* -------------------------------------------------------------------------- */

/**
 * Un brick (bici→carrera) se alimenta a `weeklyEcoLoad` como UNA `EcoSession`
 * POR SEGMENTO, cada una con su disciplina EFECTIVA — exactamente lo que hace
 * `fetch-foto-core.ts` para el `eco_real`. Así la carrera cuenta con su factor
 * (1.0), no con el de ciclismo (0.5): "cero cambios en la fórmula ECO, sólo en
 * cómo se ALIMENTA".
 */
describe("brick: ECO repartido por segmento (no todo como la disciplina líder)", () => {
  const bikeMain: WorkoutStructure = {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 3600 }],
  }
  const runMain: WorkoutStructure = {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 900 }],
  }

  it("bici 60' Z2 + carrera 15' Z2: cada tramo con SU factor de disciplina", () => {
    // Alimentado por segmento (lo que hace el foto para un brick).
    const bySegment = weeklyEcoLoad([
      { structure: bikeMain, disciplineCode: "ciclismo" },
      { structure: runMain, disciplineCode: "carrera" },
    ])
    // Ciclismo: 60 min × 2 (Z2) × 0.5 = 60.
    expect(bySegment.byDiscipline["ciclismo"]).toBe(60)
    // Carrera: 15 min × 2 (Z2) × 1.0 = 30 — VISIBLE y con su propio factor.
    expect(bySegment.byDiscipline["carrera"]).toBe(30)
    expect(bySegment.totalEco).toBe(90)
  })

  it("aplanar el brick a ciclismo (el bug) INFRA-estima la carrera", () => {
    // Cómo se contaba antes: todo el brick como ciclismo (factor 0.5).
    const flattened = weeklyEcoLoad([
      { structure: bikeMain, disciplineCode: "ciclismo" },
      { structure: runMain, disciplineCode: "ciclismo" }, // ← la carrera, mal
    ])
    // La carrera aplanada aporta 15 (× 0.5) en vez de 30 (× 1.0): la mitad.
    expect(flattened.byDiscipline["ciclismo"]).toBe(75)
    expect(flattened.byDiscipline["carrera"]).toBeUndefined()
    // El reparto correcto por segmento pesa MÁS (la carrera vale el doble).
    expect(flattened.totalEco).toBeLessThan(90)
  })
})
