import { describe, expect, it } from "vitest"

import {
  bloquesDeEstructura,
  entrenoPorBloques,
  filasQueCambian,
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

// Su nado del grupo Adarraga del 26-oct, tal cual lo escribe en el hueco.
const ADARRAGA_26 = `6x100/10" AL Z1\n3x200/20". 100X-100C3C5\n8x75/10" 25 Pn estilos - 50 Z1\n6x100/15" 50PROG 1-3 / 50Z1\n200 Z1`

describe("el reparto, DENTRO de su serie (26-oct)", () => {
  it("una fila por serie, con su reparto en la misma fila, y todo leído", () => {
    const e = entrenoPorBloques(ADARRAGA_26, "natacion")!
    expect(e).toMatchObject({ entero: true, total: "2600 m" })
    const f = series(e.secciones[0]!.filas)
    expect(f.map((x) => `${x.veces ?? ""}×${x.dosis}`)).toEqual(["6×100", "3×200", "8×75", "6×100", "×200"])
    expect(f[1]!.piezas).toMatchObject([{ dosis: "100", etiquetas: ["estilos"] }, { dosis: "100", nota: "resp C3-C5" }])
    expect(f[2]!.piezas).toMatchObject([{ dosis: "25", etiquetas: ["estilos", "patada"] }, { dosis: "50", zona: "Z1" }])
    expect(f[3]!.piezas).toMatchObject([{ dosis: "50", nota: "prog 1-3" }, { dosis: "50", zona: "Z1" }])
  })
  it("sin leer entera, se lee línea a línea: el reparto de cada 75 no se parte en dos filas sueltas", () => {
    const e = entrenoPorBloques(`8x75/10" 25 Pn estilos - 50 Z1\n4x100 lo que surja raro`, "natacion")!
    const f = e.secciones[0]!.filas
    expect(f[0]).toMatchObject({ tipo: "serie", veces: 8, dosis: "75", piezas: [{ dosis: "25" }, { dosis: "50", zona: "Z1" }] })
  })
})

describe("filasQueCambian — los niveles, solo lo que cambia", () => {
  it("la misma sesión no cambia nada; otra solo trae sus filas distintas", () => {
    const ref = entrenoPorBloques(ADARRAGA_26, "natacion")
    expect(filasQueCambian(ref!, ref)).toBeNull()
    const otra = entrenoPorBloques(ADARRAGA_26.replace(`6x100/10" AL Z1`, `4x100/10" AL Z1`), "natacion")!
    const c = filasQueCambian(otra, ref)!
    expect(series(c.secciones[0]!.filas).map((x) => `${x.veces}×${x.dosis}`)).toEqual(["4×100"])
    expect(filasQueCambian(otra, null)).toBe(otra)
  })
})

describe("entrenoPorBloques — la sesión de piscina del 28-oct (Hoy del atleta)", () => {
  // Real, tal cual la escribió el entrenador, sin la cabecera «Natación».
  const SESION = [
    `4x150/15" 50Z1-25BZ`,
    `8x50/10" 25PMD-25prog`,
    `4x150/15" AL VML`,
    `8x25/10" Prog 1-4`,
    `4x150/15" 25 sensaciones - 25 Z1`,
    `8x50/10" 25X-25Z1`,
  ].join("\n")
  const pieza = (p: { dosis: string | null; zona: string | null; etiquetas: string[]; nota: string | null }) =>
    [p.dosis, p.zona, ...p.etiquetas, p.nota].filter(Boolean).join(" ")

  it("seis filas serie, ninguna de texto, y el desglose que cabe ×2/×3 enseñado como él lo escribe", () => {
    const e = entrenoPorBloques(SESION, "natacion")!
    expect(e.entero).toBe(true)
    expect(e.total).toBe("2800 m")
    const filas = e.secciones.flatMap((s) => s.filas)
    expect(filas.filter((f) => f.tipo === "texto")).toEqual([])
    const s = series(filas)
    expect(s).toHaveLength(6)
    expect(s.map((f) => [f.veces, f.dosis, f.descanso, f.total])).toEqual([
      [4, "150", "15″", "600 m"],
      [8, "50", "10″", "400 m"],
      [4, "150", "15″", "600 m"],
      [8, "25", "10″", "200 m"],
      [4, "150", "15″", "600 m"],
      [8, "50", "10″", "400 m"],
    ])
    expect(s.map((f) => f.piezas.map(pieza))).toEqual([
      ["50 Z1", "25 braza"],
      ["25 PMD", "25 prog"],
      [],
      [],
      ["25 sensaciones", "25 Z1"],
      ["25 estilos", "25 Z1"],
    ])
    expect(s[2]).toMatchObject({ etiquetas: ["aletas"], nota: "VML" })
    expect(s[3]).toMatchObject({ etiquetas: ["prog 1-4"] })
  })
})

/*
 * Una palabra que el lector no conoce DENTRO de un desglose que cuadra en
 * metros (28-oct-2026) no parte la fila: sale UNA fila serie con la palabra en
 * la nota de su pieza, y la maqueta no se da por entera (no se leyó todo).
 * Las pérdidas de verdad siguen yendo por islas, como antes.
 */
describe("una palabra sin traducir en un desglose que cuadra no parte la fila", () => {
  const pieza = (p: { dosis: string | null; zona: string | null; etiquetas: string[]; nota: string | null }) =>
    [p.dosis, p.zona, ...p.etiquetas, p.nota].filter(Boolean).join(" ")

  it('`4x100/15" 50 garabato - 50 Z1` = una fila serie, «garabato» en la nota, sin texto suelto', () => {
    const e = entrenoPorBloques('4x100/15" 50 garabato - 50 Z1', "natacion")!
    expect(e.entero).toBe(false)
    const filas = e.secciones.flatMap((s) => s.filas)
    expect(filas.filter((f) => f.tipo === "texto")).toEqual([])
    const s = series(filas)
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ veces: 4, dosis: "100", descanso: "15″", total: "400 m" })
    expect(s[0]!.piezas.map(pieza)).toEqual(["50 garabato", "50 Z1"])
  })

  it("en una sesión de varias líneas, con otra línea que sí se pierde: la suya sale entera y la otra, como texto", () => {
    const e = entrenoPorBloques('4x100/15" 50 garabato - 50 Z1\nmuy suave pensando en otra cosa', "natacion")!
    expect(e.entero).toBe(false)
    const filas = e.secciones.flatMap((s) => s.filas)
    const s = series(filas)
    expect(s).toHaveLength(1)
    expect(s[0]!.piezas.map(pieza)).toEqual(["50 garabato", "50 Z1"])
    expect(filas.filter((f) => f.tipo === "texto").length).toBeGreaterThan(0)
  })

  it("lo que se pierde de verdad sigue yendo por islas, como antes: el texto se ve", () => {
    // «pensando», detrás del desglose, no es de ningún trozo: el lector lo manda a notas.
    // Como antes de esto: no se lee ninguna isla, así que no hay maqueta y se enseña su texto tal cual.
    expect(entrenoPorBloques('4x100/15" 50 garabato - 50 Z1 pensando', "natacion")).toBeNull()
    // Y con otra línea que sí se lee, la perdida sale como texto.
    const e = entrenoPorBloques('4x100/15" 50 garabato - 50 Z1 pensando\n200 Z1', "natacion")!
    expect(e.entero).toBe(false)
    expect(e.secciones.flatMap((s) => s.filas).some((f) => f.tipo === "texto" && f.texto.includes("pensando"))).toBe(true)
  })

})

