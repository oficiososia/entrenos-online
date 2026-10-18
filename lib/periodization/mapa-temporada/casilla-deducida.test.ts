/**
 * Del calendario al mapa (`casilla-deducida.ts`): la casilla en blanco
 * enseña la zona de calidad dominante de lo PUESTO en su bloque, y la suya
 * que no cuadra se marca. Lo puesto llega con la MISMA cuenta de la carga
 * (`porZona` de `cargaColocada` / `cargaDeLosHuecos`).
 */
import { describe, expect, it } from "vitest";

import { cargaDeLosHuecos } from "@/lib/grupos/mapa-del-grupo";
import { cargaColocada, type AsignacionConCarga, type LoPuestoPorZona } from "@/lib/periodization/carga-del-plan";
import type { AssignmentRow, WorkoutSummary } from "@/lib/periodization/queries";
import { borradorEnBlanco, ponerCasilla, type BorradorDelMapa } from "./borrador";
import {
  calidadPuesta,
  claveDeLectura,
  lecturasDelBorrador,
  leerCasillaConLoPuesto,
  textoDeCasillaDeducida,
  zonasDominantes,
  type CalidadPuesta,
} from "./casilla-deducida";

const q = (zona: CalidadPuesta["zona"], segundos: number, sesiones = 1): CalidadPuesta => ({ zona, segundos, sesiones });

describe("zonasDominantes", () => {
  it("la que más tiempo suma", () => {
    expect(zonasDominantes([q("Z5", 1800), q("Z4", 600)])).toEqual(["Z5"]);
  });

  it("con empate (o casi: la segunda ≥ 80 % de la primera), las dos, de Z1 a Z8", () => {
    expect(zonasDominantes([q("Z5", 1200), q("Z3", 1200)])).toEqual(["Z3", "Z5"]);
    expect(zonasDominantes([q("Z5", 1000), q("Z4", 850), q("Z3", 100)])).toEqual(["Z4", "Z5"]);
  });

  it("sin tiempo guardado (la natación en metros), por sesiones", () => {
    expect(zonasDominantes([q("Z4", 0, 3), q("Z5", 0, 1)])).toEqual(["Z4"]);
  });

  it("sin calidad, nada", () => {
    expect(zonasDominantes([])).toEqual([]);
  });
});

describe("leerCasillaConLoPuesto", () => {
  it("en blanco con calidad puesta → deducida; en blanco sin calidad → nada", () => {
    expect(leerCasillaConLoPuesto({}, "carrera", [q("Z5", 1800)])).toEqual({ tipo: "deducida", zonas: ["Z5"] });
    expect(leerCasillaConLoPuesto({ carrera: {} }, "carrera", [q("Z5", 1800)])).toEqual({ tipo: "deducida", zonas: ["Z5"] });
    // Solo una nota sigue siendo «en blanco».
    expect(leerCasillaConLoPuesto({ carrera: { nota: "ojo" } }, "carrera", [q("Z5", 1800)])).toEqual({ tipo: "deducida", zonas: ["Z5"] });
    expect(leerCasillaConLoPuesto({}, "carrera", [])).toBeNull();
  });

  it("«no entra» no deduce nada", () => {
    expect(leerCasillaConLoPuesto({ carrera: null }, "carrera", [q("Z5", 1800)])).toBeNull();
  });

  it("suya y su foco aparece en lo puesto → nada; su foco no aparece en ninguna sesión de calidad → no cuadra", () => {
    expect(leerCasillaConLoPuesto({ carrera: { zona_foco: "Z5" } }, "carrera", [q("Z4", 3000), q("Z5", 60)])).toBeNull();
    expect(leerCasillaConLoPuesto({ carrera: { zona_foco: ["Z5", "Z7"] } }, "carrera", [q("Z7", 300)])).toBeNull();
    expect(leerCasillaConLoPuesto({ carrera: { zona_foco: "Z5" } }, "carrera", [q("Z4", 1800)])).toEqual({ tipo: "no_cuadra" });
  });

  it("suya sin calidad puesta, o con foco de rodaje, o solo con fase → nada", () => {
    expect(leerCasillaConLoPuesto({ carrera: { zona_foco: "Z5" } }, "carrera", [])).toBeNull();
    expect(leerCasillaConLoPuesto({ carrera: { zona_foco: "Z2" } }, "carrera", [q("Z4", 1800)])).toBeNull();
    expect(leerCasillaConLoPuesto({ carrera: { fase: "base" } }, "carrera", [q("Z4", 1800)])).toBeNull();
  });

  it("«sin carga» con calidad puesta no cuadra", () => {
    expect(leerCasillaConLoPuesto({ natacion: { carga: "sin_carga" } }, "natacion", [q("Z4", 0, 1)])).toEqual({ tipo: "no_cuadra" });
  });
});

