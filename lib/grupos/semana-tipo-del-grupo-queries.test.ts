/**
 * La semana tipo del grupo contra una base en memoria: la lectura (sin plan,
 * error, la suya, la propuesta del entrenador) y la escritura (la propuesta
 * se guarda al primer toque y nunca pisa la suya; la RLS sin migrar se dice).
 * Y el puente con el «＋»: `cargarSemanaTipoDelDia` lee lo guardado.
 */

import { describe, expect, it, vi } from "vitest";

import { cargarSemanaTipoDelDia } from "@/lib/periodization/sugeridor-de-huecos-datos";
import {
  MENSAJE_SEMANA_TIPO_PENDIENTE,
  cambiarDiaDeLaSemanaTipo,
  leerSemanaTipoDelGrupo,
} from "./semana-tipo-del-grupo-queries";

type Fila = Record<string, unknown>;
type Err = { code?: string; message: string };

const DISCIPLINAS = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];

/** Base en memoria mínima: select/eq/in/maybeSingle, insert, update, delete y upsert. */
function base(opts: {
  planes?: Fila[];
  prefs?: Fila[];
  patron?: Fila[];
  errores?: Partial<Record<string, Err>>;
}) {
  const tablas: Record<string, Fila[]> = {
    periodizations: opts.planes ?? [{ id: "plan-g", group_id: "g1" }],
    periodization_day_preferences: opts.prefs ?? [],
    coach_week_pattern: opts.patron ?? [],
    disciplines: DISCIPLINAS,
  };
  const errores = opts.errores ?? {};
  let siguiente = 1;
  const conDisciplina = (f: Fila) => ({
    ...f,
    disciplines: DISCIPLINAS.find((d) => d.id === f.discipline_id) ?? null,
  });

  return {
    tablas,
    from(tabla: string) {
      const filtros: Array<(f: Fila) => boolean> = [];
      let op: "select" | "update" | "delete" = "select";
      let cambios: Fila = {};
      const filas = () => (tablas[tabla] ?? []).filter((f) => filtros.every((p) => p(f)));
      const resolver = () => {
        const e = errores[`${tabla}.${op}`];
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
        return { data: filas().map(conDisciplina), error: null };
      };
      const api = {
        select: () => api,
        eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), api),
        in: (c: string, vs: unknown[]) => (filtros.push((f) => vs.includes(f[c])), api),
        update: (v: Fila) => ((op = "update"), (cambios = v), api),
        delete: () => ((op = "delete"), api),
        maybeSingle: async () => {
          const r = resolver();
          return { data: (r.data as Fila[] | null)?.[0] ?? null, error: r.error };
        },
        insert: async (v: Fila | Fila[]) => {
          const e = errores[`${tabla}.insert`];
          if (e) return { data: null, error: e };
          for (const f of Array.isArray(v) ? v : [v]) tablas[tabla]!.push({ id: `p${siguiente++}`, ...f });
          return { data: null, error: null };
        },
        upsert: async (v: Fila[]) => {
          const e = errores[`${tabla}.upsert`];
          if (e) return { data: null, error: e };
          for (const f of v) {
            const ya = tablas[tabla]!.some(
              (x) =>
                x.periodization_id === f.periodization_id &&
                x.discipline_id === f.discipline_id &&
                x.slot_kind === f.slot_kind &&
                x.day_of_week === f.day_of_week,
            );
            if (!ya) tablas[tabla]!.push({ id: `p${siguiente++}`, ...f });
          }
          return { data: null, error: null };
        },
        then: <T,>(ok: (v: { data: unknown; error: unknown }) => T) => Promise.resolve(resolver()).then(ok),
      };
      return api;
    },
  };
}

const pin = (discipline_id: number, slot_kind: string, day_of_week: number, periodization_id = "plan-g") => ({
  id: `x${discipline_id}${slot_kind}${day_of_week}`,
  periodization_id,
  discipline_id,
  slot_kind,
  day_of_week,
});

