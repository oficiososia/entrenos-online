import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { mandarAMiReloj, type DependenciasMandar } from "./mandar-a-mi-reloj";
import { externalIdOf, type IcuEvent } from "./icu-payload";
import { LesionesIlegibles } from "./eventos-de-la-semana";

/**
 * La orquestación de «Mandar a mi reloj» con una base y un intervals.icu de
 * mentira: que solo mande lo SUYO, que no duplique lo que ya estaba, y qué ve
 * el atleta ante cada error de intervals.icu.
 */

const YO = "atleta-yo";
const OTRO = "atleta-otro";

type Fila = Record<string, unknown>;

/** Un cliente con las tablas en memoria; `.in()` y `.gte/.lte` filtran de verdad. */
function baseFalsa(tablas: Record<string, Fila[]>, fallos: Record<string, boolean> = {}): SupabaseClient {
  return {
    from(tabla: string) {
      let filas = [...(tablas[tabla] ?? [])];
      const b = {
        select: () => b,
        in: (col: string, vals: unknown[]) => ((filas = filas.filter((f) => vals.includes(f[col]))), b),
        gte: (col: string, v: string) => ((filas = filas.filter((f) => String(f[col]) >= v)), b),
        lte: (col: string, v: string) => ((filas = filas.filter((f) => String(f[col]) <= v)), b),
        then: (res: (r: { data: Fila[] | null; error: { message: string } | null }) => unknown) =>
          res(fallos[tabla] ? { data: null, error: { message: "timeout" } } : { data: filas, error: null }),
      };
      return b;
    },
  } as unknown as SupabaseClient;
}

const TABLAS: Record<string, Fila[]> = {
  workout_assignments: [
    { id: "a1", microcycle_id: "mc1", scheduled_date: "2026-10-26", group_slot_id: null },
    { id: "a2", microcycle_id: "mc1", scheduled_date: "2026-10-27", group_slot_id: null },
    // De un atleta suyo si la cuenta también es de entrenador: NUNCA se manda.
    { id: "x1", microcycle_id: "mcX", scheduled_date: "2026-10-26", group_slot_id: null },
  ],
  microcycles: [
    { id: "mc1", mesocycle_id: "m1" },
    { id: "mcX", mesocycle_id: "mX" },
  ],
  mesocycles: [
    { id: "m1", periodization_id: "p1", phase_id: 1 },
    { id: "mX", periodization_id: "pX", phase_id: 1 },
  ],
  periodizations: [
    { id: "p1", athlete_id: YO },
    { id: "pX", athlete_id: OTRO },
  ],
  training_phases: [{ id: 1, name: "Base" }],
  group_plan_slots: [],
};

function evento(id: string, descripcion = "texto"): IcuEvent {
  return {
    category: "WORKOUT",
    external_id: externalIdOf(id),
    start_date_local: "2026-10-26T00:00:00",
    type: "Run",
    name: `Sesión ${id}`,
    description: descripcion,
  };
}

function deps(over: Partial<DependenciasMandar> = {}): Required<DependenciasMandar> {
  return {
    leerAsignaciones: vi.fn(async (_plan: string, _mesos: readonly string[], opts?: { soloSemanas?: readonly string[] }) => ({
      semanas: (opts?.soloSemanas ?? []).map((id) => ({
        id,
        mesocycle_id: id === "mc1" ? "m1" : "mX",
        week_start: "2026-10-26",
        notes: null,
        target_tss: null,
        assignments: TABLAS.workout_assignments.filter((a) => a.microcycle_id === id),
      })),
      dataIssues: [],
    })) as unknown as Required<DependenciasMandar>["leerAsignaciones"],
    componer: vi.fn(async (_s: unknown, asignaciones: readonly { id: string }[]) => ({
      events: asignaciones.map((a) => evento(a.id)),
      fallidas: {},
    })) as unknown as Required<DependenciasMandar>["componer"],
    estadoDelEnlace: vi.fn(async () => ({ icuAthleteId: "i1", readError: false })) as unknown as Required<DependenciasMandar>["estadoDelEnlace"],
    credencial: vi.fn(async () => ({ credential: { kind: "coach-key", apiKey: "k" }, source: "coach-key" })) as unknown as Required<DependenciasMandar>["credencial"],
    leerEventos: vi.fn(async () => ({ ok: true, eventos: [] })) as unknown as Required<DependenciasMandar>["leerEventos"],
    publicar: vi.fn(async (i: { events: readonly IcuEvent[] }) => ({ ok: true, published: i.events.length })) as unknown as Required<DependenciasMandar>["publicar"],
    // Por defecto la lectura de plataformas falla: la respuesta no lleva `reloj`.
    plataformas: vi.fn(async () => ({ ok: false, resultado: "error" })) as unknown as Required<DependenciasMandar>["plataformas"],
    ...over,
  } as Required<DependenciasMandar>;
}

