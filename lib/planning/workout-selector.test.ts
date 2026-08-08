/**
 * workout-selector.test.ts
 *
 * Tests de integración para los comportamientos clave del motor de selección:
 *   (a) Escalada de peldaño: selectPeldano elige previousVariationIndex+1
 *   (b) allowedZones filtra zona prohibida en el fallback de findCatalogMatches
 *   (c) NUEVO: candidato con structure parseada NO cae en unparsedFallback
 *   (d) NUEVO: dos slots con disciplinas distintas usan niveles de atleta distintos
 *   (e) NUEVO: la fase del mesociclo (código español de BD) llega al week-planner
 *              como lo que es — regresión del bug "todo se planificaba como base"
 *
 * Nota: selectWorkoutsForMicrocycle requiere supabase (no testeado aquí).
 * Testeamos las piezas puras: findCatalogMatches + selectPeldano + el mapeo de fase.
 */

import { describe, it, expect } from "vitest"
import { findCatalogMatches, type CatalogWorkout } from "@/lib/ai/workout-matcher"
import { selectPeldano, type PeldanoCandidate, type SelectionCriteria } from "@/lib/orchestrator/peldano-selection"
import { planWeekStructure, type SlotProposal } from "@/lib/ai/week-planner"
import { mapToWeekPlannerPhase, selectSlot } from "@/lib/planning/workout-selector"
import type { FamilyContext } from "@/lib/planning/family-progress"
import { weeklyEcoLoad } from "@/lib/planning/eco-load"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import {
  motorPhaseFromTrainingPhaseCode,
  type MotorPhase,
} from "@/lib/periodization/phase-map"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSlot(overrides: Partial<SlotProposal> = {}): SlotProposal {
  return {
    day_of_week: 2,
    session_type: "threshold",
    primary_zone: "Z4",
    duration_min: { min: 60, max: 75 },
    estimated_tss: 80,
    discipline: "carrera",
    rationale: "Test slot",
    ...overrides,
  }
}

function makeWorkout(overrides: Partial<CatalogWorkout> = {}): CatalogWorkout {
  return {
    id: 1,
    description: "Test workout",
    block_id: 1,
    discipline_code: "carrera",
    zone_code: "Z4",
    target_duration_seconds: 4200, // 70 min
    level_n: 5,
    family_id: null,
    variation_index: null,
    structure: null,
    structure_status: "unparsed",
    zone_volume_seconds: null,
    zone_volume_meters: null,
    ...overrides,
  }
}

function makePeldanoCandidate(overrides: Partial<PeldanoCandidate> = {}): PeldanoCandidate {
  return {
    workout_id: 1,
    block_id: 1,
    variation_index: 1,
    level_n: 5,
    zone_volume_seconds: 4200,
    zone_volume_meters: null,
    structure: null,
    structure_status: "unparsed",
    ...overrides,
  }
}

function makeCriteria(overrides: Partial<SelectionCriteria> = {}): SelectionCriteria {
  return {
    levelN: 5,
    continuityTarget: "mixto",
    targetZoneVolumeSeconds: 4200,
    targetZoneVolumeMeters: null,
    deloadVolumeTier: false,
    previousVariationIndex: null,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// (a) Escalada de peldaño: selectPeldano elige el peldaño siguiente
// ---------------------------------------------------------------------------

describe("Escalada de peldaño — selectPeldano elige el peldaño siguiente", () => {
  it("con previousVariationIndex=3, elige variation_index=4 (escalada)", () => {
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 1, variation_index: 3, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 4, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 3, variation_index: 5, zone_volume_seconds: 4200 }),
    ]

    const criteria = makeCriteria({ previousVariationIndex: 3 })
    const result = selectPeldano(candidates, criteria)

    expect(result).not.toBeNull()
    // La escalada stateful elige el rung inmediatamente por encima de previous=3
    expect(result!.variation_index).toBe(4)
  })

  it("con previousVariationIndex=null (primera asignación), elige el peldaño más bajo", () => {
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 1, variation_index: 3, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 1, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 3, variation_index: 5, zone_volume_seconds: 4200 }),
    ]

    const criteria = makeCriteria({ previousVariationIndex: null })
    const result = selectPeldano(candidates, criteria)

    expect(result).not.toBeNull()
    // Sin historial, el unparsed fallback elige el peldaño más bajo
    expect(result!.variation_index).toBe(1)
  })

  it("con previousVariationIndex=10 (techo), no avanza más allá: elige variation_index=10", () => {
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 10, variation_index: 10, zone_volume_seconds: 4200 }),
    ]

    const criteria = makeCriteria({ previousVariationIndex: 10 })
    const result = selectPeldano(candidates, criteria)

    expect(result).not.toBeNull()
    // No puede subir más: se queda en 10 (el más alto disponible)
    expect(result!.variation_index).toBe(10)
  })

  it("nunca propone un salto de más de 1 nivel si hay candidato en nivel siguiente", () => {
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 1, variation_index: 3, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 4, zone_volume_seconds: 4200 }), // siguiente directo
      makePeldanoCandidate({ workout_id: 3, variation_index: 7, zone_volume_seconds: 4200 }), // salto grande
    ]

    const criteria = makeCriteria({ previousVariationIndex: 3 })
    const result = selectPeldano(candidates, criteria)

    // Si hay variation_index=4 disponible, debe elegirlo antes que variation_index=7
    expect(result!.variation_index).toBe(4)
  })
})

