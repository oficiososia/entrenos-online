// @vitest-environment jsdom

/**
 * DuplicateWeekDialog — el resumen es donde se MOLDEA el bloque (decisión del
 * entrenador, 15-oct-2026): cada semana × sesión enseña el peldaño que se va a
 * escribir y un selector con SUS peldaños de ese nivel, en su orden, con
 * «IA» marcado. Lo que elige viaja al resumen y al pegado; «Escribir otro»
 * abre el panel de la biblioteca en esa celda y el peldaño nuevo queda elegido.
 * Y cero textos que expliquen la pantalla.
 */

import * as React from "react"
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react"

import type { PrevisualizacionSemana } from "@/lib/periodization/duplicar-semanas"
import type { EscalerasParaElegir } from "@/lib/periodization/proyectar-semana"

const refreshMock = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }))

const asegurarMock = vi.fn()
vi.mock("@/app/(app)/periodization/semanas-actions", () => ({
  asegurarSemanasDesdeLaSemanaAction: (...a: unknown[]) => asegurarMock(...a),
}))

const previewMock = vi.fn()
const duplicateMock = vi.fn()
vi.mock("@/app/(app)/periodization/actions", () => ({
  duplicateMicrocycleAssignments: (...a: unknown[]) => duplicateMock(...a),
  previewDuplicateWeeks: (...a: unknown[]) => previewMock(...a),
}))

/**
 * El panel de la biblioteca, sustituido por un botón que «guarda» el peldaño
 * 777: lo que se prueba aquí es lo que el diálogo hace con lo que el panel le
 * devuelve. El panel tiene sus propias pruebas.
 */
const panelMock = vi.fn()
vi.mock("@/components/library/ventana-entreno/ventana-de-entreno", () => ({
  VentanaDeEntreno: (props: {
    peticion: { coordenada: unknown; onEscrito?: (e: Record<string, unknown>) => void }
    onCerrar: () => void
  }) => {
    panelMock(props.peticion.coordenada)
    return (
      <button
        type="button"
        onClick={() => {
          props.peticion.onEscrito?.({ workoutId: 777, blockId: 40, variationIndex: 6 })
          props.onCerrar()
        }}
      >
        guardar en la biblioteca
      </button>
    )
  },
}))

vi.mock("./toast-con-deshacer", () => ({ toastConDeshacer: vi.fn() }))

/** «Generar para los diez» (P8): la vista previa y la escritura, sustituidas. */
const previaDiezMock = vi.fn()
const generarDiezMock = vi.fn()
vi.mock("@/app/(app)/library/generar-diez-niveles-actions", () => ({
  previsualizarDiezNiveles: (...a: unknown[]) => previaDiezMock(...a),
  generarDiezNiveles: (...a: unknown[]) => generarDiezMock(...a),
  deshacerGenerarDiezNiveles: vi.fn(),
}))
const nivelPlaneado = (nivel: number, accion: string, texto: string | null) => ({
  nivel,
  accion,
  texto,
  operador: null,
  coincide_con: null,
  ocupante: null,
  objetivo: null,
  volumen: null,
})
const DIEZ = {
  coord: { discipline_code: "carrera", zone_code: "Z4", objective_code: "desarrollo_progresion" },
  semilla: { workout_id: 777, nivel: 8, variation_index: 6, texto: "6x4’Z4 r=2’Z1" },
  niveles: [
    nivelPlaneado(7, "escribir", "6x3’30Z4 r=2’Z1"),
    nivelPlaneado(8, "semilla", "6x4’Z4 r=2’Z1"),
    nivelPlaneado(9, "suyo", "6x4’Z4 r=2’Z1"),
  ],
}

/** El selector de Base UI, sustituido por uno con el mismo contrato (jsdom no elige con él). */
vi.mock("@/components/ui/select", () => import("./select-de-prueba"))

import { DuplicateWeekDialog } from "./duplicate-week-dialog"

const SEMANAS = [
  { id: "a", week_start: "2026-10-19" },
  { id: "b", week_start: "2026-10-26" },
  { id: "c", week_start: "2026-11-02" },
]

const ESCALERAS: EscalerasParaElegir = {
  "b:40": {
    peldanos: [
      { workoutId: 401, indice: 1, texto: "6x400 Z4", maquina: false },
      { workoutId: 402, indice: 2, texto: "7x400 Z4", maquina: true },
      { workoutId: 403, indice: 3, texto: "8x400 Z4", maquina: false },
    ],
    coordenada: { disciplina: "ciclismo", zona: "Z4", objetivo: "desarrollo_generico", nivel: 6, blockId: 40 },
  },
}

