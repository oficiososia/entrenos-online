/**
 * La carga del plan (`carga-del-plan.ts`): lo puesto en TSS y horas por día,
 * con la cuenta única decidiendo qué cuenta, y por semana ISO lo puesto MÁS la
 * estimación del mapa para las horas que aún no están puestas, diciendo de
 * dónde sale.
 */
import { describe, expect, it } from "vitest";

import { estimatePlannedTss } from "@/lib/strava/metrics";
import {
  cargaColocada,
  cargaDiariaDelPlan,
  esEstimada,
  medidaDeCarga,
  tssDeAsignacion,
  tssDeTramo,
  type AsignacionConCarga,
  type EstimacionDelDia,
} from "./carga-del-plan";
import { computeZoneWeightedTss } from "./target-tss";
import type { AssignmentRow, SessionSegmentSummary, WorkoutSummary } from "./queries";

let n = 1;

const UNA_HORA_Z2 = { version: 1, steps: [{ type: "interval", duration_s: 3600, target: { zone: "Z2" } }] };
const MEDIA_Z4 = { version: 1, steps: [{ type: "interval", duration_s: 1800, target: { zone: "Z4" } }] };

function entreno(disc: string, estructura: unknown, bloque: { zona?: string; segundos?: number | null } = {}): WorkoutSummary {
  const id = n++;
  return {
    id,
    description: `entreno ${id}`,
    structure: estructura,
    block: {
      id,
      disc_code: disc,
      zone_code: bloque.zona ?? "Z2",
      target_duration_seconds: bloque.segundos ?? null,
      target_volume_meters: null,
    },
  } as unknown as WorkoutSummary;
}

function asignacion(parcial: Partial<AssignmentRow>): AsignacionConCarga {
  return {
    id: `a-${n++}`,
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-19",
    status: "planned",
    workout: null,
    session: null,
    custom_description: null,
    planned_tss: null,
    ...parcial,
  } as AssignmentRow;
}

const SIN_UMBRALES = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };
const tssDe = (estructura: unknown, disc: "natacion" | "ciclismo" | "carrera") =>
  estimatePlannedTss(estructura as never, disc, SIN_UMBRALES)!;

describe("tssDeAsignacion — el TSS de UNA sesión puesta", () => {
  it("manda `planned_tss`; sin él, la estimación por su estructura (la del PMC del análisis)", () => {
    const bici = entreno("ciclismo", UNA_HORA_Z2);
    expect(tssDeAsignacion(asignacion({ workout: bici, planned_tss: 88 }))).toBe(88);
    expect(tssDeAsignacion(asignacion({ workout: bici }))).toBe(tssDe(UNA_HORA_Z2, "ciclismo"));
  });

  it("sin estructura pero con duración y zona: la cuenta de duración × zona del mapa (horas × IF² × 100)", () => {
    // 1 h en Z4 de bloque, sin `structure`: antes «sin TSS» (y la semana caía a la estimación entera).
    const a = asignacion({ workout: entreno("carrera", null, { zona: "Z4", segundos: 3600 }) });
    expect(tssDeAsignacion(a)).toBe(computeZoneWeightedTss(1, [{ zone_code: "Z4", target_pct: 100 }]));
    expect(tssDeTramo({ code: "carrera", segundos: 3600, estructura: null, zona: "Z4" })).toBe(77);
    // La duración del PLAN manda sobre la del bloque (la cuenta única).
    const delPlan = asignacion({ planned_duration_s: 1800, workout: entreno("carrera", null, { zona: "Z4", segundos: 3600 }) });
    expect(medidaDeCarga(delPlan)).toEqual({ tss: computeZoneWeightedTss(0.5, [{ zone_code: "Z4", target_pct: 100 }]), horas: 0.5 });
  });

  it("las propuestas de IA pendientes o rechazadas NO cuentan (la cuenta única: `estaPuesta`)", () => {
    const bici = entreno("ciclismo", UNA_HORA_Z2);
    expect(tssDeAsignacion(asignacion({ workout: bici, generated_status: "pending" }))).toBeUndefined();
    expect(tssDeAsignacion(asignacion({ workout: bici, generated_status: "rejected" }))).toBeUndefined();
    expect(tssDeAsignacion(asignacion({ workout: bici, generated_status: "accepted" }))).toBe(tssDe(UNA_HORA_Z2, "ciclismo"));
  });

  it("la fuerza no suma TSS; una sesión de resistencia sin nada que estimar es «sin TSS», no cero", () => {
    expect(tssDeAsignacion(asignacion({ workout: entreno("gimnasio", null) }))).toBeUndefined();
    expect(tssDeAsignacion(asignacion({ workout: entreno("carrera", null) }))).toBeNull();
  });

  it("un brick suma cada segmento con SU disciplina y su estructura", () => {
    const seg = (disc: string, w: WorkoutSummary): SessionSegmentSummary =>
      ({
        id: `s-${n++}`,
        position: n,
        segment_kind: "main",
        workout: w,
        custom_description: null,
        duration_seconds: null,
        volume_meters: null,
        notes: null,
        discipline_code: disc,
      }) as SessionSegmentSummary;
    const a = asignacion({
      session: {
        id: "ses",
        name: "Brick",
        notes: null,
        total_duration_estimate_s: null,
        discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
        segments: [seg("ciclismo", entreno("ciclismo", UNA_HORA_Z2)), seg("carrera", entreno("carrera", MEDIA_Z4))],
      } as unknown as AssignmentRow["session"],
    });
    // Los segmentos EFECTIVOS (`assignmentEffectiveSegments`): sin calentamiento
    // propio entra la rampa automática, que también suma su poco.
    const dosTramos = tssDe(UNA_HORA_Z2, "ciclismo") + tssDe(MEDIA_Z4, "carrera");
    expect(tssDeAsignacion(a)).toBeGreaterThanOrEqual(dosTramos);
    expect(tssDeAsignacion(a)).toBeLessThan(dosTramos + 5);
  });
});