// ---------------------------------------------------------------------------
// (b) allowedZones — filtra zonas prohibidas por metodología
// ---------------------------------------------------------------------------

describe("allowedZones — filtra zonas prohibidas por metodología", () => {
  it("Z3 prohibida: slot Z3 con allowedZones={Z1,Z2,Z4} elige workout de Z4 (fallback permitido)", () => {
    const slot = makeSlot({ primary_zone: "Z3", session_type: "tempo" })
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z3", discipline_code: "carrera" }),
      makeWorkout({ id: 11, zone_code: "Z4", discipline_code: "carrera" }),
    ]
    const allowedZones = new Set(["Z1", "Z2", "Z4"])

    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowedZones)

    // Z3 debe estar excluida aunque es la zona original del slot
    const matchIds = matches.map((m) => m.workout.id)
    expect(matchIds).not.toContain(10)
    expect(matchIds).toContain(11)
  })

  it("allowedZones vacío: comportamiento idéntico al de los tests existentes (sin restricción)", () => {
    const slot = makeSlot({ primary_zone: "Z4" })
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }),
      makeWorkout({ id: 2, zone_code: "Z3" }), // fallback fisiológico de Z4
    ]

    const matchesWithEmpty = findCatalogMatches(slot, catalog, new Set(), 5, new Set())
    const matchesWithoutParam = findCatalogMatches(slot, catalog, new Set(), 5)

    // Mismo resultado con allowedZones vacío que sin el parámetro
    expect(matchesWithEmpty.map((m) => m.workout.id).sort()).toEqual(
      matchesWithoutParam.map((m) => m.workout.id).sort(),
    )
  })

  it("todos los fallbacks prohibidos y zona principal no permitida: devuelve vacío (no inyecta fuera de target)", () => {
    // CONTRATO CORREGIDO: antes, cuando ningún fallback fisiológico estaba en
    // allowedZones, el matcher abría el abanico fisiológico COMPLETO e inyectaba
    // zonas fuera del soporte de la distribución (causa raíz del leak Z6->Z7).
    // Ahora, si la intersección con allowedZones es vacía y la propia zona del slot
    // tampoco está permitida, se devuelve vacío y el caller decide (warning).
    // Escenario: slot Z1 (fallbacks [Z1, Z2]) con allowedZones = [Z4]; ni Z1 ni Z2
    // están permitidas, así que NO debe colarse un workout Z2.
    const slot = makeSlot({ primary_zone: "Z1", session_type: "recovery" })
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z2", discipline_code: "carrera" }),
    ]
    const allowedZones = new Set(["Z4"])

    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowedZones)
    expect(matches).toHaveLength(0)
  })

  it("con familyContext en los workouts: family_id se incluye en CatalogWorkout correctamente", () => {
    const slot = makeSlot({ primary_zone: "Z4" })
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4", family_id: "fam-uuid-1", variation_index: 3 }),
      makeWorkout({ id: 2, zone_code: "Z4", family_id: "fam-uuid-1", variation_index: 4 }),
    ]

    const matches = findCatalogMatches(slot, catalog, new Set(), 5, new Set())
    expect(matches).toHaveLength(2)
    // family_id y variation_index están disponibles en el resultado
    expect(matches[0].workout.family_id).toBe("fam-uuid-1")
    expect(matches[0].workout.variation_index).not.toBeNull()
  })
})

// ---------------------------------------------------------------------------
// (c) BUG 8 fix — candidato con structure parseada NO cae en unparsedFallback
// ---------------------------------------------------------------------------

