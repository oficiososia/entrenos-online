/**
 * P9 — el contrato del selector de planificación (§6) y la semilla del plan
 * en un nivel lleno (§8.4), contra una base en memoria sembrada con SUS filas
 * (fixture del SELECT del 15-oct).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { leerNivelParaSelector } from "./leer-nivel-para-selector";
import { escribirSemillaDelPlan } from "./generar-diez-niveles";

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

describe("leerNivelParaSelector(coord, nivel) — §6", () => {
  it("sale en SU orden, 1…10, con sus cuatro columnas de derivadas", async () => {
    const bd = baseDe("carrera", "Z4", "desarrollo_progresion");
    const nivel = await leerNivelParaSelector(coord, 10, bd.cliente());
    expect(nivel.map((p) => p.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(nivel[0]!.texto).toBe("6x4’Z4 r=2’Z1");
    expect(nivel[0]!.procedencia).toBe("suyo");
    expect(Object.keys(nivel[0]!.derivadas).sort()).toEqual(["mas_dens", "mas_vol", "menos_dens", "menos_vol"]);
    const d = nivel[0]!.derivadas.menos_vol[0]!;
    expect(d).toMatchObject({
      texto: "6x3’30Z4 r=2’Z1",
      operador: "bajarDosis",
      de_workout_id: 3344,
      coincide_con: { nivel: 8, variation_index: 1 },
      nueva: false,
    });
    expect(d.volumen).toBe(6 * 210);
  });

  it("una consulta que falla LANZA: una lista vacía es «no hay peldaños», no «falló»", async () => {
    const bd = baseDe("carrera", "Z4", "desarrollo_progresion");
    bd.fallar("workouts", "select", { message: "boom" });
    await expect(leerNivelParaSelector(coord, 10, bd.cliente())).rejects.toThrow(/La consulta falló/);
  });

  it("un nivel sin peldaños es una lista vacía", async () => {
    const bd = baseDe("carrera", "Z4", "desarrollo_progresion");
    bd.tablas.workouts = bd.tablas.workouts!.filter((w) => w.block_id !== 587);
    expect(await leerNivelParaSelector(coord, 10, bd.cliente())).toEqual([]);
  });
});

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
});

describe("escribirSemillaDelPlan — un peldaño suyo nuevo en un nivel con diez (§8.4)", () => {
  it("no sustituye nada: devuelve «nivel lleno» con los de máquina y los suyos", async () => {
    // natación·Z6·mantenimiento N10: 10 peldaños, suyos y de máquina mezclados.
    const bd = baseDe("natacion", "Z6", "mantenimiento");
    const r = await escribirSemillaDelPlan(
      bd.cliente(),
      "u1",
      { discipline_code: "natacion", zone_code: "Z6", objective_code: "mantenimiento" },
      10,
      "3x(3x100Z6 C/1’45)R=300Z1",
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.nivel_lleno).toBeDefined();
    const ll = r.nivel_lleno!;
    expect(ll.candidatos_maquina.length + ll.suyos.length).toBe(10);
    expect(ll.candidatos_maquina.every((c) => c.source !== "coach_imported")).toBe(true);
    expect(bd.hechas("insert", "workouts")).toHaveLength(0);
    expect(bd.hechas("update", "workouts")).toHaveLength(0);
  });
});