describe("mandarAMiReloj — propiedad", () => {
  it("solo manda las asignaciones de SUS planes, aunque la RLS deje ver otras", async () => {
    const d = deps();
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "enviado", enviadas: 2 });
    const mandados = vi.mocked(d.publicar).mock.calls[0][0].events.map((e) => e.external_id);
    expect(mandados).toEqual([externalIdOf("a1"), externalIdOf("a2")]);
    // La semana ajena ni se lee.
    expect(vi.mocked(d.leerAsignaciones).mock.calls[0][2]?.soloSemanas).toEqual(["mc1"]);
  });

  it("sin nada suyo en el rango, «nada» y sin tocar intervals.icu", async () => {
    const d = deps();
    const r = await mandarAMiReloj(baseFalsa(TABLAS), "nadie", "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "nada" });
    expect(d.leerEventos).not.toHaveBeenCalled();
    expect(d.publicar).not.toHaveBeenCalled();
  });

  it("solo los días pedidos", async () => {
    const d = deps();
    await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-27", "2026-10-27", d);
    expect(vi.mocked(d.publicar).mock.calls[0][0].events.map((e) => e.external_id)).toEqual([externalIdOf("a2")]);
  });
});

describe("mandarAMiReloj — idempotencia", () => {
  it("lo que ya está igual no se vuelve a mandar («ya estaba»)", async () => {
    const d = deps({
      leerEventos: vi.fn(async () => ({
        ok: true as const,
        eventos: [evento("a1"), evento("a2")].map((e) => ({ external_id: e.external_id, name: e.name, description: e.description })),
      })),
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "ya-estaba", yaEstaban: 2 });
    expect(d.publicar).not.toHaveBeenCalled();
  });

  it("si una cambió, solo se actualiza esa", async () => {
    const d = deps({
      leerEventos: vi.fn(async () => ({
        ok: true as const,
        eventos: [
          { external_id: externalIdOf("a1"), name: "Sesión a1", description: "texto" },
          { external_id: externalIdOf("a2"), name: "Sesión a2", description: "lo de antes" },
        ],
      })),
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "enviado", enviadas: 1, yaEstaban: 1 });
    expect(vi.mocked(d.publicar).mock.calls[0][0].events.map((e) => e.external_id)).toEqual([externalIdOf("a2")]);
  });
});