describe("BUG 8 — structure passthrough: candidatos con structure real respetan continuityTarget", () => {
  /**
   * Un candidato con structure parseada debe activar deriveContinuity dentro de
   * selectPeldano, lo que significa que NO entra en unparsedFallback.
   * En unparsedFallback: con previousVariationIndex=null se elige el peldaño más BAJO.
   * Con structure correcta + continuityTarget="continuo" + previousVariationIndex=null:
   *   selectPeldano usa la rama de continuidad, elige el mejor match de volumen.
   */
  it("candidato con structure 'continuo' y continuityTarget='continuo' elige por volumen, no por orden", () => {
    // Estructura con 1 step (continuo) — ver deriveContinuity en peldano-selection.ts
    // total_reps <= 1 → 'continuo'
    const continuousStructure = {
      steps: [
        { type: "step", duration_s: 4200, zone: "Z4" },
      ],
    }

    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({
        workout_id: 10,
        variation_index: 2, // peldaño bajo
        zone_volume_seconds: 1800,  // volumen lejos del target (4200)
        structure: continuousStructure,
        structure_status: "parsed",
      }),
      makePeldanoCandidate({
        workout_id: 20,
        variation_index: 5, // peldaño más alto
        zone_volume_seconds: 4200,  // volumen exacto al target
        structure: continuousStructure,
        structure_status: "parsed",
      }),
    ]

    const criteria = makeCriteria({
      continuityTarget: "continuo",
      targetZoneVolumeSeconds: 4200,
      previousVariationIndex: null,
    })

    const result = selectPeldano(candidates, criteria)

    expect(result).not.toBeNull()
    // Con structure parseada, NO cae en unparsedFallback (que elegiría variation_index=2).
    // En cambio usa la rama de volumen: elige el candidato con volumen más cercano al target.
    // variation_index=5 tiene volumen exacto (delta=0) vs variation_index=2 (delta=2400)
    expect(result!.workout_id).toBe(20)
    expect(result!.variation_index).toBe(5)
  })

  it("candidato sin structure (null) cae en unparsedFallback y elige peldaño más bajo", () => {
    // Sin structure → deriveContinuity devuelve null → allUnparsed=true → unparsedFallback
    // unparsedFallback con prev=null: elige el peldaño más bajo
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({
        workout_id: 10,
        variation_index: 2,
        zone_volume_seconds: 1800,
        structure: null,
        structure_status: "unparsed",
      }),
      makePeldanoCandidate({
        workout_id: 20,
        variation_index: 5,
        zone_volume_seconds: 4200,
        structure: null,
        structure_status: "unparsed",
      }),
    ]

    const criteria = makeCriteria({
      continuityTarget: "continuo",
      targetZoneVolumeSeconds: 4200,
      previousVariationIndex: null,
    })

    const result = selectPeldano(candidates, criteria)

    expect(result).not.toBeNull()
    // unparsedFallback: sin previous, elige el peldaño más bajo
    expect(result!.variation_index).toBe(2)
  })
})

// ---------------------------------------------------------------------------
// (d) BUG 5/9 fix — nivel por disciplina en findCatalogMatches
// ---------------------------------------------------------------------------

