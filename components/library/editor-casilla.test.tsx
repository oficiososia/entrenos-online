// @vitest-environment jsdom

/**
 * QUÉ SE LE DICE ANTES DE GUARDAR, y qué se hace cuando algo no sale.
 *
 * El camino feliz (pinchar, escribir, guardar, releer) se prueba entero desde
 * la rejilla en `cell-matrix-panel.test.tsx`, que es donde vive el editor. Aquí
 * van los casos que la rejilla no puede producir por sí sola: la celda que no
 * es suya, el calendario que no se ha podido leer, el nivel que no es el suyo,
 * y el guardado que NO baja a los demás niveles.
 *
 * Los cuatro tienen la misma regla detrás: un fallo de lectura no se enseña
 * como ausencia de datos, y una condición que él puede resolver se explica en
 * la pantalla en vez de reventar.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { AdaptPreviewData } from "@/app/(app)/library/adapt-levels-actions";
import type { ImpactoDeEscribirCelda } from "@/app/(app)/library/cell-edit-impact-actions";
import type { CoordenadaDeCelda } from "@/app/(app)/library/cell-matrix-actions";

const upsertCatalogCell = vi.fn();
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: (...args: unknown[]) => upsertCatalogCell(...args),
}));

const getAdaptPreview = vi.fn();
const adaptToAllLevels = vi.fn();
vi.mock("@/app/(app)/library/adapt-levels-actions", () => ({
  getAdaptPreview: (...args: unknown[]) => getAdaptPreview(...args),
  adaptToAllLevels: (...args: unknown[]) => adaptToAllLevels(...args),
}));

const medirImpactoDeEscribirCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: (...args: unknown[]) => medirImpactoDeEscribirCelda(...args),
}));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { EditorCasilla } from "./editor-casilla";

/* -------------------------------------------------------------------------- */

/** Su celda de nado Z4 · habilidad, en N5. */
const COORDENADA: CoordenadaDeCelda = {
  blockId: 512,
  disciplina: "natacion",
  zona: "Z4",
  objetivo: "desarrollo_habilidad",
  objetivoNombre: "Habilidad",
  nivel: 5,
};

const IMPACTO_LIMPIO: ImpactoDeEscribirCelda = {
  puedesEscribir: true,
  motivo: null,
  sabeBajarDeNivel: true,
  enElCalendario: 0,
  enElCalendarioOtrosNiveles: 0,
  proximaFecha: null,
};

function niveles(ancla: number): AdaptPreviewData {
  return {
    anchor_level: ancla,
    discipline_code: "natacion",
    discipline_label: "Natación",
    zone_code: "Z4",
    block_name: "Z4 · Habilidad",
    // El ancla es SUYA, no del catálogo compartido: es el caso normal.
    ancla_canonica: false,
    seed_exists: true,
  familia_calibrada: true,
    peldanos_del_entrenador: 0,
    levels: Array.from({ length: 10 }, (_, i) => ({
      level_n: i + 1,
      peldanos: [],
      locked: false,
      is_anchor: i + 1 === ancla,
      exists: true,
    })),
    pending_deletions: [],
  };
}

const guardado = vi.fn();

function abrir(notacion = "7x200Z4", textoActual: string | null = null) {
  return render(
    <EditorCasilla
      abierto
      onCerrar={() => {}}
      coordenada={COORDENADA}
      casilla={{ fila: 1, col: 1, notacion }}
      textoActual={textoActual}
      onGuardado={guardado}
    />,
  );
}

beforeEach(() => {
  upsertCatalogCell.mockReset();
  getAdaptPreview.mockReset();
  adaptToAllLevels.mockReset();
  medirImpactoDeEscribirCelda.mockReset();
  guardado.mockReset();
  avisos.success.mockReset();
  avisos.error.mockReset();
  medirImpactoDeEscribirCelda.mockResolvedValue({ ok: true, data: IMPACTO_LIMPIO });
  getAdaptPreview.mockResolvedValue({ ok: true, data: niveles(5) });
});

