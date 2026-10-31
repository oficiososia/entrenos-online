// @vitest-environment jsdom

/**
 * «Duplicar semana» del plan del GRUPO con «Progresar»: cada semana enseña la
 * MISMA tabla que el plan de un atleta (`TablaDePeldanos`). Cada hueco con
 * escalera y sin fijar lleva su selector (por defecto, el de la política); el
 * fijado enseña su entreno y no se elige. Lo elegido viaja a la vista previa y
 * a la escritura, con la huella de la vista previa que lo enseñó. «Escribir
 * otro» (el MISMO del atleta) solo en el hueco sin fijar: abre el panel de la
 * biblioteca en la celda y el nivel de REFERENCIA del hueco, el peldaño nuevo
 * queda elegido para esa semana × hueco (vista previa, huella y escritura) y
 * se ofrece llevarlo a los otros niveles.
 *
 * Las líneas de la tabla salen de la regla de verdad (`lineasDelDestino`): el
 * fijado no lleva selector porque la regla lo dice, no porque el dato de la
 * prueba venga ya sin él.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react"

import type { PrevisualizacionDeHuecos } from "@/lib/grupos/duplicar-huecos-escritura"
import { lineasDelDestino, type DestinoDelDuplicado, type HuecoNuevoDeCopia } from "@/lib/grupos/duplicar-huecos"
import type { CoordenadaDelNivel } from "@/lib/periodization/proyectar-semana"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/components/ui/select", () => import("@/components/periodization/select-de-prueba"))

const previaMock = vi.fn()
const duplicarMock = vi.fn()
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  previsualizarDuplicadoDeHuecosAction: (...a: unknown[]) => previaMock(...a),
  duplicarHuecosAction: (...a: unknown[]) => duplicarMock(...a),
  deshacerDuplicadoDeHuecosAction: vi.fn(),
}))

/**
 * El panel de la biblioteca, sustituido por un botón que «guarda» el peldaño
 * 777 en la escalera del hueco: lo que se prueba es lo que el diálogo hace con
 * lo que el panel le devuelve (el panel tiene sus propias pruebas).
 */
let enLaBiblioteca = false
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
          enLaBiblioteca = true
          props.peticion.onEscrito?.({ workoutId: 777, blockId: 40, variationIndex: 4 })
          props.onCerrar()
        }}
      >
        guardar en la biblioteca
      </button>
    )
  },
}))

/** «Generar para los diez»: la vista previa y la escritura, sustituidas. */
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
  semilla: { workout_id: 777, nivel: 5, variation_index: 4, texto: "9x400 Z4" },
  niveles: [
    nivelPlaneado(4, "escribir", "8x400 Z4 r=1’Z1"),
    nivelPlaneado(5, "semilla", "9x400 Z4"),
    nivelPlaneado(6, "suyo", "10x400 Z4"),
  ],
}

import { DuplicarSemanaDelGrupo } from "./duplicar-semana-del-grupo"

/** La celda y el nivel de REFERENCIA del hueco de series (su `nivel_ref`, N5). */
const COORDENADA: CoordenadaDelNivel = { disciplina: "carrera", zona: "Z4", objetivo: "desarrollo_progresion", nivel: 5, blockId: 40 }

const nuevo = (over: Partial<HuecoNuevoDeCopia>): HuecoNuevoDeCopia => ({
  origenId: "h-series",
  microcycleId: "s2",
  dia: 2,
  orden: 0,
  hora: null,
  disciplina: "carrera",
  zona: "Z4",
  familyId: "fam",
  peldano: 3,
  workoutId: 402,
  nivelRef: 5,
  titulo: null,
  fijado: false,
  notas: null,
  carreraId: null,
  motivo: "sube",
  ...over,
})

/**
 * La vista previa: con «Progresar», su tabla; la huella depende de lo elegido.
 * Lo elegido solo manda si es un peldaño de la escalera (como la regla): el 777
 * lo es cuando el panel lo ha guardado en la biblioteca.
 */