describe("BUG 5/9 — nivel por disciplina: disciplinas distintas usan niveles distintos", () => {
  /**
   * El motor de selección debe usar el nivel específico de la disciplina del slot.
   * Aquí probamos directamente findCatalogMatches con distintos athleteLevelN según disciplina.
   */
  it("slot de natación con nivel 3: filtra correctamente workouts por nivel 3", () => {
    const slotNatacion = makeSlot({ discipline: "natacion", primary_zone: "Z2" })
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "natacion", zone_code: "Z2", level_n: 2 }), // dentro de nivel 3
      makeWorkout({ id: 2, discipline_code: "natacion", zone_code: "Z2", level_n: 3 }), // dentro de nivel 3
      makeWorkout({ id: 3, discipline_code: "natacion", zone_code: "Z2", level_n: 5 }), // por encima — excluido
    ]

    // Nivel de atleta para natación = 3
    const matches = findCatalogMatches(slotNatacion, catalog, new Set(), 3, new Set())
    const matchIds = matches.map((m) => m.workout.id)

    expect(matchIds).toContain(1) // nivel 2 ≤ 3 ✓
    expect(matchIds).toContain(2) // nivel 3 ≤ 3 ✓
    expect(matchIds).not.toContain(3) // nivel 5 > 3 — excluido
  })

  it("mismo slot de natación con nivel 7: acepta workouts de nivel 5", () => {
    const slotNatacion = makeSlot({ discipline: "natacion", primary_zone: "Z2" })
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "natacion", zone_code: "Z2", level_n: 5 }),
      makeWorkout({ id: 2, discipline_code: "natacion", zone_code: "Z2", level_n: 3 }),
    ]

    // Nivel de atleta para natación = 7 (mayor que ciclismo hipotético = 3)
    const matches = findCatalogMatches(slotNatacion, catalog, new Set(), 7, new Set())
    const matchIds = matches.map((m) => m.workout.id)

    // Con nivel 7, acepta workouts de nivel 5 y 3
    expect(matchIds).toContain(1)
    expect(matchIds).toContain(2)
  })

  it("dos slots con distintas disciplinas deben producir distintos conjuntos de candidatos si los niveles son distintos", () => {
    const slotCarrera = makeSlot({ discipline: "carrera", primary_zone: "Z2" })
    const slotNatacion = makeSlot({ discipline: "natacion", primary_zone: "Z2" })
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "carrera", zone_code: "Z2", level_n: 7 }), // solo carrera N7
      makeWorkout({ id: 2, discipline_code: "natacion", zone_code: "Z2", level_n: 3 }), // solo natación N3
      makeWorkout({ id: 3, discipline_code: "carrera", zone_code: "Z2", level_n: 2 }),  // carrera N2
      makeWorkout({ id: 4, discipline_code: "natacion", zone_code: "Z2", level_n: 7 }), // natación N7 — solo visible con nivel≥7
    ]

    // nivel para carrera = 8 (acepta N7), nivel para natación = 3 (NO acepta N7)
    const matchesCarrera = findCatalogMatches(slotCarrera, catalog, new Set(), 8, new Set())
    const matchesNatacion = findCatalogMatches(slotNatacion, catalog, new Set(), 3, new Set())

    const idsCarrera = matchesCarrera.map((m) => m.workout.id)
    const idsNatacion = matchesNatacion.map((m) => m.workout.id)

    // Carrera con nivel 8: acepta N7 y N2
    expect(idsCarrera).toContain(1)
    expect(idsCarrera).toContain(3)

    // Natación con nivel 3: acepta N3 pero NO N7
    expect(idsNatacion).toContain(2)
    expect(idsNatacion).not.toContain(4) // N7 excluido para nivel 3
  })
})

// ---------------------------------------------------------------------------
// (e) DELOAD a nivel de selector: isDeloadWeek impide avanzar el peldaño
// ---------------------------------------------------------------------------
//
// selectWorkoutsForMicrocycle pasa `deloadVolumeTier: isDeload` a selectPeldano.
// Lo verificamos aquí de forma pura usando selectPeldano + familyContext manual,
// que es exactamente lo que hace selectSlot internamente (sin supabase).
//
// Comportamiento esperado:
//   - isDeloadWeek=false (normal): con previousVariationIndex=3 → escala a 4
//   - isDeloadWeek=true  (deload) : con previousVariationIndex=3 → NO avanza; se queda en ≤3

