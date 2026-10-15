import { describe, it, expect } from "vitest"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { summarizeWorkload } from "@/lib/workouts/progression"
import { measureHardness } from "@/lib/workouts/hardness"
import { isValidStructure, type Step } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function firstStep(desc: string, disc: "natacion" | "ciclismo" | "carrera"): Step {
  const r = parseWorkoutDescription(desc, disc)
  expect(r.structure).not.toBeNull()
  return r.structure!.steps[0]
}

/* -------------------------------------------------------------------------- */
/* Reps + distancia + zona pegada                                             */
/* -------------------------------------------------------------------------- */

describe("reps + distancia + zona", () => {
  it("15x1000Z4 r=1'30\"", () => {
    const r = parseWorkoutDescription(`15x1000Z4 r=1'30"`, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.ok).toBe(true)
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(15)
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 1000,
      target: { zone: "Z4" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 90 })
  })

  it("4x2500Z4 sin recuperación", () => {
    const rep = firstStep("4x2500Z4", "natacion")
    expect(rep.reps).toBe(4)
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 2500,
      target: { zone: "Z4" },
    })
  })

  it("zona en minúscula z6 se normaliza a Z6", () => {
    const rep = firstStep("10x100z6", "natacion")
    expect(rep.children![0].target).toEqual({ zone: "Z6" })
  })
})

/* -------------------------------------------------------------------------- */
/* Tiempos                                                                    */
/* -------------------------------------------------------------------------- */

describe("tiempos '/\"", () => {
  it("10x4'Z4 → duration 240s", () => {
    const rep = firstStep("10x4'Z4", "carrera")
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 240,
      target: { zone: "Z4" },
    })
  })

  it("1'30\" = 90s, 30\" = 30s, 2' = 120s", () => {
    const a = parseWorkoutDescription(`1x100 r=1'30"`, "natacion")
    expect(a.structure!.steps[0].children![1]).toEqual({
      type: "rest",
      duration_s: 90,
    })
    const b = parseWorkoutDescription(`1x100 r=30"`, "natacion")
    expect(b.structure!.steps[0].children![1].duration_s).toBe(30)
    const c = parseWorkoutDescription(`1x100 r=2'`, "natacion")
    expect(c.structure!.steps[0].children![1].duration_s).toBe(120)
  })
})

/* -------------------------------------------------------------------------- */
/* Concatenación con +                                                        */
/* -------------------------------------------------------------------------- */

describe("concatenación +", () => {
  it("200Z6 r=100Z1 + 2x150Z6 r=100Z1 + 1x100", () => {
    const r = parseWorkoutDescription(
      "200Z6 r=100Z1 + 2x150Z6 r=100Z1 + 1x100",
      "natacion",
    )
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    // 200Z6 (interval) + rest100Z1 + repeat2(150Z6 + rest100Z1) + repeat1(100)
    expect(steps[0]).toEqual({
      type: "interval",
      distance_m: 200,
      target: { zone: "Z6" },
    })
    expect(steps[1]).toEqual({
      type: "rest",
      distance_m: 100,
      target: { zone: "Z1" },
    })
    expect(steps[2].type).toBe("repeat")
    expect(steps[2].reps).toBe(2)
    expect(steps[3].type).toBe("repeat")
    expect(steps[3].children![0]).toEqual({ type: "interval", distance_m: 100 })
  })
})

/* -------------------------------------------------------------------------- */
/* Anidado con paréntesis + R= entre series                                   */
/* -------------------------------------------------------------------------- */

describe("anidado + R=", () => {
  it("3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1", () => {
    const r = parseWorkoutDescription(
      "3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1",
      "natacion",
    )
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    // [repeat3{ repeat2(100Z6 sendoff105), repeat4(50Z6 sendoff60), rest200Z1 }]
    expect(steps).toHaveLength(1)
    expect(steps[0].type).toBe("repeat")
    expect(steps[0].reps).toBe(3)
    const inner = steps[0].children!
    expect(inner[0].reps).toBe(2)
    expect(inner[0].children![0]).toEqual({
      type: "interval",
      distance_m: 100,
      target: { zone: "Z6" },
      send_off_s: 105,
    })
    expect(inner[1].reps).toBe(4)
    expect(inner[1].children![0].send_off_s).toBe(60)
    // El R= va DENTRO del repeat: se recupera entre las 3 series, no una vez.
    expect(inner[inner.length - 1]).toEqual({
      type: "rest",
      distance_m: 200,
      target: { zone: "Z1" },
    })
  })

  it("anidado con recuperación intra: 2x(3x200Z6 r=100Z1 + 2x75)200Z1", () => {
    const r = parseWorkoutDescription(
      "2x(3x200Z6 r=100Z1 + 2x75)200Z1",
      "natacion",
    )
    expect(r.structure).not.toBeNull()
    const top = r.structure!.steps
    expect(top[0].type).toBe("repeat")
    expect(top[0].reps).toBe(2)
    // cola "200Z1" pegada tras grupo → rest, dentro del repeat (entre series)
    const inner = top[0].children!
    expect(inner[inner.length - 1].type).toBe("rest")
    expect(inner[inner.length - 1].distance_m).toBe(200)
  })
})

/* -------------------------------------------------------------------------- */
/* Natación: send_off c/ y sub-series ;                                       */
/* -------------------------------------------------------------------------- */

describe("natación c/ y ;", () => {
  it("1x100 c/4';1x75 c/2'", () => {
    const r = parseWorkoutDescription("1x100 c/4';1x75 c/2'", "natacion")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    expect(steps[0].type).toBe("repeat")
    expect(steps[0].children![0]).toEqual({
      type: "interval",
      distance_m: 100,
      send_off_s: 240,
    })
    expect(steps[1].children![0]).toEqual({
      type: "interval",
      distance_m: 75,
      send_off_s: 120,
    })
  })
})

/* -------------------------------------------------------------------------- */
/* Comillas tipográficas (Excel real de Borja) + NxDIST/REST natación         */
/* -------------------------------------------------------------------------- */

describe("comillas tipográficas (U+2019 / U+201D)", () => {
  it("30'Z4 con prima TIPOGRÁFICA (U+2019) parsea = recta", () => {
    const curvy = parseWorkoutDescription("30’Z4", "carrera")
    expect(curvy.status).toBe("parsed")
    expect(curvy.structure!.steps[0]).toEqual({
      type: "interval",
      duration_s: 1800,
      target: { zone: "Z4" },
    })
  })

  it("30'Z4 con prima RECTA parsea igual", () => {
    const straight = parseWorkoutDescription("30'Z4", "carrera")
    expect(straight.status).toBe("parsed")
    expect(straight.structure!.steps[0]).toEqual({
      type: "interval",
      duration_s: 1800,
      target: { zone: "Z4" },
    })
  })

  it("curva y recta dan la MISMA estructura", () => {
    const curvy = parseWorkoutDescription("20’Z4", "carrera")
    const straight = parseWorkoutDescription("20'Z4", "carrera")
    expect(curvy.structure).toEqual(straight.structure)
  })

  it("2x1'Z7 r=4' parsea (recup con prima)", () => {
    const r = parseWorkoutDescription("2x1'Z7 r=4'", "ciclismo")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(2)
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 60,
      target: { zone: "Z7" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 240 })
  })

  it('2x1’Z7 r=4’ con comillas curvas parsea igual', () => {
    const r = parseWorkoutDescription("2x1’Z7 r=4’", "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0].children![1]).toEqual({
      type: "rest",
      duration_s: 240,
    })
  })
})

describe("natación NxDIST/REST (/ = descanso)", () => {
  it('8x50/30" Z6 → 8 reps de 50m con r=30"', () => {
    const r = parseWorkoutDescription('8x50/30" Z6', "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(8)
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 50,
      target: { zone: "Z6" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 30 })
  })

  it('6x200/90"Z6 → 6 reps de 200m con r=90" (zona pegada)', () => {
    const r = parseWorkoutDescription('6x200/90"Z6', "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(6)
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 200,
      target: { zone: "Z6" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 90 })
  })

  it("c/ (send_off) NO se confunde con /rest", () => {
    const r = parseWorkoutDescription("8x50z6 c/1'", "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 50,
      target: { zone: "Z6" },
      send_off_s: 60,
    })
    // no debe haber rest derivado del send_off
    expect(rep.children!.length).toBe(1)
  })
})

/* -------------------------------------------------------------------------- */
/* Ambigüedad por disciplina                                                  */
/* -------------------------------------------------------------------------- */

describe("ambigüedad metros vs tiempo por disciplina", () => {
  it("ciclismo: número desnudo = minutos", () => {
    const rep = firstStep("4x5Z4", "ciclismo")
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 300, // 5 min
      target: { zone: "Z4" },
    })
  })

  it("carrera: número desnudo = metros", () => {
    const rep = firstStep("4x400Z4", "carrera")
    expect(rep.children![0].distance_m).toBe(400)
  })
})

/* -------------------------------------------------------------------------- */
/* Casos que caen a unparsed / partial                                        */
/* -------------------------------------------------------------------------- */