describe("calidadPuesta — lo puesto del bloque, de esa disciplina, de Z3 para arriba", () => {
  const porZona: LoPuestoPorZona = {
    "2026-10-20": { carrera: { Z5: { segundos: 900, sesiones: 0.25 }, Z2: { segundos: 2700, sesiones: 0.75 } } },
    "2026-10-22": { carrera: { Z5: { segundos: 600, sesiones: 0.2 } }, ciclismo: { Z4: { segundos: 1200, sesiones: 1 } } },
    // Fuera del bloque.
    "2026-11-20": { carrera: { Z3: { segundos: 9000, sesiones: 1 } } },
  };
  it("suma por zona dentro de las fechas e ignora el rodaje", () => {
    expect(calidadPuesta(porZona, "carrera", "2026-10-19", "2026-11-15")).toEqual([{ zona: "Z5", segundos: 1500, sesiones: 0.45 }]);
    expect(calidadPuesta(porZona, "natacion", "2026-10-19", "2026-11-15")).toEqual([]);
    expect(calidadPuesta(null, "carrera", "2026-10-19", "2026-11-15")).toEqual([]);
  });
});

function borrador(): BorradorDelMapa {
  const r = borradorEnBlanco("2026-10-19", "2026-11-15");
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

describe("lecturasDelBorrador — con lo puesto de verdad (la misma cuenta de la carga)", () => {
  const SERIES_Z5 = {
    version: 1,
    steps: [
      { type: "interval", duration_s: 1200, target: { zone: "Z2" } },
      { type: "interval", duration_s: 1200, target: { zone: "Z5" } },
      { type: "interval", duration_s: 1200, target: { zone: "Z1" } },
    ],
  };

  it("el grupo: sus huecos (`cargaDeLosHuecos`) deducen la casilla en blanco", () => {
    const c = cargaDeLosHuecos(
      [
        { weekStart: "2026-10-19", dia: 2, disciplina: "carrera", zona: "Z5", workoutId: 1, borrado: false, carreraId: null },
        { weekStart: "2026-10-26", dia: 4, disciplina: "ciclismo", zona: "Z2", workoutId: 2, borrado: false, carreraId: null },
      ],
      new Map([
        [1, { estructura: SERIES_Z5, duracionS: 3600, zona: "Z5" }],
        [2, { estructura: null, duracionS: 3600, zona: "Z2" }],
      ]),
    );
    const b = borrador();
    const l = lecturasDelBorrador(b, c.porZona);
    expect(l.get(claveDeLectura(0, "carrera"))).toEqual({ tipo: "deducida", zonas: ["Z5"] });
    // La bici solo tiene rodaje: nada que deducir.
    expect(l.has(claveDeLectura(0, "ciclismo"))).toBe(false);
  });

  it("el atleta: sus asignaciones (`cargaColocada`); su casilla que no cuadra se marca", () => {
    const workout = {
      id: 9,
      description: "series",
      structure: SERIES_Z5,
      block: { id: 9, disc_code: "carrera", zone_code: "Z5", target_duration_seconds: 3600, target_volume_meters: null },
    } as unknown as WorkoutSummary;
    const a = {
      id: "a1",
      microcycle_id: "m",
      scheduled_date: "2026-10-21",
      status: "planned",
      workout,
      session: null,
      custom_description: null,
      planned_tss: null,
    } as unknown as AssignmentRow as AsignacionConCarga;
    const c = cargaColocada([a]);
    expect(c.porZona?.["2026-10-21"]?.carrera?.Z5?.segundos).toBeCloseTo(1200);
    const r = ponerCasilla(borrador(), 0, "carrera", { zona_foco: "Z4" });
    if (!r.ok) throw new Error(r.error);
    expect(lecturasDelBorrador(r.borrador, c.porZona).get(claveDeLectura(0, "carrera"))).toEqual({ tipo: "no_cuadra" });
  });

  it("sin lo puesto, ninguna lectura", () => {
    expect(lecturasDelBorrador(borrador(), undefined).size).toBe(0);
  });
});

describe("textoDeCasillaDeducida", () => {
  it("corto, nunca una frase", () => {
    expect(textoDeCasillaDeducida(["Z5"])).toBe("Z5 · puesto");
    expect(textoDeCasillaDeducida(["Z4", "Z5"])).toBe("Z4 + Z5 · puesto");
  });
});