describe("cargaColocada — lo puesto, en su día, con sus horas", () => {
  it("suma por día y cuenta por semana las sesiones con y sin TSS, y las horas de las que lo tienen", () => {
    const c = cargaColocada([
      asignacion({ scheduled_date: "2026-10-19", workout: entreno("ciclismo", UNA_HORA_Z2, { segundos: 3600 }) }),
      asignacion({ scheduled_date: "2026-10-19", workout: entreno("natacion", null), planned_tss: 30 }),
      asignacion({ scheduled_date: "2026-10-21", workout: entreno("carrera", null) }),
      asignacion({ scheduled_date: "2026-10-22", workout: entreno("carrera", MEDIA_Z4), generated_status: "pending" }),
    ]);
    expect(c.porDia).toEqual({ "2026-10-19": tssDe(UNA_HORA_Z2, "ciclismo") + 30 });
    // El nado de 30 TSS no tiene duración guardada: cuenta su TSS pero no descuenta horas.
    expect(c.porSemana).toEqual({ "2026-10-19": { conTss: 2, sinTss: 1, horas: 1 } });
  });

  it("acota a la ventana pedida", () => {
    const c = cargaColocada(
      [
        asignacion({ scheduled_date: "2026-10-18", workout: entreno("ciclismo", null), planned_tss: 50 }),
        asignacion({ scheduled_date: "2026-10-19", workout: entreno("ciclismo", null), planned_tss: 60 }),
      ],
      { desde: "2026-10-19", hasta: "2026-10-25" },
    );
    expect(c.porDia).toEqual({ "2026-10-19": 60 });
  });
});

describe("cargaDiariaDelPlan — lo puesto + la estimación de las horas que faltan", () => {
  // La estimación del mapa: 70 TSS y 1 h todos los días de dos semanas (7 h/semana).
  const estimacion = new Map<string, EstimacionDelDia>(
    Array.from({ length: 14 }, (_, i) => [new Date(Date.UTC(2026, 9, 19 + i)).toISOString().slice(0, 10), { tss: 70, horas: 1 }] as const),
  );
  const bici = (fecha: string, tss: number, segundos: number | null) =>
    asignacion({ scheduled_date: fecha, workout: entreno("ciclismo", null, { segundos }), planned_tss: tss });

  it("media semana puesta: lo puesto en su día + la estimación × (1 − horas puestas / horas de la semana); «mixta»", () => {
    // 3,5 h puestas de 7: la estimación de cada día queda a la mitad.
    const colocada = cargaColocada([bici("2026-10-21", 120, 3.5 * 3600)]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-11-01" });
    expect(c.porDia.get("2026-10-19")).toBeCloseTo(35);
    expect(c.porDia.get("2026-10-21")).toBeCloseTo(120 + 35);
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "mixta", tss: 120 + 7 * 35, estimado: 7 * 35 });
    expect(esEstimada(c.semanas.get("2026-10-19")!.fuente)).toBe(true);
    // La semana sin nada puesto, la estimación entera.
    expect(c.semanas.get("2026-10-26")).toEqual({ fuente: "estimación", tss: 490, estimado: 490 });
  });

  it("la semana con TODAS sus horas puestas (y con TSS) es «sesiones»: sin «≈», solo lo puesto", () => {
    const colocada = cargaColocada([bici("2026-10-20", 200, 4 * 3600), bici("2026-10-23", 150, 3 * 3600)]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "sesiones", tss: 350, estimado: 0 });
    expect(esEstimada("sesiones")).toBe(false);
    expect(c.porDia.get("2026-10-19")).toBeUndefined();
    expect(c.porDia.get("2026-10-20")).toBe(200);
  });

  it("una sesión puesta sin duración guardada no descuenta horas: la estimación entera, y «≈»", () => {
    const colocada = cargaColocada([bici("2026-10-21", 120, null)]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "mixta", tss: 120 + 490, estimado: 490 });
  });

  it("sesiones sin TSS: la semana sigue siendo «estimación» (sin medir no es cero)", () => {
    const colocada = cargaColocada([asignacion({ scheduled_date: "2026-10-21", workout: entreno("carrera", null) })]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "estimación", tss: 490, estimado: 490 });
  });

  it("solo una propuesta de IA sin aceptar: la semana no tiene nada puesto", () => {
    const colocada = cargaColocada([
      asignacion({ scheduled_date: "2026-10-21", workout: entreno("ciclismo", null), planned_tss: 300, generated_status: "pending" }),
    ]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")!.fuente).toBe("estimación");
  });

  it("días sin estimación ni nada puesto (el hueco hasta el plan): descanso SUPUESTO, la semana sale «≈»", () => {
    const c = cargaDiariaDelPlan({ colocada: null, estimacion: new Map(), desde: "2026-10-16", hasta: "2026-10-18" });
    expect(c.porDia.size).toBe(0);
    expect(c.semanas.get("2026-10-12")).toEqual({ fuente: "estimación", tss: 0, estimado: 0 });
  });

  it("sin nada puesto (un borrador) es la estimación entera; una ventana al revés, nada", () => {
    const c = cargaDiariaDelPlan({ colocada: null, estimacion, desde: "2026-10-19", hasta: "2026-11-01" });
    expect([...c.semanas.values()].every((s) => s.fuente === "estimación")).toBe(true);
    expect(c.porDia.size).toBe(14);
    expect(cargaDiariaDelPlan({ colocada: null, estimacion, desde: "2026-11-01", hasta: "2026-10-19" }).porDia.size).toBe(0);
  });
});