describe("ciclismo (potencia) y alternativas — antes caían a unparsed", () => {
  it("ciclismo progresivo + cuesta → rampa de potencia con modificador", () => {
    const r = parseWorkoutDescription(
      "5x3' progresivo PZ5 a PZ6 cuesta 5-7%",
      "ciclismo",
    )
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    const ramp = rep.children![0]
    expect(ramp.type).toBe("ramp")
    expect(ramp.ramp_from?.zone).toBe("Z5")
    expect(ramp.ramp_from?.metric).toBe("power")
    expect(ramp.ramp_to?.zone).toBe("Z6")
    expect(ramp.note).toMatch(/cuesta/)
  })

  it("PZ + cuesta + recupero PZ2: 8x1' cuesta 5-7% PZ6 r'=1'15 PZ2", () => {
    const r = parseWorkoutDescription("8x1' cuesta 5-7% PZ6 r'=1'15 PZ2", "ciclismo")
    expect(r.ok).toBe(true)
    const rep = r.structure!.steps[0]
    const interval = rep.children!.find((s) => s.type === "interval")!
    expect(interval.target?.zone).toBe("Z6")
    expect(interval.target?.metric).toBe("power")
    expect(interval.target?.modifier).toMatch(/cuesta/)
    const rest = rep.children!.find((s) => s.type === "rest")!
    expect(rest.target?.zone).toBe("Z2")
    expect(rest.target?.metric).toBe("power")
  })

  it("reps anidadas sin paréntesis: 2x4x30\" PZ6 → repeat(2,[repeat(4,...)])", () => {
    const r = parseWorkoutDescription('2x4x30" PZ6', "ciclismo")
    expect(r.ok).toBe(true)
    const outer = r.structure!.steps[0]
    expect(outer.type).toBe("repeat")
    expect(outer.reps).toBe(2)
    const inner = outer.children![0]
    expect(inner.type).toBe("repeat")
    expect(inner.reps).toBe(4)
  })

  it("alternativa ' o ' → parsea la principal y guarda la alternativa en nota", () => {
    const r = parseWorkoutDescription("R':3' o 200Z1", "natacion")
    expect(r.ok).toBe(true)
    const last = r.structure!.steps[r.structure!.steps.length - 1]
    expect(last.note).toMatch(/200Z1/)
  })

  it("descripción vacía → unparsed", () => {
    const r = parseWorkoutDescription("   ", "natacion")
    expect(r.status).toBe("unparsed")
    expect(r.structure).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* Robustez: nunca lanza, siempre estructura válida cuando ok                 */
/* -------------------------------------------------------------------------- */

describe("robustez", () => {
  it("paréntesis sin cerrar no lanza", () => {
    const r = parseWorkoutDescription("3x(2x100Z6", "natacion")
    expect(r.ok).toBe(false)
    // no debe lanzar; status definido
    expect(["partial", "unparsed"]).toContain(r.status)
  })

  it("toda estructura ok:true es válida contra el schema E1", () => {
    const cases: Array<[string, "natacion" | "ciclismo" | "carrera"]> = [
      ['15x1000Z4 r=1\'30"', "natacion"],
      ["4x2500Z4", "natacion"],
      ["3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1", "natacion"],
      ["200Z6 r=100Z1 + 2x150Z6 r=100Z1 + 1x100", "natacion"],
    ]
    for (const [desc, disc] of cases) {
      const r = parseWorkoutDescription(desc, disc)
      if (r.ok) {
        expect(isValidStructure(r.structure)).toBe(true)
      }
    }
  })
})

/* -------------------------------------------------------------------------- */
/* #6 — mejoras de cobertura (recupero con zona espaciada, doble recupero,    */
/* tiempo con dos puntos, pirámides/secuencias)                               */
/* -------------------------------------------------------------------------- */

describe("recuperación: zona separada por espacio y r= pegado", () => {
  it("10x5'Z4 r=2' Z1 → parsed (zona del recupero separada por espacio)", () => {
    const r = parseWorkoutDescription("10x5'Z4 r=2' Z1", "carrera")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    const rest = rep.children!.find((s) => s.type === "rest")!
    expect(rest.duration_s).toBe(120)
    expect(rest.target?.zone).toBe("Z1")
  })

  it("10x1'Z6r=1'Z1 → parsed (r= pegado a la zona)", () => {
    const r = parseWorkoutDescription("10x1'Z6r=1'Z1", "carrera")
    expect(r.status).toBe("parsed")
  })

  it("min+seg en recupero: 11x4'Z4 r=1'30\"Z1 → parsed", () => {
    const r = parseWorkoutDescription("11x4'Z4 r=1'30\"Z1", "carrera")
    expect(r.status).toBe("parsed")
  })
})

describe("doble recuperación intra (r=) + serie (R=)", () => {
  it("3x300Z6 r=1'Z1 R=5'Z1 → repeat con rest intra + rest de serie fuera", () => {
    const r = parseWorkoutDescription("3x300Z6 r=1'Z1 R=5'Z1", "carrera")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    expect(steps[0].type).toBe("repeat")
    // último step de primer nivel = rest de serie (5')
    const series = steps[steps.length - 1]
    expect(series.type).toBe("rest")
    expect(series.duration_s).toBe(300)
  })
})

describe("tiempo con dos puntos (natación c/M:SS)", () => {
  it("3x75 c/2:45 Z8 → send_off 165s", () => {
    const r = parseWorkoutDescription("3x75 c/2:45 Z8", "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    const interval = rep.children!.find((s) => s.type === "interval")!
    expect(interval.send_off_s).toBe(165)
  })
})

describe("pirámides y secuencias (zona compartida + lista de recupero)", () => {
  it("5'+4'+3'Z4 r=2'Z1 → 3 intervalos Z4 con rest 2' entre ellos", () => {
    const r = parseWorkoutDescription("5'+4'+3'Z4 r=2'Z1", "carrera")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    const intervals = steps.filter((s) => s.type === "interval")
    expect(intervals.length).toBe(3)
    expect(intervals.every((s) => s.target?.zone === "Z4")).toBe(true)
    expect(intervals[0].duration_s).toBe(300)
  })

  it("2000+1500+1000Z4 r=3'/2' → distancias Z4 con recupero lista", () => {
    const r = parseWorkoutDescription("2000+1500+1000Z4 r=3'/2'", "carrera")
    expect(r.status).toBe("parsed")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.distance_m)).toEqual([2000, 1500, 1000])
    expect(intervals.every((s) => s.target?.zone === "Z4")).toBe(true)
    const rests = r.structure!.steps.filter((s) => s.type === "rest")
    expect(rests.map((s) => s.duration_s)).toEqual([180, 120])
  })

  it("pirámide larga 1'+2'+3'+2'+1'Z5 R=1'/1'30/2'/2'/1'30/1' → parsed", () => {
    const r = parseWorkoutDescription(
      "1'+2'+3'+2'+1'Z5 R=1'/1'30/2'/2'/1'30/1'",
      "carrera",
    )
    expect(r.status).toBe("parsed")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.length).toBe(5)
    expect(intervals.every((s) => s.target?.zone === "Z5")).toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* Unidad COMPARTIDA en pirámide: el marcador va solo en el último término     */
/* -------------------------------------------------------------------------- */

describe("pirámide con unidad compartida (10+8+6+4+2'Z3)", () => {
  it("todos los términos son MINUTOS, no metros (peldaño 5 de los bloques 10 y 20)", () => {
    const r = parseWorkoutDescription("10+8+6+4+2'Z3 r=3'Z1", "carrera")
    expect(r.status).toBe("parsed")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.duration_s)).toEqual([600, 480, 360, 240, 120])
    expect(intervals.every((s) => s.distance_m === undefined)).toBe(true)
    expect(intervals.every((s) => s.target?.zone === "Z3")).toBe(true)
  })

  it("la herencia también funciona sin zona: 10+9+…+2+1' r=3'Z1", () => {
    const r = parseWorkoutDescription("10+9+8+7+6+5+4+3+2+1' r=3'Z1", "carrera")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.length).toBe(10)
    expect(intervals.map((s) => s.duration_s)).toEqual([
      600, 540, 480, 420, 360, 300, 240, 180, 120, 60,
    ])
  })

  it("SIN marcador en el último término no hereda nada: 400+300+200+100 R=7'/5'/3' sigue en METROS", () => {
    const r = parseWorkoutDescription("400+300+200+100 R=7'/5'/3'", "carrera")
    expect(r.status).toBe("parsed")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.distance_m)).toEqual([400, 300, 200, 100])
    expect(intervals.every((s) => s.duration_s === undefined)).toBe(true)
  })

  it("si TODOS los términos ya llevan marcador, nada cambia: 5'+4'+3'Z4 r=2'Z1", () => {
    const r = parseWorkoutDescription("5'+4'+3'Z4 r=2'Z1", "carrera")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.duration_s)).toEqual([300, 240, 180])
  })

  it("marcador de SEGUNDOS en el último término: 30+20+10\"Z6", () => {
    const r = parseWorkoutDescription('30+20+10"Z6', "carrera")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.duration_s)).toEqual([30, 20, 10])
  })
})

/* -------------------------------------------------------------------------- */
/* Serie separada por `/` (1500/1000/500Z5 r=4'/3')                           */
/* -------------------------------------------------------------------------- */