describe("el plan del grupo del 29-oct: `2x` en su línea y `1Z1-1PROGZ3`", () => {
  const SESION = `2x200/20" pa tubo
2x
4x25/20" AL OND SUB
2x100/10" VML
200/20" resp c3/c5
6x50/10" 1Z1-1PROGZ3
-----
12x75/10" Z2
-----
200Z1`

  it("sale entera, 3100 m, sin ninguna fila de texto", () => {
    const e = entrenoPorBloques(SESION, "natacion")!
    expect(e.entero).toBe(true)
    expect(e.total).toBe("3100 m")
    const todas = (filas: readonly Fila[]): Fila[] => filas.flatMap((f) => (f.tipo === "grupo" ? [f, ...todas(f.filas)] : [f]))
    expect(e.secciones.flatMap((s) => todas(s.filas)).some((f) => f.tipo === "texto")).toBe(false)
  })

  it("el grupo «2 ×» lleva sus 4 filas dentro, y el 6×50 su alternancia «1 Z1 · 1 prog Z3»", () => {
    const e = entrenoPorBloques(SESION, "natacion")!
    const [primera] = e.secciones
    expect(primera!.filas.map((f) => f.tipo)).toEqual(["serie", "grupo"])
    const grupo = primera!.filas[1] as FilaGrupo
    expect(grupo.veces).toBe(2)
    expect(grupo.total).toBe("1600 m")
    expect(grupo.filas).toHaveLength(4)
    const s = series(grupo.filas)
    expect(s.map((f) => [f.veces, f.dosis, f.descanso, f.total])).toEqual([
      [4, "25", "20″", "100 m"],
      [2, "100", "10″", "200 m"],
      [null, "200", "20″", "200 m"],
      [6, "50", "10″", "300 m"],
    ])
    expect(s[3]!.alternas).toEqual([
      [{ dosis: "50", zona: "Z1", zonaHasta: null, etiquetas: [], nota: null }],
      [{ dosis: "50", zona: "Z3", zonaHasta: null, etiquetas: [], nota: "prog" }],
    ])
  })

  it("con una línea sin leer DENTRO, el grupo no se deshace: «3x» no sale como texto", () => {
    // Real (plan del grupo, 6 asignaciones): `PN pos.` no se lee.
    const e = entrenoPorBloques(`3x\n4x25/15"Z8\n2x100/10" BR\n4x25/10" PN pos.\n200 TUBO pa\n-----\n200Z1`, "natacion")!
    expect(e.entero).toBe(false)
    const [primera] = e.secciones
    expect(primera!.filas).toHaveLength(1)
    const grupo = primera!.filas[0] as FilaGrupo
    expect(grupo.tipo).toBe("grupo")
    expect(grupo.veces).toBe(3)
    expect(grupo.total).toBeNull() // no se leyó entero: sin total
    expect(grupo.filas.map((f) => f.tipo)).toEqual(["serie", "serie", "texto", "serie"])
  })

  it("lo de delante del `2x` suelto queda fuera del grupo; un `2x` al final, sin nada debajo, no abre grupo", () => {
    const e = entrenoPorBloques(`2x400/20" Z1\n2x\n300/20".\n75Z1-25 DESC/100RESPC5/100VML\n6x25/10" PN Prog 1-3`, "natacion")!
    expect(e.secciones[0]!.filas.map((f) => f.tipo)).toEqual(["serie", "grupo"])
    const f = entrenoPorBloques(`4x25/10" PN pos.\n2x`, "natacion")
    expect(f?.secciones[0]!.filas.some((x) => x.tipo === "grupo")).not.toBe(true)
  })
})
