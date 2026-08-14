import { describe, it, expect } from "vitest"

import { medirEstructura, perdidaAlGuardar } from "@/lib/workouts/structure-loss"
import type { WorkoutStructure } from "@/lib/workouts/structure"

const st = (...steps: WorkoutStructure["steps"]): WorkoutStructure => ({
  version: 1,
  steps,
})

/** 3x(3x75 Z8 + 600 Z1) — la fila #565 real, 2.475 m. */
const LAS_SIETE_FILAS: WorkoutStructure = st(
  {
    type: "repeat",
    reps: 3,
    children: [
      { type: "repeat", reps: 3, children: [{ type: "interval", distance_m: 75, target: { zone: "Z8" }, send_off_s: 165 }] },
      { type: "interval", distance_m: 600, target: { zone: "Z1" }, note: "remadas/técnica/nado" },
    ],
  },
)

describe("medirEstructura", () => {
  it("aplica las repeticiones anidadas al volumen y a las series", () => {
    const m = medirEstructura(LAS_SIETE_FILAS)
    expect(m.metros).toBe(3 * (3 * 75 + 600)) // 2475
    expect(m.series).toBe(3 * 3 + 3) // 12
    expect(m.pasos).toBe(2) // dos nodos hoja distintos en el árbol
  })

  it("una estructura ausente mide cero, no explota", () => {
    expect(medirEstructura(null).metros).toBe(0)
    expect(medirEstructura(undefined).series).toBe(0)
    expect(medirEstructura({ version: 1, steps: [] }).pasos).toBe(0)
  })

  it("NO cuenta la distancia de los descansos como volumen", () => {
    // El parser metía `distance_m: 1` de relleno en los descansos abiertos.
    // Contarlo haría saltar la alarma por un metro de residuo.
    const conRelleno = st(
      { type: "interval", distance_m: 400, target: { zone: "Z4" } },
      { type: "rest", distance_m: 1 },
    )
    const sinRelleno = st(
      { type: "interval", distance_m: 400, target: { zone: "Z4" } },
      { type: "rest", duration_s: 60 },
    )
    expect(medirEstructura(conRelleno).metros).toBe(400)
    expect(perdidaAlGuardar(conRelleno, sinRelleno)).toBeNull()
  })
})

describe("perdidaAlGuardar", () => {
  it("el caso que disparó todo: el parser lee menos de lo que había guardado", () => {
    // 10.950 m guardados, 4.350 leídos → 6.600 m que nadie iba a echar en falta.
    const guardado = st({ type: "interval", distance_m: 10950, target: { zone: "Z1" } })
    const releido = st({ type: "interval", distance_m: 4350, target: { zone: "Z1" } })
    const p = perdidaAlGuardar(guardado, releido)
    expect(p).not.toBeNull()
    expect(p!.metros).toBe(6600)
    expect(p!.resumen).toContain("6.600 m")
  })

  it("el parser que no entiende nada borra el entreno entero", () => {
    const p = perdidaAlGuardar(LAS_SIETE_FILAS, null)
    expect(p).not.toBeNull()
    expect(p!.metros).toBe(2475)
    expect(p!.series).toBe(12)
    expect(p!.pasos).toBe(2)
  })

  it("no se mete cuando la estructura nueva es igual o más rica", () => {
    expect(perdidaAlGuardar(LAS_SIETE_FILAS, LAS_SIETE_FILAS)).toBeNull()
    // Mismo árbol con un peldaño MÁS: más metros, más series, más pasos.
    const masRico = st(
      ...LAS_SIETE_FILAS.steps,
      { type: "interval", distance_m: 200, target: { zone: "Z1" } },
    )
    expect(perdidaAlGuardar(LAS_SIETE_FILAS, masRico)).toBeNull()
  })

  it("una celda vacía no tiene nada que perder", () => {
    expect(perdidaAlGuardar(null, LAS_SIETE_FILAS)).toBeNull()
    expect(perdidaAlGuardar({ version: 1, steps: [] }, null)).toBeNull()
  })

  it("detecta la pérdida de SERIES aunque los metros cuadren", () => {
    // 4x100 = 400 m; 1x400 = 400 m. Mismo volumen, otro entreno.
    const series = st({ type: "repeat", reps: 4, children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }] })
    const continuo = st({ type: "interval", distance_m: 400, target: { zone: "Z6" } })
    const p = perdidaAlGuardar(series, continuo)
    expect(p).not.toBeNull()
    expect(p!.metros).toBe(0)
    expect(p!.series).toBe(3)
    expect(p!.resumen).toContain("3 series")
  })

  it("detecta la pérdida de TIEMPO en los entrenos que no van por metros", () => {
    const antes = st(
      { type: "interval", duration_s: 600, target: { zone: "Z4" } },
      { type: "interval", duration_s: 300, target: { zone: "Z5" } },
    )
    const despues = st({ type: "interval", duration_s: 600, target: { zone: "Z4" } })
    const p = perdidaAlGuardar(antes, despues)
    expect(p!.segundos).toBe(300)
    expect(p!.resumen).toContain("5 min")
  })

  it("detecta que se pierden DESCANSOS aunque el esfuerzo cuadre", () => {
    const antes = st(
      { type: "interval", distance_m: 400, target: { zone: "Z4" } },
      { type: "rest", duration_s: 60 },
    )
    const despues = st({ type: "interval", distance_m: 400, target: { zone: "Z4" } })
    const p = perdidaAlGuardar(antes, despues)
    expect(p).not.toBeNull()
    expect(p!.descansos).toBe(1)
  })

  it("la riqueza se REPORTA pero no bloquea por sí sola", () => {
    // Mismo volumen y misma forma; solo se pierden estilo y material.
    const conMetadatos = st({ type: "interval", distance_m: 400, target: { zone: "Z2" }, stroke: "espalda", equipment: ["palas"] })
    const pelado = st({ type: "interval", distance_m: 400, target: { zone: "Z2" } })
    expect(perdidaAlGuardar(conMetadatos, pelado)).toBeNull()
  })

  it("cuando SÍ bloquea, la riqueza perdida entra en el mensaje", () => {
    const antes = st(
      { type: "interval", distance_m: 400, target: { zone: "Z2" }, stroke: "espalda" },
      { type: "interval", distance_m: 200, target: { zone: "Z4" } },
    )
    const despues = st({ type: "interval", distance_m: 400, target: { zone: "Z2" } })
    const p = perdidaAlGuardar(antes, despues)
    expect(p!.razones.some((r) => r.includes("estilo"))).toBe(true)
  })

  it("el mensaje lleva el número: 'puede perderse información' no es accionable", () => {
    const antes = st({ type: "interval", distance_m: 10950, target: { zone: "Z1" } })
    const p = perdidaAlGuardar(antes, st({ type: "interval", distance_m: 4350, target: { zone: "Z1" } }))
    expect(p!.resumen).toMatch(/^Se perderían 6\.600 m de entreno/)
  })

  it("no confunde el ruido de coma flotante con una pérdida", () => {
    const antes = st({ type: "interval", distance_m: 100.0000000001, target: { zone: "Z2" } })
    const despues = st({ type: "interval", distance_m: 100, target: { zone: "Z2" } })
    expect(perdidaAlGuardar(antes, despues)).toBeNull()
  })

  it("las rampas cuentan como esfuerzo, no se caen de la medida", () => {
    const antes = st({ type: "ramp", duration_s: 900, ramp_from: { zone: "Z4" }, ramp_to: { zone: "Z5" } })
    const p = perdidaAlGuardar(antes, null)
    expect(p!.segundos).toBe(900)
    expect(p!.pasos).toBe(1)
  })
})
