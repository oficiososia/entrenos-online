/**
 * La semana tipo y la técnica del grupo POR MESOCICLO contra una base en
 * memoria: la lectura (heredan, propia, propia vacía, sin la migración), el
 * primer toque (copia la base y aplica el cambio sobre la copia; la base y los
 * otros mesociclos no se tocan), volver a heredar, la técnica propia, y los
 * puentes con el «＋» (`cargarSemanaTipoDelDia`) y con Swim Pro
 * (`leerTecnicaDelTurno`). Sin la migración, todo como hasta hoy y guardar lo dice.
 */

import { describe, expect, it } from "vitest";

import { cargarSemanaTipoDelDia } from "@/lib/periodization/sugeridor-de-huecos-datos";
import { leerTecnicaDelTurno } from "@/lib/athletes/tecnica-natacion-queries";
import {
  MENSAJE_POR_MESOCICLO_PENDIENTE,
  cambiarDiaDeLaSemanaTipoDelMesociclo,
  guardarTecnicaDelMesociclo,
  leerMesociclosDelPlan,
  leerSemanaTipoDelMesociclo,
  leerTecnicaDelMesocicloVigente,
  usarLaSemanaTipoDeLaTemporada,
  usarLaTecnicaDeLaTemporada,
} from "./por-mesociclo-queries";

type Fila = Record<string, unknown>;

const DISCIPLINAS = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];
const COLUMNAS_NUEVAS = ["semana_tipo_propia", "tecnica_natacion"];

