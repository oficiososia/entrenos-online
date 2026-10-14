import { describe, expect, it } from "vitest";

import { leerCarrerasEfectivasDeVarios, leerObjetivosEfectivos } from "./leer-carreras";

/** Mock por tabla: `porTabla[tabla](filtros, columnas)` devuelve `{ data, error }`. */
function mock(
  porTabla: Record<string, (filtros: Array<[string, unknown]>, columnas: string) => { data: unknown; error: unknown }>,
) {
  return {
    from(tabla: string) {
      const filtros: Array<[string, unknown]> = [];
      let columnas = "";
      const fin = () => {
        const f = porTabla[tabla];
        if (!f) return { data: null, error: { code: "42P01", message: `relation "${tabla}" does not exist` } };
        return f(filtros, columnas);
      };
      const cadena = {
        select: (c: string) => {
          columnas = c;
          return cadena;
        },
        eq: (col: string, v: unknown) => {
          filtros.push([col, v]);
          return cadena;
        },
        in: (col: string, v: unknown) => {
          filtros.push([col, v]);
          return cadena;
        },
        gte: (col: string, v: unknown) => {
          filtros.push([`${col}>=`, v]);
          return cadena;
        },
        order: () => cadena,
        maybeSingle: async () => fin(),
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(fin()).then(ok, ko),
      };
      return cadena;
    },
  };
}

const PERTENENCIA = {
  athlete_id: "javi",
  group_id: "g1",
  ciclo_propio: false,
  dias_horas_propios: false,
  athlete_groups: { id: "g1", name: "Adarraga", color: "azul", recovery_cycle_weeks: null, available_days: null, weekly_hours_target: null },
};

const LIGA = { id: "gl", carrera_id: "c-liga", event_date: "2027-01-30", name: "Liga 1", priority: "A", distance: "sprint", group_id: "g1", carreras: { dias_afinamiento: 4, dias_transicion: 0 } };
const COPA = { id: "gc", carrera_id: "c-copa", event_date: "2027-05-15", name: "Copa", priority: "A", distance: "sprint", group_id: "g1" };
const AVILES = { id: "pa", carrera_id: "c-aviles", event_date: "2027-04-03", name: "Cto. España Duatlón", priority: "A", distance: "sprint", athlete_id: "javi" };
const BAJA_COPA = { id: "pb", carrera_id: "c-copa", event_date: "2027-05-15", name: "Copa", priority: "C", participa: false, athlete_id: "javi" };

describe("leerObjetivosEfectivos", () => {
  const pedidas: string[] = [];
  const supabase = mock({
    athlete_group_members: () => ({ data: PERTENENCIA, error: null }),
    athlete_goal_events: (f, columnas) => {
      pedidas.push(columnas);
      return f.some(([c]) => c === "group_id") ? { data: [LIGA, COPA], error: null } : { data: [AVILES, BAJA_COPA], error: null };
    },
  });

  it("las del grupo ∪ las suyas, sin la de la baja, con su ventana", async () => {
    const r = await leerObjetivosEfectivos(supabase, "javi", "id, name");
    expect((r.data ?? []).map((e) => e.id)).toEqual(["gl", "pa"]);
    expect(r.noVa.map((e) => e.id)).toEqual(["gc"]);
    expect(r.origen).toBe("grupo");
    const liga = (r.data ?? []).find((e) => e.id === "gl")!;
    expect(liga.ventana.afinamiento).toEqual({ dias: 4, origen: "carrera" });
    expect(liga.ventana.transicion).toEqual({ dias: 0, origen: "carrera" });
  });

  it("pide siempre lo que la resolución necesita: carrera_id, participa, sus días y la carrera embebida", () => {
    expect(pedidas.length).toBeGreaterThan(0);
    for (const c of pedidas) {
      for (const col of ["carrera_id", "participa", "dias_afinamiento", "dias_transicion", "tipo_transicion"]) {
        expect(c).toContain(col);
      }
      expect(c).toMatch(/carreras \( dias_afinamiento, dias_transicion, tipo_transicion \)/);
    }
  });
});

describe("leerCarrerasEfectivasDeVarios — tres consultas para todos", () => {
  it("cada atleta con las de su grupo ∪ las suyas; un atleta sin grupo, solo las suyas", async () => {
    const supabase = mock({
      athlete_group_members: () => ({ data: [PERTENENCIA], error: null }),
      athlete_goal_events: (f) =>
        f.some(([c]) => c === "group_id")
          ? { data: [LIGA, COPA], error: null }
          : { data: [AVILES, { ...AVILES, id: "pana", athlete_id: "ana" }], error: null },
    });
    const r = await leerCarrerasEfectivasDeVarios(supabase, ["javi", "ana"], "id, name");
    expect((r.porAtleta.get("javi") ?? []).map((e) => e.id)).toEqual(["gl", "pa", "gc"]);
    expect((r.porAtleta.get("ana") ?? []).map((e) => e.id)).toEqual(["pana"]);
  });
});
