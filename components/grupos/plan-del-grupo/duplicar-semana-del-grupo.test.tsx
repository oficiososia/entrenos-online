// @vitest-environment jsdom

/**
 * «Duplicar semana» del plan del GRUPO con «Progresar»: cada semana enseña la
 * MISMA tabla que el plan de un atleta (`TablaDePeldanos`). Cada hueco con
 * escalera y sin fijar lleva su selector (por defecto, el de la política); el
 * fijado enseña su entreno y no se elige. Lo elegido viaja a la vista previa y
 * a la escritura, con la huella de la vista previa que lo enseñó.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react"

import type { PrevisualizacionDeHuecos } from "@/lib/grupos/duplicar-huecos-escritura"
import type { HuecoNuevoDeCopia } from "@/lib/grupos/duplicar-huecos"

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

import { DuplicarSemanaDelGrupo } from "./duplicar-semana-del-grupo"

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

/** La vista previa: con «Progresar», su tabla; la huella depende de lo elegido. */
function previa(opts: { progresar?: boolean; elecciones?: Array<{ workoutId: number }> }): PrevisualizacionDeHuecos {
  const elegido = opts.elecciones?.[0]?.workoutId
  const nuevos = [
    nuevo({ workoutId: elegido ?? 402, motivo: elegido ? "elegido" : "sube" }),
    nuevo({ origenId: "h-test", dia: 4, peldano: 2, workoutId: 401, fijado: true, motivo: null }),
  ]
  return {
    origen: { microcycleId: "s1", weekStart: "2026-10-19", huecos: 2 },
    destinos: [
      {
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
      },
    ],
    crea: 2,
    quita: 0,
    ocupadas: 0,
    cambiosIndividuales: 0,
    progresados: 1,
    huella: `huella-${elegido ?? "regla"}`,
    lineas: opts.progresar
      ? {
          s2: [
            { sourceId: "h-series", fecha: "2026-10-27", motivo: elegido ? "elegido" : "sube", workoutId: elegido ?? 402, escalera: "b:40", titulo: null },
            { sourceId: "h-test", fecha: "2026-10-29", motivo: "fijado", workoutId: 401, escalera: null, titulo: "6x400 Z4" },
          ],
        }
      : {},
    escaleras: opts.progresar
      ? {
          "b:40": {
            peldanos: [
              { workoutId: 401, indice: 1, texto: "6x400 Z4", maquina: false },
              { workoutId: 402, indice: 2, texto: "7x400 Z4", maquina: false },
              { workoutId: 403, indice: 3, texto: "8x400 Z4", maquina: true },
            ],
            coordenada: null,
          },
        }
      : {},
  }
}

beforeEach(() => {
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
      semanasDespues={3}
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
      <DuplicarSemanaDelGrupo grupoId="g1" planId="p1" semana={{ id: "s1", numero: 1, weekStart: "2026-10-19" }} huecos={2} semanasDespues={3} />,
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
      expect(previaMock).toHaveBeenLastCalledWith({ planId: "p1", origenId: "s1", cuantas: 1, sustituir: false, progresar: true, elecciones }),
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
      sustituir: false,
      progresar: true,
      huella: "huella-403",
      elecciones,
    })
  })
})
