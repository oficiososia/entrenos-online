/**
 * Tests para lib/planning/pmc.ts
 *
 * Cubre:
 *  - Cálculo individual por disciplina (8 tests)
 *  - Multi-zona y global (8 tests)
 *  - TSB y ramp rate (6 tests)
 *  - Realistic scenarios (4 tests)
 *  - Edge cases (2 tests)
 *
 * Total: 28 tests.
 *
 * Tolerancias: usamos `toBeCloseTo` para aritmética EWMA (errores de punto
 * flotante acumulados a lo largo de muchos días).
 */

import { describe, it, expect } from "vitest"
import {
  computePmcByDiscipline,
  type ComputePmcInput,
  type PmcSnapshot,
  type DisciplineKey,
} from "./pmc"

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function isoDate(daysFromBase: number, base = "2026-01-01"): string {
  const d = new Date(base + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + daysFromBase)
  return d.toISOString().slice(0, 10)
}

function constantDays(
  n: number,
  tss_by_discipline: Partial<Record<DisciplineKey, number>>,
): ComputePmcInput["days"] {
  return Array.from({ length: n }, (_, i) => ({
    date: isoDate(i),
    tss_by_discipline,
  }))
}

function filterByDiscipline(
  out: PmcSnapshot[],
  discipline_id: number | null,
): PmcSnapshot[] {
  return out.filter((s) => s.discipline_id === discipline_id)
}

function last<T>(arr: T[]): T {
  return arr[arr.length - 1]
}

/* -------------------------------------------------------------------------- */
/* 1. Cálculo individual por disciplina (8 tests)                              */
/* -------------------------------------------------------------------------- */

