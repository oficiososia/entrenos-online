// @vitest-environment jsdom

/**
 * TablaDePeldanos — LA tabla de «Duplicar semana» con «Progresar», la misma
 * para las sesiones del plan de un atleta y para los huecos del plan del
 * grupo: donde hay escalera, un selector con SUS peldaños en su orden
 * («máquina» marcado, elegible solo a mano); sin escalera, el texto de lo que
 * se escribe; un hueco fijado enseña su entreno y nunca lleva selector.
 */

import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent, within, act, renderHook } from "@testing-library/react"

import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana"

vi.mock("@/components/ui/select", () => import("./select-de-prueba"))

import { TablaDePeldanos, useEleccionesDePeldano } from "./tabla-de-peldanos"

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

  it("el peldaño que se escribe con «máquina»; la fuerza con su dosis y sin selector", () => {
    render(<TablaDePeldanos semana="b" lineas={SESIONES} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    const selectores = screen.getAllByTestId("selector-peldano")
    expect(selectores).toHaveLength(1)
    expect(within(selectores[0]!).getByText("7x400 Z4")).toBeTruthy()
    expect(within(selectores[0]!).getByText("máquina")).toBeTruthy()
    expect(screen.getByText("4 x 5 (10) ~80% 1RM. R:2m30")).toBeTruthy()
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
})

describe("TablaDePeldanos · huecos del plan del grupo", () => {
  const HUECOS = [
    linea({ sourceId: "hueco-series", workoutId: 401 }),
    linea({ sourceId: "hueco-test", fecha: "2026-10-29", motivo: "fijado", workoutId: 403, escalera: null, titulo: "8x400 Z4" }),
    linea({ sourceId: "hueco-fuerza", fecha: "2026-10-30", motivo: "no_es_de_catalogo", workoutId: null, escalera: null, titulo: "Fuerza A" }),
  ]

  it("el hueco con escalera lleva selector; el fijado enseña su entreno, marcado, y NO lleva selector", () => {
    render(<TablaDePeldanos semana="s2" lineas={HUECOS} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    expect(screen.getAllByTestId("selector-peldano")).toHaveLength(1)
    const sinSelector = screen.getAllByTestId("linea-sin-selector")
    expect(sinSelector).toHaveLength(2)
    expect(within(sinSelector[0]!).getByText("8x400 Z4")).toBeTruthy()
    expect(within(sinSelector[0]!).getByText("fijado")).toBeTruthy()
    expect(within(sinSelector[1]!).getByText("Fuerza A")).toBeTruthy()
  })

  it("un texto con «Progresar» dice en una palabra quién lo decidió (meseta, racha, regla), no «fijado»", () => {
    const TEXTOS = [
      linea({ sourceId: "t-meseta", motivo: "fijado", workoutId: null, escalera: null, titulo: "Ciclismo 90'Z1", porQue: "meseta" }),
      linea({ sourceId: "t-racha", motivo: "sube", workoutId: null, escalera: null, titulo: "Carrera 45'Z1", porQue: "racha" }),
      linea({ sourceId: "t-regla", motivo: "sube", workoutId: null, escalera: null, titulo: "Ciclismo 180'Z1", porQue: "regla" }),
    ]
    render(<TablaDePeldanos semana="s2" lineas={TEXTOS} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} />)
    const filas = screen.getAllByTestId("linea-sin-selector")
    expect(filas.map((f) => within(f).getByText(/^(meseta|racha|regla)$/).textContent)).toEqual(["meseta", "racha", "regla"])
    expect(screen.queryByText("fijado")).toBeNull()
  })

  it("un peldaño de máquina se elige a mano, marcado; sin «Escribir otro» si quien la monta no lo ofrece", () => {
    const onElegir = vi.fn()
    render(<TablaDePeldanos semana="s2" lineas={HUECOS} escaleras={ESCALERAS} deshabilitado={false} onElegir={onElegir} />)
    fireEvent.click(screen.getByTestId("selector-peldano"))
    const maquina = screen.getByRole("option", { name: /7x400 Z4/ })
    expect(within(maquina).getByText("máquina")).toBeTruthy()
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

  it("cada fila que se edita lleva su lápiz en reposo; lo que sale va tachado (en su fila o en la suya, que no se toca)", () => {
    const onEditar = vi.fn()
    render(<TablaDePeldanos semana="s2" lineas={LINEAS} escaleras={ESCALERAS} deshabilitado={false} onElegir={vi.fn()} onEditar={onEditar} />)
    // El de escalera, por su lápiz con borde; el de texto, la fila entera con su lápiz.
    const lapiz = screen.getByRole("button", { name: /Editar el/ })
    expect(lapiz.getAttribute("data-variant") ?? lapiz.className).toMatch(/outline|border/)
    const fila = screen.getByTestId("linea-sin-selector")
    expect(fila.querySelector("svg.lucide-pencil")).not.toBeNull()
    const antes = screen.getAllByTestId("lo-que-sale").map((x) => x.textContent)
    expect(antes).toEqual(["5x400 Z4", "40'Z1"])
    const sale = screen.getByTestId("linea-que-sale")
    expect(sale.textContent).toBe("Fuerza B")
    expect(sale.closest("button")).toBeNull()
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

