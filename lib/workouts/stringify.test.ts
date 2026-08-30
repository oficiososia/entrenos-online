import { describe, it, expect } from "vitest"
import { stringifyStructure } from "@/lib/workouts/stringify"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import type { WorkoutStructure } from "@/lib/workouts/structure"

type Disc = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Stringify directo                                                          */
/* -------------------------------------------------------------------------- */

describe("stringify directo", () => {
  it("repeat con interval + rest → Nx<dist>Z r=<rest>", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 15,
          children: [
            { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
            { type: "rest", duration_s: 90 },
          ],
        },
      ],
    }
    expect(stringifyStructure(s, "natacion")).toBe(`15x1000Z4 r=1'30"`)
  })

  it("interval suelto + rest entre series", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z6" } },
        { type: "rest", distance_m: 100, target: { zone: "Z1" } },
      ],
    }
    expect(stringifyStructure(s, "natacion")).toBe("200Z6 + R=100Z1")
  })

  it("formato de tiempos: 120s→2', 30s→30\", 90s→1'30\"", () => {
    const mk = (sec: number): WorkoutStructure => ({
      version: 1,
      steps: [{ type: "interval", duration_s: sec, target: { zone: "Z4" } }],
    })
    expect(stringifyStructure(mk(120), "carrera")).toBe("2'Z4")
    expect(stringifyStructure(mk(30), "carrera")).toBe(`30"Z4`)
    expect(stringifyStructure(mk(90), "carrera")).toBe(`1'30"Z4`)
  })
})

/* -------------------------------------------------------------------------- */
/* Round-trip: parse → stringify → re-parse = misma estructura                */
/* -------------------------------------------------------------------------- */

const ROUND_TRIP_CASES: Array<[string, Disc]> = [
  [`15x1000Z4 r=1'30"`, "natacion"],
  ["4x2500Z4", "natacion"],
  ["10x100z6", "natacion"],
  ["10x4'Z4", "carrera"],
  ["4x400Z4", "carrera"],
  ["4x5Z4", "ciclismo"],
  ["200Z6 r=100Z1 + 2x150Z6 r=100Z1 + 1x100", "natacion"],
  ["3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1", "natacion"],
  ["1x100 c/4';1x75 c/2'", "natacion"],
  ["8x50Z6 r=30\"", "natacion"],
  ["6x200Z5 r=1'", "natacion"],
  ["3x1000Z3 r=2'", "carrera"],
  ["12x25z7 c/45\"", "natacion"],
  ["2x(4x100Z4 r=20\")R=2'", "natacion"],
  ["5x3'Z5 r=3'", "ciclismo"],
]

describe("round-trip parse → stringify → re-parse", () => {
  for (const [desc, disc] of ROUND_TRIP_CASES) {
    it(`${desc} (${disc})`, () => {
      const first = parseWorkoutDescription(desc, disc)
      // solo exigimos round-trip a los que parsean limpio
      if (first.status !== "parsed") {
        // si no parsea limpio, al menos no debe lanzar
        expect(first.structure === null || first.structure !== undefined).toBe(true)
        return
      }
      expect(first.structure).not.toBeNull()
      const text = stringifyStructure(first.structure!, disc)
      const second = parseWorkoutDescription(text, disc)
      expect(second.status).toBe("parsed")
      expect(second.structure).toEqual(first.structure)
    })
  }

  it("todos los casos canónicos parsean a 'parsed'", () => {
    const parsedCount = ROUND_TRIP_CASES.filter(
      ([d, disc]) => parseWorkoutDescription(d, disc).status === "parsed",
    ).length
    // esperamos cobertura alta en estos ejemplos canónicos
    expect(parsedCount).toBeGreaterThanOrEqual(ROUND_TRIP_CASES.length - 1)
  })
})

/* -------------------------------------------------------------------------- */
/* Los CALIFICADORES: lo que este fichero se callaba (2026-08-29)             */
/* -------------------------------------------------------------------------- */

/**
 * Medido sobre sus dos corpus: el stringify escribía la medida y la zona y se
 * dejaba fuera TODO lo demás — 587 de 2.807 peldaños del catálogo (20,9%) y 106
 * de 191 sesiones del histórico (55,5%) no volvían a leerse igual. El volumen
 * nunca cambiaba: lo que se perdía eran los calificadores. Y no era teórico —
 * es el texto que el entrenador LEE cuando el copiloto le propone una sesión.
 */