function semana(id: string, weekStart: string, workoutId: number): PrevisualizacionSemana {
  return {
    microcycleId: id,
    weekStart,
    vivida: false,
    delEntrenador: false,
    existentes: 0,
    borrables: 0,
    porLesion: [],
    proyeccion: {
      lineas: [
        { sourceId: "src-mar", fecha: weekStart.replace(/\d\d$/, (d) => String(Number(d) + 1).padStart(2, "0")), motivo: "sube", workoutId, escalera: "b:40", titulo: null },
        { sourceId: "src-fuerza", fecha: weekStart, motivo: "no_es_de_catalogo", workoutId: null, escalera: null, titulo: "4 x 5 (10) ~80% 1RM. R:2m30" },
      ],
      semanaDelBloque: 2,
      semanasDeCarga: 3,
      esDescarga: false,
      pasosDesdeLaBase: 1,
    },
  }
}

beforeEach(() => {
  refreshMock.mockReset()
  asegurarMock.mockReset()
  asegurarMock.mockResolvedValue({ ok: true, data: { semanas: [], creadas: 1 } })
  previewMock.mockReset()
  duplicateMock.mockReset()
  panelMock.mockReset()
  previaDiezMock.mockReset()
  generarDiezMock.mockReset()
  previaDiezMock.mockResolvedValue({ ok: true, data: DIEZ })
  previewMock.mockImplementation(async (_src: string, destinos: string[], opts: { progresar?: boolean; elecciones?: Array<{ workoutId: number }> }) => {
    const elegido = opts.elecciones?.[0]?.workoutId
    return {
      ok: true,
      data: {
        semanas: destinos.map((d) =>
          opts.progresar ? semana(d, d === "b" ? "2026-10-26" : "2026-11-02", elegido ?? 402) : { ...semana(d, "2026-10-26", 402), proyeccion: null },
        ),
        escaleras: opts.progresar ? ESCALERAS : {},
      },
    }
  })
  duplicateMock.mockResolvedValue({ ok: true, data: { copied: 2, progresados: 1, ejerciciosDeFuerza: 0, semanas: [], loteId: null } })
})

function abrir(initialProgresar?: boolean) {
  render(
    <DuplicateWeekDialog
      sourceMicrocycleId="a"
      sourceWeekStart="2026-10-19"
      sourceAssignmentsCount={12}
      allMicrocycles={SEMANAS}
      initialProgresar={initialProgresar}
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: /Duplicar semana/ }))
}

describe("DuplicateWeekDialog · sin textos que expliquen la pantalla", () => {
  it("«Progresar» es un interruptor y nada más: ni «+1 peldaño por semana» ni «Mismos peldaños»", async () => {
    abrir(false)
    await waitFor(() => expect(previewMock).toHaveBeenCalled())
    expect(screen.queryByText(/\+1 peldaño por semana/)).toBeNull()
    expect(screen.queryByText(/Mismos peldaños/)).toBeNull()
    expect(screen.queryByText(/no cruza niveles/)).toBeNull()
    expect(screen.getByRole("switch", { name: "Progresar los entrenos" })).toBeTruthy()
  })

  it("cada semana con una etiqueta corta: ni «Suma sin borrar» ni «— se suman»", async () => {
    previewMock.mockImplementation(async (_src: string, destinos: string[]) => ({
      ok: true,
      data: { semanas: destinos.map((d) => ({ ...semana(d, "2026-10-26", 402), existentes: 2, proyeccion: null })), escaleras: {} },
    }))
    abrir(false)
    expect(await screen.findByText("ya tiene 2")).toBeTruthy()
    expect(screen.queryByText(/Suma sin borrar/)).toBeNull()
    expect(screen.queryByText(/se suman/)).toBeNull()
    expect(screen.queryByText(/se pega/)).toBeNull()
  })
})