function previa(opts: { progresar?: boolean; elecciones?: Array<{ workoutId: number }> }): PrevisualizacionDeHuecos {
  const peldanos = [
    { workoutId: 401, indice: 1, texto: "6x400 Z4", maquina: false },
    { workoutId: 402, indice: 2, texto: "7x400 Z4", maquina: false },
    { workoutId: 403, indice: 3, texto: "8x400 Z4", maquina: true },
    ...(enLaBiblioteca ? [{ workoutId: 777, indice: 4, texto: "9x400 Z4", maquina: false }] : []),
  ]
  const pedido = opts.elecciones?.[0]?.workoutId
  const elegido = pedido != null && peldanos.some((p) => p.workoutId === pedido) ? pedido : undefined
  // El fijado tiene escalera y peldaño: si no lleva selector es por la regla.
  const nuevos = [
    nuevo({ workoutId: elegido ?? 402, motivo: elegido ? "elegido" : "sube" }),
    nuevo({ origenId: "h-test", dia: 4, peldano: 2, workoutId: 401, fijado: true, motivo: null }),
  ]
  const destino: DestinoDelDuplicado = {
    microcycleId: "s2",
    weekStart: "2026-10-26",
    estado: "copiar",
    descarga: false,
    quitables: 0,
    cambiosIndividuales: 0,
    conservados: [],
    nuevos,
    aQuitar: [],
    saltadosPorPasados: 0,
    chocan: 0,
    progresados: 1,
  }
  const textos = new Map(peldanos.map((p) => [p.workoutId, p.texto] as const))
  return {
    origen: { microcycleId: "s1", weekStart: "2026-10-19", huecos: 2 },
    destinos: [destino],
    crea: 2,
    quita: 0,
    ocupadas: 0,
    cambiosIndividuales: 0,
    progresados: 1,
    huella: `huella-${elegido ?? "regla"}`,
    lineas: opts.progresar ? { s2: lineasDelDestino(destino, () => "b:40", textos) } : {},
    escaleras: opts.progresar ? { "b:40": { peldanos, coordenada: COORDENADA } } : {},
  }
}

beforeEach(() => {
  enLaBiblioteca = false
  panelMock.mockReset()
  previaDiezMock.mockReset()
  generarDiezMock.mockReset()
  previaDiezMock.mockResolvedValue({ ok: true, data: DIEZ })
  previaMock.mockReset()
  duplicarMock.mockReset()
  previaMock.mockImplementation(async (p: { progresar?: boolean; elecciones?: Array<{ workoutId: number }> }) => ({ ok: true, data: previa(p) }))
  duplicarMock.mockResolvedValue({ ok: true, data: { plan: previa({}), creados: ["n1", "n2"], quitados: [] } })
})

async function abrirConProgresar() {
  render(
    <DuplicarSemanaDelGrupo
      grupoId="g1"
      planId="p1"
      semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }}
      huecos={2}
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
  await waitFor(() => expect(previaMock).toHaveBeenCalled())
  fireEvent.click(screen.getByRole("switch", { name: /Progresar los entrenos/ }))
  return screen.findByTestId("selector-peldano")
}