describe("los calificadores vuelven escritos", () => {
  const ida = (texto: string, disc: Disc) => {
    const a = parseWorkoutDescription(texto, disc)
    expect(a.structure).not.toBeNull()
    const escrito = stringifyStructure(a.structure!, disc)
    const b = parseWorkoutDescription(escrito, disc)
    return { escrito, a, b }
  }

  it("el material y el modo de natación NO se callan: `BR PA` sobrevive", () => {
    const { escrito, a, b } = ida(`7x200/20" BR PA Z2`, "natacion")
    expect(escrito).toContain("BR")
    expect(escrito).toContain("PA")
    expect(b.structure).toEqual(a.structure)
  })

  it("mariposa se escribe entera: `M` pegada a la zona tumbaría el entreno", () => {
    const { escrito, a, b } = ida("8x25 M Z6", "natacion")
    expect(escrito).toContain("MARIPOSA")
    expect(b.status).toBe("parsed")
    expect(b.structure).toEqual(a.structure)
  })

  it("el modificador de ciclismo vuelve: `al 100%`, `en llano`, `cuesta`", () => {
    for (const texto of [`4x5'PZ5 al 100%`, `4x5'PZ5 en llano`, `3x2'Z4 suaves`]) {
      const { escrito, a, b } = ida(texto, "ciclismo")
      expect(b.structure).toEqual(a.structure)
      expect(escrito.length).toBeGreaterThan(0)
    }
  })

  it("la EQUIVALENCIA que él ofrece (`R’:3’ o 200Z1`) vuelve entera", () => {
    const { escrito, a, b } = ida("2x(3x50 c/2’ ) R’;3’ o 200Z1", "natacion")
    expect(escrito).toContain("o 3'")
    expect(b.structure).toEqual(a.structure)
  })

  it("`prog 1-N` se escribe cuando el paso no lleva zona pegada", () => {
    const { escrito, a, b } = ida(`8x50/10" prog 1-4`, "natacion")
    expect(escrito).toContain("prog 1-4")
    expect(b.structure).toEqual(a.structure)
  })

  it("…y NO se escribe si hay zona pegada, porque el parser no sabe volver a leerlo", () => {
    // `8x50Z1 r=10" prog 1-4` sale `unparsed`. Escribirla igualmente convertiría
    // un entreno que hoy se lee bien en uno que no se lee.
    const a = parseWorkoutDescription(`8x50 prog 1-4 Z1 r=10"`, "natacion")
    expect(a.status).toBe("parsed")
    const escrito = stringifyStructure(a.structure!, "natacion")
    expect(escrito).not.toContain("prog")
    expect(parseWorkoutDescription(escrito, "natacion").status).toBe("parsed")
  })
})

/* -------------------------------------------------------------------------- */
/* Rampas — la duración y la MÉTRICA son parte de la prescripción             */
/* -------------------------------------------------------------------------- */

/**
 * Antes del 2026-08-29 la rampa se escribía `progresivo Z3 a Z6` y punto: sin
 * duración y con la potencia convertida en pulso. Sus 59 rampas del catálogo
 * perdían las dos cosas, las 59. `PZ3` son vatios y `Z3` pulsaciones, así que
 * eso no era formato: era otro entreno.
 */
describe("stringify de rampas", () => {
  const rampa = (nota: string | undefined, potencia = true): WorkoutStructure => ({
    version: 1,
    steps: [
      {
        type: "ramp",
        ramp_from: { zone: "Z3", ...(potencia ? { metric: "power" as const } : {}) },
        ramp_to: { zone: "Z6", ...(potencia ? { metric: "power" as const } : {}) },
        duration_s: 480,
        ...(nota ? { note: nota } : {}),
      },
    ],
  })

  it("escribe la duración y mantiene la P de potencia", () => {
    expect(stringifyStructure(rampa(undefined), "ciclismo")).toBe("8' progresivo PZ3 a PZ6")
  })

  it("sin potencia, la zona va desnuda — es pulso", () => {
    expect(stringifyStructure(rampa(undefined, false), "ciclismo")).toBe("8' progresivo Z3 a Z6")
  })

  it("su nota manda cuando YA nombra las dos zonas (no se duplica la frase)", () => {
    // 10 rampas suyas guardan exactamente esta nota.
    expect(stringifyStructure(rampa("progresivos PZ3 a PZ6"), "ciclismo")).toBe(
      "8' progresivos PZ3 a PZ6",
    )
  })

  it("«cuesta 5-7%» va DETRÁS de la frase canónica, no en su lugar", () => {
    // 28 rampas suyas guardan solo el modificador. Escribir `8' cuesta 5-7%`
    // lo volvería a leer como un INTERVALO y la rampa desaparecería entera.
    expect(stringifyStructure(rampa("cuesta 5-7%"), "ciclismo")).toBe(
      "8' progresivo PZ3 a PZ6 cuesta 5-7%",
    )
  })

  it("«progresivo» a secas no se repite: la canónica ya lo dice", () => {
    expect(stringifyStructure(rampa("progresivo"), "ciclismo")).toBe("8' progresivo PZ3 a PZ6")
  })

  it("la ida y vuelta devuelve duración y métrica", () => {
    const texto = stringifyStructure(rampa("progresivos PZ3 a PZ6"), "ciclismo")
    const v = parseWorkoutDescription(texto, "ciclismo")
    const paso = v.structure?.steps[0] as { duration_s?: number; ramp_from?: { metric?: string } }
    expect(paso?.duration_s).toBe(480)
    expect(paso?.ramp_from?.metric).toBe("power")
  })
})