describe("leerSemanaTipoDelGrupo", () => {
  it("sin plan del grupo: «sin_plan», sin leer nada", async () => {
    expect(await leerSemanaTipoDelGrupo(base({}), null)).toEqual({ estado: "sin_plan" });
  });

  it("el plan con su semana tipo: la suya, no la propuesta", async () => {
    const db = base({ prefs: [pin(3, "calidad", 2)], patron: [{ discipline_id: 2, slot_kind: "larga", day_of_week: 7 }] });
    expect(await leerSemanaTipoDelGrupo(db, "plan-g")).toEqual({
      estado: "ok",
      planId: "plan-g",
      prefs: [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }],
      propuesta: false,
      propuestaNoLeida: false,
    });
  });

  it("el plan sin la suya: la semana tipo del entrenador, como propuesta", async () => {
    const db = base({ patron: [{ discipline_id: 2, slot_kind: "larga", day_of_week: 7 }] });
    const r = await leerSemanaTipoDelGrupo(db, "plan-g");
    expect(r).toMatchObject({ estado: "ok", propuesta: true, prefs: [{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 }] });
  });

  it("un fallo de lectura del plan es «error», nunca vacío", async () => {
    const db = base({ errores: { "periodization_day_preferences.select": { message: "boom" } } });
    expect(await leerSemanaTipoDelGrupo(db, "plan-g")).toEqual({ estado: "error", mensaje: "boom" });
  });

  it("un fallo al leer la del entrenador se marca, no se pinta como propuesta vacía", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = base({ errores: { "coach_week_pattern.select": { code: "XX000", message: "boom" } } });
    expect(await leerSemanaTipoDelGrupo(db, "plan-g")).toMatchObject({ estado: "ok", prefs: [], propuestaNoLeida: true });
  });
});

describe("cambiarDiaDeLaSemanaTipo", () => {
  const gesto = { grupoId: "g1", planId: "plan-g", disciplina: "carrera", tipo: "calidad" as const, dia: 4, activar: true };

  it("con la propuesta y el plan vacío: guarda la propuesta entera y el cambio", async () => {
    const db = base({});
    const r = await cambiarDiaDeLaSemanaTipo(db, {
      ...gesto,
      propuesta: [{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 }],
    });
    expect(r).toEqual({
      ok: true,
      prefs: [
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      ],
    });
  });

  it("nunca pisa una suya: si el plan ya tiene semana tipo, la propuesta se ignora", async () => {
    const db = base({ prefs: [pin(2, "larga", 6)] });
    const r = await cambiarDiaDeLaSemanaTipo(db, {
      ...gesto,
      propuesta: [{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 }],
    });
    expect(r.ok && r.prefs).toEqual([
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
    ]);
  });

  it("la larga admite una segunda y un tercer día no entra; quitar un día lo borra (los escritores de day-preferences)", async () => {
    const db = base({ prefs: [pin(2, "larga", 6), pin(3, "calidad", 2)] });
    await cambiarDiaDeLaSemanaTipo(db, { ...gesto, disciplina: "ciclismo", tipo: "larga", dia: 7 });
    const tercera = await cambiarDiaDeLaSemanaTipo(db, { ...gesto, disciplina: "ciclismo", tipo: "larga", dia: 3 });
    expect(tercera).toEqual({ ok: false, error: expect.stringMatching(/Máximo 2 días de larga/) });
    const r = await cambiarDiaDeLaSemanaTipo(db, { ...gesto, dia: 2, activar: false });
    expect(r.ok && r.prefs).toEqual([
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
    ]);
  });

  it("el máximo de días de calidad lo impone también la escritura", async () => {
    const db = base({ prefs: [pin(3, "calidad", 1), pin(3, "calidad", 2), pin(3, "calidad", 3)] });
    const r = await cambiarDiaDeLaSemanaTipo(db, gesto);
    expect(r.ok).toBe(false);
    expect(db.tablas.periodization_day_preferences).toHaveLength(3);
  });

  it("un plan de otro grupo no se toca", async () => {
    const db = base({ planes: [{ id: "plan-g", group_id: "otro" }] });
    expect(await cambiarDiaDeLaSemanaTipo(db, gesto)).toEqual({ ok: false, error: "Ese plan no es de este grupo." });
    expect(db.tablas.periodization_day_preferences).toHaveLength(0);
  });

  it("sin la migración de la RLS (42501): lo dice, no finge que guardó", async () => {
    const db = base({ errores: { "periodization_day_preferences.insert": { code: "42501", message: "rls" } } });
    expect(await cambiarDiaDeLaSemanaTipo(db, gesto)).toEqual({ ok: false, error: MENSAJE_SEMANA_TIPO_PENDIENTE });
  });
});

describe("cargarSemanaTipoDelDia — lo que lee el «＋»", () => {
  it("lo guardado en el plan, traducido al papel del día", async () => {
    const db = base({ prefs: [pin(3, "calidad", 2), pin(2, "larga", 7)] });
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 2)).toEqual({ carrera: { larga: false, calidad: true } });
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 7)).toEqual({ ciclismo: { larga: true, calidad: false } });
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 3)).toBeNull();
  });

  it("si no se puede leer, null (se sugiere como sin semana tipo)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = base({ errores: { "periodization_day_preferences.select": { message: "boom" } } });
    expect(await cargarSemanaTipoDelDia(db, "plan-g", 2)).toBeNull();
  });
});
