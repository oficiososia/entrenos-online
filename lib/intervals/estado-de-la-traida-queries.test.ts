// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { leerImportacion } from "./estado-de-la-traida-queries";

/** La lectura: solo los del entrenador, con la migración y sin ella. */

const HOY = "2026-12-28";
const ANA = "11111111-0000-4000-8000-000000000000";
const LUIS = "22222222-0000-4000-8000-000000000000";
const MARTA = "33333333-0000-4000-8000-000000000000";
const FICHAS = [
  { id: ANA, first_name: "Ana", last_name: "García", intervals_icu_athlete_id: "i1" },
  { id: LUIS, first_name: "Luis", last_name: null, intervals_icu_athlete_id: "i2" },
  { id: MARTA, first_name: "Marta", last_name: "Gil", intervals_icu_athlete_id: null },
];
const FALTA = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };

type R = { data: unknown; error: { code?: string; message: string } | null };
function cliente(o: { rpc: Record<string, (args: Record<string, unknown>) => R>; tablas: Record<string, R> }) {
  const filtros: Array<[string, string, unknown]> = [];
  const llamadas: string[] = [];
  return {
    filtros,
    llamadas,
    rpc: async (fn: string, args: Record<string, unknown> = {}) => (llamadas.push(fn), o.rpc[fn]?.(args) ?? FALTA),
    from(tabla: string) {
      llamadas.push(tabla);
      const r = o.tablas[tabla] ?? { data: [], error: null };
      const b: Record<string, unknown> = { then: (ok: (v: R) => unknown) => Promise.resolve(r).then(ok) };
      for (const m of ["select", "eq", "in", "gte", "or", "order", "limit", "range"]) {
        b[m] = (c: string, v: unknown) => (["eq", "in"].includes(m) && filtros.push([tabla, c, v]), b);
      }
      return b;
    },
  };
}
const fila = (athlete_id: string, o: Record<string, unknown> = {}) => ({
  athlete_id,
  tiene_permiso: true,
  resultado: "nada_nuevo",
  comprobado_en: "2026-12-28T05:39:00Z",
  desde: "2026-10-01T05:39:00Z",
  funciona_desde: "2026-10-01T05:39:00Z",
  ultima_ok_en: "2026-12-28T05:39:00Z",
  ultima_actividad: "2026-12-27T08:00:00+00:00",
  ...o,
});

beforeEach(() => {
  vi.stubEnv("INTERVALS_ICU_CLIENT_ID", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("leerImportacion", () => {
  it("con la migración: los suyos, activos y no de prueba; quien va al día no cuesta más lecturas", async () => {
    const c = cliente({ rpc: { icu_estado_de_mis_atletas: () => ({ data: [fila(ANA), fila(LUIS, { tiene_permiso: false })], error: null }) }, tablas: { athletes: { data: FICHAS, error: null } } });
    const r = (await leerImportacion(c as never, "coach-1", HOY))!;
    expect(r.estados.map((e) => [e.nombre, e.situacion, e.ultimaActividad])).toEqual([
      ["Luis", "sin_permiso", "2026-12-27"],
      ["Ana García", "al_dia", "2026-12-27"],
    ]);
    expect(r.sinEnlazar).toEqual(["Marta Gil"]);
    expect(r.registroHecho).toBe(true);
    expect(c.filtros).toEqual([["athletes", "coach_id", "coach-1"], ["athletes", "is_active", true], ["athletes", "is_test", false]]);
    expect(c.llamadas.sort()).toEqual(["athletes", "icu_estado_de_mis_atletas"]);
  });

  it("un atleta que no está en su lista no sale aunque la base lo devolviera", async () => {
    const c = cliente({ rpc: { icu_estado_de_mis_atletas: () => ({ data: [fila("99999999-0000-4000-8000-000000000000", { tiene_permiso: false })], error: null }) }, tablas: { athletes: { data: FICHAS, error: null } } });
    expect((await leerImportacion(c as never, "coach-1", HOY))!.estados).toEqual([]);
  });

  it("callado con entrenos marcados por él: se lee su costumbre y sale «no llega»", async () => {
    const hecha = (d: string) => ({ scheduled_date: d, microcycles: { mesocycles: { periodizations: { athlete_id: ANA } } } });
    const c = cliente({
      rpc: { icu_estado_de_mis_atletas: () => ({ data: [fila(ANA, { ultima_actividad: "2026-12-18T08:00:00+00:00" })], error: null }) },
      tablas: {
        athletes: { data: FICHAS, error: null },
        intervals_activities: { data: [{ athlete_id: ANA, start_date_local: "2026-12-18T08:00:00+00:00", source: "GARMIN_CONNECT" }, { athlete_id: ANA, start_date_local: "2026-12-22T08:00:00+00:00", source: "NEXO_FIT" }], error: null },
        workout_assignments: { data: [hecha("2026-12-24")], error: null },
      },
    });
    expect((await leerImportacion(c as never, "coach-1", HOY))!.estados[0]).toMatchObject({ situacion: "no_llega", desde: "2026-12-18" });
    expect(c.filtros).toContainEqual(["workout_assignments", "completed_by", "athlete"]);
  });

  it("si la costumbre no se puede leer, no se avisa a ciegas", async () => {
    const c = cliente({
      rpc: { icu_estado_de_mis_atletas: () => ({ data: [fila(ANA, { ultima_actividad: "2026-12-18T08:00:00+00:00" })], error: null }) },
      tablas: { athletes: { data: FICHAS, error: null }, workout_assignments: { data: null, error: { message: "caída" } } },
    });
    expect((await leerImportacion(c as never, "coach-1", HOY))!.estados[0]!.situacion).toBe("callado");
  });

  it("SIN la migración: el permiso sale de `icu_status`, y nadie tiene registro", async () => {
    const c = cliente({
      rpc: { icu_status: () => ({ data: [{ has_token: false }], error: null }) },
      tablas: { athletes: { data: FICHAS, error: null }, intervals_activities: { data: [{ start_date_local: "2026-12-20T08:00:00+00:00" }], error: null } },
    });
    const r = (await leerImportacion(c as never, "coach-1", HOY))!;
    expect(r.estados.map((e) => [e.situacion, e.ultimaActividad])).toEqual([["sin_permiso", "2026-12-20"], ["sin_permiso", "2026-12-20"]]);
    expect(r.registroHecho).toBe(false);
  });

  it("si no se puede leer, `null` (nunca «todo bien»)", async () => {
    const roto = { data: null, error: { code: "57014", message: "timeout" } };
    expect(await leerImportacion(cliente({ rpc: { icu_estado_de_mis_atletas: () => roto }, tablas: { athletes: { data: FICHAS, error: null } } }) as never, "c", HOY)).toBeNull();
    expect(await leerImportacion(cliente({ rpc: {}, tablas: { athletes: roto } }) as never, "c", HOY)).toBeNull();
    expect(await leerImportacion(cliente({ rpc: { icu_status: () => roto }, tablas: { athletes: { data: FICHAS, error: null } } }) as never, "c", HOY)).toBeNull();
  });
});
