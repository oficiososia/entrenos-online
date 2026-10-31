import { describe, it, expect } from "vitest"

import { parseWorkoutDescription } from "@/lib/workouts/parser"
import type { Step } from "@/lib/workouts/structure"
import {
  CALENTAMIENTO_MAXIMO_DE_LA_SESION,
  conElDescansoEscrito,
  condicionesDeLaSerie,
  cumpleElMinimo,
  juntarElRelleno,
  motivoDeOtrosEstilos,
  motivoDelCalentamiento,
  motivoDelMaterial,
  sinElMaterialQueSobra,
  OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO,
  proporcionDeOtrosEstilos,
  DOSIS_TOPE_FACTOR,
  metrosEnZonaDeLosPasos,
  MINIMO_DE_CONDICIONES,
  motivoDelMinimo,
  motivoDelPeso,
  motivoDeZonaYDescanso,
  PESO_MINIMO_EN_ZONA_DURA,
  MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO,
  seguidosConDescansoCorto,
  materialConSentido,
  materialQueSobra,
  motivoDeLaProgresion,
  motivoDeLaZonaMedia,
  zonaMediaPonderada,
  ZONA_MEDIA_TOLERANCIA,
} from "@/lib/ai/swim/main-quality"

function pasos(texto: string): Step[] {
  const p = parseWorkoutDescription(texto, "natacion")
  expect(p.structure, texto).toBeTruthy()
  return p.structure!.steps
}