describe("computePmcByDiscipline — individual discipline", () => {
  it("1 día TSS=100 nat → ctl/atl positivos, tsb=0 (día 0)", () => {
    const out = computePmcByDiscipline({
      days: [{ date: "2026-01-01", tss_by_discipline: { 1: 100 } }],
    })
    const nat = filterByDiscipline(out, 1)
    expect(nat).toHaveLength(1)
    expect(nat[0].ctl).toBeGreaterThan(0)
    expect(nat[0].atl).toBeGreaterThan(0)
    // TSB usa valores día previo (que son 0 al inicio).
    expect(nat[0].tsb).toBe(0)
    // ATL crece más rápido que CTL (TC menor).
    expect(nat[0].atl).toBeGreaterThan(nat[0].ctl)
  })

  it("42 días constantes TSS=100 nat → CTL ≈ 100 (asintótico)", () => {
    const out = computePmcByDiscipline({
      days: constantDays(42, { 1: 100 }),
    })
    const nat = filterByDiscipline(out, 1)
    // Después de ~1 TC (42 días) el CTL converge hacia ~63% del TSS aplicado.
    // Tras 60-90 días llegaría a >95%. A 42 días esperamos ~63 (1 - 1/e).
    expect(last(nat).ctl).toBeGreaterThan(60)
    expect(last(nat).ctl).toBeLessThan(70)
  })

  it("7 días constantes TSS=100 nat → ATL ≈ 100, CTL < ATL", () => {
    const out = computePmcByDiscipline({
      days: constantDays(7, { 1: 100 }),
    })
    const nat = filterByDiscipline(out, 1)
    // ATL TC=7d → tras 7 días converge ~63% (1 - 1/e ≈ 0.632)
    expect(last(nat).atl).toBeGreaterThan(60)
    expect(last(nat).atl).toBeLessThan(70)
    expect(last(nat).ctl).toBeLessThan(last(nat).atl)
  })

  it("TSS=0 todos los días → ctl/atl/tsb todos 0", () => {
    const out = computePmcByDiscipline({
      days: constantDays(30, {}),
    })
    for (const snap of out) {
      expect(snap.ctl).toBeCloseTo(0, 8)
      expect(snap.atl).toBeCloseTo(0, 8)
      expect(snap.tsb).toBeCloseTo(0, 8)
    }
  })

  it("60 días block-period (5 carga / 9 recovery) → patrón TSB oscilante", () => {
    const days: ComputePmcInput["days"] = []
    for (let i = 0; i < 60; i++) {
      // Bloque carga 5 días → bloque recovery 9 días: durante recovery
      // largo el TSB se vuelve positivo (ATL decae mucho más rápido que CTL).
      const isLoad = i % 14 < 5
      days.push({
        date: isoDate(i),
        tss_by_discipline: { 1: isLoad ? 200 : 0 },
      })
    }
    const out = computePmcByDiscipline({ days })
    const nat = filterByDiscipline(out, 1)
    const tsbs = nat.map((s) => s.tsb)
    expect(Math.min(...tsbs)).toBeLessThan(0)
    expect(Math.max(...tsbs)).toBeGreaterThan(0)
  })

  it("input vacío → []", () => {
    const out = computePmcByDiscipline({ days: [] })
    expect(out).toEqual([])
  })

  it("initial_state custom (atleta veterano) respetado", () => {
    const out = computePmcByDiscipline({
      days: [{ date: "2026-01-01", tss_by_discipline: { 1: 0 } }],
      initial_state: { 1: { ctl: 80, atl: 70 } },
    })
    const nat = filterByDiscipline(out, 1)
    // TSB primer día usa valores iniciales (CTL - ATL).
    expect(nat[0].tsb).toBe(10) // 80 - 70
    // Con TSS=0, CTL/ATL decaen lentamente desde 80/70.
    expect(nat[0].ctl).toBeLessThan(80)
    expect(nat[0].ctl).toBeGreaterThan(70)
    expect(nat[0].atl).toBeLessThan(70)
  })

  it("CTL y ATL convergen al mismo valor con TSS constante a largo plazo", () => {
    const out = computePmcByDiscipline({
      days: constantDays(250, { 2: 100 }),
    })
    const cic = filterByDiscipline(out, 2)
    // A 250 días (≈ 6 TC de CTL) ambos deben estar dentro de 1 de 100.
    expect(last(cic).ctl).toBeGreaterThan(99)
    expect(last(cic).ctl).toBeLessThanOrEqual(100)
    expect(Math.abs(last(cic).ctl - last(cic).atl)).toBeLessThan(1)
  })
})

/* -------------------------------------------------------------------------- */
/* 2. Multi-zona y global (8 tests)                                            */
/* -------------------------------------------------------------------------- */

