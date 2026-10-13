/**
 * «Ver como Luis» en la ficha del grupo pinta cada hueco en el día del GRUPO.
 * Si al aplicar el entreno de Luis se movió de día (el grupo lo tiene el lunes
 * y Luis no entrena el lunes), la vista tiene que decirlo: si no, el
 * entrenador lee «Luis nada el lunes» cuando en su plan nada el martes.
 * Cazado en el barrido funcional del 13-oct con el atleta de pruebas.
 */
import { describe, expect, it } from "vitest";

import { anotarDiaEnSuPlan, type RecibeElAtleta } from "./plan-del-grupo-queries";

function recibe(): Record<string, Record<string, RecibeElAtleta>> {
  return {
    luis: {
      h1: { workoutId: 1, titulo: "12x200", texto: null, nota: null, enSuPlan: null },
      h2: { workoutId: 2, titulo: "Rodaje", texto: null, nota: null, enSuPlan: null },
    },
  };
}

describe("anotarDiaEnSuPlan", () => {
  it("marca el hueco cuyo entreno cayó en otro día en el plan del atleta, con el porqué", () => {
    const r = recibe();
    anotarDiaEnSuPlan(
      r,
      [
        { athleteId: "luis", slotId: "h1", fecha: "2026-10-20", aviso: "Va al martes: el lunes no entrena." },
        { athleteId: "luis", slotId: "h2", fecha: "2026-10-21", aviso: null },
      ],
      new Map([
        ["h1", "2026-10-19"],
        ["h2", "2026-10-21"],
      ]),
    );
    expect(r.luis!.h1!.enSuPlan).toEqual({ fecha: "2026-10-20", aviso: "Va al martes: el lunes no entrena." });
    expect(r.luis!.h2!.enSuPlan).toBeNull();
  });

  it("no inventa nada para atletas u huecos que no recibe", () => {
    const r = recibe();
    anotarDiaEnSuPlan(r, [{ athleteId: "ana", slotId: "h1", fecha: "2026-10-22", aviso: null }], new Map([["h1", "2026-10-19"]]));
    expect(r.luis!.h1!.enSuPlan).toBeNull();
    expect(r.ana).toBeUndefined();
  });
});
