/**
 * varios-atletas.test.ts — el «grupo» mínimo: clonar a varios y una carrera
 * para varios, con informe por atleta.
 *
 * Lo que tiene que ser verdad:
 *   1. Un atleta sin nivel en una disciplina NO recibe un nivel inventado en
 *      silencio: el informe dice qué nivel se usó y de dónde salió.
 *   2. Clonar a varios no se para porque uno falle.
 *   3. La carrera se da de alta para cada atleta, sin duplicar la que ya
 *      tenía, y un fallo de uno no tumba a los demás.
 */

import { describe, it, expect } from "vitest";

import {
  altaDeCarreraParaVarios,
  clonarAVarios,
  fraseDeNiveles,
  leFaltaNivel,
  nivelesUsados,
  type SupabaseLike,
} from "./varios-atletas";
import { makeFakeSupabase, type FakeTables } from "./test-helpers/fake-supabase";

describe("qué nivel se usó con cada atleta", () => {
  it("declarado donde lo tiene; donde no, la media — y se DICE", () => {
    const n = nivelesUsados(["natacion", "ciclismo", "carrera", "ciclismo"], { natacion: 7, carrera: 4 }, 6);
    expect(n).toEqual([
      { disciplina: "natacion", nivel: 7, origen: "declarado" },
      { disciplina: "ciclismo", nivel: 6, origen: "media" },
      { disciplina: "carrera", nivel: 4, origen: "declarado" },
    ]);
    expect(fraseDeNiveles(n)).toBe(
      "natación N7 · bici sin nivel: usé N6, la media de sus otras disciplinas · carrera N4",
    );
    expect(leFaltaNivel({ niveles: n, adaptadas: 0, conservadas: 0, sinEquivalente: 0 })).toBe(true);
  });

  it("sin ningún nivel: el 6 por defecto, dicho como tal", () => {
    const n = nivelesUsados(["carrera"], {}, 6);
    expect(n).toEqual([{ disciplina: "carrera", nivel: 6, origen: "por_defecto" }]);
    expect(fraseDeNiveles(n)).toMatch(/por defecto \(no tiene ningún nivel\)/);
  });
});

describe("clonar a varios", () => {
  it("clona a cada uno en serie y el que falla no para a los demás", async () => {
    const llamados: string[] = [];
    const informe = await clonarAVarios(
      ["a1", "a2", "a3", "a1"],
      new Map([
        ["a1", "Ana"],
        ["a2", "Beto"],
        ["a3", "Carla"],
      ]),
      async (id) => {
        llamados.push(id);
        if (id === "a2") throw new Error("RLS");
        if (id === "a3") return { ok: false, error: "No se encontró el atleta destino." };
        return { ok: true, planId: `plan-${id}`, informeNivel: null };
      },
    );
    expect(llamados).toEqual(["a1", "a2", "a3"]); // sin repetir a1
    expect(informe.map((r) => [r.nombre, r.ok])).toEqual([
      ["Ana", true],
      ["Beto", false],
      ["Carla", false],
    ]);
    expect(informe[1]!.error).toBe("RLS");
  });
});

describe("una carrera para varios", () => {
  const carrera = {
    name: "Triatlón de Valencia",
    event_date: "2027-05-09",
    priority: "A",
    sport: "triathlon",
    distance: "olympic",
    notes: null,
    target_ctl: null,
    tsb_target_race_day: 20,
  };

  it("la da de alta para cada atleta y NO duplica la que ya tenía", async () => {
    const tables: FakeTables = {
      athlete_goal_events: [
        { athlete_id: "a2", name: "triatlón de valencia ", event_date: "2027-05-09", priority: "A" },
      ],
    };
    const supabase = makeFakeSupabase(tables).client as unknown as SupabaseLike;
    const r = await altaDeCarreraParaVarios(supabase, "coach-1", ["a1", "a2", "a3"], carrera);

    expect(r.map((x) => [x.athleteId, x.estado])).toEqual([
      ["a1", "creada"],
      ["a2", "ya_la_tenia"],
      ["a3", "creada"],
    ]);
    const nuevas = tables.athlete_goal_events!.filter((e) => e.created_by === "coach-1");
    expect(nuevas.map((e) => e.athlete_id)).toEqual(["a1", "a3"]);
    expect(nuevas.every((e) => e.priority === "A" && e.periodization_id === null)).toBe(true);
  });

  it("si un atleta falla (p.ej. no es tuyo), los demás sí la reciben", async () => {
    const tables: FakeTables = { athlete_goal_events: [] };
    const base = makeFakeSupabase(tables).client;
    const supabase: SupabaseLike = {
      from: (t: string) => {
        const ch = base.from(t);
        const insert = ch.insert;
        ch.insert = (p: { athlete_id: string }) => {
          if (p.athlete_id === "ajeno") {
            return Promise.resolve({ data: null, error: { message: "new row violates row-level security policy" } });
          }
          return insert(p);
        };
        return ch;
      },
    };
    const r = await altaDeCarreraParaVarios(supabase, "coach-1", ["a1", "ajeno"], carrera);
    expect(r.map((x) => x.estado)).toEqual(["creada", "error"]);
    expect(tables.athlete_goal_events).toHaveLength(1);
  });
});