/** Base en memoria: select/eq/in/lte/gte/order/limit/maybeSingle, insert, update, delete; sin la migración, 42703/42P01. */
function base(opts: { prefs?: Fila[]; mesos?: Fila[]; mesoPrefs?: Fila[]; sinMigracion?: boolean; grupo?: Fila } = {}) {
  const tablas: Record<string, Fila[]> = {
    periodizations: [{ id: "plan-g", group_id: "g1", start_date: "2026-10-05", end_date: "2027-06-27" }],
    periodization_day_preferences: opts.prefs ?? [],
    coach_week_pattern: [],
    disciplines: DISCIPLINAS,
    athlete_groups: [opts.grupo ?? { id: "g1", name: "Adarraga", tecnica_natacion: { carencias: ["patada"], nota: null } }],
    mesocycles: opts.mesos ?? [
      { id: "m1", periodization_id: "plan-g", order_index: 0, start_date: "2026-10-05", end_date: "2026-11-01", coach_block_objective: null, semana_tipo_propia: false, tecnica_natacion: null },
      { id: "m2", periodization_id: "plan-g", order_index: 1, start_date: "2026-11-02", end_date: "2026-11-29", coach_block_objective: "Fuerza", semana_tipo_propia: false, tecnica_natacion: null },
    ],
    mesocycle_day_preferences: opts.mesoPrefs ?? [],
  };
  let siguiente = 1;
  const falta = (tabla: string, cols: string[]) => {
    if (!opts.sinMigracion) return null;
    if (tabla === "mesocycle_day_preferences") return { code: "42P01", message: 'relation "public.mesocycle_day_preferences" does not exist' };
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

const pinBase = (discipline_id: number, slot_kind: string, day_of_week: number) => ({
  id: `b${discipline_id}${slot_kind}${day_of_week}`,
  periodization_id: "plan-g",
  discipline_id,
  slot_kind,
  day_of_week,
});
const pinMeso = (mesocycle_id: string, discipline_id: number, slot_kind: string, day_of_week: number) => ({
  id: `m${mesocycle_id}${discipline_id}${slot_kind}${day_of_week}`,
  mesocycle_id,
  discipline_id,
  slot_kind,
  day_of_week,
});
const gesto = { grupoId: "g1", planId: "plan-g", mesocicloId: "m2" };

describe("leerMesociclosDelPlan", () => {
  it("todos heredan: en orden, con su nombre y sin nada propio", async () => {
    const r = await leerMesociclosDelPlan(base(), "plan-g");
    expect(r).toMatchObject({ estado: "ok", pendiente: false });
    if (r.estado !== "ok") return;
    expect(r.mesos.map((m) => [m.id, m.orden, m.nombre, m.semanaTipoPropia, m.tecnica])).toEqual([
      ["m1", 0, null, false, null],
      ["m2", 1, "Fuerza", false, null],
    ]);
  });

  it("propia (con días o vacía) y técnica propia (con algo o vacía)", async () => {
    const db = base({ mesoPrefs: [pinMeso("m1", 3, "calidad", 4)] });
    Object.assign(db.tablas.mesocycles![0]!, { semana_tipo_propia: true, tecnica_natacion: { carencias: [], nota: null } });
    Object.assign(db.tablas.mesocycles![1]!, { semana_tipo_propia: true, tecnica_natacion: { carencias: ["respiracion"], nota: "bilateral" } });
    const r = await leerMesociclosDelPlan(db, "plan-g");
    if (r.estado !== "ok") throw new Error("debía leer");
    expect(r.mesos[0]).toMatchObject({ semanaTipoPropia: true, prefs: [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 }], tecnica: { valor: null } });
    expect(r.mesos[1]).toMatchObject({ semanaTipoPropia: true, prefs: [], tecnica: { valor: { carencias: ["respiracion"], nota: "bilateral" } } });
  });

  it("sin la migración: todos heredan, `pendiente`", async () => {
    const r = await leerMesociclosDelPlan(base({ sinMigracion: true }), "plan-g");
    expect(r).toMatchObject({ estado: "ok", pendiente: true });
    if (r.estado === "ok") expect(r.mesos.every((m) => !m.semanaTipoPropia && m.tecnica == null)).toBe(true);
  });
});

describe("cambiarDiaDeLaSemanaTipoDelMesociclo", () => {
  it("primer toque: copia la base en ESE mesociclo y aplica el cambio sobre la copia; la base y el otro, intactos", async () => {
    const db = base({ prefs: [pinBase(2, "larga", 7), pinBase(3, "calidad", 2)] });
    const r = await cambiarDiaDeLaSemanaTipoDelMesociclo(db, { ...gesto, disciplina: "ciclismo", tipo: "larga", dia: 6, activar: true });
    expect(r).toEqual({
      ok: true,
      prefs: [
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      ],
    });
    expect(db.tablas.mesocycles!.find((m) => m.id === "m2")!.semana_tipo_propia).toBe(true);
    expect(db.tablas.mesocycles!.find((m) => m.id === "m1")!.semana_tipo_propia).toBe(false);
    expect(db.tablas.mesocycle_day_preferences!.every((p) => p.mesocycle_id === "m2")).toBe(true);
    expect(db.tablas.periodization_day_preferences!.map((p) => p.day_of_week)).toEqual([7, 2]);
  });

  it("ya propia: no vuelve a copiar la base; quitar el último día deja una propia VACÍA", async () => {
    const db = base({ prefs: [pinBase(2, "larga", 7)], mesoPrefs: [pinMeso("m2", 3, "calidad", 4)] });
    db.tablas.mesocycles![1]!.semana_tipo_propia = true;
    const r = await cambiarDiaDeLaSemanaTipoDelMesociclo(db, { ...gesto, disciplina: "carrera", tipo: "calidad", dia: 4, activar: false });
    expect(r).toEqual({ ok: true, prefs: [] });
    expect((await leerSemanaTipoDelMesociclo(db, "m2"))).toEqual({ ok: true, prefs: [] });
  });

  it("el mesociclo tiene que ser de ese plan, y el plan de ese grupo", async () => {
    const db = base();
    expect(await cambiarDiaDeLaSemanaTipoDelMesociclo(db, { ...gesto, grupoId: "otro", disciplina: "carrera", tipo: "calidad", dia: 2, activar: true })).toEqual({
      ok: false,
      error: "Ese plan no es de este grupo.",
    });
    expect(await cambiarDiaDeLaSemanaTipoDelMesociclo(db, { ...gesto, mesocicloId: "mX", disciplina: "carrera", tipo: "calidad", dia: 2, activar: true })).toEqual({
      ok: false,
      error: "Ese mesociclo no es de este plan.",
    });
  });

  it("sin la migración: dice que falta y no toca nada", async () => {
    const db = base({ sinMigracion: true, prefs: [pinBase(2, "larga", 7)] });
    const r = await cambiarDiaDeLaSemanaTipoDelMesociclo(db, { ...gesto, disciplina: "ciclismo", tipo: "larga", dia: 6, activar: true });
    expect(r).toEqual({ ok: false, error: MENSAJE_POR_MESOCICLO_PENDIENTE });
    expect(db.tablas.periodization_day_preferences!.map((p) => p.day_of_week)).toEqual([7]);
  });
});

describe("usarLaSemanaTipoDeLaTemporada", () => {
  it("quita la marca y sus días: vuelve a heredar", async () => {
    const db = base({ mesoPrefs: [pinMeso("m2", 3, "calidad", 4), pinMeso("m1", 1, "larga", 6)] });
    db.tablas.mesocycles![1]!.semana_tipo_propia = true;
    expect(await usarLaSemanaTipoDeLaTemporada(db, gesto)).toEqual({ ok: true });
    expect(db.tablas.mesocycles![1]!.semana_tipo_propia).toBe(false);
    expect(db.tablas.mesocycle_day_preferences!.map((p) => p.mesocycle_id)).toEqual(["m1"]);
    expect(await leerSemanaTipoDelMesociclo(db, "m2")).toEqual({ ok: true, prefs: null });
  });
});

describe("el «＋» del grupo lee la del mesociclo del día", () => {
  it("propia: la suya; hereda: la de la temporada; sin la migración: la de la temporada", async () => {
    const db = base({ prefs: [pinBase(3, "calidad", 2)], mesoPrefs: [pinMeso("m2", 3, "calidad", 4)] });
    db.tablas.mesocycles![1]!.semana_tipo_propia = true;
    const calidad = { carrera: { larga: false, calidad: true } };
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 4, "m2")).toEqual(calidad);
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 2, "m2")).toBeNull();
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 2, "m1")).toEqual(calidad);
    const sin = base({ sinMigracion: true, prefs: [pinBase(3, "calidad", 2)] });
    expect(await cargarSemanaTipoDelDia(sin, "plan-g", 2, "m2")).toEqual(calidad);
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
