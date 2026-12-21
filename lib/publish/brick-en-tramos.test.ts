/**
 * Los BRICKS al reloj (P2-6, 21-dic): una sesión-transición sale como un evento
 * por tramo el mismo día (`eo-<id>-t1`, `-t2`…), cada uno con su deporte y sus
 * pasos; una sesión normal, exactamente como antes. Aquí no se publica nada.
 */
import { describe, expect, it } from "vitest";

import { tramosDelBrick, transicionDeLaSesion, type BrickDeSegmento } from "@/lib/publish/brick-en-tramos";
import {
  asignacionDeExternalId,
  externalIdOf,
  weekToIcuEvents,
  type OpcionesDeEvento,
} from "@/lib/publish/icu-payload";
import { estadosPorAsignacion } from "@/lib/publish/estado-en-icu";
import { SEPARADOR } from "@/lib/publish/fichero-entreno";
import { medirNotacion, medirNotacionEntera } from "@/lib/publish/medir-notacion";
import type { AssignmentRow, SessionSegmentSummary, SessionSummary } from "@/lib/periodization/queries";

const ID = "3f1c2a4e-9b7d-4c1e-8f00-1a2b3c4d5e6f";

function seg(id: string, position: number, kind: SessionSegmentSummary["segment_kind"], disc: string, texto: string): SessionSegmentSummary {
  return {
    id,
    position,
    segment_kind: kind,
    workout: null,
    custom_description: texto,
    duration_seconds: null,
    volume_meters: null,
    notes: null,
    discipline_code: disc,
  };
}

/** La transición de la pestaña «Transición»: 20' Z1 bici, 3 × (10' Z3 bici + 2000 Z3 carrera), 10' Z1 carrera. */
const SESION: SessionSummary = {
  id: "ses-brick",
  name: "Transición Bici→Carrera ×3",
  notes: null,
  total_duration_estimate_s: null,
  discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
  segments: [
    seg("s1", 1, "warmup", "ciclismo", "20' Z1"),
    seg("s2", 2, "transition", "ciclismo", "10' Z3"),
    seg("s3", 3, "transition", "carrera", "2000 Z3"),
    seg("s4", 4, "cooldown", "carrera", "10' Z1"),
  ],
};

const BRICKS = new Map<string, BrickDeSegmento>([
  ["s1", { grupo: null, vueltas: null, descansoS: null }],
  ["s2", { grupo: 1, vueltas: 3, descansoS: 180 }],
  ["s3", { grupo: 1, vueltas: 3, descansoS: 180 }],
  ["s4", { grupo: null, vueltas: null, descansoS: null }],
]);

function asignacion(id: string, session: SessionSummary | null, workout: unknown = null): AssignmentRow {
  return {
    id,
    microcycle_id: "mc-1",
    scheduled_date: "2027-01-10",
    scheduled_time: null,
    workout_id: null,
    session_id: session?.id ?? null,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    session,
    workout,
  } as unknown as AssignmentRow;
}

const SERVIDOR: OpcionesDeEvento = { medir: medirNotacion, medirEntera: medirNotacionEntera, bricks: BRICKS };

