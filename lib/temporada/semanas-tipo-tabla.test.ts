/**
 * semanas-tipo-tabla.ts con un Supabase de mentira: la regla pura
 * (`sesionesParaLaTabla`) y los caminos de fallo de la escritura doble. El
 * camino feliz contra la tabla de verdad (PGlite, con RLS) está en
 * `migracion-semanas-tipo.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";

import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";
import { reflejarPinesDelPlan, reflejarSinRomper, sesionesParaLaTabla } from "./semanas-tipo-tabla";

const p = (disciplineCode: string, slotKind: "larga" | "calidad", dayOfWeek: number): DayPreferenceItem => ({ disciplineCode, slotKind, dayOfWeek });

describe("sesionesParaLaTabla (la regla del relleno)", () => {
  it("traduce los pines del plan; sin pines, nada", () => {
    expect(sesionesParaLaTabla([], null)).toEqual([]);
    const s = sesionesParaLaTabla([p("carrera", "calidad", 2), p("ciclismo", "larga", 6)], null);
    expect(s.map((x) => [x.dia, x.orden, x.disciplina, x.tipo, x.zonas])).toEqual([
      [2, 0, "carrera", "series", []],
      [6, 0, "ciclismo", "larga", ["Z1"]],
    ]);
  });

  it("copia exacta de los del grupo (en cualquier orden) → sin filas: hereda", () => {
    const grupo = [p("ciclismo", "larga", 6), p("natacion", "calidad", 3)];
    expect(sesionesParaLaTabla([p("natacion", "calidad", 3), p("ciclismo", "larga", 6)], grupo)).toEqual([]);
    expect(sesionesParaLaTabla([p("natacion", "calidad", 3)], grupo)).toHaveLength(1);
    // Un grupo sin semana tipo no hace heredar a nadie.
    expect(sesionesParaLaTabla([p("natacion", "calidad", 3)], [])).toHaveLength(1);
  });
});

type Res = { data: unknown; error: { message: string; code?: string } | null };

/** Responde por tabla y operación; apunta las escrituras a `semanas_tipo`. */
function falso(r: { plan?: Res; pines?: Record<string, Res>; borrar?: Res; insertar?: Res; lanza?: boolean }) {
  const escrituras: string[] = [];
  return {
    escrituras,
    from(tabla: string) {
      if (r.lanza) throw new Error("red caída");
      let op = "select";
      let filtro = "";
      const q = {
        select: () => q,
        delete: () => ((op = "delete"), q),
        insert: () => ((op = "insert"), q),
        eq: (_c: string, v: string) => ((filtro = v), q),
        maybeSingle: () => Promise.resolve(r.plan ?? { data: { id: "p", group_plan_id: null }, error: null }),
        then: (ok: (x: Res) => unknown, ko?: (e: unknown) => unknown) => {
          let x: Res;
          if (tabla === "semanas_tipo") {
            escrituras.push(op);
            x = (op === "delete" ? r.borrar : r.insertar) ?? { data: null, error: null };
          } else if (tabla === "periodization_day_preferences") {
            x = r.pines?.[filtro] ?? { data: [], error: null };
          } else x = { data: null, error: { message: "tabla inesperada" } };
          return Promise.resolve(x).then(ok, ko);
        },
      };
      return q;
    },
  };
}

const fila = (code: string, slot_kind: string, day_of_week: number) => ({ slot_kind, day_of_week, disciplines: { code } });
const SIN_TABLA = { data: null, error: { message: "Could not find the table 'public.semanas_tipo' in the schema cache", code: "PGRST205" } };

describe("reflejarPinesDelPlan", () => {
  it("borra y vuelve a insertar las del plan", async () => {
    const sb = falso({ pines: { p: { data: [fila("carrera", "larga", 7)], error: null } } });
    expect(await reflejarPinesDelPlan(sb, "p")).toEqual({ estado: "ok", filas: 1 });
    expect(sb.escrituras).toEqual(["delete", "insert"]);
  });

  it("sin la tabla (migración sin aplicar): `sin_tabla`, sin más escrituras", async () => {
    const sb = falso({ pines: { p: { data: [fila("carrera", "larga", 7)], error: null } }, borrar: SIN_TABLA });
    expect(await reflejarPinesDelPlan(sb, "p")).toEqual({ estado: "sin_tabla" });
    expect(sb.escrituras).toEqual(["delete"]);
  });

  it("sin poder leer los pines del plan o los del grupo, no toca la tabla", async () => {
    const caido = { data: null, error: { message: "caída" } };
    const a = falso({ pines: { p: caido } });
    expect(await reflejarPinesDelPlan(a, "p")).toEqual({ estado: "error", mensaje: "caída" });
    const b = falso({ plan: { data: { id: "p", group_plan_id: "pg" }, error: null }, pines: { p: { data: [], error: null }, pg: caido } });
    expect((await reflejarPinesDelPlan(b, "p")).estado).toBe("error");
    expect([...a.escrituras, ...b.escrituras]).toEqual([]);
  });

  it("copia exacta del grupo: borra y no inserta", async () => {
    const pines = { data: [fila("ciclismo", "larga", 6)], error: null };
    const sb = falso({ plan: { data: { id: "p", group_plan_id: "pg" }, error: null }, pines: { p: pines, pg: pines } });
    expect(await reflejarPinesDelPlan(sb, "p")).toEqual({ estado: "ok", filas: 0 });
    expect(sb.escrituras).toEqual(["delete"]);
  });

  it("un INSERT que falla se dice; `reflejarSinRomper` lo registra y nunca lanza", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = falso({ pines: { p: { data: [fila("carrera", "larga", 7)], error: null } }, insertar: { data: null, error: { message: "choque" } } });
    expect(await reflejarSinRomper(sb, "p", "prueba")).toEqual({ estado: "error", mensaje: "choque" });
    expect(await reflejarSinRomper(falso({ lanza: true }), "p", "prueba")).toEqual({ estado: "error", mensaje: "red caída" });
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});
