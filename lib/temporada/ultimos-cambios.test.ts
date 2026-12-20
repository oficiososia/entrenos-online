import { describe, expect, it } from "vitest";

import { apunteDeCambio, esDeshacerDeTemporada } from "./ultimos-cambios";

const D = { instantanea_id: "60000000-0000-0000-0000-000000000001", periodization_id: "30000000-0000-0000-0000-000000000001" };

describe("apunteDeCambio", () => {
  it("una fila del ámbito periodizacion con el qué, el dónde y su deshacer", () => {
    expect(apunteDeCambio({ tipo: "rellenar", donde: "Ana · Semana 4", detalle: "Semana tipo", deshacer: D })).toEqual({
      ambito: "periodizacion",
      tipo: "rellenar",
      que: "Rellenar la semana · Semana tipo",
      donde: "Ana · Semana 4",
      deshacer: D,
    });
    expect(apunteDeCambio({ tipo: "a_mano", donde: null, deshacer: D }).que).toBe("Cambio a mano");
  });
});

describe("esDeshacerDeTemporada", () => {
  it("valida lo que viene de la base antes de usarlo", () => {
    expect(esDeshacerDeTemporada(D)).toBe(true);
    expect(esDeshacerDeTemporada({ instantanea_id: "x", periodization_id: D.periodization_id })).toBe(false);
    expect(esDeshacerDeTemporada(null)).toBe(false);
    expect(esDeshacerDeTemporada({ zone_code: "Z6" })).toBe(false);
  });
});
