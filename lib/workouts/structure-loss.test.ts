import { describe, it, expect } from "vitest"

import { medirEstructura, perdidaAlGuardar, desfaseNotacion,
  mismaEstructura,
} from "@/lib/workouts/structure-loss"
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

/* -------------------------------------------------------------------------- */
/* desfaseNotacion — ¿el texto y la estructura dicen lo mismo?                 */
/* -------------------------------------------------------------------------- */

describe("desfaseNotacion", () => {
  it("el caso real de la propagación: el texto dice 170' y la estructura 85'", () => {
    // ciclismo Z2 · desarrollo_generico · ancla N10 → N1. La propagación
    // escribía la notación `170' continuo Z2` del ancla al lado de la
    // estructura ya escalada a 5.100 s.
    const texto170 = st({ type: "interval", duration_s: 170 * 60, target: { zone: "Z2" } })
    const estructura85 = st({ type: "interval", duration_s: 85 * 60, target: { zone: "Z2" } })
    const d = desfaseNotacion(texto170, estructura85)
    expect(d).not.toBeNull()
    expect(d!.segundos).toBe(85 * 60)
    expect(d!.resumen).toBe("Tu texto dice 2 h 50 min y la estructura, 1 h 25 min.")
  })

  it("el caso del informe: 3.000 m de texto contra 1.500 m de estructura", () => {
    const d = desfaseNotacion(
      st({ type: "interval", distance_m: 3000, target: { zone: "Z1" } }),
      st({ type: "interval", distance_m: 1500, target: { zone: "Z1" } }),
    )
    expect(d!.metros).toBe(1500)
    expect(d!.resumen).toBe("Tu texto dice 3.000 m y la estructura, 1.500 m.")
  })

  it("CRECER también miente: `perdidaAlGuardar` lo deja pasar y esto no", () => {
    // Ésta es LA diferencia entre los dos frenos. El de guardado solo mira si se
    // encoge, así que un texto de 1.500 m al lado de una estructura de 3.000 no
    // le dispara. Aquí sí: contradecirse es simétrico.
    const textoCorto = st({ type: "interval", distance_m: 1500, target: { zone: "Z1" } })
    const estructuraLarga = st({ type: "interval", distance_m: 3000, target: { zone: "Z1" } })
    expect(perdidaAlGuardar(textoCorto, estructuraLarga)).toBeNull()
    const d = desfaseNotacion(textoCorto, estructuraLarga)
    expect(d).not.toBeNull()
    expect(d!.metros).toBe(-1500) // negativo: el texto dice de MENOS
    expect(d!.razones.some((r) => r.includes("de menos"))).toBe(true)
  })

  it("una serie menos también es un desfase (mecánica (a) de su doctrina)", () => {
    // `10x400Z4` → `9x400Z4`: la estructura pierde una serie; el texto sigue
    // diciendo diez.
    const serie = (reps: number) =>
      st({
        type: "repeat",
        reps,
        children: [{ type: "interval", distance_m: 400, target: { zone: "Z4" } }],
      })
    const d = desfaseNotacion(serie(10), serie(9))
    expect(d!.series).toBe(1)
    expect(d!.metros).toBe(400)
  })

  it("cuando las dos dicen lo mismo devuelve null — el texto del ancla SÍ vale", () => {
    // Pasa de verdad: la cuantización funde niveles contiguos y el nivel
    // derivado sale con la misma dosis que el ancla. Ahí la notación del ancla
    // sigue siendo cierta y se puede copiar.
    const a = st({ type: "interval", distance_m: 1500, target: { zone: "Z1" } })
    const b = st({ type: "interval", distance_m: 1500, target: { zone: "Z1" } })
    expect(desfaseNotacion(a, b)).toBeNull()
  })

  it("es inmune al orden de las claves (Postgres reordena el jsonb al guardar)", () => {
    // Comparar objetos daba un 41 % de falsos positivos por esto. Se comparan
    // MEDIDAS, así que dos estructuras iguales con las claves en otro orden no
    // producen desfase.
    const original = st({ type: "interval", distance_m: 400, target: { zone: "Z4" }, stroke: "crol" })
    const reordenada = st(
      JSON.parse(
        JSON.stringify({ stroke: "crol", target: { zone: "Z4" }, distance_m: 400, type: "interval" }),
      ),
    )
    expect(desfaseNotacion(original, reordenada)).toBeNull()
  })

  it("no confunde el ruido de coma flotante con un desfase", () => {
    const a = st({ type: "interval", distance_m: 480.00000000000006, target: { zone: "Z2" } })
    const b = st({ type: "interval", distance_m: 480, target: { zone: "Z2" } })
    expect(desfaseNotacion(a, b)).toBeNull()
  })

  it("una estructura vacía al lado de un texto lleno es el desfase máximo", () => {
    const d = desfaseNotacion(st({ type: "interval", distance_m: 2000, target: { zone: "Z1" } }), null)
    expect(d!.metros).toBe(2000)
    expect(d!.pasos).toBe(1)
  })

  it("dos vacíos no se contradicen", () => {
    expect(desfaseNotacion(null, null)).toBeNull()
  })
})