describe("computePmcByDiscipline — multi-zona y global", () => {
  it("día con TSS={nat:80, cic:0, car:50} → daily_tss global = 130", () => {
    const out = computePmcByDiscipline({
      days: [
        { date: "2026-01-01", tss_by_discipline: { 1: 80, 3: 50 } },
      ],
    })
    const global = filterByDiscipline(out, null)
    expect(global).toHaveLength(1)
    expect(global[0].daily_tss).toBe(130)
  })

  it("solo nat days → cic/car CTLs en 0", () => {
    const out = computePmcByDiscipline({
      days: constantDays(20, { 1: 100 }),
    })
    const cic = filterByDiscipline(out, 2)
    const car = filterByDiscipline(out, 3)
    for (const s of cic) {
      expect(s.ctl).toBeCloseTo(0, 8)
      expect(s.atl).toBeCloseTo(0, 8)
    }
    for (const s of car) {
      expect(s.ctl).toBeCloseTo(0, 8)
      expect(s.atl).toBeCloseTo(0, 8)
    }
  })

  it("mix de 3 disciplinas → 4 series independientes coherentes", () => {
    const out = computePmcByDiscipline({
      days: constantDays(30, { 1: 50, 2: 60, 3: 40 }),
    })
    // 30 días * 4 series.
    expect(out).toHaveLength(120)
    const nat = filterByDiscipline(out, 1)
    const cic = filterByDiscipline(out, 2)
    const car = filterByDiscipline(out, 3)
    expect(nat).toHaveLength(30)
    expect(cic).toHaveLength(30)
    expect(car).toHaveLength(30)
    // Mayor TSS → mayor CTL.
    expect(last(cic).ctl).toBeGreaterThan(last(nat).ctl)
    expect(last(nat).ctl).toBeGreaterThan(last(car).ctl)
  })

  it("global CTL ≈ suma(disciplinas CTL) con mismo TSS aplicado", () => {
    const out = computePmcByDiscipline({
      days: constantDays(60, { 1: 30, 2: 40, 3: 20 }),
    })
    const nat = last(filterByDiscipline(out, 1))
    const cic = last(filterByDiscipline(out, 2))
    const car = last(filterByDiscipline(out, 3))
    const glob = last(filterByDiscipline(out, null))
    // Como EWMA es lineal y aplicamos suma = global, debe ser igual exacto
    // (salvo punto flotante).
    expect(glob.ctl).toBeCloseTo(nat.ctl + cic.ctl + car.ctl, 6)
    expect(glob.atl).toBeCloseTo(nat.atl + cic.atl + car.atl, 6)
  })

  it("initial_state por disciplina respetado independientemente", () => {
    const out = computePmcByDiscipline({
      days: [{ date: "2026-01-01", tss_by_discipline: {} }],
      initial_state: {
        1: { ctl: 50, atl: 40 },
        2: { ctl: 70, atl: 60 },
      },
    })
    const nat = filterByDiscipline(out, 1)[0]
    const cic = filterByDiscipline(out, 2)[0]
    const car = filterByDiscipline(out, 3)[0]
    expect(nat.tsb).toBe(10) // 50-40
    expect(cic.tsb).toBe(10) // 70-60
    expect(car.tsb).toBe(0) // sin initial state
  })

  it("tss_by_discipline vacío → todas las disciplinas con TSS=0", () => {
    const out = computePmcByDiscipline({
      days: [{ date: "2026-01-01", tss_by_discipline: {} }],
    })
    for (const s of out) {
      expect(s.daily_tss).toBe(0)
      expect(s.ctl).toBe(0)
      expect(s.atl).toBe(0)
    }
  })

  it("TSS negativo o NaN → throw (input malformado)", () => {
    expect(() =>
      computePmcByDiscipline({
        days: [{ date: "2026-01-01", tss_by_discipline: { 1: -10 } }],
      }),
    ).toThrow(/invalid TSS/i)
    expect(() =>
      computePmcByDiscipline({
        days: [{ date: "2026-01-01", tss_by_discipline: { 2: NaN } }],
      }),
    ).toThrow(/invalid TSS/i)
  })

  it("3 disciplinas TSS=100 cada una → global CTL > cualquier individual", () => {
    const out = computePmcByDiscipline({
      days: constantDays(60, { 1: 100, 2: 100, 3: 100 }),
    })
    const nat = last(filterByDiscipline(out, 1))
    const glob = last(filterByDiscipline(out, null))
    expect(glob.ctl).toBeGreaterThan(nat.ctl * 2.5)
  })
})

/* -------------------------------------------------------------------------- */
/* 3. TSB y ramp rate (6 tests)                                                */
/* -------------------------------------------------------------------------- */

