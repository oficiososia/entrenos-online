import { describe, expect, it } from "vitest"

import { formatDuration, formatVolume } from "@/lib/format"
import { medidaDeTarjeta } from "@/lib/workouts/medida-de-tarjeta"

// Un hueco REAL de Adarraga: 3000 m pedidos y 44'42" de TrainingPeaks.
const TEXTO = `Natación\n6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`

describe("medidaDeTarjeta", () => {
  it("natación: los metros que fija, aunque traiga tiempo", () => {
    expect(medidaDeTarjeta({ disciplina: "natacion", segundos: 2682, metros: null, distanciaPlan: 3000, texto: TEXTO })).toBe(formatVolume(3000))
    expect(medidaDeTarjeta({ disciplina: "natacion", segundos: null, metros: 3975 })).toBe(formatVolume(3975))
  })

  it("natación sin metros escritos: los que mide el lector en su texto (sin la cabecera)", () => {
    expect(medidaDeTarjeta({ disciplina: "natacion", segundos: 2682, metros: null, texto: TEXTO })).toBe(formatVolume(3000))
  })

  it("natación sin metros ni texto legible: el tiempo", () => {
    expect(medidaDeTarjeta({ disciplina: "natacion", segundos: 2682, metros: null, texto: "técnica libre" })).toBe(formatDuration(2682))
    // Un «1 m» de catálogo sin rellenar no son metros.
    expect(medidaDeTarjeta({ disciplina: "natacion", segundos: 1800, metros: 1 })).toBe(formatDuration(1800))
  })

  it("las demás disciplinas, como siempre: los metros del bloque si los fija, si no el tiempo", () => {
    expect(medidaDeTarjeta({ disciplina: "carrera", segundos: 3600, metros: null, texto: "Carrera\n20'Z1 4x4'Z4/2' 10'Z1" })).toBe(formatDuration(3600))
    // La distancia del plan no cambia la carrera a metros: sigue con el tiempo.
    expect(medidaDeTarjeta({ disciplina: "carrera", segundos: 3600, metros: null, distanciaPlan: 10000 })).toBe(formatDuration(3600))
    expect(medidaDeTarjeta({ disciplina: "ciclismo", segundos: null, metros: null })).toBeNull()
  })
})