describe("DELOAD — deloadVolumeTier impide avanzar el peldaño respecto al progreso actual", () => {
  it("sin deload (isDeloadWeek=false): previousVariationIndex=3 escala a 4", () => {
    // Refleja la lógica de selectSlot cuando isDeload=false:
    //   criteria.deloadVolumeTier = false → selectPeldano usa stateful climb → elige prev+1
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 1, variation_index: 2, zone_volume_seconds: 3000 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 3, zone_volume_seconds: 3600 }),
      makePeldanoCandidate({ workout_id: 3, variation_index: 4, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 4, variation_index: 5, zone_volume_seconds: 4800 }),
    ]

    // Criterios normales (sin deload), progressByFamily dice previous=3
    const criteriaNoDeload = makeCriteria({
      previousVariationIndex: 3,
      deloadVolumeTier: false,
      targetZoneVolumeSeconds: 4200,
    })

    const result = selectPeldano(candidates, criteriaNoDeload)

    expect(result).not.toBeNull()
    // stateful climb: debe elegir variation_index=4 (prev+1)
    expect(result!.variation_index).toBe(4)
  })

  it("con deload (isDeloadWeek=true): previousVariationIndex=3 NO avanza — se mantiene en ≤3", () => {
    // Refleja la lógica de selectSlot cuando isDeload=true:
    //   criteria.deloadVolumeTier = true → selectPeldano prefiere volumen por debajo del target
    //   con unparsed fallback: deload + prev=3 → NO escala a 4
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 1, variation_index: 2, zone_volume_seconds: 3000 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 3, zone_volume_seconds: 3600 }),
      makePeldanoCandidate({ workout_id: 3, variation_index: 4, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 4, variation_index: 5, zone_volume_seconds: 4800 }),
    ]

    // Criterios con deload
    const criteriaDeload = makeCriteria({
      previousVariationIndex: 3,
      deloadVolumeTier: true,
      targetZoneVolumeSeconds: 4200,
    })

    const result = selectPeldano(candidates, criteriaDeload)

    expect(result).not.toBeNull()
    // Con deload, el peldaño elegido NO debe superar previousVariationIndex (3)
    expect(result!.variation_index).toBeLessThanOrEqual(3)
  })

  it("con deload: si previousVariationIndex=null (primera vez), elige el peldaño más bajo", () => {
    // Sin historial + deload → unparsedFallback elige el más bajo
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 5, variation_index: 5, zone_volume_seconds: 4800 }),
      makePeldanoCandidate({ workout_id: 2, variation_index: 2, zone_volume_seconds: 2400 }),
      makePeldanoCandidate({ workout_id: 8, variation_index: 8, zone_volume_seconds: 6000 }),
    ]

    const criteriaDeloadNoPrev = makeCriteria({
      previousVariationIndex: null,
      deloadVolumeTier: true,
      targetZoneVolumeSeconds: 4200,
    })

    const result = selectPeldano(candidates, criteriaDeloadNoPrev)

    expect(result).not.toBeNull()
    // Primera vez + deload: el peldaño elegido debe ser el más bajo disponible
    expect(result!.variation_index).toBe(2)
  })

  it("contraste directo: mismo set de candidatos, deload=false escala; deload=true no escala", () => {
    // Test de contraste: demuestra que el único cambio (deload flag) altera la decisión
    const candidates: PeldanoCandidate[] = [
      makePeldanoCandidate({ workout_id: 10, variation_index: 3, zone_volume_seconds: 3600 }),
      makePeldanoCandidate({ workout_id: 11, variation_index: 4, zone_volume_seconds: 4200 }),
      makePeldanoCandidate({ workout_id: 12, variation_index: 5, zone_volume_seconds: 4800 }),
    ]

    const noDeload = selectPeldano(candidates, makeCriteria({
      previousVariationIndex: 3,
      deloadVolumeTier: false,
      targetZoneVolumeSeconds: 4200,
    }))

    const withDeload = selectPeldano(candidates, makeCriteria({
      previousVariationIndex: 3,
      deloadVolumeTier: true,
      targetZoneVolumeSeconds: 4200,
    }))

    expect(noDeload).not.toBeNull()
    expect(withDeload).not.toBeNull()

    // Sin deload: avanza (variation_index > 3)
    expect(noDeload!.variation_index).toBeGreaterThan(3)
    // Con deload: no avanza (variation_index ≤ 3)
    expect(withDeload!.variation_index).toBeLessThanOrEqual(3)
  })
})

// ---------------------------------------------------------------------------
// (e-bis) DELOAD — el flag isDeload llega desde el caller REAL: selectSlot
// ---------------------------------------------------------------------------
//
// El bloque DELOAD de arriba prueba selectPeldano llamándolo directamente con
// un SelectionCriteria construido a mano — no prueba que el booleano que
// selectWorkoutsForMicrocycle recibe en su input (WorkoutSelectorInput.
// isDeloadWeek) realmente LLEGUE hasta ahí. selectSlot es la función interna
// que hace exactamente ese cableado (línea `deloadVolumeTier: isDeload` en
// workout-selector.ts) y es pura (no toca supabase), así que se exporta solo
// para tests y se prueba aquí un nivel más cerca del caller real.
//
// Catálogo con volumen EMPATADO a propósito (igual que en producción — ver
// lib/orchestrator/peldano-selection.ts, pickDeload): así el test también
// pin-ea que el fix de "se desploma al mínimo" funciona de punta a punta
// desde selectSlot, no solo desde selectPeldano en aislamiento.