describe("serie descendente con `/` en vez de `+`", () => {
  it("1500/1000/500Z5 r=4'/3' → 3 esfuerzos Z5 con recuperos 4' y 3'", () => {
    const r = parseWorkoutDescription("1500/1000/500Z5 r=4'/3'", "carrera")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    const intervals = steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.distance_m)).toEqual([1500, 1000, 500])
    expect(intervals.every((s) => s.target?.zone === "Z5")).toBe(true)
    expect(steps.filter((s) => s.type === "rest").map((s) => s.duration_s)).toEqual([240, 180])
  })

  it("término VACÍO del Excel: 2500/2000/1500/Z5 r=5'/4'/3'", () => {
    const r = parseWorkoutDescription("2500/2000/1500/Z5 r=5'/4'/3'", "carrera")
    expect(r.status).toBe("parsed")
    const intervals = r.structure!.steps.filter((s) => s.type === "interval")
    expect(intervals.map((s) => s.distance_m)).toEqual([2500, 2000, 1500])
    expect(intervals.every((s) => s.target?.zone === "Z5")).toBe(true)
  })

  it("término con reps: 3000/2000/3x1000Z5 r=5'/4'/3' → el último es un repeat(3)", () => {
    const r = parseWorkoutDescription("3000/2000/3x1000Z5 r=5'/4'/3'", "carrera")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    const last = steps[steps.length - 1]
    expect(last.type).toBe("repeat")
    expect(last.reps).toBe(3)
    expect(last.children![0]).toEqual({
      type: "interval",
      distance_m: 1000,
      target: { zone: "Z5" },
    })
    expect(last.children![1]).toEqual({ type: "rest", duration_s: 180 })
  })

  it("NO secuestra el NxDIST/REST de natación (2 términos): 8x50/30\" Z6", () => {
    const r = parseWorkoutDescription('8x50/30" Z6', "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(8)
    expect(rep.children![0].distance_m).toBe(50)
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 30 })
  })

  it("NO se dispara sin zona pegada al último término", () => {
    // La zona es la señal de que el `/` separa esfuerzos. Sin ella el disparador
    // no se arriesga y no inventa la serie.
    const r = parseWorkoutDescription("1500/1000/500 r=4'/3'", "carrera")
    /* `unparsed` y no `partial`: aquí no se reconoce NI UN paso. Antes salía
       `partial` porque el parser fabricaba un intervalo de 1 metro para no
       perder el texto, y ese metro fantasma se sumaba luego al volumen del
       entreno. Ahora el texto se conserva igual (en la descripción y en
       `executionNotes`) pero no se inventa un paso, así que el estado dice la
       verdad: de esto no he entendido nada. */
    expect(r.status).toBe("unparsed")
    expect(r.structure).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* Errata `R';3'` (punto y coma por dos puntos)                                */
/* -------------------------------------------------------------------------- */

describe("errata R';3' → R':3'", () => {
  it("2x(2x50 c/1'30)r';200Z1 → el 200Z1 es RECUPERACIÓN, no trabajo en Z1", () => {
    const r = parseWorkoutDescription("2x(2x50 c/1'30)r';200Z1", "natacion")
    const steps = r.structure!.steps
    // El `;` ya no parte la sesión: la serie y su recuperación, y nada más.
    expect(r.status).toBe("parsed")
    expect(steps.length).toBe(1)
    expect(steps[0].type).toBe("repeat")
    // …y la recuperación vive DENTRO del repeat (una por serie).
    const inner = steps[0].children!
    const last = inner[inner.length - 1]
    expect(last.type).toBe("rest")
    expect(last.distance_m).toBe(200)
    expect(last.target?.zone).toBe("Z1")
  })

  it("el `;` que NO va detrás de r/R sigue separando sub-series: 1x100 c/4';1x75 c/2'", () => {
    const r = parseWorkoutDescription("1x100 c/4';1x75 c/2'", "natacion")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps.length).toBe(2)
  })
})

/* -------------------------------------------------------------------------- */
/* Bloques de sesión pegados solo con espacios (sin `+`)                       */
/* -------------------------------------------------------------------------- */

describe("bloques pegados con espacios", () => {
  it("15'Z1 6x3' Z4/2' 5'Z1 → calentamiento + serie + vuelta a la calma", () => {
    const r = parseWorkoutDescription("15'Z1 6x3' Z4/2' 5'Z1", "carrera")
    const steps = r.structure!.steps
    expect(steps[0]).toEqual({
      type: "interval",
      duration_s: 900,
      target: { zone: "Z1" },
    })
    expect(steps[1].type).toBe("repeat")
    expect(steps[1].reps).toBe(6)
    expect(steps[1].children![0]).toEqual({
      type: "interval",
      duration_s: 180,
      target: { zone: "Z4" },
    })
    expect(steps[1].children![1]).toEqual({ type: "rest", duration_s: 120 })
    expect(steps[2]).toEqual({
      type: "interval",
      duration_s: 300,
      target: { zone: "Z1" },
    })
  })

  it("NO parte reps anidadas escritas con espacio: 3x 10x100 c/1'25", () => {
    const r = parseWorkoutDescription("3x 10x100 c/1'25", "natacion")
    const outer = r.structure!.steps[0]
    expect(outer.type).toBe("repeat")
    expect(outer.reps).toBe(3)
    expect(outer.children![0].type).toBe("repeat")
    expect(outer.children![0].reps).toBe(10)
  })

  it("NO parte una zona ni un modificador separados por espacio: 8x1' cuesta 5-7% PZ6 r'=1'15 PZ2", () => {
    const r = parseWorkoutDescription("8x1' cuesta 5-7% PZ6 r'=1'15 PZ2", "ciclismo")
    expect(r.ok).toBe(true)
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(8)
    const interval = rep.children!.find((s) => s.type === "interval")!
    expect(interval.target?.zone).toBe("Z6")
    expect(interval.target?.modifier).toMatch(/cuesta/)
  })

  it("NO parte 3x75 Z7 r':1'30\" (zona separada por espacio)", () => {
    const r = parseWorkoutDescription(`3x75 Z7 r':1'30"`, "natacion")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(3)
    expect(rep.children![0]).toEqual({
      type: "interval",
      distance_m: 75,
      target: { zone: "Z7" },
    })
  })
})

/* -------------------------------------------------------------------------- */
/* `/REST` detrás de una medida de TIEMPO y detrás de un grupo                */
/* -------------------------------------------------------------------------- */

describe("descanso con `/` tras tiempo o tras grupo", () => {
  it("5x6'/2' Z2 → 6' de trabajo en Z2 con 2' de descanso", () => {
    const r = parseWorkoutDescription("5x6'/2' Z2", "ciclismo")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(5)
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 360,
      target: { zone: "Z2" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 120 })
  })

  it("6x2'Z4/2' Z1 → si el esfuerzo YA tiene zona, la zona suelta es del DESCANSO", () => {
    const r = parseWorkoutDescription("6x2'Z4/2' Z1", "ciclismo")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 120,
      target: { zone: "Z4" },
    })
    expect(rep.children![1]).toEqual({
      type: "rest",
      duration_s: 120,
      target: { zone: "Z1" },
    })
  })

  it("zona separada por espacio antes de la barra: 4x1' Z5 /2'", () => {
    const r = parseWorkoutDescription("4x1' Z5 /2'", "ciclismo")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.children![0]).toEqual({
      type: "interval",
      duration_s: 60,
      target: { zone: "Z5" },
    })
    expect(rep.children![1]).toEqual({ type: "rest", duration_s: 120 })
  })

  it("4x(3x25/5\"Z8)/10' → la barra tras el grupo es la recuperación de SERIE", () => {
    const r = parseWorkoutDescription(`4x(3x25/5"Z8)/10'`, "natacion")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    expect(steps[0].type).toBe("repeat")
    expect(steps[0].reps).toBe(4)
    // Recuperación de SERIE → dentro del repeat: 10' entre cada una de las 4.
    const inner = steps[0].children!
    const last = inner[inner.length - 1]
    expect(last.type).toBe("rest")
    expect(last.duration_s).toBe(600)
  })
})

/* -------------------------------------------------------------------------- */
/* El descanso ENTRE SERIES ocurre una vez POR SERIE (no una sola vez)        */
/* -------------------------------------------------------------------------- */

/** Último hijo del primer `repeat` de la estructura. */
function lastChildOfFirstRepeat(desc: string, disc: "natacion" | "ciclismo" | "carrera"): Step {
  const first = firstStep(desc, disc)
  expect(first.type).toBe("repeat")
  const children = first.children!
  return children[children.length - 1]!
}

describe("recuperación de serie tras grupo → DENTRO del repeat", () => {
  it("10x(1'10\"Z6 +50\" Z7)R'=3'Z1 — el R' se recupera entre cada serie", () => {
    const r = parseWorkoutDescription(`10x(1'10"Z6 +50" Z7)R'=3'Z1`, "ciclismo")
    expect(r.status).toBe("parsed")
    // Un solo step de primer nivel: el repeat se lo lleva todo dentro.
    expect(r.structure!.steps).toHaveLength(1)
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(10)
    expect(rep.children).toEqual([
      { type: "interval", duration_s: 70, target: { zone: "Z6" } },
      { type: "interval", duration_s: 50, target: { zone: "Z7" } },
      { type: "rest", duration_s: 180, target: { zone: "Z1" } },
    ])
  })

  it("4x(60\"Z6 r':60\"Z1 + 40\"Z7) R':3'Z1 — el intra se queda y el de serie entra", () => {
    const r = parseWorkoutDescription(`4x(60"Z6 r':60"Z1 + 40"Z7) R':3'Z1`, "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toHaveLength(1)
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(4)
    // Z6 · descanso intra 60" · Z7 · descanso de serie 3'
    expect(rep.children!.map((s) => s.type)).toEqual(["interval", "rest", "interval", "rest"])
    expect(rep.children![3]).toEqual({ type: "rest", duration_s: 180, target: { zone: "Z1" } })
  })

  it("la minúscula tras `)` también es de serie: 2x(4x1' PZ6 r'=1' PZ2) r'=10'PZ1", () => {
    const last = lastChildOfFirstRepeat(`2x(4x1' PZ6 r'=1' PZ2) r'=10'PZ1`, "ciclismo")
    expect(last).toEqual({ type: "rest", duration_s: 600, target: { zone: "Z1", metric: "power" } })
  })

  it("cola numérica sin `R=`: 2x(3x200Z6 r=100Z1)200Z1", () => {
    const last = lastChildOfFirstRepeat("2x(3x200Z6 r=100Z1)200Z1", "natacion")
    expect(last).toEqual({ type: "rest", distance_m: 200, target: { zone: "Z1" } })
  })

  it("sin repeticiones no hay nada que repartir: (2'Z5 + 1'Z5) R=3' se queda fuera", () => {
    const r = parseWorkoutDescription(`(2'Z5 + 1'Z5) R=3'`, "ciclismo")
    const steps = r.structure!.steps
    expect(steps[steps.length - 1]).toEqual({ type: "rest", duration_s: 180 })
  })
})

describe("recuperación de serie SIN grupo: solo entra si las repes se fundirían", () => {
  it("3x40\"Z7 R':3'Z1 — sin descanso propio, el R' va entre repeticiones", () => {
    const r = parseWorkoutDescription(`3x40"Z7 R':3'Z1`, "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toHaveLength(1)
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(3)
    expect(rep.children).toEqual([
      { type: "interval", duration_s: 40, target: { zone: "Z7" } },
      { type: "rest", duration_s: 180, target: { zone: "Z1" } },
    ])
  })

  it("5x6\" al 100% R'=2' — mismo caso con modificador de ciclismo", () => {
    const last = lastChildOfFirstRepeat(`5x6" al 100% R'=2'`, "ciclismo")
    expect(last).toEqual({ type: "rest", duration_s: 120 })
  })

  it("con intra propio el R= NO se mueve: 3x300Z6 r=1'Z1 R=5'Z1", () => {
    const r = parseWorkoutDescription("3x300Z6 r=1'Z1 R=5'Z1", "carrera")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    expect(steps[0].type).toBe("repeat")
    // el de serie sigue de hermano, una sola vez tras las 3 repeticiones
    expect(steps[steps.length - 1]).toEqual({
      type: "rest",
      duration_s: 300,
      target: { zone: "Z1" },
    })
  })

  it("con salida c/ tampoco: 4x50Z6 C/1' R=200Z1 (la salida ya espacia las repes)", () => {
    const r = parseWorkoutDescription("4x50Z6 C/1' R=200Z1", "natacion")
    expect(r.status).toBe("parsed")
    const steps = r.structure!.steps
    expect(steps[steps.length - 1]).toEqual({
      type: "rest",
      distance_m: 200,
      target: { zone: "Z1" },
    })
  })

  it("la sesión de varios bloques conserva el R= entre bloques", () => {
    // 4x50 · R=200 · 3x100 · R=200 · 4x50 — el R= separa bloques, no repes.
    const r = parseWorkoutDescription(
      "4x50Z6 C/1'R=200Z1 + 3x100Z6 C/1'50 R=200Z1 + 4x50Z6 C/1'",
      "natacion",
    )
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps.filter((s) => s.type === "rest")).toHaveLength(2)
  })
})

/* -------------------------------------------------------------------------- */
/* P0-1 (revisión 2026-08-05): textos que caían a partial y soldaban repes     */
/* -------------------------------------------------------------------------- */

describe("progresión solo-destino `prog a Zx` (carrera Z8, b295-302)", () => {
  it("2x60\" prog a Z8 R=3' → parsed, zona Z8 en el esfuerzo y R= DENTRO del repeat", () => {
    // Sin zona de origen no hay rampa medible: el esfuerzo TERMINA en Z8 y el
    // coach lo cuenta entero en la zona de llegada (la celda vive ahí). El R=
    // entra al repeat porque las repes no tienen separación propia (mismo
    // convenio que 3x40"Z7 R':3'Z1). Antes: partial, y la espina vieja de BD
    // medía 120" seguidos a Z8 (#2791).
    const r = parseWorkoutDescription(`2x60" prog a Z8 R=3'`, "carrera")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toHaveLength(1)
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(2)
    const [work, rest] = rep.children!
    expect(work.type).toBe("interval")
    expect(work.duration_s).toBe(60)
    expect(work.target?.zone).toBe("Z8")
    expect(work.target?.modifier).toMatch(/prog a z8/i)
    expect(rest).toEqual({ type: "rest", duration_s: 180 })
  })

  it("2x30\" prog a Z8 R=3' (b295-298) — 30\" por pieza", () => {
    const r = parseWorkoutDescription(`2x30" prog a Z8 R=3'`, "carrera")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.children![0].duration_s).toBe(30)
    expect(rep.children![0].target?.zone).toBe("Z8")
  })

  it("con potencia hereda la métrica: 4x30\" prog a PZ6 R=2'", () => {
    const r = parseWorkoutDescription(`4x30" prog a PZ6 R=2'`, "ciclismo")
    expect(r.status).toBe("parsed")
    const work = r.structure!.steps[0].children![0]
    expect(work.target?.zone).toBe("Z6")
    expect(work.target?.metric).toBe("power")
  })

  it("la rampa COMPLETA Zx a Zy no cambia: sigue siendo ramp", () => {
    const r = parseWorkoutDescription("5x3' progresivo PZ5 a PZ6 cuesta 5-7%", "ciclismo")
    expect(r.status).toBe("parsed")
    const ramp = r.structure!.steps[0].children![0]
    expect(ramp.type).toBe("ramp")
    expect(ramp.ramp_from?.zone).toBe("Z5")
    expect(ramp.ramp_to?.zone).toBe("Z6")
  })

  it("una zona propia del esfuerzo NO se pisa: 2x60\" Z7 prog a Z8 R=3'", () => {
    const r = parseWorkoutDescription(`2x60" Z7 prog a Z8 R=3'`, "carrera")
    const work = r.structure!.steps[0].children![0]
    expect(work.target?.zone).toBe("Z7")
    expect(work.target?.modifier).toMatch(/prog a z8/i)
  })
})

