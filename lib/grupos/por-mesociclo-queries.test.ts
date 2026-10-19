/**
 * La técnica del grupo POR MESOCICLO contra una base en memoria: la lectura
 * (heredan, propia, propia vacía, sin la migración), la técnica propia,
 * volver a heredar, y el puente con Swim Pro (`leerTecnicaDelTurno`). Sin la
 * migración, todo como hasta hoy y guardar lo dice. (La semana tipo por
 * mesociclo se sustituyó por la mini semana: lib/periodization/mini-semana*.)
 */

import { describe, expect, it } from "vitest";

import { leerTecnicaDelTurno } from "@/lib/athletes/tecnica-natacion-queries";
import {
  MENSAJE_POR_MESOCICLO_PENDIENTE,
  guardarTecnicaDelMesociclo,
  leerMesociclosDelPlan,
  leerTecnicaDelMesocicloVigente,
  usarLaTecnicaDeLaTemporada,
} from "./por-mesociclo-queries";

type Fila = Record<string, unknown>;

const DISCIPLINAS = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];
const COLUMNAS_NUEVAS = ["tecnica_natacion"];

/** Base en memoria: select/eq/in/lte/gte/order/limit/maybeSingle, insert, update, delete; sin la migración, 42703/42P01. */
function base(opts: { mesos?: Fila[]; sinMigracion?: boolean; grupo?: Fila } = {}) {
  const tablas: Record<string, Fila[]> = {
    periodizations: [{ id: "plan-g", group_id: "g1", start_date: "2026-10-05", end_date: "2027-06-27" }],
    disciplines: DISCIPLINAS,
    athlete_groups: [opts.grupo ?? { id: "g1", name: "Adarraga", tecnica_natacion: { carencias: ["patada"], nota: null } }],
    mesocycles: opts.mesos ?? [
      { id: "m1", periodization_id: "plan-g", order_index: 0, start_date: "2026-10-05", end_date: "2026-11-01", coach_block_objective: null, tecnica_natacion: null },
      { id: "m2", periodization_id: "plan-g", order_index: 1, start_date: "2026-11-02", end_date: "2026-11-29", coach_block_objective: "Fuerza", tecnica_natacion: null },
    ],
  };
  let siguiente = 1;
  const falta = (tabla: string, cols: string[]) => {
    if (!opts.sinMigracion) return null;
    const col = cols.find((c) => tabla === "mesocycles" && COLUMNAS_NUEVAS.includes(c));
    return col ? { code: "42703", message: `column mesocycles.${col} does not exist` } : null;
  };

  return {
    tablas,
    from(tabla: string) {
      const filtros: Array<(f: Fila) => boolean> = [];
      let op: "select" | "update" | "delete" = "select";
      let cols: string[] = [];
      let cambios: Fila = {};
      let limite: number | null = null;
      const filas = () => (tablas[tabla] ?? []).filter((f) => filtros.every((p) => p(f)));
      const resolver = () => {
        const e = falta(tabla, op === "update" ? Object.keys(cambios) : cols);
        if (e) return { data: null, error: e };
        if (op === "delete") {
          const quitar = new Set(filas());
          tablas[tabla] = (tablas[tabla] ?? []).filter((f) => !quitar.has(f));
          return { data: null, error: null };
        }
        if (op === "update") {
          const tocadas = filas();
          for (const f of tocadas) Object.assign(f, cambios);
          return { data: tocadas.map((f) => ({ id: f.id })), error: null };
        }
        const out = filas().map((f) => ({ ...f, disciplines: DISCIPLINAS.find((d) => d.id === f.discipline_id) ?? null }));
        return { data: limite == null ? out : out.slice(0, limite), error: null };
      };
      const api = {
        select: (c?: string) => {
          if (op === "select") cols = (c ?? "*").split(",").map((x) => x.trim());
          return api;
        },
        eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), api),
        in: (c: string, vs: unknown[]) => (filtros.push((f) => vs.includes(f[c])), api),
        lte: (c: string, v: string) => (filtros.push((f) => String(f[c]) <= v), api),
        gte: (c: string, v: string) => (filtros.push((f) => String(f[c]) >= v), api),
        order: () => api,
        limit: (n: number) => ((limite = n), api),
        update: (v: Fila) => ((op = "update"), (cambios = v), api),
        delete: () => ((op = "delete"), api),
        maybeSingle: async () => {
          const r = resolver();
          return { data: (r.data as Fila[] | null)?.[0] ?? null, error: r.error };
        },
        insert: async (v: Fila | Fila[]) => {
          const e = falta(tabla, []);
          if (e) return { data: null, error: e };
          for (const f of Array.isArray(v) ? v : [v]) tablas[tabla]!.push({ id: `p${siguiente++}`, ...f });
          return { data: null, error: null };
        },
        then: <T,>(ok: (v: { data: unknown; error: unknown }) => T) => Promise.resolve(resolver()).then(ok),
      };
      return api;
    },
  };
}