describe("EditorCasilla", () => {
  it("enseña qué hay HOY escrito ahí, para que se vea qué se sustituye", async () => {
    abrir("7x200Z4", '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"');

    expect(await screen.findByText("Ahora aquí pone")).toBeTruthy();
    expect(screen.getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy();
  });

  it("y NO lo enseña cuando no cambia nada — la condición puede ser falsa", async () => {
    abrir("7x200Z4", "7x200Z4");

    await screen.findByLabelText("Entreno de esta celda");
    expect(screen.queryByText("Ahora aquí pone")).toBeNull();
  });

  it("Guardar ESPERA a que se haya medido: nada se escribe a ciegas", async () => {
    let medir: (respuesta: unknown) => void = () => {};
    medirImpactoDeEscribirCelda.mockReturnValue(
      new Promise((resolver) => {
        medir = resolver;
      }),
    );
    abrir();

    const boton = (await screen.findByRole("button", { name: "Guardar" })) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(screen.getByText("Mirando a qué afecta…")).toBeTruthy();

    medir({ ok: true, data: IMPACTO_LIMPIO });
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it("una celda que no es tuya lo dice, y no deja guardar", async () => {
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: {
        ...IMPACTO_LIMPIO,
        puedesEscribir: false,
        motivo: "Este entreno viene del catálogo base y no es tuyo, así que desde aquí solo se mira.",
      },
    });
    abrir();

    expect(await screen.findByText(/viene del catálogo base y no es tuyo/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("un fallo al mirar el calendario NO se enseña como «no lo usa nadie»", async () => {
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: { ...IMPACTO_LIMPIO, enElCalendario: null, enElCalendarioOtrosNiveles: null },
    });
    abrir();

    expect(await screen.findByText("No se ha podido mirar el calendario.")).toBeTruthy();
    expect(screen.queryByText(/Nadie lo tiene puesto/)).toBeNull();
  });

  it("un fallo al mirar los otros niveles se dice, con el motivo", async () => {
    getAdaptPreview.mockResolvedValue({
      ok: false,
      error: "No se pudo cargar el preview de niveles.",
    });
    abrir();

    expect(
      await screen.findByText(/No se ha podido mirar los otros niveles: No se pudo cargar/),
    ).toBeTruthy();
    // Sigue pudiendo guardar: lo que ha fallado es la mirada, no la celda.
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("en un nivel que no es el tuyo, avisa de que se queda ahí", async () => {
    getAdaptPreview.mockResolvedValue({ ok: true, data: niveles(8) });
    abrir();

    expect(
      await screen.findByText("Se guarda solo en N5, y N5 deja de seguir a tu N8."),
    ).toBeTruthy();
  });

  it("cuenta los niveles FIJADOS aparte: no se tocan", async () => {
    const conFijados = niveles(5);
    conFijados.levels[0]!.locked = true;
    conFijados.levels[1]!.locked = true;
    getAdaptPreview.mockResolvedValue({ ok: true, data: conFijados });
    abrir();

    expect(
      await screen.findByText("Baja a los otros 7 niveles. 2 están fijados y no se tocan."),
    ).toBeTruthy();
  });

  it("avisa de los peldaños que desaparecen al bajar", async () => {
    getAdaptPreview.mockResolvedValue({
      ok: true,
      data: {
        ...niveles(5),
        pending_deletions: [
          { level_n: 3, variation_index: 4, text: "4x100Z4" },
          { level_n: 7, variation_index: 4, text: "6x100Z4" },
        ],
      },
    });
    abrir();

    expect(
      await screen.findByText("Al bajar desaparecen 2 peldaños de otros niveles."),
    ).toBeTruthy();
  });

  it("si se guarda y NO baja, la salida se queda en pantalla en vez de irse con el aviso", async () => {
    // Sin `family`: la propagación no llegó a escribir nada.
    upsertCatalogCell.mockResolvedValue({ ok: true, data: { block_id: 512 } });
    abrir();

    await screen.findByLabelText("Entreno de esta celda");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    // Lo guardado se ha releído igualmente: guardó, aunque no bajara.
    await waitFor(() => expect(guardado).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText("Guardado en N5, pero no ha bajado a los demás niveles."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bajar ahora" })).toBeTruthy();
  });

  it("«Bajar ahora» usa el motor de siempre, y sin regla calibrada lo EXPLICA", async () => {
    upsertCatalogCell.mockResolvedValue({ ok: true, data: { block_id: 512 } });
    adaptToAllLevels.mockResolvedValue({
      ok: false,
      code: "no_scaling_rule",
      error: "Esta familia no tiene una regla de escalado calibrada, así que no se puede propagar.",
    });
    abrir();

    await screen.findByLabelText("Entreno de esta celda");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Bajar ahora" }));

    await waitFor(() => expect(adaptToAllLevels).toHaveBeenCalledWith({ block_id: 512 }));
    expect(await screen.findByText(/no tiene una regla de escalado calibrada/)).toBeTruthy();
    // No es un fallo técnico: no se le escupe un toast de error.
    expect(avisos.error).not.toHaveBeenCalled();
    // Y no se le deja un botón que va a volver a fallar.
    expect(screen.queryByRole("button", { name: "Bajar ahora" })).toBeNull();
  });

  it("un error de guardado sí se enseña como error, y la celda no se da por escrita", async () => {
    upsertCatalogCell.mockResolvedValue({ ok: false, error: "No tienes permisos para editar." });
    abrir();

    await screen.findByLabelText("Entreno de esta celda");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith("No tienes permisos para editar."));
    expect(guardado).not.toHaveBeenCalled();
  });
});