describe("mínimo estructural de la principal (2 de 4)", () => {
  it("un N x D a una sola zona, todo crol a nado, no cumple ninguna (S02, S06, S11)", () => {
    expect(condicionesDeLaSerie(pasos('5x300Z1 r=25"'), "Z1")).toEqual([])
    expect(motivoDelMinimo([], "Z1")).toMatch(/es plana: cumple 0 de las 4/)
  })
  it("anidado + cambio de distancia: su escalera repetida", () => {
    const c = condicionesDeLaSerie(pasos('3x(100Z3 r=15"+200Z3 r=20"+300Z3)R=25"'), "Z3")
    expect(c).toEqual(expect.arrayContaining(["anidado", "cambio_de_distancia"]))
    expect(cumpleElMinimo(c)).toBe(true)
  })
  it("el suave de dentro no es una escalera: 100Z4 + 50Z1 no cambia de distancia EN la zona", () => {
    expect(condicionesDeLaSerie(pasos('4x(100Z4 r=15"+50Z1)'), "Z4")).not.toContain("cambio_de_distancia")
  })
  it("alternancia de material/modo y progresión por PROG", () => {
    expect(condicionesDeLaSerie(pasos('4x(200Z2 BR PA r=20"+200Z2)R=20"'), "Z2")).toContain("alternancia")
    expect(condicionesDeLaSerie(pasos('4x100/15" 25prog Z6 - 75Z1'), "Z6")).toContain("progresion")
  })
  it("la progresión declarada por la forma cuenta (el parser no escribe «cada serie más rápida»)", () => {
    expect(condicionesDeLaSerie(pasos('6x200Z4 r=20"'), "Z4", { progresionDeclarada: true })).toEqual(["progresion"])
  })
  it(`el mínimo es ${MINIMO_DE_CONDICIONES}`, () => {
    expect(motivoDelMinimo(["anidado"], "Z4")).toMatch(/cumple 1 de las 4 condiciones \(bloque anidado/)
    expect(motivoDelMinimo(["anidado", "alternancia"], "Z4")).toBeNull()
  })
})

describe("peso de la principal en la sesión", () => {
  it("de 1/3 a 2/3 hasta Z5 (vuelta 2: medido sobre el bloque entero); en Z6 o más desde el 20 %", () => {
    expect(motivoDelPeso(700, 3000, "Z4")).toMatch(/al menos el 33 %/)
    expect(motivoDelPeso(1000, 3000, "Z2")).toBeNull()
    expect(motivoDelPeso(800, 3000, "Z2")).toMatch(/al menos el 33 %/)
    expect(motivoDelPeso(2500, 3200, "Z3")).toMatch(/como mucho 67 %/) // S04: la principal al 77 %
    expect(motivoDelPeso(3000 * PESO_MINIMO_EN_ZONA_DURA, 3000, "Z6")).toBeNull()
    expect(motivoDelPeso(400, 3000, "Z6")).toMatch(/al menos el 20 %/)
  })
})

describe("zona, trozo y descanso (vuelta 1: S08, S11)", () => {
  it("su 8x50/10\" en Z6 vale; 100 en Z6 con 10\" es un umbral", () => {
    expect(motivoDeZonaYDescanso(pasos('3x(8x50Z6 r=10")R=60"'), "Z6")).toBeNull()
    expect(motivoDeZonaYDescanso(pasos('12x100Z6 r=10"'), "Z6")).toMatch(/es un umbral, no Z6/)
  })
  it("un trozo por encima del tope de continuo de la ley dura (Z6: 100 m), fuera", () => {
    expect(motivoDeZonaYDescanso(pasos("4x150Z6 r=2'"), "Z6")).toMatch(/un trozo de 150 m en Z6/)
  })
  it("el trozo seguido de suave recupera nadando: no se le mide el descanso", () => {
    expect(motivoDeZonaYDescanso(pasos('6x(25Z6+25Z1+50Z6+50Z1)R=40"'), "Z6")).toBeNull()
  })
  it(`con la dosis del nivel, los metros en zona no pasan de ×${DOSIS_TOPE_FACTOR}`, () => {
    const s08 = pasos('2x(13x50Z6 r=40")R=2\'') // 1300 m de Z6
    expect(metrosEnZonaDeLosPasos(s08, "Z6")).toBe(1300)
    expect(motivoDeZonaYDescanso(s08, "Z6", { dosisM: 575, nivel: 5 })).toMatch(/1300 m en Z6 son demasiados para un N5/)
    expect(motivoDeZonaYDescanso(s08, "Z6", { dosisM: 900, nivel: 9 })).toBeNull()
  })
  it("por debajo de Z4 no aplica", () => {
    expect(motivoDeZonaYDescanso(pasos('10x400Z2 r=5"'), "Z2")).toBeNull()
  })
})

describe("vuelta 2: lo que NO es un anidado", () => {
  it("S04: partir en rondas «3x 3x200 Z3» no anida — son 9x200 iguales", () => {
    const c = condicionesDeLaSerie(pasos('3x(3x200Z3 r=20")R=40"'), "Z3")
    expect(c).not.toContain("anidado")
    expect(cumpleElMinimo(c)).toBe(false)
  })
  it("S10/S03: un par de trozos idénticos «4x(25Z2 + 25Z2)» tampoco, aunque cambie la pausa", () => {
    expect(condicionesDeLaSerie(pasos('4x(25Z2 r=10"+25Z2 r=10")'), "Z2")).not.toContain("anidado")
    expect(condicionesDeLaSerie(pasos('3x(25Z1 r=10"+25Z1 r=15")'), "Z1")).not.toContain("anidado")
  })
  it("el broken (misma zona, distinta distancia) y el CSS con su suave SÍ anidan", () => {
    expect(condicionesDeLaSerie(pasos('4x(200Z4 r=20"+100Z4)R=30"'), "Z4")).toContain("anidado")
    expect(condicionesDeLaSerie(pasos('3x(4x100Z4 r=15"+100Z1 ESP)R=30"'), "Z4")).toContain("anidado")
  })
  it("el «prog 1-4» de la repetición cuenta como progresión", () => {
    const prog: Step[] = [{ type: "repeat", reps: 8, progression: { kind: "autorregulada", over_reps: 4 } as never, children: [{ type: "interval", distance_m: 25, target: { zone: "Z2" } }] }]
    expect(condicionesDeLaSerie(prog, "Z2")).toContain("progresion")
  })
})

describe("vuelta 2: otros estilos en la principal", () => {
  it(`S10: 9x(100 + 100 ESP) es la mitad a espalda → fuera (tope ${OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO * 100} %)`, () => {
    const s10 = pasos('9x(100Z2 r=15"+100Z2 ESP)R=15"')
    expect(proporcionDeOtrosEstilos(s10)).toBeCloseTo(0.5)
    expect(motivoDeOtrosEstilos(s10)).toMatch(/el 50 % de la principal no es crol/)
  })
  it("tres a crol y uno a espalda vale; y con el estilo pedido no hay tope", () => {
    expect(motivoDeOtrosEstilos(pasos('5x(3x100Z2 r=15"+100Z2 ESP)R=25"'))).toBeNull()
    expect(motivoDeOtrosEstilos(pasos('9x(100Z2 r=15"+100Z2 ESP)R=15"'), { estiloPedido: "espalda" })).toBeNull()
  })
})

describe("vuelta 2: el descanso escrito de trozos largos y rondas", () => {
  it("una ronda sin pausa al final la recibe, con la tabla", () => {
    const r = conElDescansoEscrito(pasos('3x(3x200Z3 r=20")'))
    expect(r.puestos).toHaveLength(1)
    const ronda = r.steps[0]!
    expect(ronda.children![ronda.children!.length - 1]).toMatchObject({ type: "rest" })
  })
  it("un 800 que se repite sin pausa la recibe; lo que ya la lleva no cambia (misma referencia)", () => {
    const sin = pasos("2x800Z2")
    expect(conElDescansoEscrito(sin).puestos).toEqual(['50" tras cada 800'])
    const largo = pasos('2x(800Z2+100Z1)')
    expect(conElDescansoEscrito(largo).puestos.join(" ")).toMatch(/tras cada 800/)
    const bien = pasos('3x(200Z3 r=20"+150Z3 r=20"+100Z3)R=40"')
    const r = conElDescansoEscrito(bien)
    expect(r.puestos).toEqual([])
    expect(r.steps[0]).toBe(bien[0])
  })
})

describe("vuelta 2: el relleno se junta", () => {
  it("«200 Z1» + «200 Z1» → «400 Z1»", () => {
    const r = juntarElRelleno(pasos("200Z1+200Z1+100Z2"))
    expect(r.steps.map((s) => s.distance_m)).toEqual([400, 100])
    expect(r.juntados).toHaveLength(1)
  })
  it("«4x(25Z2 + 25Z2)» → «8x25Z2» con la primera pausa", () => {
    const r = juntarElRelleno(pasos('4x(25Z2 r=10"+25Z2 r=15")'))
    expect(r.steps[0]).toMatchObject({ type: "repeat", reps: 8 })
    expect(r.steps[0]!.children).toEqual([expect.objectContaining({ distance_m: 25 }), { type: "rest", duration_s: 10 }])
  })
  it("el broken y lo intocable no se tocan", () => {
    const broken = pasos('4x(200Z4 r=20"+100Z4)R=30"')
    expect(juntarElRelleno(broken).juntados).toEqual([])
    const par = pasos('4x(25Z2+25Z2)')
    expect(juntarElRelleno(par, new Set(par)).juntados).toEqual([])
  })
})

describe("vuelta 2: la sesión alrededor de la principal", () => {
  it(`el calentamiento, como mucho el ${CALENTAMIENTO_MAXIMO_DE_LA_SESION * 100} %`, () => {
    expect(motivoDelCalentamiento(1050, 3000)).toBeNull()
    expect(motivoDelCalentamiento(2200, 3150)).toMatch(/se come el 70 %/) // S05
  })
  it("aletas y palas a la vez, nunca; palas en el calentamiento, no antes de Z4+", () => {
    const alpa = pasos("800Z1 AL PA")
    expect(alpa[0]!.equipment).toEqual(expect.arrayContaining(["aletas", "palas"]))
    expect(motivoDelMaterial([], alpa, "Z2")).toMatch(/aletas y palas a la vez/)
    const palas = pasos("500Z1 BR PA")
    expect(motivoDelMaterial(palas, palas, "Z4")).toMatch(/palas en el calentamiento/)
    expect(motivoDelMaterial(palas, palas, "Z2")).toBeNull()
  })
})

describe("vuelta 3 del bucle: en Z6, con descanso corto, como mucho 8 seguidos (S08)", () => {
  it("S08: «24x50/10\" 1- CR Z6 1- ESP Z6» son 24 seguidos con 10″ — un umbral, no Z6", () => {
    const p = pasos('24x50/10" 1- CR Z6 1- ESP Z6')
    expect(seguidosConDescansoCorto(p, "Z6")).toEqual({ seguidos: 24, distancia: 50, descansoS: 10 })
    expect(motivoDeZonaYDescanso(p, "Z6")).toMatch(/24x50 en Z6 con 10" seguidos es un umbral, no Z6: con ese descanso, como mucho 8 seguidos/)
  })
  it(`su «3x 8x50/10\" Z6» pasa: cada serie son ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO}`, () => {
    const p = pasos('3x(8x50Z6 r=10")R=60"')
    expect(seguidosConDescansoCorto(p, "Z6")?.seguidos).toBe(8)
    expect(motivoDeZonaYDescanso(p, "Z6")).toBeNull()
  })
  it("con el descanso de la zona no hay tope de seguidos; con nado suave dentro, tampoco", () => {
    expect(seguidosConDescansoCorto(pasos('12x50Z6 r=30"'), "Z6")).toBeNull()
    expect(motivoDeZonaYDescanso(pasos('12x50Z6 r=30"'), "Z6")).toBeNull()
    expect(seguidosConDescansoCorto(pasos('12x(50Z6 r=10"+50Z1)'), "Z6")).toBeNull()
  })
  it("en Z4 no aplica: el CSS va con descanso corto y en series largas", () => {
    expect(motivoDeZonaYDescanso(pasos('16x100Z4 r=10"'), "Z4")).toBeNull()
  })
})

describe("vuelta 3 del bucle: material con función (S05)", () => {
  it("«PN ESP TABLA»: la tabla de la patada de espalda sobra; la de crol o braza, no", () => {
    expect(materialQueSobra({ stroke: "espalda", mode: "patada", equipment: ["tabla"] })).toEqual(["tabla"])
    expect(materialQueSobra({ stroke: "crol", mode: "patada", equipment: ["tabla"] })).toEqual([])
    expect(materialQueSobra({ stroke: "braza", mode: "patada", equipment: ["tabla", "aletas"] })).toEqual([])
    expect(materialQueSobra({ stroke: "espalda", mode: "patada", equipment: ["aletas"] })).toEqual([])
  })
  it("se quita la tabla y se dice; lo que tiene sentido es la misma referencia", () => {
    const bien = { role: "drill", stroke: "crol", mode: "patada", equipment: ["tabla"] }
    const mal = { role: "warmup", stroke: "espalda", mode: "patada", equipment: ["tabla", "aletas"] }
    const r = materialConSentido([bien, mal])
    expect(r.trozos[0]).toBe(bien)
    expect(r.trozos[1]).toEqual({ ...mal, equipment: ["aletas"] })
    expect(r.quitados).toEqual(["tabla en la patada de espalda"])
    expect(materialConSentido([bien]).quitados).toEqual([])
  })
})

describe("vuelta 4 del bucle: la zona que sube, el trozo idéntico y la zona media", () => {
  it("la zona que sube dentro de la ronda cuenta como progresión; lo suave de recuperación no", () => {
    expect(condicionesDeLaSerie(pasos(`3x(100Z2 r=15"+200Z2 r=20"+300Z3)R=25"`), "Z2")).toContain("progresion")
    expect(condicionesDeLaSerie(pasos(`4x(2x100Z4 r=15"+100Z5 r=35"+100Z1 ESP)R=25"`), "Z4")).toContain("progresion")
    expect(condicionesDeLaSerie(pasos(`4x(50Z6+50Z1+100Z6+100Z1)R=60"`), "Z6")).not.toContain("progresion")
    // Bajar no es progresar.
    expect(condicionesDeLaSerie(pasos(`3x(300Z3 r=25"+200Z2 r=20"+100Z2)R=25"`), "Z2")).not.toContain("progresion")
  })
  it("en Z3-Z5, el mismo trozo repetido sin progresión ni cambio de distancia se tumba (S07); en Z2 y en Z6 no", () => {
    expect(motivoDeLaProgresion(["anidado", "alternancia"], "Z4")).toMatch(/no tiene pico ni progresión/)
    expect(motivoDeLaProgresion(["anidado", "progresion"], "Z4")).toBeNull()
    expect(motivoDeLaProgresion(["anidado", "cambio_de_distancia"], "Z3")).toBeNull()
    expect(motivoDeLaProgresion(["anidado", "alternancia"], "Z2")).toBeNull()
    expect(motivoDeLaProgresion(["anidado", "alternancia"], "Z6")).toBeNull()
  })
  it(`zona media de la principal: la pedida ±${ZONA_MEDIA_TOLERANCIA}, sin contar lo suave en Z3+ (S05)`, () => {
    expect(zonaMediaPonderada(pasos(`4x(100Z4+100Z1)`), 2)).toBe(4)
    expect(motivoDeLaZonaMedia(pasos(`4x(100Z4 r=15"+100Z1)`), "Z4")).toBeNull()
    expect(motivoDeLaZonaMedia(pasos(`8x50Z7 r=40"`), "Z3")).toMatch(/de media en Z7/)
    expect(motivoDeLaZonaMedia(pasos(`6x200Z1 r=20"`), "Z3")).toBeNull() // sin trabajo que medir: lo dice el peso, no esto
    expect(motivoDeLaZonaMedia(pasos(`6x200Z4 r=20"`), "Z2")).toMatch(/se pidió Z2/)
  })
})

describe("sinElMaterialQueSobra (vuelta 5: se quita, no se regenera)", () => {
  const trozo = (m: number, equipment: Step["equipment"], zone = "Z1"): Step => ({ type: "interval", distance_m: m, target: { zone }, stroke: "crol", equipment })
  it("palas en el calentamiento antes de Z4: fuera; las de la principal se quedan", () => {
    const steps: Step[] = [trozo(400, ["palas", "pull_buoy"]), { type: "repeat", reps: 6, children: [trozo(100, ["palas"], "Z4")] }]
    const r = sinElMaterialQueSobra(steps, 1, "Z4")
    expect(r.steps[0]).toMatchObject({ equipment: ["pull_buoy"] })
    expect(r.steps[1]).toBe(steps[1])
    expect(r.quitados).toEqual(["palas en el calentamiento (400 m)"])
    expect(motivoDelMaterial(r.steps.slice(0, 1), r.steps, "Z4")).toBeNull()
  })
  it("aletas y palas a la vez, en cualquier sitio: fuera las palas", () => {
    const steps: Step[] = [trozo(200, undefined), { type: "repeat", reps: 4, children: [trozo(50, ["aletas", "palas"], "Z2")] }]
    const r = sinElMaterialQueSobra(steps, 1, "Z2")
    expect((r.steps[1]!.children![0] as Step).equipment).toEqual(["aletas"])
    expect(r.quitados).toEqual(["palas con aletas en 50 m"])
  })
  it("antes de una principal en Z2 las palas del calentamiento se quedan; sin nada que quitar, los mismos pasos", () => {
    const steps: Step[] = [trozo(400, ["palas"]), trozo(1000, undefined, "Z2")]
    const r = sinElMaterialQueSobra(steps, 1, "Z2")
    expect(r.quitados).toEqual([])
    expect(r.steps[0]).toBe(steps[0])
  })
})
