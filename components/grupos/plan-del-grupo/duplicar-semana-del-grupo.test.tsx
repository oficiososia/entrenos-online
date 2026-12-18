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

/**
 * Tiempo propio de las pruebas que en la suite ENTERA (165 ficheros en paralelo)
 * han pasado de los 5 s por defecto (5-8 s medidos el 2-nov-2026): solas tardan
 * 0,2-0,5 s. No es su render: es el arranque en frío del diálogo (la primera
 * del fichero carga Base UI, el lector de entrenos y las tarjetas) con los
 * hilos saturados. Solo estas; la configuración no se toca.
 */
const LENTO_EN_LA_SUITE = 15_000

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/components/ui/select", () => import("@/components/periodization/select-de-prueba"))

const previaMock = vi.fn()
const duplicarMock = vi.fn()
const descartarIAMock = vi.fn(async (..._a: unknown[]) => false)
vi.mock("@/app/(app)/retroalimentacion-actions", () => ({ ponerMotivoDelDescarte: vi.fn(async () => true) }))
/** «Revisar con IA»: SIEMPRE simulado (nunca se llama a un modelo en las pruebas). */
const revisarMock = vi.fn()
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  previsualizarDuplicadoDeHuecosAction: (...a: unknown[]) => previaMock(...a),
  duplicarHuecosAction: (...a: unknown[]) => duplicarMock(...a),
  revisarDuplicadoConIAAction: (...a: unknown[]) => revisarMock(...a),
  deshacerDuplicadoDeHuecosAction: vi.fn(),
  descartarRevisionConIAAction: (...a: unknown[]) => descartarIAMock(...a),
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
  revisarMock.mockReset()
  previaMock.mockImplementation(async (p: { progresar?: boolean; elecciones?: Array<{ workoutId: number }> }) => ({ ok: true, data: previa(p) }))
  duplicarMock.mockResolvedValue({ ok: true, data: { plan: previa({}), creados: ["n1", "n2"], quitados: [] } })
})

/** Los huecos de la semana de origen (con ellos, cada copia dice lo que cambia). */
const DEL_ORIGEN = [
  { id: "h-series", workoutId: 402, titulo: null, duracionPedidaS: null, distanciaPedidaM: null },
  { id: "h-test", workoutId: 401, titulo: null, duracionPedidaS: null, distanciaPedidaM: null },
]