describe("selectSlot — el flag isDeload llega desde el caller (WorkoutSelectorInput.isDeloadWeek)", () => {
  const FAMILY_ID = "fam-uuid-deload-1"

  function makeTiedFamilyCatalog(): CatalogWorkout[] {
    return [1, 2, 3, 4, 5].map((vi) =>
      makeWorkout({
        id: 100 + vi,
        block_id: 100 + vi,
        family_id: FAMILY_ID,
        variation_index: vi,
        discipline_code: "carrera",
        zone_code: "Z4",
        level_n: 5,
        // Estructura parseable con 2 intervalos de trabajo -> continuidad "mixto",
        // que es lo que deriveContinuityFromZone deriva para Z4.
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 2,
              children: [
                { type: "interval", duration_s: 300 },
                { type: "rest", duration_s: 60 },
              ],
            },
          ],
        },
        structure_status: "parsed",
        // Empate real de producción: mismo zone_volume_seconds en los 5 peldaños.
        zone_volume_seconds: 3600,
      }),
    )
  }

  it("isDeload=true: baja EXACTAMENTE un peldaño respecto al progreso persistido (no avanza, no se desploma)", async () => {
    const catalog = makeTiedFamilyCatalog()
    const slot = makeSlot({ discipline: "carrera", primary_zone: "Z4" })
    const familyContext: FamilyContext = { progressByFamily: new Map([[FAMILY_ID, 3]]) }

    const result = await selectSlot(
      slot,
      catalog,
      new Set(),
      5,
      new Map(),
      new Set(),
      familyContext,
      true, // isDeload — el booleano que WorkoutSelectorInput.isDeloadWeek termina produciendo
      [],
    )

    expect(result.familyId).toBe(FAMILY_ID)
    expect(result.peldanoLevel).toBe(2)
  })

  it("isDeload=false: mismo catálogo y progreso, sube UN peldaño (comportamiento normal intacto)", async () => {
    const catalog = makeTiedFamilyCatalog()
    const slot = makeSlot({ discipline: "carrera", primary_zone: "Z4" })
    const familyContext: FamilyContext = { progressByFamily: new Map([[FAMILY_ID, 3]]) }

    const result = await selectSlot(
      slot,
      catalog,
      new Set(),
      5,
      new Map(),
      new Set(),
      familyContext,
      false, // sin deload
      [],
    )

    expect(result.familyId).toBe(FAMILY_ID)
    expect(result.peldanoLevel).toBe(4)
  })
})

// ---------------------------------------------------------------------------
// (e) REGRESIÓN: la fase del mesociclo llega al planificador como lo que es
//
// Bug (route.ts:360): se pasaba training_phases.code EN ESPAÑOL casteado a la
// unión en inglés de WorkoutSelectorInput["phase"]. mapToWeekPlannerPhase no
// reconocía "especifico"/"pico"/"descarga"/… y caía al `?? "base"`, así que
// TODO mesociclo no-base se planificaba como base. No había ningún test que
// cubriera la cadena código-de-BD → meta-fase → week-planner.
// ---------------------------------------------------------------------------

describe("(e) fase del mesociclo: español (BD) → motor → week-planner", () => {
  /** Cadena REAL de producción: lo que hacen route.ts + workout-selector.ts. */
  function planWeekPhaseForDbCode(dbCode: string | null | undefined) {
    return mapToWeekPlannerPhase(motorPhaseFromTrainingPhaseCode(dbCode))
  }

  it("cada training_phases.code llega al planificador como su fase, no como base", () => {
    const chain = {
      base: planWeekPhaseForDbCode("base"),
      especifico: planWeekPhaseForDbCode("especifico"),
      pico: planWeekPhaseForDbCode("pico"),
      descarga: planWeekPhaseForDbCode("descarga"),
      transicion: planWeekPhaseForDbCode("transicion"),
      mantenimiento: planWeekPhaseForDbCode("mantenimiento"),
    }

    expect(chain).toEqual({
      base: "base",
      especifico: "build",
      pico: "peak",
      descarga: "peak",      // taper → semana reducida de pico
      transicion: "base",    // recovery → volumen bajo
      mantenimiento: "base", // bloque de sostenimiento
    })
  })

  it("las fases de calidad NO colapsan a base (el bug concreto)", () => {
    // Con el bug, estas tres devolvían "base" y la semana salía sin calidad.
    expect(planWeekPhaseForDbCode("especifico")).not.toBe("base")
    expect(planWeekPhaseForDbCode("pico")).not.toBe("base")
    expect(planWeekPhaseForDbCode("descarga")).not.toBe("base")
  })

  it("mapToWeekPlannerPhase cubre las 6 meta-fases sin fallback silencioso", () => {
    const collapsed: Record<MotorPhase, string> = {
      base: mapToWeekPlannerPhase("base"),
      build: mapToWeekPlannerPhase("build"),
      peak: mapToWeekPlannerPhase("peak"),
      race: mapToWeekPlannerPhase("race"),
      taper: mapToWeekPlannerPhase("taper"),
      recovery: mapToWeekPlannerPhase("recovery"),
    }

    expect(collapsed).toEqual({
      base: "base",
      build: "build",
      peak: "peak",
      race: "race",
      taper: "peak",
      recovery: "base",
    })
  })

  it("un código desconocido sí cae a base (fallback seguro, y solo ahí)", () => {
    expect(planWeekPhaseForDbCode("fase_inventada")).toBe("base")
    expect(planWeekPhaseForDbCode(null)).toBe("base")
  })
})

