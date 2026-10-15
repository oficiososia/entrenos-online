// @vitest-environment jsdom

/**
 * «Temporadas pasadas»: la tabla, generar (con su coste antes de gastar), el
 * resumen desplegable a sus evidencias y el veredicto.
 *
 * Mocks: next/navigation (refresh), sonner, la acción del veredicto y fetch.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { refreshMock, ponerMock } = vi.hoisted(() => ({ refreshMock: vi.fn(), ponerMock: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/athletes/[id]/temporadas-pasadas-actions", () => ({
  ponerVeredictoDeTemporada: (...a: unknown[]) => ponerMock(...a),
}));

const fetchMock = vi.fn();
global.fetch = fetchMock;

import { toast } from "sonner";
import { DIAS_MINIMOS_PARA_RESUMIR } from "@/lib/corpus/minimo-para-resumir";
import type { FilaDeTemporadaPasada } from "@/lib/corpus/temporadas-pasadas";
import type { ResumenTemporada } from "@/lib/ai/resumen-temporada-historica";
import { TablaTemporadasPasadas } from "./tabla-temporadas-pasadas";

const ATLETA = "44444444-4444-4444-8444-444444444444";

const RESUMEN: ResumenTemporada = {
  version: 1,
  idea: { texto: "Base larga y umbral de carrera hacia el 70.3.", citas: { semanas: ["2024-07-08"], sesiones: [] } },
  bloques: [
    {
      desde: "2024-07-08",
      hasta: "2024-08-18",
      fase: "construccion",
      foco: "umbral de carrera Z4",
      cierre: "consolidacion",
      citas: { semanas: ["2024-07-08", "2024-07-15"], sesiones: ["s-1"] },
    },
  ],
  competiciones: [
    { fecha: "2024-09-15", prueba: "70.3", senales: ["afinamiento", "silencio"], citas: { semanas: ["2024-09-09"], sesiones: [] } },
  ],
  calendario_club: null,
  progresiones: [
    {
      disciplina: "carrera",
      zona: "Z4",
      peldanos: "8x2' → 4x6' → 3x8'",
      desde: "2024-07-08",
      hasta: "2024-07-28",
      citas: { semanas: [], sesiones: ["s-1"] },
    },
  ],
  descartes: { sin_evidencia: 0, fuera_de_temporada: 0, sesion_desconocida: 0, incompleta: 0 },
};

function fila(extra: Partial<FilaDeTemporadaPasada> = {}): FilaDeTemporadaPasada {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    desde: "2024-07-01",
    hasta: "2025-06-30",
    etiqueta: "24/25",
    dias: 512,
    estimacion: { probableUsd: 0.0791, maximoUsd: 0.18 },
    estado: "pendiente",
    costeUsd: null,
    errorMensaje: null,
    veredicto: "pendiente",
    veredictoTexto: null,
    resumen: null,
    citadas: {},
    ...extra,
  };
}

const generada = (extra: Partial<FilaDeTemporadaPasada> = {}) =>
  fila({
    estado: "generado",
    costeUsd: 0.0812,
    resumen: RESUMEN,
    citadas: { "s-1": { dia: "2024-07-09", titulo: "8x2' Z4 en llano" } },
    ...extra,
  });

beforeEach(() => {
  refreshMock.mockReset();
  ponerMock.mockReset();
  fetchMock.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe("TablaTemporadasPasadas", () => {
  it("una fila densa por temporada: temporada, días, estado, coste y veredicto", () => {
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[generada({ veredicto: "confirmado" })]} />);
    const filaEl = screen.getByText("24/25").closest("tr")!;
    expect(within(filaEl).getByText("512")).toBeTruthy();
    expect(within(filaEl).getByText("Generado")).toBeTruthy();
    expect(within(filaEl).getByText("$0,0812")).toBeTruthy();
    expect(within(filaEl).getByText("Confirmado")).toBeTruthy();
  });

  it("«Generar resumen» dice lo que costará ANTES de gastar, y llama a la ruta con la temporada", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[fila()]} />);

    const boton = screen.getByRole("button", { name: /Generar resumen \(~\$0,08\)/ });
    fireEvent.click(boton);

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/corpus/resumen-temporada",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ temporadaId: fila().id }) }),
    );
  });

  it("si la ruta falla, enseña SU frase y refresca (el estado de error se guardó)", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: "La IA ha contestado algo que no encaja." }) });
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[fila()]} />);

    fireEvent.click(screen.getByRole("button", { name: /Generar resumen/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La IA ha contestado algo que no encaja."));
    expect(refreshMock).toHaveBeenCalled();
  });

  it("regenerar una temporada con veredicto pide un segundo toque que dice que lo quita", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[generada({ veredicto: "corregido" })]} />);

    fireEvent.click(screen.getByRole("button", { name: /^Regenerar/ }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Regenerar y quitar veredicto" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("por debajo del mínimo de días no hay botón: la fila sale con sus días y «< 28 días»; un error enseña su mensaje", () => {
    render(
      <TablaTemporadasPasadas
        athleteId={ATLETA}
        filas={[
          fila({ id: "casi-vacia", etiqueta: "26/27", dias: 1 }),
          fila({ id: "justa", etiqueta: "25/26", dias: DIAS_MINIMOS_PARA_RESUMIR - 1 }),
          fila({ id: "otra", etiqueta: "24/25", dias: DIAS_MINIMOS_PARA_RESUMIR, estado: "error", errorMensaje: "La IA tardó demasiado." }),
        ]}
      />,
    );
    const filaDe = (etiqueta: string) => screen.getByRole("button", { name: new RegExp(etiqueta) }).closest("tr")!;

    for (const etiqueta of ["26/27", "25/26"]) {
      expect(within(filaDe(etiqueta)).queryByRole("button", { name: /Generar resumen/ })).toBeNull();
      expect(within(filaDe(etiqueta)).getByTestId("pocos-dias").textContent).toBe(`< ${DIAS_MINIMOS_PARA_RESUMIR} días`);
    }
    expect(within(filaDe("26/27")).getByText("1")).toBeTruthy();

    const conMinimo = within(filaDe("24/25")).getByRole("button", { name: /Generar resumen/ }) as HTMLButtonElement;
    expect(conMinimo.disabled).toBe(false);
    expect(screen.getByText("La IA tardó demasiado.")).toBeTruthy();
  });

  it("al abrir una temporada: sus tablas, y cada fila se despliega a sus semanas y a sus títulos", () => {
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[generada()]} />);

    fireEvent.click(screen.getByRole("button", { name: /24\/25/ }));

    expect(screen.getByText("umbral de carrera Z4")).toBeTruthy();
    expect(screen.getByText("Consolidación")).toBeTruthy();
    expect(screen.getByText("70.3")).toBeTruthy();
    expect(screen.getByText("8x2' → 4x6' → 3x8'")).toBeTruthy();

    // El bloque cita 2 semanas + 1 fila = 3 evidencias.
    const bloque = screen.getByText("umbral de carrera Z4").closest("tr")!;
    fireEvent.click(within(bloque).getByRole("button", { name: "3 evidencias" }));
    expect(screen.getByText("8x2' Z4 en llano")).toBeTruthy();
    expect(screen.getByText("sem. 8 jul")).toBeTruthy();
  });
});

describe("VeredictoDeTemporada (dentro de la temporada abierta)", () => {
  function abrir(extra: Partial<FilaDeTemporadaPasada> = {}) {
    render(<TablaTemporadasPasadas athleteId={ATLETA} filas={[generada(extra)]} />);
    fireEvent.click(screen.getByRole("button", { name: /24\/25/ }));
  }

  it("Confirmar llama a la acción con la temporada", async () => {
    ponerMock.mockResolvedValue({ ok: true });
    abrir();

    fireEvent.click(screen.getByRole("button", { name: /Confirmar/ }));

    await waitFor(() =>
      expect(ponerMock).toHaveBeenCalledWith({
        athleteId: ATLETA,
        temporadaId: fila().id,
        accion: "confirmar",
        texto: null,
      }),
    );
  });

  it("Corregir exige texto: sin él no se puede guardar; con él va la corrección", async () => {
    ponerMock.mockResolvedValue({ ok: true });
    abrir();

    fireEvent.click(screen.getByRole("button", { name: /Corregir/ }));
    const guardar = screen.getByRole("button", { name: /Guardar corrección/ }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Tu corrección"), { target: { value: "El bloque era base" } });
    expect(guardar.disabled).toBe(false);
    fireEvent.click(guardar);

    await waitFor(() =>
      expect(ponerMock).toHaveBeenCalledWith(expect.objectContaining({ accion: "corregir", texto: "El bloque era base" })),
    );
  });

  it("con veredicto puesto se puede volver a pendiente; y un fallo se enseña", async () => {
    ponerMock.mockResolvedValue({ ok: false, error: "No he podido guardar tu veredicto." });
    abrir({ veredicto: "corregido", veredictoTexto: "Era base" });

    expect(screen.getByText("Era base")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Pendiente/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No he podido guardar tu veredicto."));
    expect(ponerMock).toHaveBeenCalledWith(expect.objectContaining({ accion: "pendiente" }));
  });
});