async function abrirConProgresar() {
  render(
    <DuplicarSemanaDelGrupo
      grupoId="g1"
      planId="p1"
      semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }}
      huecos={2}
      huecosDeOrigen={DEL_ORIGEN}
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
  }, LENTO_EN_LA_SUITE)

  it("al tocar «Progresar», la vista anterior sigue a la vista (atenuada y quieta) mientras llega la nueva: el diálogo no encoge", async () => {
    render(<DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={2} />)
    fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
    await screen.findByLabelText("Vista previa")
    let soltar: (() => void) | null = null
    previaMock.mockImplementationOnce(
      (p: { progresar?: boolean }) => new Promise((r) => (soltar = () => r({ ok: true, data: previa(p) }))),
    )
    fireEvent.click(screen.getByRole("switch", { name: /Progresar los entrenos/ }))
    expect(screen.getByLabelText("Vista previa").getAttribute("data-anterior")).toBe("true")
    expect(screen.getByTestId("vista-previa-cargando")).toBeTruthy()
    // Lo anterior no se toca mientras tanto.
    expect(screen.getByLabelText("Vista previa").className).toContain("pointer-events-none")
    await waitFor(() => expect(soltar).not.toBeNull())
    soltar!()
    await screen.findByTestId("selector-peldano")
    expect(screen.getByLabelText("Vista previa").hasAttribute("data-anterior")).toBe(false)
    expect(screen.queryByTestId("vista-previa-cargando")).toBeNull()
  }, LENTO_EN_LA_SUITE)

  it("con «Progresar», el hueco con escalera lleva selector (el de la política) y el fijado su entreno, sin selector", async () => {
    const selector = await abrirConProgresar()
    expect(screen.getAllByTestId("selector-peldano")).toHaveLength(1)
    expect(selector.getAttribute("data-peldano")).toBe("2")
    const fijado = screen.getByTestId("linea-sin-selector")
    expect(within(fijado).getByTestId("entreno-por-bloques").textContent).toContain("6 × 400")
    expect(within(fijado).getByText("igual").getAttribute("title")).toBe("fijado")
  })

  it("lo que eliges viaja a la vista previa y a la escritura, con la huella de la vista previa que lo enseñó", async () => {
    const selector = await abrirConProgresar()
    fireEvent.click(selector)
    fireEvent.click(await screen.findByRole("option", { name: /8x400 Z4/ }))

    const elecciones = [{ semana: "s2", origen: "h-series", workoutId: 403 }]
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith({ planId: "p1", origenId: "s1", cuantas: 1, sustituir: true, progresar: true, elecciones }),
    )
    await waitFor(() => expect(screen.getByTestId("selector-peldano").getAttribute("data-peldano")).toBe("3"))
    expect(within(screen.getByTestId("selector-peldano")).getByText("IA")).toBeTruthy()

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
    }, null)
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
    await waitFor(() => expect(screen.getByTestId("selector-peldano").getAttribute("data-peldano")).toBe("4"))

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
    }, null)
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
    fireEvent.click(within(otro).getByRole("button", { name: "Texto" }))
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
    // Lo primero es el entreno EN VIVO, con la serie que cambia marcada; el texto crudo, detrás de «Texto».
    expect(within(editor).getByTestId("entreno-en-vivo").querySelector("[data-cambia]")?.textContent).toContain("8 × 400")
    expect(within(editor).queryByRole("textbox", { name: "Texto" })).toBeNull()
    fireEvent.click(within(editor).getByRole("button", { name: "Texto" }))
    expect((within(editor).getByRole("textbox", { name: "Texto" }) as HTMLTextAreaElement).value).toBe("8x400 Z4")
    // La zona dice a qué trozo se la cambia.
    expect(within(editor).getByTestId("pieza-de-la-zona").textContent).toBe("8x400 Z4")
    fireEvent.click(within(within(editor).getByRole("radiogroup", { name: /^Zona/ })).getByRole("radio", { name: "Z5" }))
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
  }, LENTO_EN_LA_SUITE)

  it("«+1 serie» → «Igual» → «Hecho»: el entreno en vivo vuelve al de origen y «Hecho» no vuelve a mandar el retoque", async () => {
    await abrirConProgresar()
    fireEvent.click(screen.getByRole("button", { name: /Editar el/ }))
    const editor = await screen.findByTestId("editor-de-la-copia")
    fireEvent.click(within(editor).getByRole("button", { name: "Una serie más" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ ediciones: [expect.objectContaining({ accion: "texto", titulo: "8x400 Z4" })] })),
    )
    expect(within(editor).getByTestId("entreno-en-vivo").textContent).toContain("8 ×")
    fireEvent.click(within(editor).getByRole("button", { name: "Igual" }))
    // Lo retocado se tira en el acto: lo que se ve ya no es lo que no se va a escribir.
    expect(within(editor).getByTestId("entreno-en-vivo").textContent).not.toContain("8 ×")
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ ediciones: [{ semana: "s2", origen: "h-series", accion: "igual" }] })),
    )
    await waitFor(() => expect(within(editor).getByTestId("entreno-en-vivo").hasAttribute("data-en-espera")).toBe(false))
    expect(within(editor).getByTestId("entreno-en-vivo").textContent).toContain("7 ×")
    const llamadas = previaMock.mock.calls.length
    fireEvent.click(within(editor).getByRole("button", { name: "Hecho" }))
    // «Hecho» no deshace «Igual».
    await new Promise((r) => setTimeout(r, 20))
    expect(previaMock.mock.calls.length).toBe(llamadas)
    expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ ediciones: [{ semana: "s2", origen: "h-series", accion: "igual" }] }))
  })

  it("«+1 serie» → «Propuesta»: los ± vuelven a actuar sobre la propuesta, no sobre lo retocado", async () => {
    await abrirConProgresar()
    fireEvent.click(screen.getByRole("button", { name: /Editar el/ }))
    const editor = await screen.findByTestId("editor-de-la-copia")
    fireEvent.click(within(editor).getByRole("button", { name: "Una serie más" }))
    await waitFor(() => expect(within(editor).getByTestId("retoque-series").textContent).toBe("8x"))
    fireEvent.click(within(editor).getByRole("button", { name: "Propuesta" }))
    await waitFor(() => expect(previaMock).toHaveBeenLastCalledWith(expect.not.objectContaining({ ediciones: expect.anything() })))
    await waitFor(() => expect(within(editor).getByTestId("retoque-series").textContent).toBe("7x"))
    await waitFor(() => expect((within(editor).getByRole("button", { name: "Una serie más" }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(within(editor).getByRole("button", { name: "Una serie más" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ ediciones: [expect.objectContaining({ titulo: "8x400 Z4" })] })),
    )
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

  it("«Sustituir» arranca encendido: sus filas como entrenos, lo que sale recogido al pie, y el botón dice cuánto sustituye", async () => {
    const vista = await abrir()
    expect(previaMock).toHaveBeenCalledWith(expect.objectContaining({ sustituir: true }))
    const fila = await within(vista).findByTestId("linea-sin-selector")
    expect(fila.getAttribute("data-deporte")).toBe("natacion")
    expect(within(fila).getByTestId("entreno-por-bloques").textContent).toContain("5 × 400")
    // Lo que sale no se intercala: «Se quitan 2», que se abre con un toque.
    expect(within(fila).queryByTestId("lo-que-sale")).toBeNull()
    const seQuitan = within(vista).getByTestId("se-quitan")
    expect(seQuitan.textContent).toBe("Se quitan 2")
    fireEvent.click(seQuitan)
    const salen = within(vista).getAllByTestId("lo-que-sale")
    expect(salen[0]!.textContent).toContain("4 × 400")
    // La carrera del jueves sale sin copia, y no se toca.
    expect(salen[1]!.hasAttribute("data-sin-copia")).toBe(true)
    expect(salen[1]!.textContent).toContain("45′")
    expect(salen[1]!.closest("[role=button]")).toBeNull()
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

describe("DuplicarSemanaDelGrupo · un nado de varios bloques (2-nov-2026)", () => {
  const NADO = "Natación\n400 crol Z1\n8x150/20\" Z2\n200 suave"
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-20T10:00:00Z"))
    previaMock.mockImplementation(async () => {
      const nuevos = [
        nuevo({ origenId: "h-nado", dia: 2, disciplina: "natacion", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, titulo: NADO, fijado: true, motivo: null, distanciaPedidaM: 2000 }),
      ]
      const destino: DestinoDelDuplicado = {
        microcycleId: "s2", weekStart: "2026-10-26", estado: "copiar", descarga: false, quitables: 0, cambiosIndividuales: 0,
        conservados: [], nuevos, aQuitar: [], saltadosPorPasados: 0, chocan: 0, progresados: 0,
      }
      const data: PrevisualizacionDeHuecos = {
        origen: { microcycleId: "s1", weekStart: "2026-10-19", huecos: 1 }, destinos: [destino], crea: 1, quita: 0, ocupadas: 0,
        cambiosIndividuales: 0, progresados: 0, huella: "nado", lineas: { s2: lineasDelDestino(destino, () => null, new Map()) }, escaleras: {},
      }
      return { ok: true, data }
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("cada bloque con su − / +: de salida la serie (8×), y una repetición más viaja a la vista previa", async () => {
    render(<DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={1} />)
    fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
    // La tarjeta entera abre el editor.
    fireEvent.click(await screen.findByTestId("linea-sin-selector"))
    const editor = await screen.findByTestId("editor-de-la-copia")
    const bloques = within(editor).getByRole("radiogroup", { name: "Bloque" })
    expect(within(bloques).getAllByRole("radio").map((b) => b.textContent)).toEqual(["400 crol", "8x150/20\"", "200 suave"])
    expect(within(editor).getByTestId("retoque-series").textContent).toBe("8x")
    fireEvent.click(within(editor).getByRole("button", { name: "Una serie más" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [expect.objectContaining({ origen: "h-nado", accion: "texto", titulo: "Natación\n400 crol Z1\n9x150/20\" Z2\n200 suave" })] }),
      ),
    )
    // Y la pieza: otro bloque, sus metros.
    fireEvent.click(within(bloques).getByRole("radio", { name: "400 crol" }))
    expect(within(editor).getByTestId("retoque-pieza").textContent).toBe("400 m")
    fireEvent.click(within(editor).getByRole("button", { name: "Más metros" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ ediciones: [expect.objectContaining({ titulo: "Natación\n500 crol Z1\n9x150/20\" Z2\n200 suave" })] }),
      ),
    )
  })
})

/**
 * «REVISAR CON IA» (2-nov-2026): la IA revisa la vista previa del código y su
 * vista ES la vista previa (no se vuelve a pedir); «Duplicar» escribe con sus
 * ediciones y su huella. La acción está simulada.
 */
describe("DuplicarSemanaDelGrupo · revisar con IA", () => {
  const TEXTO_IA = "6x400 Z4 suave"
  /** La vista que devuelve la IA: el fijado (h-test), corregido por ella. */
  function vistaDeLaIA(): PrevisualizacionDeHuecos {
    const v = previa({ progresar: true })
    return {
      ...v,
      huella: "huella-ia",
      lineas: {
        s2: v.lineas.s2!.map((l) => (l.sourceId === "h-test" ? { ...l, porQue: "ia" as const, editado: "texto" as const, texto: TEXTO_IA, titulo: TEXTO_IA } : l)),
      },
    }
  }
  const DE_LA_IA = { semana: "s2", origen: "h-test", accion: "texto" as const, titulo: TEXTO_IA, ia: true }
  const respuesta = (over: Record<string, unknown> = {}) => ({
    ok: true,
    data: {
      estado: "corregida",
      mensaje: "La IA corrige 1 sesión (marcadas con «IA»). Quité 1 propuesta de la IA: 1 porque cambiaba el día o la sesión.",
      semana: "s2",
      ediciones: [DE_LA_IA],
      aceptadas: [],
      descartadas: [],
      descartesPorMotivo: {},
      vista: vistaDeLaIA(),
      coste: null,
      ...over,
    },
  })
  const boton = () => screen.getByRole("button", { name: /Revisar con IA/ }) as HTMLButtonElement
  const fijado = () => screen.getByTestId("linea-sin-selector")

  it("solo con «Progresar»", async () => {
    render(<DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={2} />)
    fireEvent.click(screen.getByRole("button", { name: "Duplicar semana" }))
    await screen.findByLabelText("Vista previa")
    expect(boton().disabled).toBe(true)
    fireEvent.click(screen.getByRole("switch", { name: /Progresar los entrenos/ }))
    await screen.findByTestId("selector-peldano")
    await waitFor(() => expect(boton().disabled).toBe(false))
  })

  it("lo que revisa es lo que se ve; su vista ES la vista previa (sin volver a pedirla), con «IA» en lo que corrigió, y «Duplicar» escribe con sus ediciones y su huella", async () => {
    revisarMock.mockResolvedValue(respuesta())
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    const pedidas = previaMock.mock.calls.length
    fireEvent.click(boton())
    expect(revisarMock).toHaveBeenCalledWith(previaMock.mock.calls.at(-1)![0])
    await waitFor(() => expect(fijado().querySelector("[data-marca-ia]")).not.toBeNull())
    // La marca de la IA no la tapa la de «editada».
    expect(fijado().querySelector("[data-marca=cambia]")?.className ?? "").not.toContain("violet")
    // Una línea: su primera frase; la entera, al tocarla.
    const linea = document.querySelector("[data-revision=corregida]") as HTMLElement
    expect(linea.textContent).toContain("La IA corrige 1 sesión")
    expect(screen.getByText(/porque cambiaba el día/).className).toContain("sr-only")
    fireEvent.click(linea)
    expect(screen.getByText(/porque cambiaba el día/).tagName).toBe("P")
    expect(previaMock.mock.calls.length).toBe(pedidas)
    const duplicar = screen.getByRole("button", { name: /^Duplicar/ }) as HTMLButtonElement
    await waitFor(() => expect(duplicar.disabled).toBe(false))
    fireEvent.click(duplicar)
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock.mock.calls[0]![1]).toMatchObject({ huella: "huella-ia", ediciones: [DE_LA_IA] })
  })

  it("mientras piensa, la vista previa sigue a la vista, atenuada y quieta", async () => {
    let soltar: ((r: unknown) => void) | null = null
    revisarMock.mockImplementation(() => new Promise((r) => (soltar = r)))
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    await waitFor(() => expect(screen.getByLabelText("Vista previa").getAttribute("data-revisando")).toBe("true"))
    expect(screen.getByTestId("vista-previa-cargando")).toBeTruthy()
    expect(boton().textContent).toContain("Revisando")
    soltar!(respuesta())
    await waitFor(() => expect(screen.getByLabelText("Vista previa").hasAttribute("data-revisando")).toBe(false))
  })

  it("«Deshacer IA» quita sus ediciones y vuelve a calcular", async () => {
    revisarMock.mockResolvedValue(respuesta())
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer IA" }))
    await waitFor(() => expect(previaMock).toHaveBeenLastCalledWith(expect.not.objectContaining({ ediciones: expect.anything() })))
    await waitFor(() => expect(fijado().querySelector("[data-marca-ia]")).toBeNull())
    expect(screen.queryByRole("button", { name: "Deshacer IA" })).toBeNull()
    expect(document.querySelector("[data-revision]")).toBeNull()
  })

  it("retroalimentación: la decisión viaja a «Duplicar»; «Deshacer IA» la descarta y enseña los botones del motivo", async () => {
    const ID = "60000000-0000-0000-0000-000000000001"
    revisarMock.mockResolvedValue(respuesta({ decisionId: ID }))
    descartarIAMock.mockResolvedValueOnce(true)
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer IA" }))
    await waitFor(() => expect(descartarIAMock).toHaveBeenCalledWith(ID))
    expect(await screen.findByRole("group", { name: /Motivo del descarte/ })).toBeTruthy()
  })

  it("retroalimentación: sin deshacer, «Duplicar» lleva la decisión de la revisión", async () => {
    const ID = "60000000-0000-0000-0000-000000000002"
    revisarMock.mockResolvedValue(respuesta({ decisionId: ID }))
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    await waitFor(() => expect(fijado().querySelector("[data-marca-ia]")).not.toBeNull())
    const duplicar = screen.getByRole("button", { name: /^Duplicar/ }) as HTMLButtonElement
    await waitFor(() => expect(duplicar.disabled).toBe(false))
    fireEvent.click(duplicar)
    await waitFor(() => expect(duplicarMock).toHaveBeenCalled())
    expect(duplicarMock.mock.calls[0]![2]).toBe(ID)
  })

  it("si la IA falla, la vista previa es la del código y se dice el fallo tal cual (nunca «sin cambios»)", async () => {
    revisarMock.mockResolvedValue(
      respuesta({ estado: "fallo", mensaje: "La IA no ha contestado: la vista previa es la del código.", ediciones: [], vista: previa({ progresar: true }) }),
    )
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    await waitFor(() => expect(document.querySelector("[data-revision=fallo]")).not.toBeNull())
    expect(document.querySelector("[data-revision=fallo]")!.textContent).toBe("La IA no ha contestado: la vista previa es la del código.")
    expect(screen.queryByText(/sin cambios/i)).toBeNull()
    expect(fijado().querySelector("[data-marca-ia]")).toBeNull()
    expect(screen.queryByRole("button", { name: "Deshacer IA" })).toBeNull()
  })

  it("un error de la acción se dice como error", async () => {
    revisarMock.mockResolvedValue({ ok: false, error: "Petición no válida." })
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    expect((await screen.findByRole("alert")).textContent).toBe("Petición no válida.")
  })

  it("lo que él edita después manda: la edición de la IA en esa sesión pasa a ser suya", async () => {
    revisarMock.mockResolvedValue(respuesta())
    await abrirConProgresar()
    await waitFor(() => expect(boton().disabled).toBe(false))
    fireEvent.click(boton())
    await waitFor(() => expect(fijado().querySelector("[data-marca-ia]")).not.toBeNull())
    fireEvent.click(fijado())
    const editor = await screen.findByTestId("editor-de-la-copia")
    fireEvent.click(within(editor).getByRole("button", { name: "Quitar" }))
    await waitFor(() =>
      expect(previaMock).toHaveBeenLastCalledWith(expect.objectContaining({ ediciones: [{ semana: "s2", origen: "h-test", accion: "quitar" }] })),
    )
    expect(screen.queryByRole("button", { name: "Deshacer IA" })).toBeNull()
  })
})