const gesto = { grupoId: "g1", planId: "plan-g", mesocicloId: "m2" };

describe("leerMesociclosDelPlan", () => {
  it("todos heredan: en orden, con su nombre y sin nada propio", async () => {
    const r = await leerMesociclosDelPlan(base(), "plan-g");
    expect(r).toMatchObject({ estado: "ok", pendiente: false });
    if (r.estado !== "ok") return;
    expect(r.mesos.map((m) => [m.id, m.orden, m.nombre, m.tecnica])).toEqual([
      ["m1", 0, null, null],
      ["m2", 1, "Fuerza", null],
    ]);
  });

  it("técnica propia (con algo o vacía)", async () => {
    const db = base();
    Object.assign(db.tablas.mesocycles![0]!, { tecnica_natacion: { carencias: [], nota: null } });
    Object.assign(db.tablas.mesocycles![1]!, { tecnica_natacion: { carencias: ["respiracion"], nota: "bilateral" } });
    const r = await leerMesociclosDelPlan(db, "plan-g");
    if (r.estado !== "ok") throw new Error("debía leer");
    expect(r.mesos[0]).toMatchObject({ tecnica: { valor: null } });
    expect(r.mesos[1]).toMatchObject({ tecnica: { valor: { carencias: ["respiracion"], nota: "bilateral" } } });
  });

  it("sin la migración: todos heredan, `pendiente`", async () => {
    const r = await leerMesociclosDelPlan(base({ sinMigracion: true }), "plan-g");
    expect(r).toMatchObject({ estado: "ok", pendiente: true });
    if (r.estado === "ok") expect(r.mesos.every((m) => m.tecnica == null)).toBe(true);
  });
});

describe("la técnica del mesociclo", () => {
  it("guardar: la suya en ESE mesociclo; vacía es propia vacía; «usar la de la temporada» la quita", async () => {
    const db = base();
    expect(await guardarTecnicaDelMesociclo(db, { ...gesto, entrada: { carencias: ["respiracion"], nota: "" } })).toEqual({
      ok: true,
      tecnica: { carencias: ["respiracion"], nota: null },
    });
    expect(db.tablas.mesocycles![1]!.tecnica_natacion).toEqual({ carencias: ["respiracion"], nota: null });
    expect(db.tablas.mesocycles![0]!.tecnica_natacion).toBeNull();
    expect(db.tablas.athlete_groups![0]!.tecnica_natacion).toEqual({ carencias: ["patada"], nota: null });

    await guardarTecnicaDelMesociclo(db, { ...gesto, entrada: { carencias: [], nota: "" } });
    expect(db.tablas.mesocycles![1]!.tecnica_natacion).toEqual({ carencias: [], nota: null });

    expect(await usarLaTecnicaDeLaTemporada(db, gesto)).toEqual({ ok: true });
    expect(db.tablas.mesocycles![1]!.tecnica_natacion).toBeNull();
  });

  it("sin la migración: dice que falta", async () => {
    const r = await guardarTecnicaDelMesociclo(base({ sinMigracion: true }), { ...gesto, entrada: { carencias: ["patada"], nota: "" } });
    expect(r).toEqual({ ok: false, error: MENSAJE_POR_MESOCICLO_PENDIENTE });
  });

  it("la vigente en una fecha: la del mesociclo si es propia; si hereda o fuera del plan, `null`", async () => {
    const db = base();
    db.tablas.mesocycles![1]!.tecnica_natacion = { carencias: ["respiracion"], nota: null };
    expect(await leerTecnicaDelMesocicloVigente(db, "g1", "2026-11-10")).toEqual({
      tecnica: { carencias: ["respiracion"], nota: null },
      mesocicloId: "m2",
    });
    expect(await leerTecnicaDelMesocicloVigente(db, "g1", "2026-10-10")).toBeNull();
    expect(await leerTecnicaDelMesocicloVigente(db, "g1", "2028-01-01")).toBeNull();
    expect(await leerTecnicaDelMesocicloVigente(base({ sinMigracion: true }), "g1", "2026-11-10")).toBeNull();
  });

  it("Swim Pro en un turno del grupo: la del mesociclo vigente si tiene; si no, la del grupo", async () => {
    const db = base();
    db.tablas.mesocycles![1]!.tecnica_natacion = { carencias: ["respiracion"], nota: null };
    expect(await leerTecnicaDelTurno(db, { groupId: "g1", fecha: "2026-11-10" })).toEqual({
      tecnica: { carencias: ["respiracion"], nota: null },
      de: "el grupo Adarraga en este mesociclo",
      aviso: null,
    });
    expect(await leerTecnicaDelTurno(db, { groupId: "g1", fecha: "2026-10-10" })).toEqual({
      tecnica: { carencias: ["patada"], nota: null },
      de: "el grupo Adarraga",
      aviso: null,
    });
  });
});