describe("coletilla `activo` del descanso y punto tras el modificador (bici b83)", () => {
  it("10x2' PZ5 cuesta 5%. R':2' activo (#1291) → parsed con el R' entre repes", () => {
    const r = parseWorkoutDescription("10x2' PZ5 cuesta 5%. R':2' activo", "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toHaveLength(1)
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(10)
    const interval = rep.children!.find((s) => s.type === "interval")!
    expect(interval.duration_s).toBe(120)
    expect(interval.target?.zone).toBe("Z5")
    expect(interval.target?.metric).toBe("power")
    expect(interval.target?.modifier).toMatch(/cuesta/)
    const rest = rep.children!.find((s) => s.type === "rest")!
    expect(rest.duration_s).toBe(120)
    expect(rest.note).toBe("activo")
  })

  it("7x3' PZ5 cuesta 5%. R':3' activo (#1301)", () => {
    const r = parseWorkoutDescription("7x3' PZ5 cuesta 5%. R':3' activo", "ciclismo")
    expect(r.status).toBe("parsed")
    const rep = r.structure!.steps[0]
    expect(rep.reps).toBe(7)
    expect(rep.children!.find((s) => s.type === "rest")!.duration_s).toBe(180)
  })

  it("`activación` u otras palabras que EMPIEZAN por activ no se tragan", () => {
    // \b tras activ[oa]: solo la coletilla exacta pertenece al descanso.
    const r = parseWorkoutDescription("4x2' PZ5 R':2' activacion torso", "ciclismo")
    expect(r.status).toBe("partial") // la prosa sigue siendo prosa
  })
})

describe("textos rotos que deben SEGUIR cayendo a partial (no se inventa)", () => {
  it("6x8' PZ4, subiendo puerto (b21) — sin token de descanso: no hay paso que fabricar", () => {
    const r = parseWorkoutDescription("6x8' PZ4, subiendo puerto", "ciclismo")
    expect(r.status).toBe("partial")
  })

  it("r= bajada (b164) — el token r= SÍ produce paso de descanso, con nota y sin medida", () => {
    const r = parseWorkoutDescription(
      "10x2' progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
      "ciclismo",
    )
    expect(r.status).toBe("partial") // el descanso no es cuantificable → flag honesto
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(10)
    const rest = rep.children!.find((s) => s.type === "rest")!
    expect(rest.note).toBe("bajada")
  })

  it("prosa libre irreducible (b83 vi6/vi7): alcanzando 95%fcmax… → partial", () => {
    const r = parseWorkoutDescription(
      "5x4' PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. R':3' activo",
      "ciclismo",
    )
    expect(r.status).toBe("partial")
  })
})

/* -------------------------------------------------------------------------- */
/* Cobertura sobre el corpus REAL (2 exports de TrainingPeaks, 2 temporadas)   */
/*                                                                            */
/* Todos los textos de este bloque son SUYOS, copiados literalmente del        */
/* histórico (`historico-tp/y2425|y2526/workouts.csv`) o de la BD. Donde el    */
/* CSV trae `PlannedDistanceInMeters`, se comprueba contra ESE número: no      */
/* contra lo que al parser le parezca razonable, sino contra los metros que él */
/* escribió que iba a nadar.                                                   */
/* -------------------------------------------------------------------------- */

/** Suma metros y segundos del árbol, multiplicando por las reps (como `summarizeWorkload`). */
function totalMetros(steps: Step[], mult = 1): number {
  let m = 0
  for (const s of steps) {
    if (s.type === "repeat") m += totalMetros(s.children ?? [], mult * (s.reps ?? 1))
    else if (s.distance_m !== undefined) m += s.distance_m * mult
  }
  return m
}

describe("APLANADO DECLARADO — el parser dice cuándo la forma no es fiel", () => {
  it("`30' z1 + 8x20\" prog a z5 + 5' z1` (corpus, carrera): sigue `parsed` y midiendo, pero DECLARA el aplanado", () => {
    // Antes: salía `parsed` a secas. La progresión desaparecía de la estructura
    // (queda solo como texto en `target.modifier`) sin que nada lo dijera.
    const r = parseWorkoutDescription(`30' z1 + 8x20" prog a z5 + 5' z1`, "carrera")
    // Lo de siempre NO cambia (decisión P0-1, revisión 2026-08-05):
    expect(r.status).toBe("parsed")
    // …pero ahora lo declara:
    expect(r.flattened).toBeDefined()
    expect(r.flattened!.some((f) => f.kind === "progresion-sin-origen")).toBe(true)
  })

  it("la rampa COMPLETA (`Zx a Zy`) NO se declara aplanada: esa sí es fiel", () => {
    const r = parseWorkoutDescription("5x3' progresivo PZ5 a PZ6 cuesta 5-7%", "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.flattened).toBeUndefined()
  })

  it("`8' puerto progresivos PZ3 a PZ6` (BD, workouts 691/759): la rampa MIDE, no pesa cero", () => {
    // Las 10 filas de esta familia están guardadas en BD con
    // `structure_status='parsed'` y la rampa SIN `duration_s` — 0 minutos de
    // carga. Con el apóstrofo tipográfico que trae la BD, tal cual.
    const r = parseWorkoutDescription("8\u2019 puerto progresivos PZ3 a PZ6", "ciclismo")
    const ramp = r.structure!.steps[0]
    expect(ramp.type).toBe("ramp")
    expect(ramp.duration_s).toBe(480)
    // Y no se declara aplanada, porque con medida la rampa es fiel.
    expect(r.flattened).toBeUndefined()
  })
})

describe("NATACIÓN — la palabra ya no se lleva por delante los metros", () => {
  it("`10x300 variando material en Z1` (corpus): 3.000 m, los que él declara", () => {
    const r = parseWorkoutDescription("10x300 variando material en Z1", "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(3000) // PlannedDistanceInMeters = 3000
    expect(r.status).toBe("partial") // medí los metros, no entendí "variando material"
    expect(r.executionNotes).toContain("variando material")
  })

  it('`12x200/20" variados Z1` (corpus): 2.400 m, los que él declara', () => {
    const r = parseWorkoutDescription('12x200/20" variados Z1', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(2400) // PlannedDistanceInMeters = 2400
  })

  it('`800/20" AL PA Z1` (serie 2 del calentamiento del 23-12-2025): 800 m en Z1 con aletas y palas', () => {
    const r = parseWorkoutDescription('800/20" AL PA Z1', "natacion")
    const work = r.structure!.steps[0]
    expect(work.type).toBe("interval")
    expect(work.distance_m).toBe(800)
    expect(work.target?.zone).toBe("Z1")
    /* El 2026-08-12 el entrenador TRADUJO su vocabulario (`AL`=aletas,
       `PA`=palas). Hasta entonces esto salía íntegro a la nota del atleta sin
       interpretar, que era lo honesto mientras nadie supiera qué significaba.
       Ahora va donde tiene que ir: el material, en el campo de material. Los
       metros no se mueven — esto es metadato del trozo. */
    expect(work.equipment).toEqual(["aletas", "palas"])
    expect(r.status).toBe("parsed") // se midió todo Y se entendió todo
  })

  it("NO se inventa una medida donde hay varios tramos: `50Z1-25 DESC-50Z1-25ESP` sigue en prosa", () => {
    // Quedarse con el primer 50 sería medir 50 donde hay 150: medir de menos EN
    // SILENCIO. Sin cadena de reps que cierre la dosis, no se rescata.
    const r = parseWorkoutDescription("50Z1-25 DESC-50Z1-25ESP", "natacion")
    expect(totalMetros(r.structure?.steps ?? [])).toBe(0)
    expect(r.status).toBe("unparsed")
  })
})

describe("VARIAS SERIES — un calentamiento es un bloque con series dentro", () => {
  // Doctrina del entrenador (2026-08-11): "los calentamientos son una pieza que
  // tiene más cosas dentro; al final es un bloque, igual que el intenso de
  // después, que puede tener varias series." Texto real del 23-12-2025.
  const CAL_23_12 =
    '4x150/10" 50Z1-25 DESC-50Z1-25ESP / 800/20" AL PA Z1 / 2x200 5CLPROG-5CLZ1 / 4x50 PROG 1-4'

  it("devuelve las CUATRO series, no la primera", () => {
    const r = parseWorkoutDescription(CAL_23_12, "natacion")
    const series = r.structure!.steps.filter((s) => s.type !== "rest")
    expect(series).toHaveLength(4)
  })

  it("mide los 2.000 m enteros del calentamiento (antes 600: se perdían 1.400)", () => {
    const r = parseWorkoutDescription(CAL_23_12, "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(2000)
  })

  it("con el vocabulario cerrado, este calentamiento se entiende ENTERO", () => {
    // Fue el ejemplo que quedaba a medias: `AL PA` se tradujo el 2026-08-12,
    // y con `CL` = ciclos y `PROG 1-4` = progresión autorregulada ya no queda
    // ni una palabra suya sin sitio en la estructura.
    const r = parseWorkoutDescription(CAL_23_12, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.executionNotes).toBeUndefined()
    const serie2 = r.structure!.steps.find((s) => s.distance_m === 800)
    expect(serie2?.equipment).toEqual(["aletas", "palas"])
    const serie4 = r.structure!.steps.at(-1)!
    expect(serie4.progression).toEqual({ kind: "autorregulada", over_reps: 4 })
  })

  it("`2x200 5CLPROG-5CLZ1` reparte cada 200 en dos mitades, sin tocar la dosis", () => {
    // `CL` son CICLOS (corrección suya del 2026-08-12). Cinco ciclos de una
    // cosa y cinco de otra dentro del 200 = mitad y mitad, sin saber cuánto
    // avanza un ciclo ni cuánto mide la piscina.
    const r = parseWorkoutDescription(CAL_23_12, "natacion")
    const serie3 = r.structure!.steps.find(
      (s) => s.type === "repeat" && s.reps === 2 && s.children?.length === 2,
    )!
    const [prog, suave] = serie3.children!
    expect(prog!.distance_m).toBe(100)
    expect(suave!.distance_m).toBe(100)
    expect(prog!.target?.modifier).toContain("PROG")
    expect(suave!.target?.zone).toBe("Z1")
    // El conteo de ciclos es la información que no cabe en la medida.
    expect(prog!.note).toContain("5 ciclos")
    // Y NO es crol: `CL` estuvo unas horas traducido como estilo, y era falso.
    expect(prog!.stroke).toBeUndefined()
  })

  it("la barra SIN espacios sigue siendo descanso, no separador de serie", () => {
    const r = parseWorkoutDescription('8x50/10" Z6', "natacion")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.children!.find((s) => s.type === "rest")?.duration_s).toBe(10)
  })

  it("una barra seguida de un tramo suelto NO abre serie: `100. 25 PN LAT C6 PAT / 25 Z1` no suma de más", () => {
    // Los dos 25 son el desglose del 100 anterior. Contarlos aparte medía 2.524
    // donde él declara 2.500.
    const r = parseWorkoutDescription('3x200/20" AL TUBO 100. 25 PN LAT C6 PAT / 25 Z1', "natacion")
    expect(totalMetros(r.structure?.steps ?? [])).toBeLessThanOrEqual(600)
  })

  it("en CARRERA la barra separada sigue siendo descanso: `6x30\"Z8 / 30\"andando`", () => {
    // El separador de series es SOLO de natación. Aquí partir rompería lo que
    // hoy mide bien.
    const r = parseWorkoutDescription(`6x30"Z8 / 30"andando`, "carrera")
    const rep = r.structure!.steps[0]
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(6)
  })
})

/* -------------------------------------------------------------------------- */
/* Vocabulario de natación traducido por el entrenador (2026-08-12)           */
/* -------------------------------------------------------------------------- */

describe("VOCABULARIO DE NATACIÓN — su diccionario, traducido por él", () => {
  it("material y modo van a sus campos, no a un bolsón de texto", () => {
    const r = parseWorkoutDescription('4x200/10" TUBO BR pa 75Z1-25 MAX DESL.', "natacion")
    const rep = r.structure!.steps[0]!
    const trabajo = rep.children!.find((s) => s.type === "interval")!
    expect(trabajo.mode).toBe("brazada") // BR = brazos (el pull), NO pull-buoy
    expect(trabajo.equipment).toEqual(["snorkel", "palas"]) // TUBO frontal + PA
    expect(totalMetros(r.structure!.steps)).toBe(800) // los metros no se mueven
  })

  it("`PN` es PIES (patada), no pull — él se corrigió en el dictado", () => {
    const r = parseWorkoutDescription('8x50/10" PN AL', "natacion")
    const trabajo = r.structure!.steps[0]!.children!.find((s) => s.type === "interval")!
    expect(trabajo.mode).toBe("patada")
    expect(trabajo.equipment).toEqual(["aletas"])
  })

  it("`RT200` es un ritmo objetivo, no una medida: antes tumbaba el tramo entero", () => {
    const r = parseWorkoutDescription("4x50 RT200 c/1'", "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(200) // antes: 0
    const trabajo = r.structure!.steps[0]!.children!.find((s) => s.type === "interval")!
    expect(trabajo.target?.modifier).toContain("RT200")
    expect(trabajo.target?.metric).toBe("pace")
  })

  it("`RESP C3-C5` es cadencia de respiración: se aparta sin comerse el tramo de al lado", () => {
    // Sin el candado, `RESP C3 - 50 RESP C5` se tragaba el `- 50`: un tramo de
    // 50 m desaparecido dentro de lo que parecía una cadencia.
    const r = parseWorkoutDescription('8x100/10" AL 50 RESP C3 - 50 RESP C5', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(800) // antes: 0
  })

  it("varios modos turnándose NO eligen uno: `remadas/técnica/nado` no es 'nado'", () => {
    // Un `Step` solo admite un `mode`; quedarse con el primero sería inventar.
    const r = parseWorkoutDescription(
      "2x(2x(75/2' Z8/1')) + 400 remadas/técnica/nado Z1",
      "natacion",
    )
    const bloque = r.structure!.steps.find((s) => s.distance_m === 400)!
    expect(bloque.mode).toBeUndefined()
    expect(r.executionNotes).toContain("remadas/técnica/nado")
  })
})

describe("ALTERNANCIA — `4/` y `1-`: una de cada", () => {
  it('`12x100/10" 4/ … 4/ … 4/ …`: tres grupos de cuatro, 1.200 m exactos', () => {
    const r = parseWorkoutDescription(
      '12x100/10" 4/ 25Z1 25DESC 50Z1 4/ 25 PN 25 Z1 4/ 25M - 25 ESP- 50 Z1',
      "natacion",
    )
    expect(totalMetros(r.structure!.steps)).toBe(1200) // antes: 0 (caía a prosa)
    const grupos = r.structure!.steps.filter((s) => s.type === "repeat")
    expect(grupos).toHaveLength(3)
    expect(grupos.every((g) => g.reps === 4)).toBe(true)
    // Los tres grupos tienen contenido DISTINTO: eso es la alternancia.
    const g3 = grupos[2]!.children!
    expect(g3[0]!.stroke).toBe("mariposa")
    expect(g3[1]!.stroke).toBe("espalda")
  })

  it('`8x100/15" 1- … 1- … 1- … 1- …`: ocho repes rotando entre cuatro contenidos', () => {
    const r = parseWorkoutDescription(
      '8x100/15" 1-resp C3-C5 1- 5 CL PROG -5 CL Z1 1- PROG Z3 1- M-ESP-BZ-CR',
      "natacion",
    )
    expect(totalMetros(r.structure!.steps)).toBe(800) // antes: 0
    const ciclo = r.structure!.steps[0]!
    expect(ciclo.type).toBe("repeat")
    expect(ciclo.reps).toBe(2) // 8 repes / 4 contenidos = 2 vueltas
    // CINCO tramos, no cuatro: el contenido `5 CL PROG - 5 CL Z1` es a su vez
    // una alternancia POR CICLOS y reparte esa repetición de 100 en 50 y 50.
    const tramos = ciclo.children!.filter((s) => s.type === "interval")
    expect(tramos).toHaveLength(5)
    expect(tramos.map((s) => s.distance_m)).toEqual([100, 50, 50, 100, 100])
  })

  it("si el ciclo no cabe entero en las repeticiones, NO se fuerza", () => {
    // `1/ … 2/ …` suma 3, que no divide a 8: ahí `2/` parece un ordinal, no un
    // tamaño de grupo. Ante la duda, el camino de siempre.
    const r = parseWorkoutDescription(
      '8x100/10" 1/ 25 recobro subacuatico - 25 Z1 2/ 25 máximo empuje - 25 Z1',
      "natacion",
    )
    expect(totalMetros(r.structure?.steps ?? [])).toBe(0)
  })

  it("`prog 1-4` NO es alternancia: es progresivo de la 1 a la 4", () => {
    const r = parseWorkoutDescription('8x50/10" prog 1-4', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(400)
    expect(r.structure!.steps.filter((s) => s.type === "repeat")).toHaveLength(1)
  })

  it("el desglose solo se expande si CUADRA: `50Z1-25 DESC-50Z1-25ESP` son 150 exactos", () => {
    const r = parseWorkoutDescription('4x150/10" 50Z1-25 DESC-50Z1-25ESP', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(600)
    const hijos = r.structure!.steps[0]!.children!
    expect(
      hijos.filter((s) => s.distance_m !== undefined).map((s) => s.distance_m),
    ).toEqual([50, 25, 50, 25])
  })

  it("cuando el desglose NO cuadra, la repetición conserva su dosis entera", () => {
    // `50 Z1 - 25 PN` son 75 escritos donde la repetición es de 150. Quedarse
    // con los 75 sería medir de menos EN SILENCIO.
    const r = parseWorkoutDescription('4x150/10" TUBO 50 Z1 - 25 PN', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(600)
  })

  it("`DESC` se NADA (a ritmo de recuperación), no es parar en la pared", () => {
    // Si fuera una parada, la repetición de 150 mediría 125.
    const r = parseWorkoutDescription('4x150/10" 50Z1-25 DESC-50Z1-25ESP', "natacion")
    const desc = r.structure!.steps[0]!.children!.find((s) => s.note === "DESC")!
    expect(desc.type).toBe("rest") // recuperación…
    expect(desc.distance_m).toBe(25) // …pero nadada: suma al volumen
  })
})

describe("ALTERNANCIA CON CUENTA — la que NO se representa, va a notas y AVISA", () => {
  // Su escritura del 2026-08-27: `8x100/10" 3Z1-1EST` = "de cada cuatro, tres
  // en Z1 y una a estilos". No se descompone en estructura (decisión suya: la
  // técnica de un Z1 es texto para el atleta, no forma para el reloj). Lo que
  // sí es innegociable: no inventarse una pieza que él no escribió, y no
  // llevarse la zona ni el volumen por delante al mandar el texto a notas.

  it("`3- Z1 1- EST` NO funde las dos variantes en una pieza que es Z1 y estilos a la vez", () => {
    const r = parseWorkoutDescription('8x100/10" 3- Z1 1- EST', "natacion")
    const pieza = r.structure!.steps[0]!.children!.find((s) => s.type === "interval")!
    // Antes: {distance_m:100, stroke:"estilos", target:{zone:"Z1"}} ×8 — un
    // cien que era las dos cosas a la vez, y sin un solo aviso.
    expect(pieza.stroke).toBeUndefined()
    expect(pieza.target?.zone).toBeUndefined()
  })

  it("`3- Z1 1- EST` avisa por escrito en vez de callarse", () => {
    const r = parseWorkoutDescription('8x100/10" 3- Z1 1- EST', "natacion")
    expect(r.status).toBe("partial")
    expect(r.warnings.some((w) => /Alternancia por repetición no representable/.test(w))).toBe(true)
  })

  it("su texto sobrevive entero en las notas del atleta", () => {
    const r = parseWorkoutDescription('8x100/10" 3- Z1 1- EST', "natacion")
    expect(r.executionNotes).toContain("Z1")
    expect(r.executionNotes).toContain("EST")
  })

  it("la dosis no se pierde: los 800 m siguen ahí", () => {
    const r = parseWorkoutDescription('8x100/10" 3- Z1 1- EST', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(800)
  })

  it("las cuatro escrituras de la misma notación acaban igual: dosis entera y a notas", () => {
    for (const txt of [
      '8x100/10" 3- Z1 1- EST', // con guion en el contador
      '8x100/10" 3Z1-1EST', // pegada, como la escribe él
      '8x100/10" 3 Z1 - 1 EST', // suelta
      '8x100/10" 1 Z1 - 1 EST', // la misma con cuenta 1 (12 veces en su histórico)
    ]) {
      const r = parseWorkoutDescription(txt, "natacion")
      expect(totalMetros(r.structure!.steps), txt).toBe(800)
      expect(r.status, txt).toBe("partial")
      expect(r.warnings.length, txt).toBeGreaterThan(0)
    }
  })

  it("UNA sola marca no reparte nada: no dispara el rechazo", () => {
    // `1-` suelto no es una alternancia — hacen falta DOS grupos.
    const r = parseWorkoutDescription('8x100/10" Z1', "natacion")
    expect(r.status).toBe("parsed")
    expect(totalMetros(r.structure!.steps)).toBe(800)
  })

  it("el `1- … 1- …` que SÍ se representa sigue intacto", () => {
    // El rechazo solo cubre lo que no se sabe repartir: la alternancia de uno
    // en uno se lee entera y no debe caer en él.
    const r = parseWorkoutDescription('8x100/10" 1- Z1 1- EST', "natacion")
    expect(r.status).toBe("parsed")
    expect(r.warnings).toHaveLength(0)
    const hijos = r.structure!.steps[0]!.children!.filter((s) => s.type === "interval")
    expect(hijos[0]!.target?.zone).toBe("Z1")
    expect(hijos[1]!.stroke).toBe("estilos")
  })

  it("`prog 1-4` sigue siendo progresión, no dos marcas de alternancia", () => {
    const r = parseWorkoutDescription('8x50/10" prog 1-4', "natacion")
    expect(r.warnings.some((w) => /Alternancia por repetición/.test(w))).toBe(false)
    expect(totalMetros(r.structure!.steps)).toBe(400)
  })
})

describe("LOCOMOTOR — una estructura generable, no una etiqueta", () => {
  it("`800 LOCOMOTOR Z4-Z1` genera los 14 trozos con las distancias de la pirámide", () => {
    const r = parseWorkoutDescription("800 LOCOMOTOR Z4-Z1", "natacion")
    const pasos = r.structure!.steps
    expect(pasos.map((s) => s.distance_m)).toEqual([
      25, 25, 50, 50, 75, 75, 100, 100, 75, 75, 50, 50, 25, 25,
    ])
    expect(totalMetros(pasos)).toBe(800) // la suma cuadra con lo declarado
  })

  it("solo la PRIMERA zona queda en `target.zone`; la segunda va en `note` — es UNA pieza, no dos etiquetas sueltas", () => {
    // Corrección del entrenador (2026-08-28): un locomotor es una FORMA de
    // nadar una pieza continua, no una lista de series. Si las dos zonas
    // quedaran en `target.zone`, la segunda cortaría la racha de la primera
    // como si fuera un descanso real (ver el test de LA MEDIDA, más abajo).
    const r = parseWorkoutDescription("800 LOCOMOTOR Z4-Z1", "natacion")
    const pasos = r.structure!.steps
    const primerZona = pasos.filter((_, i) => i % 2 === 0)
    const segundaZona = pasos.filter((_, i) => i % 2 === 1)
    expect(primerZona.every((s) => s.target?.zone === "Z4")).toBe(true)
    expect(segundaZona.every((s) => s.target?.zone === undefined)).toBe(true)
    // Su zona no se olvida: sigue constando, en la nota.
    expect(segundaZona.every((s) => s.note === "Z1")).toBe(true)
  })

  it('`500/40" AL PA. LOCOMOTOR Z1-Z2`: ocho trozos, 500 exactos, con su material', () => {
    const r = parseWorkoutDescription('500/40" AL PA. LOCOMOTOR Z1-Z2', "natacion")
    const trabajo = r.structure!.steps.filter((s) => s.type === "interval")
    expect(trabajo.map((s) => s.distance_m)).toEqual([25, 25, 50, 50, 75, 75, 100, 100])
    expect(totalMetros(r.structure!.steps)).toBe(500)
    expect(trabajo[0]!.equipment).toEqual(["aletas", "palas"])
  })

  it("un tamaño que él NO ha dictado no se extrapola", () => {
    // Solo dio la regla para 500 y 800. Inventar la pirámide de 600 sería
    // exactamente el tipo de suposición que este trabajo viene a evitar.
    const r = parseWorkoutDescription("600 LOCOMOTOR Z1-Z2", "natacion")
    expect(totalMetros(r.structure?.steps ?? [])).toBe(0)
    expect(r.warnings.join(" ")).toContain("LOCOMOTOR de 600 m")
  })

  it("`2x800 LOCOMOTOR Z1-Z2`: la cadena de reps ENVUELVE la pirámide entera, no la repite en piezas sueltas", () => {
    const r = parseWorkoutDescription("2x800 LOCOMOTOR Z1-Z2", "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(1600)
    const rep = r.structure!.steps[0]!
    expect(rep.type).toBe("repeat")
    expect(rep.reps).toBe(2)
    expect(rep.children).toHaveLength(14)
  })

  describe("LA MEDIDA — el arreglo es esto: deja de contarse en piezas sueltas", () => {
    // Medido en vivo antes de este arreglo (`measureHardness` con la celda
    // Z1, que es como se mide en el catálogo): `800 LOCOMOTOR Z1-Z2` daba 7
    // piezas y continuidad 0,2500 — ocho veces menos que el mismo 800 liso.
    // Un `800 locomotor` no se para entre tramos: tiene que medir igual.
    it("`800 LOCOMOTOR Z1-Z2` da 1 pieza y continuidad 1,0000, igual que `800 Z1`", () => {
      const loco = parseWorkoutDescription("800 LOCOMOTOR Z1-Z2", "natacion")
      const liso = parseWorkoutDescription("800 Z1", "natacion")
      const mLoco = measureHardness(loco.structure, { cellZone: "Z1" })
      const mLiso = measureHardness(liso.structure, { cellZone: "Z1" })
      expect(mLoco.pieces).toBe(1)
      expect(mLoco.continuity).toBeCloseTo(1, 4)
      expect(mLoco.pieces).toBe(mLiso.pieces)
      expect(mLoco.continuity).toBeCloseTo(mLiso.continuity, 4)
    })

    it("se sostiene bajo repetición: `2x800 LOCOMOTOR Z1-Z2` también da 1 pieza y continuidad 1,0000", () => {
      const r = parseWorkoutDescription("2x800 LOCOMOTOR Z1-Z2", "natacion")
      const m = measureHardness(r.structure, { cellZone: "Z1" })
      expect(m.pieces).toBe(1)
      expect(m.continuity).toBeCloseTo(1, 4)
    })

    it("`N CL` sigue igual: `2x200 5CL PROG - 5CL Z1` sigue dando 1 pieza y continuidad 1,0000", () => {
      // El modelo a seguir no se ha tocado — sigue midiendo como siempre.
      const r = parseWorkoutDescription("2x200 5CL PROG - 5CL Z1", "natacion")
      const m = measureHardness(r.structure, { cellZone: "Z1" })
      expect(m.pieces).toBe(1)
      expect(m.continuity).toBeCloseTo(1, 4)
    })
  })
})

describe("CICLOS — `CL` son ciclos, no crol (corrección del entrenador 2026-08-12)", () => {
  it("`CL` NO marca el estilo: un `5CL` ya no dice que el tramo se nada a crol", () => {
    // Estuvo unas horas traducido como `stroke: crol` y era falso: el mismo
    // texto lo escribe él con palabras — `5 ciclos Z1 - 5 ciclos prog Z3`.
    const r = parseWorkoutDescription("200 5CL PROG - 5CL Z1", "natacion")
    for (const s of r.structure!.steps) expect(s.stroke).toBeUndefined()
  })

  it("`CR` sí sigue siendo crol: la corrección es solo de `CL`", () => {
    const r = parseWorkoutDescription('4x100/10" CR Z1', "natacion")
    expect(r.structure!.steps[0]!.children![0]!.stroke).toBe("crol")
  })

  it("`200 10 CL PROG - 10 CL Z1`: mitad y mitad, y la dosis sigue siendo 200", () => {
    const r = parseWorkoutDescription("200 10 CL PROG -10 CL Z1", "natacion")
    const pasos = r.structure!.steps
    expect(totalMetros(pasos)).toBe(200) // la cabecera cierra la dosis
    expect(pasos.map((s) => s.distance_m)).toEqual([100, 100])
    expect(pasos[0]!.target?.modifier).toContain("PROG")
    expect(pasos[1]!.target?.zone).toBe("Z1")
    expect(pasos.every((s) => s.note?.includes("ciclos"))).toBe(true)
  })

  it("una pieza de TIEMPO se reparte igual: `6' 10 CL Z1 - 10CL PROG` son 180 s y 180 s", () => {
    const r = parseWorkoutDescription("6' 10 CL Z1 - 10CL PROG", "natacion")
    expect(r.structure!.steps.map((s) => s.duration_s)).toEqual([180, 180])
  })

  it("los ciclos NUNCA se leen como metros: un `10 CL` no es un tramo de 10 m", () => {
    // Sin tapar el contador, `swimPieceStarts` veía dos tramos de 10 m dentro
    // de la pieza — diez metros inventados donde hay un contador.
    const r = parseWorkoutDescription("200 10 CL PROG -10 CL Z1", "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(200)
    expect(r.structure!.steps.some((s) => s.distance_m === 10)).toBe(false)
  })

  it("si el reparto no cae en largos, NO se fuerza: la pieza conserva su dosis", () => {
    // `400` entre 5 y 10 ciclos serían 133,33 m. Sin regla suya, no se inventa.
    const r = parseWorkoutDescription('400/20" 5CL PROG - 10CL Z1', "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(400)
    expect(r.structure!.steps.filter((s) => s.type === "interval")).toHaveLength(1)
    expect(r.status).toBe("partial")
    expect(r.warnings.join(" ")).toContain("ciclos")
  })

  it("con una pieza DELANTE, la que alterna es la última: `2x 200 resp C3-C5 200 10CL…`", () => {
    // El `200` escondido delante no puede colarse como vocabulario de la pieza
    // que alterna: si se cuela, el bloque mide 2×200 donde son 2×400.
    const r = parseWorkoutDescription(
      '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1',
      "natacion",
    )
    expect(totalMetros(r.structure!.steps)).toBe(800)
    const hijos = r.structure!.steps[0]!.children!
    expect(hijos.map((s) => s.distance_m)).toEqual([200, 100, 100])
  })

  it("`5 ciclos` escrito con palabras es lo mismo que `5CL`", () => {
    const r = parseWorkoutDescription("200 5 ciclos Z1 - 5 ciclos PROG", "natacion")
    expect(r.structure!.steps.map((s) => s.distance_m)).toEqual([100, 100])
  })
})

describe("ORDINALES — `1º 2º 3º` es la misma alternancia que `1-`", () => {
  // Confirmado por el entrenador el 2026-08-12, sin matices. Formas suyas
  // barridas sobre el corpus entero: `1º`, `1º.`, `1ª`, `1.`, y ninguna más.
  it("`4x300/20" + '" 1º … 2º … 3º … 4º …`: cuatro repes distintas, 1.200 m exactos', () => {
    const r = parseWorkoutDescription(
      '4x300/20" 1º Z1 2º 25 DESC - 75 Z1 3º 25 PN ESP - 75 Z1 4º 100 EST - 200 PROG Z2',
      "natacion",
    )
    expect(totalMetros(r.structure!.steps)).toBe(1200) // 4 × 300, ni un metro más
    // La 1ª es un Z1 liso; la 4ª sí desglosa y cuadra (100 + 200 = 300).
    expect(r.structure!.steps[0]!.target?.zone).toBe("Z1")
  })

  it("`1º.` con punto y `1ª` femenino son la misma marca", () => {
    for (const txt of [
      '6x100/10" 1º RESP C3 / 2º Z1',
      '6x100/10" 1º. RESP C3 2º. Z1',
      '6x100/10" 1ª RESP C3 2ª Z1',
      '6x100/10" 1. RESP C3 1. Z1',
    ]) {
      const r = parseWorkoutDescription(txt, "natacion")
      expect(totalMetros(r.structure!.steps)).toBe(600)
      expect(r.structure!.steps[0]!.reps).toBe(3) // 6 repes / 2 contenidos
    }
  })

  it("`1ª fase / 2ª fase` NO es alternancia: son las fases de la brazada", () => {
    const r = parseWorkoutDescription(
      '4x50/10" remadas. 1ªfase / 2ª fase / 3ªfase',
      "natacion",
    )
    expect(totalMetros(r.structure!.steps)).toBe(200) // 4 × 50, sin repartir
    expect(r.structure!.steps[0]!.reps).toBe(4)
  })

  it("CUATRO ordinales para TRES repeticiones se rechaza", () => {
    // Su propia inconsistencia: `3x800/30" 1º … 2º … 3º … 4º …`. 4 no divide
    // a 3, así que el candado del ciclo tumba la región entera.
    const r = parseWorkoutDescription(
      '3x800/30" 1º 150Z1 150Z2 2º LOCOMOTOR Z1-Z2 3º 100Z1-100Z2 4º 200Z1-200Z2',
      "natacion",
    )
    expect(totalMetros(r.structure?.steps ?? [])).not.toBe(2400)
  })

  it("un decimal no es un ordinal: `1.` exige que detrás NO vaya un dígito", () => {
    const r = parseWorkoutDescription("2.5 km Z2", "carrera")
    expect(r.structure!.steps[0]!.distance_m).toBe(2500)
  })
})

describe("PROG 1-N — progresión AUTORREGULADA, no una rampa prescrita", () => {
  // Doctrina suya: el destino es SU ritmo de entrenamiento, y el `1-4` dice
  // sobre cuántas repeticiones se reparte la subida.
  it("`8x50/10\" prog 1-4` va al campo del repeat, no a un modificador de texto", () => {
    const r = parseWorkoutDescription('8x50/10" prog 1-4', "natacion")
    const rep = r.structure!.steps[0]!
    expect(rep.progression).toEqual({ kind: "autorregulada", over_reps: 4 })
    // Ya no está aplanada a texto: eso era lo que la hacía invisible.
    expect(rep.children![0]!.target?.modifier).toBeUndefined()
    expect(totalMetros(r.structure!.steps)).toBe(400)
  })

  it("`over_reps` NO es el nº de repeticiones: en `6x50 prog 1-3` son seis y tres", () => {
    const r = parseWorkoutDescription('6x50/10" prog 1-3', "natacion")
    expect(r.structure!.steps[0]!.reps).toBe(6)
    expect(r.structure!.steps[0]!.progression?.over_reps).toBe(3)
  })

  it("su progresión DE la progresión se ve sola: `1-3` en la semana 1, `1-4` en la 3", () => {
    const s1 = parseWorkoutDescription('6x50/10" prog 1-3', "natacion")
    const s3 = parseWorkoutDescription('8x50/10" prog 1-4', "natacion")
    expect(s1.structure!.steps[0]!.progression?.over_reps).toBe(3)
    expect(s3.structure!.steps[0]!.progression?.over_reps).toBe(4)
  })

  it("con reps anidadas cuelga de la serie INTERNA: `2x 4x100 prog 1-4`", () => {
    const r = parseWorkoutDescription('2x 4x100/20" prog 1-4', "natacion")
    const fuera = r.structure!.steps[0]!
    expect(fuera.progression).toBeUndefined() // no progresa ENTRE las dos series
    expect(fuera.children![0]!.progression?.over_reps).toBe(4)
  })

  it("la dureza NO sube por una progresión autorregulada", () => {
    // Es preparación, no estímulo dosificado. Si contara como trabajo extra,
    // sobreestimaría todos sus calentamientos.
    const con = parseWorkoutDescription('8x50/10" prog 1-4', "natacion")
    const sin = parseWorkoutDescription('8x50/10"', "natacion")
    expect(measureHardness(con.structure!)).toEqual(measureHardness(sin.structure!))
    // Y con una zona objetivo declarada, que es como se mide en el catálogo.
    expect(measureHardness(con.structure!, { targetZone: "Z2" })).toEqual(
      measureHardness(sin.structure!, { targetZone: "Z2" }),
    )
  })

  it("`prog 1-4 Z3-Z7` NO es autorregulada: ahí SÍ declaró destino", () => {
    // Esa es progresión PRESCRITA (la que cabe en un `ramp`). Marcarla como
    // autorregulada borraría las zonas que él escribió.
    const r = parseWorkoutDescription('8x50/20" prog 1-4 Z3-Z7', "natacion")
    expect(r.structure!.steps[0]!.progression).toBeUndefined()
  })

  it("`prog 0-100` NO son repeticiones: es del 0 al 100%", () => {
    const r = parseWorkoutDescription('200/20" prog 0-100', "natacion")
    const conProg = (r.structure?.steps ?? []).some((s) => s.progression)
    expect(conProg).toBe(false)
  })

  it("`PROG 2-25` es un PROG y la marca `2-`, no `prog 2 a 25`", () => {
    // `8x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB…`: el segundo número
    // tiene dos dígitos, así que no puede ser una repetición.
    const r = parseWorkoutDescription('8x75/10" 25 PROG 2-25 REC SUB', "natacion")
    const conProg = (r.structure?.steps ?? []).some((s) => s.progression)
    expect(conProg).toBe(false)
  })

  it("ordinales y `prog 1-N` en la misma frase: ninguno se come al otro", () => {
    const r = parseWorkoutDescription(
      '6x100/10" 1. Z1 1. puños-ok-manos-prog 6x50/10" prog 1-3',
      "natacion",
    )
    const [alternancia, progresiva] = r.structure!.steps
    expect(alternancia!.reps).toBe(3) // 6 repes / 2 contenidos
    expect(alternancia!.progression).toBeUndefined()
    expect(progresiva!.progression?.over_reps).toBe(3)
    expect(totalMetros(r.structure!.steps)).toBe(900) // 600 + 300
  })
})

describe("VOCABULARIO NUEVO — dictado el 2026-08-12", () => {
  it("`MAT CRUZ` es una pala y una aleta: material sí, pero el 'cruzado' a la nota", () => {
    const r = parseWorkoutDescription('2x400/20" MAT CRUZ', "natacion")
    const paso = r.structure!.steps[0]!.children![0]!
    expect(paso.equipment).toEqual(["palas", "aletas"])
    expect(paso.note).toContain("MAT CRUZ")
  })

  it("`material cruzado` (en palabras) se lee igual", () => {
    const r = parseWorkoutDescription("400 material cruzado Z1", "natacion")
    expect(r.structure!.steps[0]!.equipment).toEqual(["palas", "aletas"])
  })

  it("`PMD`, `PM` y `GAMBRILL` son ejercicios suyos: reconocidos, literales en la nota", () => {
    // No tienen campo en el modelo (no hay "foco técnico"), así que el nombre
    // se conserva tal cual — que es lo que él lee.
    for (const marca of ["PMD", "PM", "GAMBRILL"]) {
      const r = parseWorkoutDescription(`4x100/10" ${marca} Z1`, "natacion")
      const paso = r.structure!.steps[0]!.children![0]!
      expect(totalMetros(r.structure!.steps)).toBe(400)
      expect(paso.note).toContain(marca)
    }
  })
})

describe("SEPARADOR DE BLOQUE — `-----` y ` · ` parten la sesión en actos", () => {
  it("`-----` (su puño, 41 sesiones del corpus): cada acto se mide entero, no solo el último", () => {
    // Antes: la región entera caía a notas y la sesión medía 0 m / 1500 s.
    const r = parseWorkoutDescription(
      `20'Z1 4x40" progresivos -------- 2x2000/2' Z5 5'Z1 6x400/1' Z6 -------- 5'Z1`,
      "carrera",
    )
    // 2×2000 + 6×400 = 6400 m. Ni un metro más: los tramos de tiempo no aportan.
    expect(totalMetros(r.structure!.steps)).toBe(6400)
  })

  it("`·` (pegamento de la app, 7 filas del catálogo): recupera TODOS los tramos", () => {
    const r = parseWorkoutDescription(
      `6x100Z4 r=10" · R=100Z1 · 3x200Z4 r=20" · R=100Z1 · 3x50Z4 r=10"`,
      "natacion",
    )
    expect(r.status).toBe("parsed")
    // 600 + 600 + 150 de trabajo + 2×100 de recuperación = 1550 m, que es
    // EXACTAMENTE lo que guarda la estructura de esa fila en BD (#3564).
    expect(totalMetros(r.structure!.steps)).toBe(1550)
  })

  it("el separador NO se traga un `R=` que va pegado sin él", () => {
    // `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` (#3575): el primer acto trae su
    // recuperación de serie SIN separador delante. 600 + 100 + 800 = 1500.
    const r = parseWorkoutDescription(`3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"`, "natacion")
    expect(r.status).toBe("parsed")
    expect(totalMetros(r.structure!.steps)).toBe(1500)
  })

  it("UN guion NO es separador: los rangos y la alternancia siguen intactos", () => {
    // `Z3-Z7`, `600-500-400`, `1-` … el reconocedor exige TRES o más.
    const rango = parseWorkoutDescription(`8x50/10" prog 1-4 Z3-Z7`, "natacion")
    expect(totalMetros(rango.structure!.steps)).toBe(400)
    // La rampa de bici va con UN guion (`prog PZ4-PZ5`): si el guion partiera,
    // la rampa se quedaría sin destino.
    const rampa = parseWorkoutDescription(`20' prog PZ4-PZ5`, "ciclismo")
    expect(rampa.structure!.steps[0]!.type).toBe("ramp")
    // Y la alternancia `1-` sigue leyéndose entera.
    const alt = parseWorkoutDescription(`6x100/10" 1- Z1 1- PROG`, "natacion")
    expect(totalMetros(alt.structure!.steps)).toBe(600)
  })

  it("no parte dentro de paréntesis (mismo criterio que `+` y `;`)", () => {
    const r = parseWorkoutDescription(`2x(200Z4 · 100Z1)`, "natacion")
    expect(totalMetros(r.structure!.steps)).toBe(600)
  })
})

/* -------------------------------------------------------------------------- */
/* La equivalencia `o`: el mismo descanso escrito dos veces                    */
/* -------------------------------------------------------------------------- */

describe("EQUIVALENCIA `o` — con dos formas escritas se elige por UNIDAD, no por gusto", () => {
  it("`R':3' o 200Z1` (dos puntos): el entreno va en metros, así que el descanso son 200 m", () => {
    const r = parseWorkoutDescription(`2x(2x75 Z7 r':1'30") R':3' o 200Z1`, "natacion")
    expect(r.status).toBe("parsed")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", distance_m: 200, target: { zone: "Z1" } })
  })

  it("`R';3' o 200Z1` (punto y coma): su otro separador se lee igual", () => {
    const r = parseWorkoutDescription(`2x(4x50 c/1'30) R';3' o 200Z1`, "natacion")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", distance_m: 200, target: { zone: "Z1" } })
  })

  it("`)/10' o 600Z1` (la barra, sin `R`): también es un descanso de serie", () => {
    const r = parseWorkoutDescription(`4x(4x25/5"Z8)/10' o 600Z1`, "natacion")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", distance_m: 600, target: { zone: "Z1" } })
  })

  it("`r'=2'30 o 100 Z1` (minúscula, `=`, y la zona separada): es INTRA y también se lee en metros", () => {
    const r = parseWorkoutDescription(`3x200 Z6  r'=2'30 o 100 Z1`, "natacion")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", distance_m: 100, target: { zone: "Z1" } })
  })

  it("el apóstrofo TIPOGRÁFICO se lee igual que el recto (él escribe los dos)", () => {
    const curvo = parseWorkoutDescription(`2x(2x75 Z7 r’:1’30") R’:3’ o 200Z1`, "natacion")
    const recto = parseWorkoutDescription(`2x(2x75 Z7 r':1'30") R':3' o 200Z1`, "natacion")
    expect(curvo.structure).toEqual(recto.structure)
  })

  it("el lado descartado NO se pierde: sigue en la nota del último paso", () => {
    const r = parseWorkoutDescription(`2x(2x75 Z7 r':1'30") R':3' o 200Z1`, "natacion")
    expect(r.structure!.steps[0].note).toBe(`o 3'`)
  })

  it("los 200 m de descanso ya CUENTAN al medir (antes la fila medía cero de recuperación)", () => {
    const r = parseWorkoutDescription(`2x(2x75 Z7 r':1'30") R':3' o 200Z1`, "natacion")
    const m = measureHardness(r.structure, { targetZone: "Z7" })
    expect(m.unit).toBe("m")
    expect(m.recoverySeconds).toBe(400)
  })

  it("un entreno en TIEMPO se queda con el lado en tiempo: la regla es simétrica", () => {
    const r = parseWorkoutDescription(`5x4' Z4 R:400 o 3'`, "carrera")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", duration_s: 180 })
    expect(serie.note).toBe("o 400")
  })

  it("`… o la bajada` NO es una equivalencia: prosa a la nota, como siempre", () => {
    const r = parseWorkoutDescription(`2x(3x50 c/2') R':3' o la bajada`, "natacion")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", duration_s: 180 })
    expect(serie.note).toBe("o la bajada")
  })

  it("sin `o` no se toca nada: un descanso en tiempo sigue siendo un descanso en tiempo", () => {
    const r = parseWorkoutDescription(`2x(4x50 c/1'30) R':3'`, "natacion")
    const serie = r.structure!.steps[0]
    expect(serie.children![1]).toEqual({ type: "rest", duration_s: 180 })
  })
})

describe("UNA MARCA SUYA ENTRE LA MEDIDA Y LA BARRA — `4x50 TOPE /40\"`", () => {
  /**
   * `SLASH_REST_RE` exigía el dígito PEGADO a la barra. Cualquier marca suya en
   * medio rompía el par medida-descanso y el fragmento entero se iba a
   * `executionNotes` — con sus metros dentro. Medido sobre sus dos corpus:
   * 24 filas del histórico lo hacen (TOPE 10, BZ 4, PROG 4, `suave.` 3) y CERO
   * del catálogo, que viene normalizado.
   *
   * A/B contra HEAD sobre sus 543 sesiones: 8 mejoran (6 de `partial` a
   * `parsed`), +2.475 m, y NINGUNA empeora.
   */
  it("`4x50 TOPE /40\"` mide los 200 m y el descanso de 40\"", () => {
    const r = parseWorkoutDescription(`4x50 TOPE /40"`, "natacion")
    expect(r.status).toBe("parsed")
    const serie = r.structure!.steps[0]
    expect(serie.reps).toBe(4)
    expect(serie.children![0].distance_m).toBe(50)
    expect(serie.children![1]).toMatchObject({ type: "rest", duration_s: 40 })
  })

  it("la marca NO se pierde: sigue llegando al paso", () => {
    const r = parseWorkoutDescription(`4x50 TOPE /40"`, "natacion")
    const paso = r.structure!.steps[0].children![0]
    expect(paso.note).toContain("TOPE")
  })

  it("y `4x50/40\" TOPE`, que ya funcionaba, sigue dando lo mismo", () => {
    const conMarcaDelante = parseWorkoutDescription(`4x50 TOPE /40"`, "natacion")
    const conMarcaDetras = parseWorkoutDescription(`4x50/40" TOPE`, "natacion")
    expect(conMarcaDelante.structure).toEqual(conMarcaDetras.structure)
  })

  it("vale para cualquier marca de su vocabulario, no solo TOPE", () => {
    for (const texto of [`8x25 BZ /20"`, `6x30" PROG /1'30"`, `10x50 PA /15"`]) {
      const r = parseWorkoutDescription(texto, "natacion")
      expect(r.structure, texto).not.toBeNull()
      expect(r.structure!.steps[0].children![1], texto).toMatchObject({ type: "rest" })
    }
  })

  it("la PROSA sigue cayendo donde caía: tres palabras seguidas no son una marca", () => {
    // El candado son DOS marcas como mucho. Más que eso es prosa, y la prosa no
    // puede colarse como si fuera un descanso.
    const r = parseWorkoutDescription(`4x50 esto es prosa larga /40"`, "natacion")
    expect(r.status).not.toBe("parsed")
  })

  it("no le roba la barra a lo que ya la usaba bien", () => {
    const r = parseWorkoutDescription(`8x50/30" Z6`, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0].children![1]).toMatchObject({ type: "rest", duration_s: 30 })
  })
})

/* -------------------------------------------------------------------------- */
/* LA SEGUNDA PASADA DE RESCATE                                               */
/* -------------------------------------------------------------------------- */

/**
 * Un segmento que se iba ENTERO a notas se vuelve a mirar antes de rendirse
 * (`rescatarSegmento`). El porqué está en su docblock; aquí van los casos
 * reales de su histórico que lo motivaron y los candados que impiden que se
 * cuenten metros dos veces.
 *
 * Medido sobre sus 148 sesiones de nado con total planificado (el patrón oro
 * es `PlannedDistanceInMeters` de su export de TrainingPeaks):
 * 321.395 m → 364.343 m. 48 sesiones mejoran, NINGUNA empeora.
 */
describe("segunda pasada de rescate: lo que se iba entero a notas", () => {
  it("una distancia DESNUDA detrás de un desglose es una pieza suya, no cola", () => {
    // Fila real de su histórico: tres bloques de 12x50 y tres de 600, 3.600 m
    // planificados. Se leían 1.200. El `600 AL VLM` empieza por una distancia
    // desnuda y por eso la frontera de bloque de siempre no lo ve.
    const r = parseWorkoutDescription(
      `12x50/10". 1 Z1 - 1 PROG Z2 600 AL VLM 12x50/10". 1 Z3 - 1 Z1 600 PA res c3-c5 12x50/10" 1 25M25ESP -1 Z1 600 AL PA VML resp C3`,
      "natacion",
    )
    expect(summarizeWorkload(r.structure!).total_distance_m).toBe(3000)
  })

  it("lo que TODAVÍA falta, dicho con su número: `res C3-C5` tumba su pieza", () => {
    // `600 PA res c3-c5` es un 600 suyo con material y patrón de respiración.
    // La respiración escrita `res C3-C5` no está en el léxico y se lleva por
    // delante la pieza entera: son los 600 m que faltan para los 3.600 de la
    // fila de arriba. No se parchea aquí: es vocabulario, no gramática.
    const r = parseWorkoutDescription(`600 PA res c3-c5`, "natacion")
    expect(r.status).toBe("unparsed")
  })

  it("el DESGLOSE no se cuenta dos veces: sus metros ya los lleva la cabecera", () => {
    // `50Z1 - 25DESC` son los 75 del 4x150 de delante, escritos otra vez. Si el
    // rescate los salvara, el entreno mediría 650 en vez de 600.
    const r = parseWorkoutDescription(`4x150/10" 50Z1 - 25DESC`, "natacion")
    expect(summarizeWorkload(r.structure!).total_distance_m).toBe(600)
  })

  it("una serie de 2.400 m no puede atragantarse con el ordinal de detrás", () => {
    // `3x800/30" 1º …` — el `1º` abre el reparto por repetición. La serie mide,
    // el reparto no se inventa: sale declarado en `flattened`.
    const r = parseWorkoutDescription(`3x800/30" 1º`, "natacion")
    expect(summarizeWorkload(r.structure!).total_distance_m).toBe(2400)
    expect(r.flattened?.some((f) => f.kind === "ordinal-sin-repartir")).toBe(true)
  })

  it("el texto que no cuaja SIGUE saliendo a notas: no se pierde nada por el camino", () => {
    const r = parseWorkoutDescription(
      `12x50/10". 1 Z1 - 1 PROG Z2 600 AL VLM`,
      "natacion",
    )
    expect(r.executionNotes ?? "").toContain("1 Z1 - 1 PROG Z2")
  })

  it("lo que hoy se lee bien no lo toca: el rescate solo corre sobre un CERO", () => {
    // Por construcción, no por medición: la rama que lo llama es la que hasta
    // ahora devolvía siempre cero pasos.
    for (const texto of [`8x50/30" Z6`, `4x(3x25/5"Z8)/10'`, `800 LOCOMOTOR Z4-Z1`, `3x100Z6 C/2'15 + 12x25Z6 C/45"`]) {
      const r = parseWorkoutDescription(texto, "natacion")
      expect(r.status, texto).toBe("parsed")
    }
  })
})

/* -------------------------------------------------------------------------- */
/* `N’all out` — la punta de su escalera de bici (rejilla derivada, P3)       */
/* -------------------------------------------------------------------------- */

describe("`1’all out`: se mide, no se va a notas", () => {
  it("su pirámide de N7 mide sus CINCO tramos, no cuatro", () => {
    const r = parseWorkoutDescription(
      "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out",
      "ciclismo",
    )
    expect(r.executionNotes ?? "").not.toContain("all out")
    const s = summarizeWorkload(r.structure!)
    expect(s.total_duration_s).toBe(600 + 420 + 300 + 180 + 60)
    const ultimo = r.structure!.steps[r.structure!.steps.length - 1]!
    expect(ultimo).toEqual({ type: "interval", duration_s: 60, target: { modifier: "all out" } })
  })

  it("y la de N10 sus dos minutos finales", () => {
    const r = parseWorkoutDescription(
      "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out",
      "ciclismo",
    )
    expect(summarizeWorkload(r.structure!).total_duration_s).toBe(600 + 480 + 360 + 240 + 120)
  })

  it("«all out» no se inventa una zona", () => {
    const r = parseWorkoutDescription("2’all out", "ciclismo")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0]!.target?.zone).toBeUndefined()
  })
})