describe("DuplicarSemanaDelGrupo · la tabla del bloque", () => {
  it("sin «Progresar», ni tabla ni selector", async () => {
    render(
      <DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={2} />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
    await screen.findByLabelText("Vista previa")
    expect(screen.queryByTestId("selector-peldano")).toBeNull()
  })

  it("con «Progresar», el hueco con escalera lleva selector (el de la política) y el fijado su entreno, sin selector", async () => {
    const selector = await abrirConProgresar()
    expect(screen.getAllByTestId("selector-peldano")).toHaveLength(1)
    expect(within(selector).getByText("7x400 Z4")).toBeTruthy()
    const fijado = screen.getByTestId("linea-sin-selector")
    expect(within(fijado).getByText("6x400 Z4")).toBeTruthy()
    expect(within(fijado).getByText("fijado")).toBeTruthy()
  })

  it("lo que eliges viaja a la vista previa y a la escritura, con la huella de la vista previa que lo enseñó", async () => {
    const selector = await abrirConProgresar()
    fireEvent.click(selector)
    fireEvent.click(await screen.findByRole("option", { name: /8x400 Z4/ }))

    const elecciones = [{ semana: "s2", origen: "h-series", workoutId: 403 }]
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith({ planId: "p1", origenId: "s1", cuantas: 1, sustituir: true, progresar: true, elecciones }),
    )
    await waitFor(() => expect(within(screen.getByTestId("selector-peldano")).getByText("8x400 Z4")).toBeTruthy())
    expect(within(screen.getByTestId("selector-peldano")).getByText("máquina")).toBeTruthy()

    const boton = screen.getByRole("button", { name: "Duplicar" })
    await waitFor(() => expect((boton as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(boton)
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock).toHaveBeenCalledWith("g1", {
      planId: "p1",
      origenId: "s1",
      cuantas: 1,
      sustituir: true,
      progresar: true,
      huella: "huella-403",
      elecciones,
    })
  })
})

describe("DuplicarSemanaDelGrupo · «Escribir otro»", () => {
  it("solo en el hueco sin fijar: abre el panel en su celda y su nivel de referencia; el fijado no lo ofrece", async () => {
    await abrirConProgresar()
    // El fijado: su entreno, sin selector y sin «Escribir otro».
    const fijado = screen.getByTestId("linea-sin-selector")
    expect(within(fijado).queryByRole("combobox")).toBeNull()
    expect(screen.getAllByTestId("selector-peldano")).toHaveLength(1)

    fireEvent.click(screen.getByTestId("selector-peldano"))
    expect(screen.getAllByRole("option", { name: "Escribir otro" })).toHaveLength(1)
    fireEvent.click(screen.getByRole("option", { name: "Escribir otro" }))
    expect(panelMock).toHaveBeenCalledWith(COORDENADA)
  })

  it("el peldaño nuevo queda elegido para esa semana × hueco: viaja a la vista previa y a la escritura, con su huella", async () => {
    fireEvent.click(await abrirConProgresar())
    fireEvent.click(await screen.findByRole("option", { name: "Escribir otro" }))
    fireEvent.click(screen.getByRole("button", { name: "guardar en la biblioteca" }))

    const elecciones = [{ semana: "s2", origen: "h-series", workoutId: 777 }]
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith({ planId: "p1", origenId: "s1", cuantas: 1, sustituir: true, progresar: true, elecciones }),
    )
    await waitFor(() => expect(within(screen.getByTestId("selector-peldano")).getByText("9x400 Z4")).toBeTruthy())

    const boton = screen.getByRole("button", { name: "Duplicar" })
    await waitFor(() => expect((boton as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(boton)
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock).toHaveBeenCalledWith("g1", {
      planId: "p1",
      origenId: "s1",
      cuantas: 1,
      sustituir: true,
      progresar: true,
      huella: "huella-777",
      elecciones,
    })
  })

  it("y se ofrece llevarlo a los otros niveles: vista previa sin escribir, y solo al pulsar se escribe", async () => {
    generarDiezMock.mockResolvedValue({
      ok: true,
      data: { ...DIEZ, deshacer: { zona: "Z4", escritos: [{}], familia_ligada: [], family_id: null } },
    })
    fireEvent.click(await abrirConProgresar())
    fireEvent.click(await screen.findByRole("option", { name: "Escribir otro" }))
    fireEvent.click(screen.getByRole("button", { name: "guardar en la biblioteca" }))

    const tabla = await screen.findByTestId("diez-niveles")
    await waitFor(() => expect(previaDiezMock).toHaveBeenCalledWith(777))
    expect(await within(tabla).findByText("8x400 Z4 r=1’Z1")).toBeTruthy()
    expect(generarDiezMock).not.toHaveBeenCalled()

    fireEvent.click(within(tabla).getByRole("button", { name: "Escribir en 1 nivel" }))
    await waitFor(() => expect(generarDiezMock).toHaveBeenCalledWith(777))
    await waitFor(() => expect(screen.queryByTestId("diez-niveles")).toBeNull())
  })
})

describe("DuplicarSemanaDelGrupo · cada copia se edita en el sitio", () => {
  it("tocar una fila abre su editor; «Quitar» y otra duración viajan a la vista previa y a la escritura", async () => {
    await abrirConProgresar()
    // El fijado (sin selector) se toca entero; el de escalera, por su lápiz.
    fireEvent.click(screen.getByTestId("linea-sin-selector"))
    const editor = await screen.findByTestId("editor-de-la-copia")
    fireEvent.click(within(editor).getByRole("button", { name: "Quitar" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [{ semana: "s2", origen: "h-test", accion: "quitar" }] }),
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: /Editar el/ }))
    const otro = await screen.findByTestId("editor-de-la-copia")
    fireEvent.change(within(otro).getByRole("textbox", { name: "Duración" }), { target: { value: "0:50:00" } })
    fireEvent.click(within(otro).getByRole("button", { name: "Hecho" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ediciones: [
            { semana: "s2", origen: "h-series", accion: "texto", duracionS: 3000 },
            { semana: "s2", origen: "h-test", accion: "quitar" },
          ],
        }),
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: /^Duplicar/ }))
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock.mock.calls[0]![1]).toMatchObject({ ediciones: expect.arrayContaining([expect.objectContaining({ accion: "quitar" })]) })
  })
})

