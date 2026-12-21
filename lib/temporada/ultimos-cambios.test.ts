import { describe, expect, it } from "vitest";

import {
  aMarcarAlDeshacer,
  apunteDeCambio,
  cambiosDeLaTemporada,
  escribeElBoton,
  esDeshacerDeTemporada,
  type FilaDeUltimoCambio,
} from "./ultimos-cambios";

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

const OTRO = { instantanea_id: "60000000-0000-0000-0000-000000000009", periodization_id: "30000000-0000-0000-0000-000000000002" };
const fila = (id: string, created_at: string, extra: Partial<FilaDeUltimoCambio> = {}): FilaDeUltimoCambio => ({
  id,
  ambito: "periodizacion",
  created_at,
  que: `Cambio ${id}`,
  donde: null,
  deshacer: D,
  deshecho_at: null,
  ...extra,
});
const AHORA = new Date("2026-12-20T12:00:00Z");

describe("cambiosDeLaTemporada", () => {
  const filas = [
    fila("viejo", "2026-12-10T10:00:00Z"),
    fila("c1", "2026-12-15T10:00:00Z"),
    fila("c2", "2026-12-16T10:00:00Z", { deshecho_at: "2026-12-16T11:00:00Z" }),
    fila("c3", "2026-12-18T10:00:00Z"),
    fila("ajeno", "2026-12-19T10:00:00Z", { deshacer: OTRO }),
    fila("biblio", "2026-12-19T10:00:00Z", { ambito: "biblioteca" }),
  ];

  it("solo los de ESA temporada en 7 días, lo nuevo arriba, con aviso si arrastra a los de encima", () => {
    const l = cambiosDeLaTemporada(filas, D.periodization_id, AHORA);
    expect(l.map((c) => [c.id, c.deshecho, c.posteriores])).toEqual([
      ["c3", false, 0],
      ["c2", true, 0],
      ["c1", false, 1],
    ]);
    expect(l[0]!.aviso).toBeNull();
    expect(l[2]!.aviso).toMatch(/el cambio posterior/);
  });

  it("deshacer marca él y los posteriores vivos de su temporada", () => {
    expect(aMarcarAlDeshacer(filas, filas[1]!)).toEqual(["c1", "c3"]);
    expect(aMarcarAlDeshacer(filas, filas[3]!)).toEqual(["c3"]);
  });
});

describe("escribeElBoton", () => {
  it("reconoce el botón que confirma, no el que abre", () => {
    expect(escribeElBoton("semana_tipo", "Poner 4")).toBe(true);
    expect(escribeElBoton("semana_tipo", "Usar")).toBe(false);
    expect(escribeElBoton("semana_tipo", "Cancelar")).toBe(false);
    expect(escribeElBoton("copiar", "Duplicar en 3 semanas")).toBe(true);
    expect(escribeElBoton("copiar", "Copiar")).toBe(false);
    expect(escribeElBoton("copiar", " Duplicar ")).toBe(true);
  });
});