// ---------------------------------------------------------------------------
// (f) BUG 1 — el factor de disciplina del ECO se aplica (natación ×0.75, bici ×0.50)
//
// Antes, cada slot llegaba con discipline=null: assignDisciplines(slots, undefined)
// asignaba null a todo, así que ECO_DISCIPLINE_FACTOR[null] ?? 1.0 aplicaba factor
// de carrera (1.0) a natación y ciclismo — el ECO quedaba uniforme e inservible por
// disciplina. El fix propaga la disciplina real desde planWeekStructure hasta el
// cálculo del ECO. Aquí se pinnea de punta a punta:
//   1) planWeekStructure con disciplines=[disc] etiqueta los slots con esa disciplina.
//   2) selectSlot preserva slot.discipline en SelectedSlot.disciplineCode.
//   3) weeklyEcoLoad aplica el factor correcto por disciplina.
// ---------------------------------------------------------------------------

describe("(f) BUG 1 — factor de disciplina del ECO: natación ×0.75, ciclismo ×0.50", () => {
  /** 1 hora continua en Z2 (valor de zona Z2 = 2). */
  const oneHourZ2: WorkoutStructure = {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 3600 }],
  }

  it("planWeekStructure con una disciplina etiqueta TODOS los slots activos con ella", () => {
    const plan = planWeekStructure({
      methodology_code: "polarized_80_20",
      phase_code: "base",
      target_tss: null,
      tss_min: 0,
      tss_max: 999,
      zone_targets: [],
      available_days: [1, 2, 3, 4, 5, 6, 7],
      athlete_weekly_hours: 8,
      disciplines: ["natacion"],
    })
    const active = plan.slots.filter((s) => s.session_type !== "rest")
    expect(active.length).toBeGreaterThan(0)
    // Antes del fix, sin `disciplines`, todos estos serían null.
    for (const s of active) {
      expect(s.discipline).toBe("natacion")
    }
  })

  it("selectSlot preserva la disciplina del slot en SelectedSlot.disciplineCode", async () => {
    const slotNat = makeSlot({ discipline: "natacion", primary_zone: "Z2", session_type: "endurance" })
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "natacion", zone_code: "Z2", level_n: 3 }),
    ]
    const result = await selectSlot(
      slotNat, catalog, new Set(), 5, new Map(), new Set(),
      { progressByFamily: new Map() }, false, [],
    )
    expect(result.disciplineCode).toBe("natacion")
  })

  it("weeklyEcoLoad aplica ×0.75 a natación y ×0.50 a ciclismo (mismo tiempo/zona, ECO distinto)", () => {
    // Dos slots idénticos salvo la disciplina: 1h Z2. Valor de zona Z2 = 2.
    // Carrera (referencia): 60 min × 2 × 1.00 = 120 ECO.
    // Natación:             60 min × 2 × 0.75 =  90 ECO.
    // Ciclismo:             60 min × 2 × 0.50 =  60 ECO.
    const mkSlot = (disc: string): {
      structure: WorkoutStructure | null
      disciplineCode: string | null
      fallbackZone: string
      plannedDurationSeconds: number
    } => ({
      structure: oneHourZ2,
      disciplineCode: disc,
      fallbackZone: "Z2",
      plannedDurationSeconds: 3600,
    })

    const eco = weeklyEcoLoad([
      mkSlot("carrera"),
      mkSlot("natacion"),
      mkSlot("ciclismo"),
    ])

    expect(eco.byDiscipline["carrera"]).toBe(120)
    expect(eco.byDiscipline["natacion"]).toBe(90)
    expect(eco.byDiscipline["ciclismo"]).toBe(60)
    // El ECO NO es uniforme por disciplina (el bug hacía que las tres salieran 120).
    expect(eco.byDiscipline["natacion"]).not.toBe(eco.byDiscipline["carrera"])
    expect(eco.byDiscipline["ciclismo"]).not.toBe(eco.byDiscipline["carrera"])
  })

  it("regresión del bug: con disciplina null el factor colapsa a 1.0 (lo que producía el bug)", () => {
    // Documenta el comportamiento erróneo previo: sin disciplina, todo pesa como carrera.
    const nullDiscEco = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: null, fallbackZone: "Z2", plannedDurationSeconds: 3600 },
    ])
    const carreraEco = weeklyEcoLoad([
      { structure: oneHourZ2, disciplineCode: "carrera", fallbackZone: "Z2", plannedDurationSeconds: 3600 },
    ])
    // null → factor 1.0 → mismo ECO que carrera. Por eso natación/ciclismo con null
    // quedaban inflados. El fix (disciplina real en el slot) evita este colapso.
    expect(nullDiscEco.totalEco).toBe(carreraEco.totalEco)
  })
})