describe("mandarAMiReloj — errores", () => {
  it("sin id de intervals.icu o sin credencial, «sin-icu»", async () => {
    const sinId = deps({ estadoDelEnlace: vi.fn(async () => ({ icuAthleteId: null, readError: false })) as never });
    expect((await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-10-27", sinId)).resultado).toBe("sin-icu");
    const sinCred = deps({ credencial: vi.fn(async () => ({ credential: null, source: "none" as const })) });
    expect((await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-10-27", sinCred)).resultado).toBe("sin-icu");
  });

  it("403 con la clave del entrenador: no le ha aceptado", async () => {
    const d = deps({ leerEventos: vi.fn(async () => ({ ok: false as const, reason: "http-error" as const, message: "x", status: 403 })) });
    expect((await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-10-27", d)).resultado).toBe("no-aceptado");
    expect(d.publicar).not.toHaveBeenCalled();
  });

  it("401 con su token al publicar: volver a conectar", async () => {
    const d = deps({
      credencial: vi.fn(async () => ({ credential: { kind: "athlete-token" as const, accessToken: "t" }, source: "athlete-token" as const })),
      publicar: vi.fn(async () => ({ ok: false as const, reason: "http-error" as const, message: "x", status: 401 })),
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-10-27", d);
    expect(r.resultado).toBe("sin-icu");
    expect(r.fallidas).toBe(2);
  });

  it("429 de intervals.icu: limitado", async () => {
    const d = deps({ publicar: vi.fn(async () => ({ ok: false as const, reason: "rate-limited" as const, message: "x", retryAfterSeconds: 60 })) });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-10-27", d);
    expect(r).toMatchObject({ resultado: "limitado", reintentarEnS: 60 });
  });

  it("un fallo de la base es «error», nunca «nada»", async () => {
    const r = await mandarAMiReloj(baseFalsa(TABLAS, { periodizations: true }), YO, "2026-10-26", "2026-10-27", deps());
    expect(r.resultado).toBe("error");
  });

  it("una fila de hueco de grupo cuyo hueco no se puede leer no se manda (saldría distinta)", async () => {
    const tablas = {
      ...TABLAS,
      workout_assignments: TABLAS.workout_assignments.map((a) => (a.id === "a2" ? { ...a, group_slot_id: "slot-1" } : a)),
    };
    const d = deps();
    const r = await mandarAMiReloj(baseFalsa(tablas), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "enviado", enviadas: 1, fallidas: 1 });
    expect(vi.mocked(d.publicar).mock.calls[0][0].events.map((e) => e.external_id)).toEqual([externalIdOf("a1")]);
  });

  it("compone con SUS lesiones leídas como atleta (la bici «En rodillo»)", async () => {
    const d = deps();
    await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(vi.mocked(d.componer).mock.calls[0][3]).toEqual({ athleteId: YO, quien: "atleta" });
  });

  it("si no se pueden leer sus lesiones, error y nada a intervals.icu", async () => {
    const d = deps({
      componer: vi.fn(async () => {
        throw new LesionesIlegibles();
      }) as never,
    });
    expect(await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d)).toEqual({ resultado: "error" });
    expect(d.publicar).not.toHaveBeenCalled();
  });

  it("si no se pudo componer ninguna, error con las fallidas", async () => {
    const d = deps({
      componer: vi.fn(async (_s: unknown, asignaciones: readonly { id: string }[]) => ({
        events: [],
        fallidas: Object.fromEntries(asignaciones.map((a) => [a.id, { estado: "error" as const, motivo: "x" }])),
      })) as never,
    });
    expect(await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d)).toEqual({ resultado: "error", fallidas: 2 });
  });
});

describe("mandarAMiReloj — ¿le llega al reloj?", () => {
  it("tras mandar, dice si su reloj recibe entrenos (Garmin solo para actividades)", async () => {
    const d = deps({
      plataformas: vi.fn(async () => ({ ok: true, reloj: "garmin-sin-entrenos", checkedAt: "x" })) as unknown as Required<DependenciasMandar>["plataformas"],
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "enviado", enviadas: 2, reloj: "garmin-sin-entrenos" });
    expect(d.plataformas).toHaveBeenCalledWith(expect.anything(), YO);
  });

  it("también cuando ya estaba", async () => {
    const d = deps({
      leerEventos: vi.fn(async () => ({ ok: true, eventos: [evento("a1"), evento("a2")] })) as unknown as Required<DependenciasMandar>["leerEventos"],
      plataformas: vi.fn(async () => ({ ok: true, reloj: "recibe", checkedAt: "x" })) as unknown as Required<DependenciasMandar>["plataformas"],
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r.resultado).toBe("ya-estaba");
    expect(r.reloj).toBe("recibe");
  });

  it("si la lectura lanza, se manda igual y no se dice nada del reloj", async () => {
    const d = deps({
      plataformas: vi.fn(async () => {
        throw new Error("red");
      }) as unknown as Required<DependenciasMandar>["plataformas"],
    });
    const r = await mandarAMiReloj(baseFalsa(TABLAS), YO, "2026-10-26", "2026-11-01", d);
    expect(r).toEqual({ resultado: "enviado", enviadas: 2 });
  });

  it("sin nada que mandar no se gasta la lectura", async () => {
    const d = deps();
    await mandarAMiReloj(baseFalsa(TABLAS), "nadie", "2026-10-26", "2026-11-01", d);
    expect(d.plataformas).not.toHaveBeenCalled();
  });
});
