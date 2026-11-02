// @vitest-environment jsdom

/**
 * TablaDePeldanos — LA tabla de «Duplicar semana» con «Progresar», la misma
 * para las sesiones del plan de un atleta y para los huecos del plan del
 * grupo: por día, cada sesión como un entreno; donde hay escalera, un selector
 * con SUS peldaños en su orden («IA» marcado, elegible solo a mano); sin
 * escalera, el entreno de lo que se escribe; un hueco fijado enseña su entreno
 * y nunca lleva selector. Lo que cambia frente al origen, en marcas cortas; lo
 * que se quita, recogido al pie.
 */

import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent, within, act, renderHook } from "@testing-library/react"

import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana"

vi.mock("@/components/ui/select", () => import("./select-de-prueba"))

import { TablaDePeldanos, useEleccionesDePeldano, type OrigenDeLaLinea } from "./tabla-de-peldanos"

const ESCALERAS: EscalerasParaElegir = {
  "b:40": {
    peldanos: [
      { workoutId: 401, indice: 1, texto: "6x400 Z4", maquina: false },
      { workoutId: 402, indice: 2, texto: "7x400 Z4", maquina: true },
      { workoutId: 403, indice: 3, texto: "8x400 Z4", maquina: false },
    ],
    coordenada: { disciplina: "carrera", zona: "Z4", objetivo: "desarrollo_generico", nivel: 6, blockId: 40 },
  },
}

const linea = (over: Partial<LineaDeProyeccion>): LineaDeProyeccion => ({
  sourceId: "x",
  fecha: "2026-10-27",
  motivo: "sube",
  workoutId: 401,
  escalera: "b:40",
  titulo: null,
  ...over,
})

