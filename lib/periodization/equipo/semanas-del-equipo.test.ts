/**
 * La tabla del equipo: de los planes de cada atleta a una fila por atleta y
 * una celda por semana. Lo que importa: que el tipo y las horas de cada celda
 * son LOS DEL MAPA de temporada (el mismo cálculo), que el atleta sin plan
 * sale igual (vacío), que varios planes se juntan en una fila y que los
 * atletas de prueba se quitan salvo que se pidan.
 */
import { describe, expect, it } from "vitest";

import { borradorDesdeGuardado, type EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { tipoDeSemanaDelMapa } from "@/lib/periodization/mapa-temporada/descargas";
import { entradaDelMapa, type AtletaParaElMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { atletaDelMapa } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { calcularMapaTemporada } from "@/lib/periodization/mapa-temporada/mapa-temporada";
import { shiftIso } from "@/lib/periodization/utils";
import {
  SEMANAS_MINIMAS_DEL_EQUIPO,
  cabeceraDeBloques,
  celdasDelPlan,
  columnasDelEquipo,
  construirEquipo,
  filaDelEquipo,
  planParaAbrir,
  seccionesPorGrupo,
  type AtletaConPlanes,
  type PlanParaElEquipo,
} from "./semanas-del-equipo";

const HOY = "2026-10-21"; // miércoles; su lunes es el 19

function atleta(over: { horas?: string; ciclo?: number | null } = {}): AtletaParaElMapa {
  return atletaDelMapa({
    id: "a1",
    ficha: { first_name: "Ana", last_name: "Ruiz", modality: "triathlon", weekly_hours_target: over.horas ?? "8", recovery_cycle_weeks: over.ciclo ?? 3 },
    pertenencia: null,
    cicloDelPlan: null,
    ctl: null,
    niveles: {},
    carreras: [],
    hoy: HOY,
  });
}

/** Un plan guardado: bloques de `semanas` y fase dadas desde `inicio` (un lunes). */
function plan(id: string, inicio: string, mesos: Array<{ semanas: number; fase: string; tipos?: Record<number, string> }>, a: AtletaParaElMapa = atleta()): PlanParaElEquipo {
  const bloques: EstructuraGuardada["bloques"] = [];
  const semanas: EstructuraGuardada["semanas"] = [];
  let lunes = inicio;
  mesos.forEach((m, k) => {
    const mid = `${id}-m${k + 1}`;
    const ini = lunes;
    for (let s = 0; s < m.semanas; s++) {
      semanas.push({ id: `${id}-s-${lunes}`, lunes, mesocycle_id: mid, microcycle_type: m.tipos?.[s] ?? "CARGA", huecos: 0 });
      lunes = shiftIso(lunes, 7);
    }
    bloques.push({ id: mid, inicio: ini, fin: shiftIso(lunes, -1), phase_code: m.fase, objetivo: null, horas: null, tipos: {} });
  });
  const fin = shiftIso(lunes, -1);
  return { id, nombre: `Plan ${id}`, inicio, fin, guardado: { inicio, fin, bloques, semanas }, atleta: a };
}

/** Lo que enseña el mapa del atleta para este plan: el camino de `mapa-de-temporada.tsx`, escrito aparte. */
function mapaDeReferencia(p: PlanParaElEquipo) {
  const borrador = borradorDesdeGuardado(p.guardado, p.atleta.ciclo);
  return calcularMapaTemporada(
    entradaDelMapa({
      borrador,
      atleta: p.atleta,
      grupo: { horas: p.atleta.horas, ciclo: p.atleta.ciclo },
      carrerasDelGrupo: p.atleta.carreras,
      mezclasPorBanda: { short: {}, long: {}, all: {} },
    }),
  );
}

describe("las celdas de un plan", () => {
  it("una celda por semana del plan, con el tipo y las horas del mapa", () => {
    const p = plan("p1", "2026-10-19", [
      { semanas: 4, fase: "base", tipos: { 2: "REC" } },
      { semanas: 3, fase: "especifico" },
    ]);
    const celdas = celdasDelPlan(p);
    const mapa = mapaDeReferencia(p);
    expect(celdas).toHaveLength(7);
    expect(celdas.map((c) => c.lunes)).toEqual(Array.from({ length: 7 }, (_, i) => shiftIso("2026-10-19", 7 * i)));
    for (const c of celdas) {
      const s = mapa.semanas.find((x) => x.inicio === c.lunes)!;
      expect(c.horas).toBe(s.horas_total);
      expect(c.tipo).toBe(tipoDeSemanaDelMapa(s));
      expect(c.horas).toBeGreaterThan(0);
      expect(c.planId).toBe("p1");
    }
    // La semana que él puso en descarga a mano sale como descarga y con menos horas que la carga de antes.
    const rec = celdas.find((c) => c.lunes === "2026-11-02")!;
    expect(rec.tipo).toBe("REC");
    expect(rec.horas).toBeLessThan(celdas[0]!.horas);
  });

  it("el bloque y su primera semana: el nombre del bloque y la regla vertical donde empieza", () => {
    const celdas = celdasDelPlan(plan("p1", "2026-10-19", [{ semanas: 2, fase: "base" }, { semanas: 2, fase: "especifico" }]));
    expect(celdas.map((c) => [c.bloque, c.inicioDeBloque])).toEqual([
      ["Bloque 1", true],
      ["Bloque 1", false],
      ["Bloque 2", true],
      ["Bloque 2", false],
    ]);
  });

  it("las horas salen de las del atleta: otro atleta con más horas, más horas por semana", () => {
    const poco = celdasDelPlan(plan("p1", "2026-10-19", [{ semanas: 2, fase: "base" }], atleta({ horas: "6" })));
    const mucho = celdasDelPlan(plan("p1", "2026-10-19", [{ semanas: 2, fase: "base" }], atleta({ horas: "12" })));
    expect(mucho[0]!.horas).toBeGreaterThan(poco[0]!.horas);
    expect(mucho[0]!.horas / poco[0]!.horas).toBeCloseTo(2, 1);
  });
});

describe("la fila de un atleta", () => {
  it("sin plan: la fila existe, vacía y sin plan que abrir", () => {
    const f = filaDelEquipo({ id: "a2", nombre: "Luis Vega", grupo: null, planes: [], hoy: HOY });
    expect(f).toEqual({ atleta: { id: "a2", nombre: "Luis Vega" }, grupo: null, planes: [], planAbierto: null, celdas: {} });
  });

  it("varios planes: sus semanas se juntan en la misma fila y se abre el que cubre hoy", () => {
    const actual = plan("p1", "2026-10-05", [{ semanas: 4, fase: "base" }]); // 5-oct … 1-nov: cubre hoy
    const proximo = plan("p2", "2026-11-16", [{ semanas: 3, fase: "especifico" }]); // hueco de 2 semanas en medio
    const f = filaDelEquipo({ id: "a1", nombre: "Ana Ruiz", grupo: { id: "g1", nombre: "Adarraga" }, planes: [proximo, actual], hoy: HOY });
    expect(Object.keys(f.celdas).sort()).toEqual([
      "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26",
      "2026-11-16", "2026-11-23", "2026-11-30",
    ]);
    expect(f.celdas["2026-10-26"]!.planId).toBe("p1");
    expect(f.celdas["2026-11-16"]!.planId).toBe("p2");
    expect(f.celdas["2026-11-02"]).toBeUndefined(); // sin plan: sin celda
    expect(f.planAbierto).toEqual({ id: "p1", nombre: "Plan p1" });
    expect(f.planes.map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(f.grupo).toEqual({ id: "g1", nombre: "Adarraga" });
  });

  it("si ningún plan cubre hoy, se abre el que empieza antes", () => {
    expect(planParaAbrir([{ inicio: "2027-02-01", fin: "2027-03-01" }, { inicio: "2026-12-01", fin: "2026-12-31" }], HOY)).toEqual({ inicio: "2026-12-01", fin: "2026-12-31" });
    expect(planParaAbrir([], HOY)).toBeNull();
  });
});

describe("el equipo", () => {
  const ana: AtletaConPlanes = { id: "a1", nombre: "Ana Ruiz", grupo: { id: "g1", nombre: "Adarraga" }, planes: [plan("p1", "2026-10-19", [{ semanas: 2, fase: "base" }])] };
  const luis: AtletaConPlanes = { id: "a2", nombre: "Luis Vega", grupo: null, planes: [] };
  const bea: AtletaConPlanes = { id: "a3", nombre: "Bea Sanz", grupo: { id: "g1", nombre: "Adarraga" }, planes: [] };
  const prueba: AtletaConPlanes = { id: "a4", nombre: "Atleta de prueba", grupo: null, planes: [plan("p4", "2026-10-19", [{ semanas: 2, fase: "base" }])] };
  const todos = [luis, prueba, ana, bea];

  it("oculta los atletas de prueba salvo que se pidan", () => {
    const sin = construirEquipo({ atletas: todos, hoy: HOY, incluirDePrueba: false, idsDePrueba: new Set(["a4"]) });
    expect(sin.map((f) => f.atleta.id)).not.toContain("a4");
    const con = construirEquipo({ atletas: todos, hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set(["a4"]) });
    expect(con.map((f) => f.atleta.id)).toContain("a4");
    expect(sin).toHaveLength(3);
    expect(con).toHaveLength(4);
  });

  it("agrupa por grupo (por nombre) y deja al final a los que no tienen; dentro, por nombre", () => {
    const filas = construirEquipo({ atletas: todos, hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(filas.map((f) => f.atleta.nombre)).toEqual(["Ana Ruiz", "Bea Sanz", "Atleta de prueba", "Luis Vega"]);
    const secciones = seccionesPorGrupo(filas);
    expect(secciones.map((s) => [s.grupo?.nombre ?? null, s.filas.length])).toEqual([["Adarraga", 2], [null, 2]]);
  });

  it("sin ningún grupo, una sola sección sin grupo", () => {
    const filas = construirEquipo({ atletas: [luis, prueba], hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(seccionesPorGrupo(filas).map((s) => s.grupo)).toEqual([null]);
  });

  it("los atletas sin plan aparecen igual", () => {
    const filas = construirEquipo({ atletas: todos, hoy: HOY, incluirDePrueba: false, idsDePrueba: new Set(["a4"]) });
    const l = filas.find((f) => f.atleta.id === "a2")!;
    expect(l.planAbierto).toBeNull();
    expect(l.celdas).toEqual({});
  });
});

describe("las columnas y la cabecera", () => {
  it("de la primera semana con plan a la última, y como poco medio año", () => {
    const f = filaDelEquipo({ id: "a1", nombre: "Ana", grupo: null, planes: [plan("p1", "2026-10-19", [{ semanas: 3, fase: "base" }])], hoy: HOY });
    const lunes = columnasDelEquipo([f], HOY);
    expect(lunes[0]).toBe("2026-10-19");
    expect(lunes).toHaveLength(SEMANAS_MINIMAS_DEL_EQUIPO);
    expect(lunes.every((l, i) => i === 0 || l === shiftIso(lunes[i - 1]!, 7))).toBe(true);
  });

  it("un plan largo alarga la tabla", () => {
    const f = filaDelEquipo({ id: "a1", nombre: "Ana", grupo: null, planes: [plan("p1", "2026-10-19", [{ semanas: 40, fase: "base" }])], hoy: HOY });
    expect(columnasDelEquipo([f], HOY)).toHaveLength(SEMANAS_MINIMAS_DEL_EQUIPO + 14);
  });

  it("sin ningún plan, desde la semana de hoy", () => {
    const f = filaDelEquipo({ id: "a1", nombre: "Ana", grupo: null, planes: [], hoy: HOY });
    const lunes = columnasDelEquipo([f], HOY);
    expect(lunes[0]).toBe("2026-10-19");
    expect(lunes).toHaveLength(SEMANAS_MINIMAS_DEL_EQUIPO);
  });

  it("la cabecera de bloques: el de la mayoría, las semanas seguidas fundidas y hueco donde nadie tiene plan", () => {
    const a = filaDelEquipo({ id: "a1", nombre: "A", grupo: null, planes: [plan("p1", "2026-10-19", [{ semanas: 2, fase: "base" }, { semanas: 2, fase: "especifico" }])], hoy: HOY });
    const b = filaDelEquipo({ id: "a2", nombre: "B", grupo: null, planes: [plan("p2", "2026-10-19", [{ semanas: 2, fase: "base" }, { semanas: 1, fase: "especifico" }])], hoy: HOY });
    const c = filaDelEquipo({ id: "a3", nombre: "C", grupo: null, planes: [plan("p3", "2026-10-19", [{ semanas: 4, fase: "base" }])], hoy: HOY });
    const lunes = Array.from({ length: 6 }, (_, i) => shiftIso("2026-10-19", 7 * i));
    // Semanas 0-1: «Bloque 1» los tres. Semana 2: A y B en «Bloque 2», C en «Bloque 1» → gana «Bloque 2». Semana 3: A en «Bloque 2», C en «Bloque 1» → empate, gana el primero (A). 4-5: nadie.
    expect(cabeceraDeBloques([a, b, c], lunes)).toEqual([
      { nombre: "Bloque 1", desde: 0, span: 2 },
      { nombre: "Bloque 2", desde: 2, span: 2 },
      { nombre: null, desde: 4, span: 2 },
    ]);
  });
});
