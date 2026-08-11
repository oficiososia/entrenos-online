import { describe, it, expect } from "vitest"

import {
  splitNotationLines,
  previewNotationLines,
  primaryZoneFromParse,
  primaryZoneFromLines,
  estimateParseSeconds,
  tableRowToNotation,
  tableRowsToNotation,
  type TableRowInput,
} from "./notation-lines"

describe("splitNotationLines", () => {
  it("descarta líneas vacías y recorta espacios", () => {
    const out = splitNotationLines("  4x100Z4  \n\n  8x50Z6 r=15\"\n   \n2000Z1")
    expect(out.map((l) => l.text)).toEqual(["4x100Z4", "8x50Z6 r=15\"", "2000Z1"])
  })

  it("indexa 0-based en el orden de aparición", () => {
    const out = splitNotationLines("a\nb\nc")
    expect(out.map((l) => l.index)).toEqual([0, 1, 2])
  })

  it("cadena vacía → []", () => {
    expect(splitNotationLines("")).toEqual([])
    expect(splitNotationLines("   \n  \n")).toEqual([])
  })

  it("una sola línea sin salto → un elemento", () => {
    expect(splitNotationLines("4x8'Z4 r=2'")).toHaveLength(1)
  })
})

describe("previewNotationLines", () => {
  it("parsea cada línea con el parser compartido (natación)", () => {
    const out = previewNotationLines("4x100Z4\n2000Z1", "natacion")
    expect(out).toHaveLength(2)
    expect(out[0].parse.status).toBe("parsed")
    expect(out[1].parse.status).toBe("parsed")
  })

  it("una línea no reconocible cae a unparsed sin tirar las demás", () => {
    const out = previewNotationLines("4x100Z4\nesto no es notación en absoluto", "natacion")
    expect(out[0].parse.status).toBe("parsed")
    expect(out[1].parse.status).toBe("unparsed")
  })

  it("preserva el texto original de cada línea", () => {
    const out = previewNotationLines("4x8'Z4 r=2'", "ciclismo")
    expect(out[0].text).toBe("4x8'Z4 r=2'")
  })
})

describe("primaryZoneFromParse / primaryZoneFromLines", () => {
  it("detecta la zona de un resultado parseado", () => {
    const [line] = previewNotationLines("4x100Z6", "natacion")
    expect(primaryZoneFromParse(line.parse)).toBe("Z6")
  })

  it("sin estructura → null", () => {
    const [line] = previewNotationLines("blablabla", "natacion")
    expect(primaryZoneFromParse(line.parse)).toBeNull()
  })

  it("primaryZoneFromLines usa la PRIMERA línea con zona detectable", () => {
    const previews = previewNotationLines("sin zona\n4x100Z5\n2000Z1", "natacion")
    expect(primaryZoneFromLines(previews)).toBe("Z5")
  })

  it("ninguna línea con zona → null", () => {
    const previews = previewNotationLines("nada\nreconocible\naqui", "natacion")
    expect(primaryZoneFromLines(previews)).toBeNull()
  })
})

describe("estimateParseSeconds", () => {
  it("suma la duración de un intervalo simple", () => {
    const [line] = previewNotationLines("10'Z1", "natacion")
    expect(estimateParseSeconds(line.parse)).toBe(600)
  })

  it("multiplica reps × duración de los hijos en un repeat", () => {
    const [line] = previewNotationLines("4x2'Z4 r=1'", "ciclismo")
    // 4 × (2' trabajo + 1' descanso) = 4 × 180s = 720s
    expect(estimateParseSeconds(line.parse)).toBe(720)
  })

  it("sin estructura → 0", () => {
    const [line] = previewNotationLines("blablabla", "natacion")
    expect(estimateParseSeconds(line.parse)).toBe(0)
  })
})

describe("tableRowToNotation", () => {
  function row(partial: Partial<TableRowInput>): TableRowInput {
    return { reps: "1", duration_min: "", volume_m: "", zone: "", ...partial }
  }

  it("sin zona → cadena vacía", () => {
    expect(tableRowToNotation(row({ duration_min: "8" }))).toBe("")
  })

  it("sin duración NI volumen → cadena vacía", () => {
    expect(tableRowToNotation(row({ zone: "Z4" }))).toBe("")
  })

  it("reps=1 + duración entera → \"8'Z4\" (sin prefijo de reps)", () => {
    expect(tableRowToNotation(row({ zone: "Z4", duration_min: "8" }))).toBe("8'Z4")
  })

  it("reps>1 + duración → \"4x8'Z4\"", () => {
    expect(tableRowToNotation(row({ reps: "4", zone: "Z4", duration_min: "8" }))).toBe("4x8'Z4")
  })

  it("duración con decimales → minutos+segundos (\"1'30\"\")", () => {
    expect(tableRowToNotation(row({ zone: "Z4", duration_min: "1.5" }))).toBe("1'30\"Z4")
  })

  it("solo volumen (sin duración) → metros pegados a la zona", () => {
    expect(tableRowToNotation(row({ reps: "4", zone: "Z4", volume_m: "100" }))).toBe("4x100Z4")
  })

  it("duración Y volumen a la vez → prioriza duración", () => {
    expect(
      tableRowToNotation(row({ reps: "4", zone: "Z4", duration_min: "8", volume_m: "100" })),
    ).toBe("4x8'Z4")
  })
})

describe("tableRowsToNotation", () => {
  it("une varias filas con \" + \"", () => {
    const rows: TableRowInput[] = [
      { reps: "1", duration_min: "10", volume_m: "", zone: "Z1" },
      { reps: "4", duration_min: "8", volume_m: "", zone: "Z4" },
    ]
    expect(tableRowsToNotation(rows)).toBe("10'Z1 + 4x8'Z4")
  })

  it("ignora filas vacías (sin zona o sin medida) sin romper el resto", () => {
    const rows: TableRowInput[] = [
      { reps: "1", duration_min: "", volume_m: "", zone: "" },
      { reps: "4", duration_min: "8", volume_m: "", zone: "Z4" },
    ]
    expect(tableRowsToNotation(rows)).toBe("4x8'Z4")
  })

  it("todas las filas vacías → cadena vacía", () => {
    const rows: TableRowInput[] = [{ reps: "1", duration_min: "", volume_m: "", zone: "" }]
    expect(tableRowsToNotation(rows)).toBe("")
  })
})