describe("DuplicarSemanaDelGrupo · los retoques rápidos", () => {
  beforeEach(() => {
    // Su semana destino (26-oct) entera por delante.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-20T10:00:00Z"))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("una serie más, otra zona y otro día, sin escribir: reescriben su texto y viajan a la vista previa y a la escritura", async () => {
    await abrirConProgresar()
    fireEvent.click(screen.getByRole("button", { name: /Editar el/ }))
    const editor = await screen.findByTestId("editor-de-la-copia")
    expect(within(editor).getByTestId("retoque-series").textContent).toBe("7x")
    fireEvent.click(within(editor).getByRole("button", { name: "Una serie más" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ediciones: [expect.objectContaining({ semana: "s2", origen: "h-series", accion: "texto", titulo: "8x400 Z4" })],
        }),
      ),
    )
    // El texto del editor es lo que se escribe.
    expect((within(editor).getByRole("textbox", { name: "Texto" }) as HTMLTextAreaElement).value).toBe("8x400 Z4")
    fireEvent.click(within(within(editor).getByRole("radiogroup", { name: "Zona" })).getByRole("radio", { name: "Z5" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [expect.objectContaining({ origen: "h-series", titulo: "8x400 Z5" })] }),
      ),
    )
    // El sábado.
    fireEvent.click(within(within(editor).getByRole("radiogroup", { name: "Día" })).getAllByRole("radio")[5]!)
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [expect.objectContaining({ origen: "h-series", accion: "texto", titulo: "8x400 Z5", dia: 6 })] }),
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: /^Duplicar/ }))
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock.mock.calls[0]![1]).toMatchObject({
      ediciones: [expect.objectContaining({ origen: "h-series", accion: "texto", titulo: "8x400 Z5", dia: 6 })],
    })
  })

  it("mover de día sin tocar nada más es «la propuesta, otro día»", async () => {
    await abrirConProgresar()
    fireEvent.click(screen.getByTestId("linea-sin-selector"))
    const editor = await screen.findByTestId("editor-de-la-copia")
    fireEvent.click(within(within(editor).getByRole("radiogroup", { name: "Día" })).getAllByRole("radio")[6]!)
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [{ semana: "s2", origen: "h-test", accion: "poner", dia: 7 }] }),
      ),
    )
  })
})

/**
 * La semana destino YA LLENA (decisión del entrenador, 31-oct-2026, «sí,
 * sustituir y retocar»): «Sustituir» arranca encendido, la semana enseña sus
 * filas (la copia que entra, con lo que sale tachado al lado) y se retocan
 * igual; apagado, esa semana se queda como está y sin filas.
 */