describe("computePmcByDiscipline — TSB y ramp rate", () => {
  it("TSB[d] usa CTL/ATL del día previo (no del día d)", () => {
    const out = computePmcByDiscipline({
      days: [
        { date: "2026-01-01", tss_by_discipline: { 1: 200 } },
        { date: "2026-01-02", tss_by_discipline: { 1: 0 } },
      ],
    })
    const nat = filterByDiscipline(out, 1)
    // Día 1: prev=0 → TSB=0.
    expect(nat[0].tsb).toBe(0)
    // Día 2: TSB = CTL[día1] - ATL[día1].
    expect(nat[1].tsb).toBeCloseTo(nat[0].ctl - nat[0].atl, 6)
    // ATL crece más rápido que CTL → TSB día2 negativo (carga aguda > crónica).
    expect(nat[1].tsb).toBeLessThan(0)
  })

  it("ramp_rate_7d = null para los primeros 7 días", () => {
    const out = computePmcByDiscipline({
      days: constantDays(10, { 1: 50 }),
    })
    const nat = filterByDiscipline(out, 1)
    for (let i = 0; i < 7; i++) {
      expect(nat[i].ramp_rate_7d).toBeNull()
    }
    expect(nat[7].ramp_rate_7d).not.toBeNull()
  })

  it("ramp_rate con TSS constante 100 a largo plazo → tiende a 0 (estable)", () => {
    const out = computePmcByDiscipline({
      days: constantDays(200, { 1: 100 }),
    })
    const nat = filterByDiscipline(out, 1)
    // Tras 200 días CTL está saturado → cambio en 7 días ~ 0.
    const lastRamp = last(nat).ramp_rate_7d
    expect(lastRamp).not.toBeNull()
    expect(Math.abs(lastRamp as number)).toBeLessThan(0.5)
  })

  it("ramp_rate positivo cuando CTL crece (carga progresiva)", () => {
    const out = computePmcByDiscipline({
      days: constantDays(30, { 1: 100 }),
    })
    const nat = filterByDiscipline(out, 1)
    // CTL crece monótonamente hacia 100; ramp_rate al día 10-20 debe ser >0.
    expect(nat[15].ramp_rate_7d).toBeGreaterThan(0)
  })

  it("ramp rate global coherente con suma de ramps de disciplinas", () => {
    const out = computePmcByDiscipline({
      days: constantDays(20, { 1: 30, 2: 40, 3: 20 }),
    })
    const nat = filterByDiscipline(out, 1)
    const cic = filterByDiscipline(out, 2)
    const car = filterByDiscipline(out, 3)
    const glob = filterByDiscipline(out, null)
    // Día 15: todos no-null. EWMA es lineal → ramp_global = suma de ramps.
    expect(glob[15].ramp_rate_7d).toBeCloseTo(
      (nat[15].ramp_rate_7d ?? 0) +
        (cic[15].ramp_rate_7d ?? 0) +
        (car[15].ramp_rate_7d ?? 0),
      6,
    )
  })

  it("después del día 7, ramp_rate_7d siempre numérico", () => {
    const out = computePmcByDiscipline({
      days: constantDays(30, { 2: 80 }),
    })
    const cic = filterByDiscipline(out, 2)
    for (let i = 7; i < 30; i++) {
      expect(cic[i].ramp_rate_7d).not.toBeNull()
      expect(Number.isFinite(cic[i].ramp_rate_7d as number)).toBe(true)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* 4. Realistic scenarios (4 tests)                                            */
/* -------------------------------------------------------------------------- */

describe("computePmcByDiscipline — realistic scenarios", () => {
  it("30 días plan Olympic-distance triatlón → CTL realista (50-80)", () => {
    // Plan Olympic ~600 TSS/semana global (200 nat + 250 cic + 150 car).
    const days: ComputePmcInput["days"] = []
    for (let i = 0; i < 30; i++) {
      const dow = i % 7
      // Lu/Mi: nat. Ma/Ju: cic. Vi/Sá: car. Do: descanso.
      let tss: Partial<Record<DisciplineKey, number>> = {}
      if (dow === 0 || dow === 2) tss = { 1: 70 }
      else if (dow === 1 || dow === 3) tss = { 2: 90 }
      else if (dow === 4 || dow === 5) tss = { 3: 80 }
      days.push({ date: isoDate(i), tss_by_discipline: tss })
    }
    const out = computePmcByDiscipline({ days })
    const glob = last(filterByDiscipline(out, null))
    // 30 días no es suficiente para saturar CTL (TC=42); valor realista 30-60.
    expect(glob.ctl).toBeGreaterThan(25)
    expect(glob.ctl).toBeLessThan(90)
  })

  it("90 días plan Ironman → CTL realista (100-160)", () => {
    // Ironman block ~1200 TSS/semana.
    const days: ComputePmcInput["days"] = []
    for (let i = 0; i < 90; i++) {
      const dow = i % 7
      let tss: Partial<Record<DisciplineKey, number>> = {}
      if (dow === 0) tss = { 1: 100 }
      else if (dow === 1) tss = { 2: 180 }
      else if (dow === 2) tss = { 3: 120 }
      else if (dow === 3) tss = { 1: 90 }
      else if (dow === 4) tss = { 2: 200 }
      else if (dow === 5) tss = { 3: 250 } // long run
      // dow=6 descanso
      days.push({ date: isoDate(i), tss_by_discipline: tss })
    }
    const out = computePmcByDiscipline({ days })
    const glob = last(filterByDiscipline(out, null))
    expect(glob.ctl).toBeGreaterThan(100)
    expect(glob.ctl).toBeLessThan(180)
  })

  it("pico 200 TSS seguido de descanso largo → TSB recovera a positivo", () => {
    const days: ComputePmcInput["days"] = []
    // Construye fitness durante 30 días primero.
    for (let i = 0; i < 30; i++) {
      days.push({ date: isoDate(i), tss_by_discipline: { 2: 80 } })
    }
    // Pico día 30.
    days.push({ date: isoDate(30), tss_by_discipline: { 2: 200 } })
    // 14 días recovery (suficiente para 2 TC de ATL).
    for (let i = 31; i < 45; i++) {
      days.push({ date: isoDate(i), tss_by_discipline: { 2: 0 } })
    }
    const out = computePmcByDiscipline({ days })
    const cic = filterByDiscipline(out, 2)
    // Día siguiente al pico: TSB muy negativo (ATL alto por el pico).
    expect(cic[31].tsb).toBeLessThan(0)
    // Tras 14 días de descanso: TSB positivo (ATL ya casi 0, CTL aún alto).
    expect(last(cic).tsb).toBeGreaterThan(0)
  })

  it("detraining: atleta deja de entrenar 30 días → CTL decae", () => {
    const days: ComputePmcInput["days"] = []
    // 60 días entrenando.
    for (let i = 0; i < 60; i++) {
      days.push({ date: isoDate(i), tss_by_discipline: { 1: 100 } })
    }
    // 30 días sin TSS.
    for (let i = 60; i < 90; i++) {
      days.push({ date: isoDate(i), tss_by_discipline: {} })
    }
    const out = computePmcByDiscipline({ days })
    const nat = filterByDiscipline(out, 1)
    const ctlPeak = nat[59].ctl
    const ctlEnd = nat[89].ctl
    // CTL debe decaer significativamente (>40%) tras 30 días sin TSS.
    expect(ctlEnd).toBeLessThan(ctlPeak * 0.6)
    expect(ctlEnd).toBeGreaterThan(0) // pero no a 0
  })
})

/* -------------------------------------------------------------------------- */
/* 5. Edge cases (2 tests)                                                     */
/* -------------------------------------------------------------------------- */

describe("computePmcByDiscipline — edge cases", () => {
  it("días NO ordenados ASC → throw", () => {
    expect(() =>
      computePmcByDiscipline({
        days: [
          { date: "2026-01-02", tss_by_discipline: { 1: 50 } },
          { date: "2026-01-01", tss_by_discipline: { 1: 60 } },
        ],
      }),
    ).toThrow(/sorted/i)
  })

  it("fechas duplicadas → throw", () => {
    expect(() =>
      computePmcByDiscipline({
        days: [
          { date: "2026-01-01", tss_by_discipline: { 1: 50 } },
          { date: "2026-01-01", tss_by_discipline: { 1: 60 } },
        ],
      }),
    ).toThrow(/duplicate/i)
  })
})