describe("transicionDeLaSesion / tramosDelBrick", () => {
  it("reconstruye el brick con sus vueltas y lo parte igual que la ventana de la biblioteca", () => {
    const tramos = tramosDelBrick(SESION, BRICKS)!;
    expect(tramos.map((t) => t.disciplina)).toEqual(["ciclismo", "carrera", "ciclismo", "carrera", "ciclismo", "carrera"]);
    expect(tramos[0]!.texto).toBe("20' Z1 + 10' Z3");
    expect(tramos[2]!.texto).toMatch(/^3.*descanso \+ 10' Z3$/);
    expect(tramos[5]!.texto).toBe("2000 Z3 + 10' Z1");
  });

  it("una sesión de una sola disciplina no es un brick", () => {
    const mono: SessionSummary = { ...SESION, segments: SESION.segments.map((s) => ({ ...s, discipline_code: null })) };
    expect(transicionDeLaSesion(mono, BRICKS)).toBeNull();
  });

  it("sin columnas de brick (migración sin aplicar o sin leer) no se parte", () => {
    expect(transicionDeLaSesion(SESION, undefined)).toBeNull();
    expect(transicionDeLaSesion(SESION, new Map())).toBeNull();
  });

  it("un tramo sin texto: no se parte (no se inventa)", () => {
    const hueco = { ...SESION, segments: SESION.segments.map((s) => (s.id === "s3" ? { ...s, custom_description: " " } : s)) };
    expect(transicionDeLaSesion(hueco, BRICKS)).toBeNull();
  });
});

describe("weekToIcuEvents con un brick", () => {
  it("un evento por tramo, el mismo día, con `eo-<id>-tN`, su deporte y sus pasos", () => {
    const ev = weekToIcuEvents([asignacion(ID, SESION)], null, SERVIDOR);
    expect(ev.map((e) => e.external_id)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `eo-${ID}-t${n}`));
    expect(ev.map((e) => e.type)).toEqual(["Ride", "Run", "Ride", "Run", "Ride", "Run"]);
    expect(new Set(ev.map((e) => e.start_date_local))).toEqual(new Set(["2027-01-10T00:00:00"]));
    expect(ev[1]!.name).toMatch(/· Tramo 2 · Carrera$/);
    // Su texto arriba y, debajo del separador, los pasos del tramo.
    expect(ev[0]!.description!.startsWith("20' Z1 + 10' Z3")).toBe(true);
    expect(ev[0]!.description).toContain(SEPARADOR);
    expect(ev[0]!.moving_time).toBe(30 * 60);
  });

  it("la bici de un día «solo rodillo» va indoor; la carrera no", () => {
    const ev = weekToIcuEvents([asignacion(ID, SESION)], null, { ...SERVIDOR, biciEnRodillo: new Set(["2027-01-10"]) });
    expect(ev[0]!.indoor).toBe(true);
    expect(ev[1]!.indoor).toBeUndefined();
  });

  it("sin el lector estricto, sale con su texto y sin pasos (corto, nunca miente)", () => {
    const ev = weekToIcuEvents([asignacion(ID, SESION)], null, { bricks: BRICKS });
    expect(ev).toHaveLength(6);
    expect(ev[0]!.description).toBe("20' Z1 + 10' Z3");
    expect(ev[0]!.moving_time).toBeUndefined();
  });

  it("una sesión normal sale igual que antes: un evento, `eo-<id>`", () => {
    const mono: SessionSummary = {
      ...SESION,
      id: "ses-mono",
      segments: [seg("m1", 1, "main", "ciclismo", "1h Z2")],
    };
    const con = weekToIcuEvents([asignacion(ID, mono)], null, SERVIDOR);
    const sin = weekToIcuEvents([asignacion(ID, mono)], null, { medir: medirNotacion, medirEntera: medirNotacionEntera });
    expect(con).toEqual(sin);
    expect(con.map((e) => e.external_id)).toEqual([externalIdOf(ID)]);
  });

  it("el brick sin sus columnas leídas sale como hoy (un evento)", () => {
    const ev = weekToIcuEvents([asignacion(ID, SESION)], null, { medir: medirNotacion, medirEntera: medirNotacionEntera });
    expect(ev.map((e) => e.external_id)).toEqual([externalIdOf(ID)]);
  });
});

describe("ids y estados", () => {
  it("asignacionDeExternalId lee los dos formatos y deja fuera lo ajeno", () => {
    expect(asignacionDeExternalId(`eo-${ID}`)).toEqual({ assignmentId: ID, tramo: null });
    expect(asignacionDeExternalId(`eo-${ID}-t12`)).toEqual({ assignmentId: ID, tramo: 12 });
    expect(asignacionDeExternalId("zwift-123")).toBeNull();
    expect(asignacionDeExternalId(null)).toBeNull();
  });

  it("los tramos de un brick se juntan en su sesión, con el peor estado", () => {
    const r = estadosPorAsignacion([
      [`eo-${ID}-t1`, { estado: "publicada" }],
      [`eo-${ID}-t2`, { estado: "error", motivo: "Garmin: no" }],
      [`eo-${ID}-t3`, { estado: "pendiente" }],
      ["eo-otra", { estado: "cambiada" }],
    ]);
    expect(r).toEqual({ [ID]: { estado: "error", motivo: "Garmin: no" }, otra: { estado: "cambiada" } });
  });
});