describe("DuplicarSemanaDelGrupo · la semana destino ya llena", () => {
  const NADO = "Natación\n5x400/20\" Z2 BR PA"
  function llena(p: { sustituir?: boolean }): PrevisualizacionDeHuecos {
    const sustituir = p.sustituir === true
    const nuevos = [
      nuevo({ origenId: "h-nado", dia: 2, disciplina: "natacion", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, titulo: NADO, fijado: true, motivo: null, duracionPedidaS: 2400, distanciaPedidaM: 2000 }),
    ]
    const destino: DestinoDelDuplicado = {
      microcycleId: "s2",
      weekStart: "2026-10-26",
      estado: sustituir ? "sustituir" : "ocupada",
      descarga: false,
      quitables: 2,
      cambiosIndividuales: 0,
      conservados: [],
      nuevos: sustituir ? nuevos : [],
      aQuitar: sustituir ? ["ya-nado", "ya-carrera"] : [],
      sustituidos: sustituir
        ? [
            { id: "ya-nado", dia: 2, orden: 0, disciplina: "natacion", titulo: "Natación\n4x400/20\" Z2", workoutId: null },
            { id: "ya-carrera", dia: 4, orden: 0, disciplina: "carrera", titulo: "Carrera\n45'Z1", workoutId: null },
          ]
        : [],
      saltadosPorPasados: 0,
      chocan: 0,
      progresados: 0,
    }
    return {
      origen: { microcycleId: "s1", weekStart: "2026-10-19", huecos: 1 },
      destinos: [destino],
      crea: destino.nuevos.length,
      quita: destino.aQuitar.length,
      ocupadas: 1,
      cambiosIndividuales: 0,
      progresados: 0,
      huella: `llena-${sustituir}`,
      lineas: sustituir ? { s2: lineasDelDestino(destino, () => null, new Map()) } : {},
      escaleras: {},
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-20T10:00:00Z"))
    previaMock.mockImplementation(async (p: { sustituir?: boolean }) => ({ ok: true, data: llena(p) }))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  async function abrir() {
    render(<DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={1} />)
    fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
    return screen.findByLabelText("Vista previa")
  }

  it("«Sustituir» arranca encendido: sus filas, con lo que sale tachado al lado, y el botón dice cuánto sustituye", async () => {
    const vista = await abrir()
    expect(previaMock).toHaveBeenCalledWith(expect.objectContaining({ sustituir: true }))
    const fila = await within(vista).findByTestId("linea-sin-selector")
    expect(fila.textContent).toContain("5x400/20\" Z2 BR PA")
    // Lo que tiene ese día y en esa disciplina, atenuado y tachado en su fila.
    const antes = within(fila).getByTestId("lo-que-sale")
    expect(antes.textContent).toContain("4x400/20\" Z2")
    expect(antes.className).toContain("line-through")
    // La carrera del jueves sale sin copia: su propia fila, que no se toca.
    const sale = within(vista).getByTestId("linea-que-sale")
    expect(sale.textContent).toContain("45'Z1")
    expect(sale.closest("button")).toBeNull()
    expect((screen.getByRole("switch", { name: /Sustituir lo que ya hay/ }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true")
    // El interruptor y el botón final dicen lo mismo.
    await waitFor(() => expect(screen.getByRole("button", { name: "Sustituir 2 huecos en 1 semana" })).toBeTruthy())
    expect(screen.getAllByText("Sustituir 2 huecos en 1 semana")).toHaveLength(2)
  })

  it("la fila se ve tocable sin hover: borde y lápiz en reposo", async () => {
    const vista = await abrir()
    const fila = await within(vista).findByTestId("linea-sin-selector")
    expect(fila.className).toContain("border-border")
    expect(fila.className).toContain("pointer-coarse:min-h-11")
    expect(fila.querySelector("svg.lucide-pencil")).not.toBeNull()
  })

  it("el nado por series se retoca por su trozo, y viaja a la vista previa", async () => {
    const vista = await abrir()
    fireEvent.click(await within(vista).findByTestId("linea-sin-selector"))
    const editor = await screen.findByTestId("editor-de-la-copia")
    expect(within(editor).getByTestId("retoque-trozo").textContent).toBe("400 m")
    expect(within(editor).getByTestId("retoque-series").textContent).toBe("5x")
    fireEvent.click(within(editor).getByRole("button", { name: "Trozo más largo" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sustituir: true,
          ediciones: [
            expect.objectContaining({ semana: "s2", origen: "h-nado", accion: "texto", titulo: "Natación\n5x500/20\" Z2 BR PA", distanciaM: 2500, duracionS: 3000 }),
          ],
        }),
      ),
    )
  })

  it("apagado, la semana se queda como está: sin filas, y no hay nada que duplicar", async () => {
    const vista = await abrir()
    await within(vista).findByTestId("linea-sin-selector")
    fireEvent.click(screen.getByRole("switch", { name: /Sustituir lo que ya hay/ }))
    await waitFor(() => expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ sustituir: false })))
    await waitFor(() => expect(within(screen.getByLabelText("Vista previa")).queryByTestId("linea-sin-selector")).toBeNull())
    expect(screen.getByText("ya tiene 2")).toBeTruthy()
    // El interruptor sigue ahí para volver a encenderlo.
    expect(screen.getByText("Sustituir 2 huecos en 1 semana")).toBeTruthy()
    await waitFor(() => expect((screen.getByRole("button", { name: "Duplicar" }) as HTMLButtonElement).disabled).toBe(true))
  })
})
