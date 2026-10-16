import { describe, expect, it, vi } from "vitest";

import {
  acotarDescansos,
  controlarLeyDura,
  desplazarZona,
  proponerConLeyDura,
  rechazoDeProgresion,
  violacionesDeBloques,
  zonaDeTrabajo,
  type ReintentoDeLeyDura,
} from "@/lib/workouts/ley-dura-de-la-propuesta";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { addReps, reduceRest, shiftZone } from "@/lib/workouts/progression";
import type { WorkoutStructure } from "@/lib/workouts/structure";

function leer(texto: string, d: DisciplineCode): WorkoutStructure {
  const p = parseWorkoutDescription(texto, d);
  if (!p.structure) throw new Error(`no se lee: ${texto}`);
  return p.structure;
}

const LEGAL = `10x2’Z4 r=1’30"Z1`;

describe("zona de trabajo", () => {
  it("la declarada manda; sin ella, la más alta escrita", () => {
    expect(zonaDeTrabajo(leer(LEGAL, "carrera"), "z4")).toBe("Z4");
    expect(zonaDeTrabajo(leer(LEGAL, "carrera"), null)).toBe("Z4");
    expect(desplazarZona("Z4", 1)).toBe("Z5");
    expect(desplazarZona("Z8", 3)).toBe("Z8");
  });
});

describe("acotarDescansos (acotadoDeDescanso sobre la estructura)", () => {
  it("un descanso bajo su suelo sube a su suelo", () => {
    const { structure, correcciones } = acotarDescansos(leer(`10x2’Z4 r=10"Z1`, "carrera"), "carrera", "Z4");
    expect(correcciones).toHaveLength(1);
    expect(correcciones[0]).toMatch(/su suelo en carrera·Z4/);
    const rest = structure.steps[0]!.children!.find((s) => s.type === "rest")!;
    expect(rest.duration_s).toBe(30);
  });

  it("uno por encima de su techo baja a su techo", () => {
    const { correcciones } = acotarDescansos(leer(`6x2' Z4 r=5' Z1`, "ciclismo"), "ciclismo", "Z4");
    expect(correcciones.join()).toMatch(/su techo en ciclismo·Z4/);
  });

  it("uno suyo dentro de sus extremos pasa intacto", () => {
    const base = leer(LEGAL, "carrera");
    const { structure, correcciones } = acotarDescansos(base, "carrera", "Z4");
    expect(correcciones).toEqual([]);
    expect(structure).toEqual(base);
  });
});

describe("controlarLeyDura", () => {
  it("lo ilegal sale con sus violaciones", () => {
    expect(controlarLeyDura(leer(`2x25' Z4 r=2' Z1`, "ciclismo"), "ciclismo", "Z4").violaciones.join()).toMatch(
      /tramo continuo de 25' en Z4/,
    );
  });

  it("lo legal sale sin violaciones y sin tocar", () => {
    const base = leer(LEGAL, "carrera");
    const c = controlarLeyDura(base, "carrera", "Z4");
    expect(c.violaciones).toEqual([]);
    expect(c.structure).toEqual(base);
  });
});

describe("proponerConLeyDura (el patrón del pedido)", () => {
  const ilegal = leer(`2x25' Z4 r=2' Z1`, "ciclismo");
  const legal = leer(`3x10' Z4 r=2' Z1`, "ciclismo");

  it("legal a la primera: una llamada y la estructura intacta", async () => {
    const generar = vi.fn(async () => ({ ok: true as const, structure: legal }));
    const r = await proponerConLeyDura(generar, "ciclismo", "Z4");
    expect(generar).toHaveBeenCalledTimes(1);
    expect(r.ok && r.control?.violaciones).toEqual([]);
    expect(r.ok && r.structure).toEqual(legal);
  });

  it("ilegal y luego legal: UN reintento con las violaciones literales", async () => {
    const reintentos: Array<ReintentoDeLeyDura | null> = [];
    const generar = vi.fn(async (re: ReintentoDeLeyDura | null) => {
      reintentos.push(re);
      return { ok: true as const, structure: re ? legal : ilegal };
    });
    const r = await proponerConLeyDura(generar, "ciclismo", "Z4");
    expect(generar).toHaveBeenCalledTimes(2);
    expect(reintentos[1]!.violaciones.join()).toMatch(/tramo continuo de 25'/);
    expect(r.ok && r.intentos).toBe(2);
    expect(r.ok && r.control?.violaciones).toEqual([]);
  });

  it("ilegal dos veces: vuelve CON sus violaciones, nunca más de dos llamadas", async () => {
    const generar = vi.fn(async () => ({ ok: true as const, structure: ilegal }));
    const r = await proponerConLeyDura(generar, "ciclismo", "Z4");
    expect(generar).toHaveBeenCalledTimes(2);
    expect(r.ok && r.control?.violaciones.join()).toMatch(/tramo continuo/);
  });

  it("sin disciplina no se puede comprobar, y lo dice", async () => {
    const r = await proponerConLeyDura(async () => ({ ok: true as const, structure: ilegal }), null, "Z4");
    expect(r.ok && r.control).toBeNull();
  });
});

describe("rechazoDeProgresion (progress_workout)", () => {
  const base = leer(LEGAL, "carrera");

  it("bajar el descanso bajo su suelo: no", () => {
    const r = rechazoDeProgresion(base, reduceRest(base, { factor: 0.2 }), "carrera", "Z4", "Z4");
    expect(r.join()).toMatch(/bajo su suelo en carrera·Z4/);
  });

  it("pasar de 29 repeticiones: no", () => {
    const r = rechazoDeProgresion(base, addReps(base, 25, "outermost"), "carrera", "Z4", "Z4");
    expect(r.join()).toMatch(/35 repeticiones/);
  });

  it("subir de zona por encima del tope continuo de la nueva: no", () => {
    const b = leer(`5x6’Z4 r=2’Z1`, "carrera");
    const r = rechazoDeProgresion(b, shiftZone(b, 1), "carrera", "Z4", "Z5");
    expect(r.join()).toMatch(/tope/);
  });

  it("una progresión que la cumple pasa", () => {
    expect(rechazoDeProgresion(base, addReps(base, 1, "outermost"), "carrera", "Z4", "Z4")).toEqual([]);
    expect(rechazoDeProgresion(base, reduceRest(base, { factor: 2 / 3 }), "carrera", "Z4", "Z4")).toEqual([]);
  });
});

describe("violacionesDeBloques (generate-week-v2)", () => {
  it("un bloque de carrera·Z5 por encima de su tope: fuera", () => {
    const bloques = [
      { duration_s: 600, zone_code: "Z1" },
      { duration_s: 1200, zone_code: "Z5" },
      { duration_s: 600, zone_code: "Z1" },
    ];
    expect(violacionesDeBloques(bloques, "carrera", "Z5").join()).toMatch(/tramo continuo de 20' en Z5/);
  });

  it("piezas cortas separadas por Z1: la cumple", () => {
    const bloques = [
      { duration_s: 600, zone_code: "Z1" },
      { duration_s: 240, zone_code: "Z5" },
      { duration_s: 180, zone_code: "Z1" },
      { duration_s: 240, zone_code: "Z5" },
      { duration_s: 600, zone_code: "Z1" },
    ];
    expect(violacionesDeBloques(bloques, "carrera", "Z5")).toEqual([]);
  });
});