// ---------------------------------------------------------------------------
// (g) BRICK — el slot 'brick' resuelve DOS patas (bici + carrera)
//
// La ÚLTIMA MILLA del brick: cuando el slot es 'brick', el selector no elige un
// único main mono-disciplina — resuelve DOS (bici líder + carrera) con la misma
// zona del slot, y los expone en SelectedSlot.brickLegs para que el loop de
// tools.ts construya la sesión brick real vía createBrickSessionFromMains.
//
// Degradación con gracia: si falta catálogo para UNA de las dos patas, brickLegs
// queda undefined (el slot se trata como mono-disciplina normal vía workoutId)
// y se emite un warning; nunca crashea.
// ---------------------------------------------------------------------------

describe("(g) BRICK — el slot 'brick' resuelve dos patas (bici + carrera)", () => {
  function makeBrickCatalog(): CatalogWorkout[] {
    return [
      makeWorkout({ id: 501, block_id: 501, discipline_code: "ciclismo", zone_code: "Z2", level_n: 3 }),
      makeWorkout({ id: 502, block_id: 502, discipline_code: "carrera", zone_code: "Z2", level_n: 3 }),
    ]
  }

  it("un slot brick devuelve brickLegs con bici (líder) + carrera, en ese orden", async () => {
    const slot = makeSlot({ session_type: "brick", discipline: "ciclismo", primary_zone: "Z2" })
    const warnings: string[] = []

    const result = await selectSlot(
      slot,
      makeBrickCatalog(),
      new Set(),
      5,
      new Map(),
      new Set(),
      { progressByFamily: new Map() },
      false,
      warnings,
    )

    expect(result.brickLegs).toBeDefined()
    expect(result.brickLegs).toHaveLength(2)
    expect(result.brickLegs![0].disciplineCode).toBe("ciclismo")
    expect(result.brickLegs![0].workoutId).toBe(501)
    expect(result.brickLegs![1].disciplineCode).toBe("carrera")
    expect(result.brickLegs![1].workoutId).toBe(502)
    // La cabecera del slot sigue siendo la del líder (bici) para icono/listado.
    expect(result.disciplineCode).toBe("ciclismo")
    // El workoutId líder también se puebla (compat con el resto del pipeline).
    expect(result.workoutId).toBe(501)
  })

  it("degrada a mono-disciplina si falta catálogo de carrera (solo el líder, con warning)", async () => {
    // Catálogo SIN carrera: la 2ª pata no resuelve.
    const catalogSinCarrera: CatalogWorkout[] = [
      makeWorkout({ id: 501, block_id: 501, discipline_code: "ciclismo", zone_code: "Z2", level_n: 3 }),
    ]
    const slot = makeSlot({ session_type: "brick", discipline: "ciclismo", primary_zone: "Z2" })
    const warnings: string[] = []

    const result = await selectSlot(
      slot,
      catalogSinCarrera,
      new Set(),
      5,
      new Map(),
      new Set(),
      { progressByFamily: new Map() },
      false,
      warnings,
    )

    // Sin 2ª pata → no hay brickLegs; el slot es un mono-disciplina normal.
    expect(result.brickLegs).toBeUndefined()
    expect(result.workoutId).toBe(501)
    expect(warnings.some((w) => w.startsWith("brick_degraded_mono:missing_second_leg"))).toBe(true)
  })

  it("un slot NORMAL (no brick) nunca puebla brickLegs (sin regresión)", async () => {
    const slot = makeSlot({ session_type: "endurance", discipline: "ciclismo", primary_zone: "Z2" })
    const warnings: string[] = []

    const result = await selectSlot(
      slot,
      makeBrickCatalog(),
      new Set(),
      5,
      new Map(),
      new Set(),
      { progressByFamily: new Map() },
      false,
      warnings,
    )

    expect(result.brickLegs).toBeUndefined()
    expect(result.workoutId).toBe(501)
    expect(result.disciplineCode).toBe("ciclismo")
  })
})