describe("mismaEstructura", () => {
  it("el orden de claves de Postgres NO es un cambio", () => {
    // Postgres devuelve el jsonb con SU orden. Comparar con JSON.stringify a
    // secas decia que las 3.416 filas del catalogo habian cambiado.
    const a = { version: 1, steps: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }] } as unknown as WorkoutStructure
    const b = { steps: [{ target: { zone: "Z6" }, distance_m: 100, type: "interval" }], version: 1 } as unknown as WorkoutStructure
    expect(mismaEstructura(a, b)).toBe(true)
  })

  it("una clave con undefined no cuenta: nunca llega a la columna", () => {
    const a = st({ type: "interval", distance_m: 100, target: { zone: "Z6" }, stroke: undefined })
    const b = st({ type: "interval", distance_m: 100, target: { zone: "Z6" } })
    expect(mismaEstructura(a, b)).toBe(true)
  })

  it("perder el estilo SI es una estructura distinta, aunque no sea una perdida", () => {
    // Es justo el hueco que `perdidaAlGuardar` deja abierto a proposito: mismo
    // volumen, misma forma, y aun asi no es lo mismo.
    const conEstilo = st({ type: "interval", distance_m: 400, target: { zone: "Z2" }, stroke: "espalda" })
    const pelado = st({ type: "interval", distance_m: 400, target: { zone: "Z2" } })
    expect(perdidaAlGuardar(conEstilo, pelado)).toBeNull()
    expect(mismaEstructura(conEstilo, pelado)).toBe(false)
  })

  it("dos ausencias son la misma cosa", () => {
    expect(mismaEstructura(null, null)).toBe(true)
    expect(mismaEstructura(null, undefined)).toBe(true)
    expect(mismaEstructura(null, st({ type: "interval", distance_m: 100 }))).toBe(false)
  })

  it("el orden de los PASOS si importa: no es lo mismo calentar antes que despues", () => {
    const a = st({ type: "interval", distance_m: 100, target: { zone: "Z6" } }, { type: "rest", duration_s: 60 })
    const b = st({ type: "rest", duration_s: 60 }, { type: "interval", distance_m: 100, target: { zone: "Z6" } })
    expect(mismaEstructura(a, b)).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* Calificadores: sus palabras cuentan igual estén en `note` o en `modifier`  */
/* -------------------------------------------------------------------------- */

describe("riqueza: modificador y potencia", () => {
  it("cuenta el `target.modifier`, que antes era invisible", () => {
    const m = medirEstructura(
      st({ type: "interval", duration_s: 30, target: { zone: "Z7", modifier: "al 100%" } }),
    )
    expect(m.conModificador).toBe(1)
  })

  it("cuenta la potencia también en los DOS extremos de una rampa", () => {
    const m = medirEstructura(
      st({
        type: "ramp",
        ramp_from: { zone: "Z3", metric: "power" },
        ramp_to: { zone: "Z6", metric: "power" },
        duration_s: 480,
      }),
    )
    expect(m.conPotencia).toBe(2)
  })

  it("una nota que pasa a ser MODIFICADOR no es una pérdida", () => {
    // `structure.ts` dice que «de pie» vive en `modifier`; releer un `note`
    // viejo y devolverlo ahí es ponerlo en su sitio, no perderlo. Medido:
    // 133 de las 214 «notas perdidas» del catálogo eran exactamente esto.
    const conNota = st({ type: "interval", duration_s: 10, target: { zone: "Z7" }, note: "de pie" })
    const conModificador = st({
      type: "interval",
      duration_s: 10,
      target: { zone: "Z7", modifier: "de pie" },
    })
    expect(perdidaAlGuardar(conNota, conModificador)).toBeNull()
  })

  it("pero si la palabra desaparece de los DOS slots, se dice", () => {
    const antes = st(
      { type: "interval", duration_s: 10, target: { zone: "Z7" }, note: "de pie" },
      { type: "interval", duration_s: 30, target: { zone: "Z7" } },
    )
    const despues = st(
      { type: "interval", duration_s: 10, target: { zone: "Z7" } },
      { type: "interval", duration_s: 20, target: { zone: "Z7" } },
    )
    const p = perdidaAlGuardar(antes, despues)
    expect(p?.razones).toContain("1 de notas menos")
  })

  it("la riqueza SIGUE sin bloquear por sí sola", () => {
    // Medido el 2026-08-29: bloquear por riqueza dispararía 73 avisos nuevos
    // en su catálogo, de los que 65 (89%) serían falsos — el texto está en
    // `target.modifier` o en la capa de `executionNotes`.
    const antes = st({ type: "interval", distance_m: 400, target: { zone: "Z1" }, note: "remadas/técnica/nado" })
    const despues = st({ type: "interval", distance_m: 400, target: { zone: "Z1" } })
    expect(perdidaAlGuardar(antes, despues)).toBeNull()
  })
})
