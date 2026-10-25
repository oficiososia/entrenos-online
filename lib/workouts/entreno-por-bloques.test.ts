import { describe, expect, it } from "vitest"

import {
  bloquesDeEstructura,
  entrenoPorBloques,
  metrosLeidos,
  tiempoCorto,
  type Fila,
  type FilaGrupo,
  type FilaSerie,
} from "@/lib/workouts/entreno-por-bloques"

/**
 * Los textos son REALES: los huecos de natación del grupo Adarraga (25-oct),
 * tal y como vienen de TrainingPeaks, sin la cabecera «Natación».
 */
const NADO_1 = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`
const NADO_2 = `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x300/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10" PROG 1-3 2x300/10 MAT CRUZ`
const NADO_3 = `4x150/10" pa AL Z1 2x 8x75/10" 25Z1-25PN ESP-25Z1 8x25/10" PROG 1-4 -------- 2x 8x25/30" SUB OND 200z1 respc3/c5`
const NADO_4 = `2X 8x75/15" 1-Z1 1-M/BZ/ESP 400/20" TUBO pa 8x25/10" 1-PN OND 1-PN PROG 400/20" TUBO pa`

const series = (filas: readonly Fila[]) => filas.filter((f): f is FilaSerie => f.tipo === "serie")

describe("entrenoPorBloques — una fila por serie", () => {
  it("«6x100/10\" 75Z1-25DESC …»: cada serie con sus veces, su dosis, su descanso, sus piezas y su total", () => {
    const e = entrenoPorBloques(NADO_1, "natacion")!
    expect(e.entero).toBe(true)
    expect(e.total).toBe("3000 m")
    expect(e.secciones).toHaveLength(1)
    const [a, b, c, d] = series(e.secciones[0]!.filas)
    expect(a).toMatchObject({ veces: 6, dosis: "100", descanso: "10″", total: "600 m" })
    expect(a!.piezas.map((p) => [p.dosis, p.zona, p.nota])).toEqual([
      ["75", "Z1", null],
      ["25", null, "DESC"],
    ])
    expect(b).toMatchObject({ veces: 8, dosis: "100", etiquetas: ["aletas"], nota: "N1BZO", total: "800 m" })
    // «PROG 1-3 (Z1-Z2)»: de Z1 a Z2, en grupos de tres.
    expect(c).toMatchObject({ veces: 8, dosis: "50", zona: "Z1", zonaHasta: "Z2", etiquetas: ["prog 1-3"] })
    // «br pa tubo»: el material común sube a la fila. `br` es PULL (dictado 2026-10-25).
    expect(d!.etiquetas).toEqual(["pull", "palas", "tubo"])
    expect(d!.piezas.every((p) => p.etiquetas.length === 0)).toBe(true)
  })

  it("«2x 8x75…»: el bloque repetido sale anidado y la raya «--------» parte en dos secciones", () => {
    const e = entrenoPorBloques(NADO_3, "natacion")!
    expect(e.secciones).toHaveLength(2)
    // La segunda es una sola fila («2x …», 800 m): su total no se repite.
    expect(e.secciones.map((s) => s.total)).toEqual(["2200 m", null])
    expect(e.total).toBe("3000 m")
    const [primera, grupo] = e.secciones[0]!.filas as [FilaSerie, FilaGrupo]
    expect(primera).toMatchObject({ veces: 4, dosis: "150", zona: "Z1", etiquetas: ["palas", "aletas"] })
    expect(grupo.tipo).toBe("grupo")
    expect(grupo.veces).toBe(2)
    expect(grupo.total).toBe("1600 m")
    expect(series(grupo.filas).map((f) => [f.veces, f.dosis])).toEqual([
      [8, "75"],
      [8, "25"],
    ])
  })

  it("repeticiones que ALTERNAN («8x75/15\" 1-Z1 1-M/BZ/ESP») vuelven a ser 8 × 75", () => {
    const e = entrenoPorBloques(NADO_4, "natacion")!
    const grupo = e.secciones[0]!.filas[0] as FilaGrupo
    const [ocho, cuatrocientos, patada] = series(grupo.filas)
    expect(ocho).toMatchObject({ veces: 8, dosis: "75", descanso: "15″" })
    expect(ocho!.alternas!.map((a) => a.map((p) => p.dosis))).toEqual([["75"], ["25", "25", "25"]])
    // La pieza suelta se queda con su descanso («400/20″»).
    expect(cuatrocientos).toMatchObject({ veces: null, dosis: "400", descanso: "20″", etiquetas: ["tubo", "palas"] })
    expect(patada).toMatchObject({ veces: 8, dosis: "25", etiquetas: ["patada"] })
  })

  it("lee entero el texto de técnica de Adarraga", () => {
    const e = entrenoPorBloques(NADO_2, "natacion")!
    expect(e.entero).toBe(true)
    expect(e.total).toBe("2800 m")
    expect(series(e.secciones[0]!.filas)[3]).toMatchObject({ veces: 2, dosis: "300", nota: "MAT CRUZ" })
  })

  it("lo que el lector no lee sale TAL CUAL, en su sitio, y lo demás se maqueta", () => {
    const e = entrenoPorBloques("400 suave 8x50 con lo que salga y luego lo que te pida el cuerpo 200 Z1", "natacion")!
    expect(e.entero).toBe(false)
    const filas = e.secciones[0]!.filas
    expect(filas.map((f) => f.tipo)).toEqual(["serie", "texto", "serie"])
    expect(filas[1]).toEqual({ tipo: "texto", texto: "8x50 con lo que salga y luego lo que te pida el cuerpo" })
    // Sin leer entera no hay total: 600 m de 1000 sería mentir.
    expect(e.total).toBeNull()
  })

  it("una etiqueta «Calentamiento:» da nombre a su sección", () => {
    const e = entrenoPorBloques(`Calentamiento: 400 Z1 -------- Principal: 8x100/15" Z3`, "natacion")!
    expect(e.secciones.map((s) => s.titulo)).toEqual(["Calentamiento", "Principal"])
  })

  it("carrera y bici: el tiempo, con la recuperación dentro del total", () => {
    const e = entrenoPorBloques(`20'Z1 4x4'Z4/2' 10'Z1`, "carrera")!
    expect(series(e.secciones[0]!.filas).map((f) => [f.veces, f.dosis, f.descanso, f.zona, f.total])).toEqual([
      [null, "20′", null, "Z1", "20′"],
      [4, "4′", "2′", "Z4", "24′"],
      [null, "10′", null, "Z1", "10′"],
    ])
    expect(e.total).toBe("54′")
  })

  it("vacío o nada legible: null (se enseña el texto como siempre)", () => {
    expect(entrenoPorBloques("", "natacion")).toBeNull()
    expect(entrenoPorBloques("lo que te pida el cuerpo", "natacion")).toBeNull()
  })
})

describe("bloquesDeEstructura — el entreno del catálogo", () => {
  it("maqueta la estructura que ya trae, sin leer texto", () => {
    const e = bloquesDeEstructura(
      { version: 1, steps: [{ type: "repeat", reps: 5, children: [{ type: "interval", duration_s: 180, target: { zone: "Z5" } }, { type: "rest", duration_s: 120 }] }] },
      "ciclismo",
    )!
    expect(series(e.secciones[0]!.filas)[0]).toMatchObject({ veces: 5, dosis: "3′", descanso: "2′", zona: "Z5", total: "25′" })
  })
})

describe("metrosLeidos / tiempoCorto", () => {
  it("mide los metros del texto", () => {
    expect(metrosLeidos(NADO_1, "natacion")).toBe(3000)
    expect(metrosLeidos(NADO_3, "natacion")).toBe(3000)
    expect(metrosLeidos("", "natacion")).toBeNull()
  })
  it("escribe el tiempo corto", () => {
    expect([10, 90, 240, 3600, 5400].map(tiempoCorto)).toEqual(["10″", "1′30″", "4′", "1h", "1h30′"])
  })
})
