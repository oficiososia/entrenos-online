// @vitest-environment jsdom
/**
 * El PORCENTAJE de la descarga en el pop-up del bloque (17-oct-2026, «la
 * descarga quita demasiadas horas: que los porcentajes se puedan ajustar»):
 * chips de 60 a 90 %, con el de su ciclo marcado por defecto; tocar otro lo
 * pone, tocar el marcado vuelve al defecto; sin descarga, no sale.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { borradorEnBlanco, ponerFactorDescarga, type BorradorDelMapa, type Resultado } from "@/lib/periodization/mapa-temporada/borrador";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import { EditorDeBloque } from "./editor-de-bloque";

afterEach(cleanup);

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

const CUATRO = ok(borradorEnBlanco("2026-10-19", "2026-11-15"));
const LUNES = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];

function pintar(borrador: BorradorDelMapa, tipos: MicrocycleType[]) {
  const onCambio = vi.fn((r: Resultado<BorradorDelMapa>) => r.ok);
  render(
    <EditorDeBloque
      borrador={borrador}
      indice={0}
      horasDeReferencia={12.8}
      cicloPorDefecto={3}
      semanas={tipos.map((tipo, i) => ({ lunes: LUNES[i]!, tipo, aMano: false }))}
      avisos={[]}
      onCambio={onCambio}
      onElegir={() => {}}
    />,
  );
  return onCambio;
}

const chip = (p: number) => screen.getByRole("button", { name: new RegExp(`^Descarga al ${p} %`) });
const ultimo = (f: ReturnType<typeof vi.fn>) => {
  const r = f.mock.calls.at(-1)![0] as Resultado<BorradorDelMapa>;
  return r.ok ? r.borrador.bloques[0]!.factor_descarga ?? null : "error";
};

describe("EditorDeBloque · porcentaje de la descarga", () => {
  it("un 3+1 sale con el 70 % marcado por defecto, y los seis chips con diana de 44 px", () => {
    pintar(CUATRO, ["CARGA", "CARGA", "IMPACTO", "REC"]);
    for (const p of [60, 65, 70, 75, 80, 90]) expect(chip(p)).toBeTruthy();
    expect(chip(70).getAttribute("aria-pressed")).toBe("true");
    expect(chip(70).getAttribute("aria-label")).toBe("Descarga al 70 % (por defecto)");
    expect(chip(80).getAttribute("aria-pressed")).toBe("false");
    expect(chip(80).className).toMatch(/min-h-11/);
    expect(chip(80).className).toMatch(/min-w-11/);
  });

  it("el defecto sigue al ciclo: un 2+1 marca el 75 %", () => {
    pintar(ok(borradorEnBlanco("2026-10-19", "2026-11-08")), ["CARGA", "IMPACTO", "REC"]);
    expect(chip(75).getAttribute("aria-pressed")).toBe("true");
  });

  it("tocar otro lo pone; tocar el marcado (o el de por defecto) vuelve al defecto", () => {
    const onCambio = pintar(CUATRO, ["CARGA", "CARGA", "IMPACTO", "REC"]);
    fireEvent.click(chip(80));
    expect(ultimo(onCambio)).toBe(0.8);
    cleanup();
    const con = ok(ponerFactorDescarga(CUATRO, 0, 0.8));
    const otra = pintar(con, ["CARGA", "CARGA", "IMPACTO", "REC"]);
    expect(chip(80).getAttribute("aria-pressed")).toBe("true");
    expect(chip(70).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip(80));
    expect(ultimo(otra)).toBeNull();
    fireEvent.click(chip(70));
    expect(ultimo(otra)).toBeNull();
  });

  it("sin ninguna descarga en el bloque no se ofrece", () => {
    pintar(CUATRO, ["CARGA", "CARGA", "CARGA", "IMPACTO"]);
    expect(screen.queryByRole("radiogroup", { name: "Porcentaje de la descarga" })).toBeNull();
  });
});
