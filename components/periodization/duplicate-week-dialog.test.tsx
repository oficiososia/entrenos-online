// @vitest-environment jsdom

/**
 * DuplicateWeekDialog — el resumen es donde se MOLDEA el bloque (decisión del
 * entrenador, 15-oct-2026): cada semana × sesión enseña el peldaño que se va a
 * escribir y un selector con SUS peldaños de ese nivel, en su orden, con
 * «máquina» marcado. Lo que elige viaja al resumen y al pegado; «Escribir otro»
 * abre el panel de la biblioteca en esa celda y el peldaño nuevo queda elegido.
 * Y cero textos que expliquen la pantalla.
 */

import * as React from "react"
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react"

import type { PrevisualizacionSemana } from "@/lib/periodization/duplicar-semanas"
import type { EscalerasParaElegir } from "@/lib/periodization/proyectar-semana"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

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
vi.mock("@/components/library/escribir-entreno-panel", () => ({
  EscribirEntrenoPanel: (props: {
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

/**
 * El selector de Base UI no responde a clics sintéticos en jsdom (elige con
 * eventos de puntero que jsdom no emite). Se sustituye por uno mínimo con el
 * MISMO contrato (`value` + `onValueChange`), que es lo que el diálogo usa.
 */
vi.mock("@/components/ui/select", async () => {
  const R = await import("react")
  type Ctx = { value?: string; onValueChange?: (v: string) => void; open: boolean; setOpen: (o: boolean) => void }
  const SelectCtx = R.createContext<Ctx | null>(null)
  function Select(p: { value?: string; onValueChange?: (v: string) => void; children?: React.ReactNode }) {
    const [open, setOpen] = R.useState(false)
    return (
      <SelectCtx.Provider value={{ value: p.value, onValueChange: p.onValueChange, open, setOpen }}>
        {p.children}
      </SelectCtx.Provider>
    )
  }
  function SelectTrigger({ children, size: _size, className: _c, ...rest }: Record<string, unknown> & { children?: React.ReactNode }) {
    void _size
    void _c
    const c = R.useContext(SelectCtx)!
    return (
      <button
        type="button"
        role="combobox"
        aria-controls="lista"
        aria-expanded={c.open}
        {...rest}
        onClick={() => c.setOpen(!c.open)}
      >
        {children}
      </button>
    )
  }
  const SelectValue = ({ children }: { children?: React.ReactNode }) => <span>{children}</span>
  function SelectContent({ children }: { children?: React.ReactNode }) {
    const c = R.useContext(SelectCtx)!
    return c.open ? <div role="listbox">{children}</div> : null
  }
  function SelectItem({ value, children }: { value: string; children?: React.ReactNode }) {
    const c = R.useContext(SelectCtx)!
    return (
      <div
        role="option"
        aria-selected={c.value === value}
        onClick={() => {
          c.onValueChange?.(value)
          c.setOpen(false)
        }}
      >
        {children}
      </div>
    )
  }
  const SelectSeparator = () => <hr />
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectSeparator }
})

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
})

describe("DuplicateWeekDialog · el bloque se moldea en la tabla", () => {
  it("cada sesión enseña el peldaño que se escribe, con «máquina» si no lo escribió él, y la fuerza con su dosis", async () => {
    abrir(true)
    const selector = await screen.findByTestId("selector-peldano")
    expect(within(selector).getByText("7x400 Z4")).toBeTruthy()
    expect(within(selector).getByText("máquina")).toBeTruthy()
    expect(screen.getByText("4 x 5 (10) ~80% 1RM. R:2m30")).toBeTruthy()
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
    await waitFor(() => expect(within(screen.getByTestId("selector-peldano")).getByText("8x400 Z4")).toBeTruthy())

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
