/**
 * Leer una celda de la base para derivarla (`leerCeldaDerivable`), contra una
 * base en memoria sembrada con SUS filas (fixture del SELECT del 15-oct).
 * Vivía en el test del contrato del selector (`leer-nivel-para-selector.ts`),
 * retirado el 15-oct: el selector de planificación lee su escalera con
 * `escaleraDelNivel` (progresion-por-orden.ts), una sola lectura de «sus
 * peldaños de un nivel en su orden».
 */
import { describe, expect, it } from "vitest";

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { CELDAS_ORACULO } from "./oraculo-fixture";
import { leerCeldaDerivable } from "./celda-queries";

function baseDe(disciplina: string, zona: string, objetivo: string): BdFalsa {
  const c = CELDAS_ORACULO.find((x) => x.disciplina === disciplina && x.zona === zona && x.objetivo === objetivo)!;
  const bloques: Fila[] = [];
  const workouts: Fila[] = [];
  for (const n of c.niveles) {
    bloques.push({
      id: n.block_id,
      discipline_id: 1,
      zone_id: 10,
      objective_id: 5,
      level_id: 100 + n.n,
      zone_volume_meters: n.zvm,
      zone_volume_seconds: n.zvs,
      level_locked: false,
    });
    for (const p of n.peldanos) {
      workouts.push({
        id: p.id,
        block_id: n.block_id,
        variation_index: p.vi,
        description: p.t,
        source: p.src,
        peldano_locked: false,
      });
    }
  }
  return new BdFalsa({
    disciplines: [{ id: 1, code: disciplina }],
    zones: [{ id: 10, code: zona, discipline_id: 1 }],
    objectives: [{ id: 5, code: objetivo }],
    athlete_levels: Array.from({ length: 10 }, (_, i) => ({ id: 101 + i, n: i + 1 })),
    workout_blocks: bloques,
    workouts,
  });
}

const coord = { discipline_code: "carrera" as const, zone_code: "Z4", objective_code: "desarrollo_progresion" };

describe("leerCeldaDerivable", () => {
  it("lee los diez niveles con su volumen de zona y aparta las alternativas colgadas", async () => {
    const bd = baseDe("carrera", "Z4", "desarrollo_progresion");
    bd.tablas.workouts!.push({ id: 9999, block_id: 587, variation_index: null, description: "alt", source: "machine_generated", peldano_locked: false });
    const r = await leerCeldaDerivable(bd.cliente(), coord);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.niveles.map((n) => n.nivel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.data.niveles[9]!.zona_s).toBe(3300);
    expect(r.data.peldanos).toHaveLength(100);
  });

  it("una consulta que falla es un FALLO, nunca «no hay peldaños»", async () => {
    const bd = baseDe("carrera", "Z4", "desarrollo_progresion");
    bd.fallar("workouts", "select", { message: "boom" });
    const r = await leerCeldaDerivable(bd.cliente(), coord);
    expect(r).toEqual({ ok: false, error: "No se ha podido leer la celda. La consulta falló." });
  });
});