describe("DuplicateWeekDialog · el bloque se moldea en la tabla", () => {
  it("cada sesión enseña el peldaño que se escribe, como entreno, con «IA» si no lo escribió él, y la fuerza con su dosis", async () => {
    abrir(true)
    const selector = await screen.findByTestId("selector-peldano")
    expect(selector.getAttribute("data-peldano")).toBe("2")
    expect(within(selector).getByText("IA")).toBeTruthy()
    const tarjeta = selector.closest("[data-tarjeta-de-entreno]") as HTMLElement
    expect(within(tarjeta).getByTestId("entreno-por-bloques").textContent).toContain("7 ×")
    // La fuerza, como estructura: su dosis en una línea.
    expect(screen.getByTestId("fuerza-escrita").textContent).toContain("4×5 (10)~80% 1RMr 2′30″")
  })

  it("lo que elige en el selector viaja al resumen y al pegado, igual", async () => {
    abrir(true)
    const selector = await screen.findByTestId("selector-peldano")
    fireEvent.click(selector)
    fireEvent.click(await screen.findByRole("option", { name: /8x400 Z4/ }))

    const eleccion = [{ semana: "b", origen: "src-mar", workoutId: 403 }]
    await waitFor(() =>
      expect(previewMock).toHaveBeenLastCalledWith("a", ["b"], { progresar: true, elecciones: eleccion }),
    )
    await waitFor(() => expect(screen.getByTestId("selector-peldano").getAttribute("data-peldano")).toBe("3"))

    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }))
    await waitFor(() => expect(duplicateMock).toHaveBeenCalled())
    expect(duplicateMock).toHaveBeenCalledWith("a", ["b"], {
      replace: false,
      progresar: true,
      reemplazarLoMio: false,
      elecciones: eleccion,
    })
  })

  it("sin elegir nada, el pegado recibe TODAS las casillas que enseña la tabla (lo que se ve es lo que se escribe)", async () => {
    abrir(true)
    await screen.findByTestId("selector-peldano")
    expect(previewMock).toHaveBeenLastCalledWith("a", ["b"], { progresar: true })

    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }))
    await waitFor(() => expect(duplicateMock).toHaveBeenCalled())
    expect(duplicateMock).toHaveBeenCalledWith("a", ["b"], {
      replace: false,
      progresar: true,
      reemplazarLoMio: false,
      elecciones: [{ semana: "b", origen: "src-mar", workoutId: 402 }],
    })
  })

  it("«Escribir otro» abre el panel en esa celda y nivel, y el peldaño nuevo queda elegido para esa semana", async () => {
    abrir(true)
    const selector = await screen.findByTestId("selector-peldano")
    fireEvent.click(selector)
    fireEvent.click(await screen.findByRole("option", { name: "Escribir otro" }))

    expect(panelMock).toHaveBeenCalledWith(ESCALERAS["b:40"]!.coordenada)
    fireEvent.click(screen.getByRole("button", { name: "guardar en la biblioteca" }))

    await waitFor(() =>
      expect(previewMock).toHaveBeenLastCalledWith("a", ["b"], {
        progresar: true,
        elecciones: [{ semana: "b", origen: "src-mar", workoutId: 777 }],
      }),
    )
  })

  it("y se ofrece llevarlo a los otros niveles: vista previa sin escribir, y solo al pulsar se escribe", async () => {
    previaDiezMock.mockResolvedValue({ ok: true, data: DIEZ })
    generarDiezMock.mockResolvedValue({
      ok: true,
      data: { ...DIEZ, deshacer: { zona: "Z4", escritos: [{}], familia_ligada: [], family_id: null } },
    })
    abrir(true)
    fireEvent.click(await screen.findByTestId("selector-peldano"))
    fireEvent.click(await screen.findByRole("option", { name: "Escribir otro" }))
    fireEvent.click(screen.getByRole("button", { name: "guardar en la biblioteca" }))

    const tabla = await screen.findByTestId("diez-niveles")
    await waitFor(() => expect(previaDiezMock).toHaveBeenCalledWith(777))
    expect(await within(tabla).findByText("6x3’30Z4 r=2’Z1")).toBeTruthy()
    expect(generarDiezMock).not.toHaveBeenCalled()

    fireEvent.click(within(tabla).getByRole("button", { name: "Escribir en 1 nivel" }))
    await waitFor(() => expect(generarDiezMock).toHaveBeenCalledWith(777))
    await waitFor(() => expect(screen.queryByTestId("diez-niveles")).toBeNull())
  })

  it("«Ahora no» lo cierra sin escribir nada", async () => {
    previaDiezMock.mockResolvedValue({ ok: true, data: DIEZ })
    abrir(true)
    fireEvent.click(await screen.findByTestId("selector-peldano"))
    fireEvent.click(await screen.findByRole("option", { name: "Escribir otro" }))
    fireEvent.click(screen.getByRole("button", { name: "guardar en la biblioteca" }))
    const tabla = await screen.findByTestId("diez-niveles")
    fireEvent.click(within(tabla).getByRole("button", { name: "Ahora no" }))
    await waitFor(() => expect(screen.queryByTestId("diez-niveles")).toBeNull())
    expect(generarDiezMock).not.toHaveBeenCalled()
  })
})

describe("DuplicateWeekDialog · más allá del fin (temporada continua)", () => {
  it("dentro del plan no crea nada", async () => {
    abrir(false)
    await waitFor(() => expect(previewMock).toHaveBeenCalled())
    expect(asegurarMock).not.toHaveBeenCalled()
  })

  it("pedir más semanas de las que quedan crea las que faltan y vuelve a leer", async () => {
    abrir(false)
    fireEvent.click(screen.getByRole("combobox", { name: "Número de semanas" }))
    fireEvent.click(await screen.findByRole("option", { name: "4" }))
    await waitFor(() => expect(asegurarMock).toHaveBeenCalledWith("a", ["2026-11-09", "2026-11-16"]))
    await waitFor(() => expect(refreshMock).toHaveBeenCalled())
  })

  it("en la última semana del plan sigue habiendo «Duplicar»: crea la siguiente", async () => {
    render(
      <DuplicateWeekDialog
        sourceMicrocycleId="c"
        sourceWeekStart="2026-11-02"
        sourceAssignmentsCount={3}
        allMicrocycles={SEMANAS}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Duplicar semana/ }))
    await waitFor(() => expect(asegurarMock).toHaveBeenCalledWith("c", ["2026-11-09"]))
  })
})
