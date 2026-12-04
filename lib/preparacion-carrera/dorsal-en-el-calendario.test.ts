// ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/dorsal-en-el-calendario.test.ts` es su ESPEJO idéntico (`npm run espejo:check` del atleta).
import { describe, expect, it } from "vitest";

import { calendarioConElDorsal, recogidasDelDorsal, textoDeLaRecogida, type CarreraDelDorsal } from "./dorsal-en-el-calendario";
import type { DiaDelCalendario } from "./plan";

/** La recogida de Sevilla: dos días, en FIBES, con su dirección (la de la fila de muestra). */
const SEVILLA: CarreraDelDorsal = {
  fecha: "2027-02-21",
  ciudad: "Sevilla",
  logistica: {
    dorsal: {
      lugar: "FIBES, Palacio de Exposiciones y Congresos",
      direccion: "Avda. Alcalde Luis Uruñuela, 1, 41020 Sevilla",
      dias: [
        { fecha: "2027-02-20", desde: "10:00", hasta: "20:00" },
        { fecha: "2027-02-19", desde: "10:00", hasta: "20:00" },
      ],
      url: "https://www.zurichmaratonsevilla.es/zms-recogida-dorsal-y-bolsa-del-corredor",
    },
  },
};

const CALENDARIO: DiaDelCalendario[] = [
  { dia: -28, fecha: "2027-01-24", eventos: [{ clave: "intestino_empieza", regla: "R5", grado: "moderada" }] },
  { dia: -7, fecha: "2027-02-14", eventos: [{ clave: "prevision", regla: "R10", grado: "baja" }] },
  { dia: -1, fecha: "2027-02-20", eventos: [{ clave: "nada_nuevo", regla: "R2", grado: "alta" }] },
  { dia: 0, fecha: "2027-02-21", eventos: [{ clave: "carrera", regla: "R10", grado: "baja" }] },
];

describe("recogidasDelDorsal: lo lee de la logística", () => {
  it("cada día publicado, en orden, con su D-x, el horario de la logística y el mapa de su dirección", () => {
    const r = recogidasDelDorsal(SEVILLA);
    expect(r.map((x) => [x.dia, x.fecha, x.horario])).toEqual([
      [-2, "2027-02-19", "10:00–20:00"],
      [-1, "2027-02-20", "10:00–20:00"],
    ]);
    expect(r[0]!.lugar).toBe("FIBES, Palacio de Exposiciones y Congresos");
    expect(r[0]!.mapa?.url).toContain("google.com/maps");
    expect(decodeURIComponent(r[0]!.mapa!.url)).toContain("Uruñuela");
  });

  it("sin logística, sin dorsal, sin fecha de la carrera o con recogida después de la carrera: nada", () => {
    expect(recogidasDelDorsal({ fecha: "2027-02-21" })).toEqual([]);
    expect(recogidasDelDorsal({ ...SEVILLA, fecha: null })).toEqual([]);
    expect(recogidasDelDorsal({ ...SEVILLA, logistica: { dorsal: { ...SEVILLA.logistica!.dorsal!, dias: [{ fecha: "2027-02-22", desde: null, hasta: null }] } } })).toEqual([]);
  });

  it("el texto: horario y sitio; sin horario, lo dice", () => {
    expect(textoDeLaRecogida({ horario: "10:00–20:00", lugar: "FIBES" })).toBe("Recoge el dorsal: 10:00–20:00, en FIBES.");
    expect(textoDeLaRecogida({ horario: "sin horario publicado", lugar: null })).toBe("Recoge el dorsal: aún sin horario publicado.");
  });
});

describe("calendarioConElDorsal: la recogida en su día del calendario", () => {
  it("en un día que ya tenía algo, se suma; en uno vacío, entra como un día más, en su orden", () => {
    const c = calendarioConElDorsal(CALENDARIO, SEVILLA);
    expect(c.map((d) => [d.dia, d.eventos.map((e) => e.clave), d.dorsal?.horario ?? null])).toEqual([
      [-28, ["intestino_empieza"], null],
      [-7, ["prevision"], null],
      [-2, [], "10:00–20:00"],
      [-1, ["nada_nuevo"], "10:00–20:00"],
      [0, ["carrera"], null],
    ]);
    // No toca el calendario del plan (lo guardado en `cifras.plan`).
    expect(CALENDARIO).toHaveLength(4);
    expect(CALENDARIO.every((d) => !("dorsal" in d))).toBe(true);
  });

  it("sin calendario, nada; una recogida antes del primer día del calendario, fuera (sigue en Logística)", () => {
    expect(calendarioConElDorsal([], SEVILLA)).toEqual([]);
    const corto = CALENDARIO.slice(2);
    expect(calendarioConElDorsal(corto, SEVILLA).map((d) => d.dia)).toEqual([-1, 0]);
    expect(calendarioConElDorsal(corto, SEVILLA)[0]!.dorsal?.fecha).toBe("2027-02-20");
  });

  it("sin dorsal en la logística, el calendario tal cual", () => {
    expect(calendarioConElDorsal(CALENDARIO, { fecha: "2027-02-21", logistica: null }).map((d) => d.dorsal)).toEqual([null, null, null, null]);
  });
});