describe("TablaDePeldanos · sesiones del plan de un atleta", () => {
  const SESIONES = [
    linea({ sourceId: "src-mar", workoutId: 402 }),
    linea({ sourceId: "src-fuerza", fecha: "2026-10-26", motivo: "no_es_de_catalogo", workoutId: null, escalera: null, titulo: "4 x 5 (10) ~80% 1RM. R:2m30" }),
  ]

  it("el peldaño que se escribe, como entreno, con «IA» si no lo escribió él; la fuerza con su dosis y sin selector", () => {
    render(<TablaDePeldanos semana="b" lineas={SESIONES} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    const selectores = screen.getAllByTestId("selector-peldano")
    expect(selectores).toHaveLength(1)
    expect(selectores[0]!.getAttribute("data-peldano")).toBe("2")
    expect(within(selectores[0]!).getByText("IA")).toBeTruthy()
    // Su entreno, por bloques y con el color de su deporte (el de su escalera).
    const tarjeta = selectores[0]!.closest("[data-tarjeta-de-entreno]")!
    expect(tarjeta.getAttribute("data-deporte")).toBe("carrera")
    expect(within(tarjeta as HTMLElement).getByTestId("entreno-por-bloques").textContent).toContain("7 × 400")
    // La fuerza, como estructura: su dosis en una línea.
    expect(screen.getByTestId("fuerza-escrita").textContent).toContain("4×5 (10)~80% 1RMr 2′30″")
    expect(screen.queryByText("máquina")).toBeNull()
  })

  it("elegir otro peldaño avisa con semana, sesión origen y entreno; «Escribir otro» lleva su celda y nivel", () => {
    const onElegir = vi.fn()
    const onEscribirOtro = vi.fn()
    render(
      <TablaDePeldanos
        semana="b"
        lineas={SESIONES}
        escaleras={ESCALERAS}
        deshabilitado={false}
        onElegir={onElegir}
        onEscribirOtro={onEscribirOtro}
      />,
    )
    fireEvent.click(screen.getByTestId("selector-peldano"))
    fireEvent.click(screen.getByRole("option", { name: /8x400 Z4/ }))
    expect(onElegir).toHaveBeenCalledWith("b", "src-mar", 403)

    fireEvent.click(screen.getByTestId("selector-peldano"))
    fireEvent.click(screen.getByRole("option", { name: "Escribir otro" }))
    expect(onEscribirOtro).toHaveBeenCalledWith({ semana: "b", origen: "src-mar", coordenada: ESCALERAS["b:40"]!.coordenada })
  })

  it("una cabecera por día y sus sesiones debajo (el día no se repite)", () => {
    const DIA = [
      linea({ sourceId: "a", fecha: "2026-10-26", workoutId: null, escalera: null, titulo: "Fuerza A" }),
      linea({ sourceId: "b", fecha: "2026-10-26", workoutId: null, escalera: null, titulo: "Fuerza B" }),
      linea({ sourceId: "c", fecha: "2026-10-27", workoutId: null, escalera: null, titulo: "Fuerza C" }),
    ]
    const { container } = render(<TablaDePeldanos semana="b" lineas={DIA} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    const dias = container.querySelectorAll("[data-dia]")
    expect([...dias].map((d) => d.getAttribute("data-dia"))).toEqual(["2026-10-26", "2026-10-27"])
    expect(within(dias[0] as HTMLElement).getAllByTestId("linea-sin-selector")).toHaveLength(2)
  })
})

describe("TablaDePeldanos · huecos del plan del grupo", () => {
  const HUECOS = [
    linea({ sourceId: "hueco-series", workoutId: 401 }),
    linea({ sourceId: "hueco-test", fecha: "2026-10-29", motivo: "fijado", workoutId: 403, escalera: null, titulo: "8x400 Z4" }),
    linea({ sourceId: "hueco-fuerza", fecha: "2026-10-30", motivo: "no_es_de_catalogo", workoutId: null, escalera: null, titulo: "Fuerza A" }),
  ]

  it("el hueco con escalera lleva selector; el fijado enseña su entreno («igual», con «fijado» solo en su título) y NO lleva selector", () => {
    render(<TablaDePeldanos semana="s2" lineas={HUECOS} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    expect(screen.getAllByTestId("selector-peldano")).toHaveLength(1)
    const sinSelector = screen.getAllByTestId("linea-sin-selector")
    expect(sinSelector).toHaveLength(2)
    // Sin deporte que leer, su texto tal cual (nunca se pierde).
    expect(within(sinSelector[0]!).getByTestId("entreno-sin-leer").textContent).toBe("8x400 Z4")
    const marca = within(sinSelector[0]!).getByText("igual")
    expect(marca.getAttribute("title")).toBe("fijado")
    expect(screen.queryByText("fijado")).toBeNull()
    expect(within(sinSelector[1]!).getByText("Fuerza A")).toBeTruthy()
  })

  it("lo que cambia frente a su hueco de origen, en marcas cortas; la palabra técnica, solo en el título", () => {
    const TEXTOS = [
      linea({ sourceId: "t-rodaje", workoutId: null, escalera: null, titulo: null, texto: "Carrera\n45'Z1", disciplina: "carrera", duracionS: 2700, porQue: "racha" }),
      linea({ sourceId: "t-series", fecha: "2026-10-28", workoutId: null, escalera: null, titulo: null, texto: "Carrera\n5x1000 Z4/2'Z1", disciplina: "carrera", porQue: "regla" }),
      linea({ sourceId: "t-igual", fecha: "2026-10-29", workoutId: null, escalera: null, titulo: null, texto: "Carrera\n50'Z2", disciplina: "carrera" }),
    ]
    const ORIGEN: Record<string, OrigenDeLaLinea> = {
      "t-rodaje": { workoutId: null, texto: "Carrera\n40'Z1", duracionS: 2400, distanciaM: null },
      "t-series": { workoutId: null, texto: "Carrera\n4x1000 Z4/2'Z1", duracionS: null, distanciaM: null },
      "t-igual": { workoutId: null, texto: "Carrera\n50'Z2", duracionS: null, distanciaM: null },
    }
    render(
      <TablaDePeldanos
        semana="s2"
        lineas={TEXTOS}
        escaleras={ESCALERAS}
        deshabilitado={false}
        onElegir={vi.fn()}
        onEditar={vi.fn()}
        origenDe={(id) => ORIGEN[id] ?? null}
      />,
    )
    const [rodaje, series, igual] = screen.getAllByTestId("linea-sin-selector")
    expect(within(rodaje!).getByText("40′→45′").getAttribute("title")).toBe("racha")
    expect(within(series!).getByText("4×→5×")).toBeTruthy()
    // La serie que cambia, marcada en el bloque.
    expect(series!.querySelector("[data-cambia]")?.textContent).toContain("5 × 1000")
    expect(within(igual!).getByText("igual")).toBeTruthy()
    for (const w of ["racha", "regla", "meseta", "volumen", "forma", "editada"]) expect(screen.queryByText(w)).toBeNull()
  })

  it("un peldaño de la IA se elige a mano, marcado; sin «Escribir otro» si quien la monta no lo ofrece", () => {
    const onElegir = vi.fn()
    render(<TablaDePeldanos semana="s2" lineas={HUECOS} escaleras={ESCALERAS} deshabilitado={false} onElegir={onElegir} />)
    fireEvent.click(screen.getByTestId("selector-peldano"))
    const maquina = screen.getByRole("option", { name: /7x400 Z4/ })
    expect(within(maquina).getByText("IA")).toBeTruthy()
    expect(screen.queryByRole("option", { name: "Escribir otro" })).toBeNull()
    fireEvent.click(maquina)
    expect(onElegir).toHaveBeenCalledWith("s2", "hueco-series", 402)
  })
})

describe("TablaDePeldanos · sustituir y retocar (31-oct-2026)", () => {
  const LINEAS = [
    linea({ sourceId: "con-escalera", workoutId: 401, antes: "5x400 Z4" }),
    linea({ sourceId: "texto", fecha: "2026-10-28", motivo: "fijado", workoutId: null, escalera: null, titulo: "45'Z1", antes: "40'Z1" }),
    linea({ sourceId: "sale:x", fecha: "2026-10-30", motivo: "no_es_de_catalogo", workoutId: null, escalera: null, titulo: "Fuerza B", sale: true }),
  ]

  it("cada fila que se edita lleva su lápiz en reposo; lo que sale no se intercala: «Se quitan N» al pie, que se abre", () => {
    const onEditar = vi.fn()
    render(<TablaDePeldanos semana="s2" lineas={LINEAS} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} onEditar={onEditar} />)
    // El de escalera, por su lápiz con borde; el de texto, la tarjeta entera con su lápiz.
    const lapiz = screen.getByRole("button", { name: /Editar el/ })
    expect(lapiz.getAttribute("data-variant") ?? lapiz.className).toMatch(/outline|border/)
    const fila = screen.getByTestId("linea-sin-selector")
    expect(fila.getAttribute("role")).toBe("button")
    expect(fila.querySelector("svg.lucide-pencil")).not.toBeNull()
    // Recogido: ni tachados entre las nuevas ni filas de lo que sale.
    expect(screen.queryAllByTestId("lo-que-sale")).toHaveLength(0)
    expect(document.querySelectorAll("[data-dia]")).toHaveLength(2)
    const seQuitan = screen.getByTestId("se-quitan")
    expect(seQuitan.textContent).toBe("Se quitan 3")
    fireEvent.click(seQuitan)
    const salen = screen.getAllByTestId("lo-que-sale")
    expect(salen.map((x) => x.textContent)).toEqual([expect.stringContaining("5x400 Z4"), expect.stringContaining("40'Z1"), expect.stringContaining("Fuerza B")])
    expect(salen[2]!.hasAttribute("data-sin-copia")).toBe(true)
    expect(salen[2]!.closest("[role=button]")).toBeNull()
    fireEvent.click(fila)
    expect(onEditar).toHaveBeenCalledWith("texto")
  })
})

describe("useEleccionesDePeldano", () => {
  it("solo las de las semanas destino, en orden estable, y ninguna sin «Progresar»", () => {
    const { result, rerender } = renderHook(
      ({ destinos, activas }: { destinos: string[]; activas: boolean }) => useEleccionesDePeldano(destinos, activas),
      { initialProps: { destinos: ["s2", "s3"], activas: true } },
    )
    act(() => {
      result.current.elegir("s3", "h1", 403)
      result.current.elegir("s2", "h2", 401)
      result.current.elegir("s9", "h1", 402)
    })
    expect(result.current.vigentes).toEqual([
      { semana: "s2", origen: "h2", workoutId: 401 },
      { semana: "s3", origen: "h1", workoutId: 403 },
    ])
    expect(result.current.firma).toBe("s2:h2:401,s3:h1:403")
    rerender({ destinos: ["s2", "s3"], activas: false })
    expect(result.current.vigentes).toEqual([])
    rerender({ destinos: ["s2"], activas: true })
    act(() => result.current.limpiar())
    expect(result.current.vigentes).toEqual([])
  })
})


describe("TablaDePeldanos · la tarjeta entera se toca (iPad, 2-nov-2026)", () => {
  it("con escalera: tocar la tarjeta abre su editor; el selector y el lápiz hacen lo suyo, sin abrirlo dos veces", () => {
    const onEditar = vi.fn()
    render(
      <TablaDePeldanos semana="s2" lineas={[linea({ sourceId: "h", workoutId: 401 })]} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} onEditar={onEditar} />,
    )
    const tarjeta = screen.getByTestId("linea-con-selector")
    fireEvent.click(within(tarjeta).getByTestId("entreno-por-bloques"))
    expect(onEditar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId("selector-peldano"))
    expect(onEditar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("option", { name: /8x400 Z4/ }))
    expect(onEditar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button", { name: /Editar el/ }))
    expect(onEditar).toHaveBeenCalledTimes(2)
  })

  it("la fuerza, como estructura: su dosis en una línea y sus ejercicios en lista", () => {
    const FUERZA = "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Sentadillas"
    render(
      <TablaDePeldanos
        semana="s2"
        lineas={[linea({ sourceId: "g", workoutId: null, escalera: null, titulo: FUERZA, disciplina: "gimnasio" })]}
        escaleras={ESCALERAS}
        deshabilitado={false}
        onElegir={vi.fn()}
      />,
    )
    const ejercicios = within(screen.getByTestId("fuerza-escrita")).getByRole("list", { name: "Ejercicios" })
    expect(within(ejercicios).getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Cargada", "Press de banca", "Sentadillas"])
  })
})
