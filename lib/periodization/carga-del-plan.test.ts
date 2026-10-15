/**
 * La carga del plan (`carga-del-plan.ts`): lo puesto en TSS por día, con la
 * cuenta única decidiendo qué cuenta, y por semana ISO lo puesto o la
 * estimación del mapa, diciendo de dónde sale.
 */
import { describe, expect, it } from "vitest";

import { estimatePlannedTss } from "@/lib/strava/metrics";
import { cargaColocada, cargaDiariaDelPlan, tssDeAsignacion, type AsignacionConCarga } from "./carga-del-plan";
import type { AssignmentRow, SessionSegmentSummary, WorkoutSummary } from "./queries";

let n = 1;

const UNA_HORA_Z2 = { version: 1, steps: [{ type: "interval", duration_s: 3600, target: { zone: "Z2" } }] };
const MEDIA_Z4 = { version: 1, steps: [{ type: "interval", duration_s: 1800, target: { zone: "Z4" } }] };

function entreno(disc: string, estructura: unknown): WorkoutSummary {
  const id = n++;
  return {
    id,
    description: `entreno ${id}`,
    structure: estructura,
    block: { id, disc_code: disc, zone_code: "Z2", target_duration_seconds: null, target_volume_meters: null },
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

describe("cargaColocada — lo puesto, en su día", () => {
  it("suma por día y cuenta por semana las sesiones con y sin TSS", () => {
    const c = cargaColocada([
      asignacion({ scheduled_date: "2026-10-19", workout: entreno("ciclismo", UNA_HORA_Z2) }),
      asignacion({ scheduled_date: "2026-10-19", workout: entreno("natacion", null), planned_tss: 30 }),
      asignacion({ scheduled_date: "2026-10-21", workout: entreno("carrera", null) }),
      asignacion({ scheduled_date: "2026-10-22", workout: entreno("carrera", MEDIA_Z4), generated_status: "pending" }),
    ]);
    expect(c.porDia).toEqual({ "2026-10-19": tssDe(UNA_HORA_Z2, "ciclismo") + 30 });
    expect(c.porSemana).toEqual({ "2026-10-19": { conTss: 2, sinTss: 1 } });
  });
});

describe("cargaDiariaDelPlan — por semana, lo puesto o la estimación", () => {
  // La estimación del mapa: 70 TSS todos los días de dos semanas.
  const estimacion = new Map(
    Array.from({ length: 14 }, (_, i) => [new Date(Date.UTC(2026, 9, 19 + i)).toISOString().slice(0, 10), 70] as const),
  );

  it("una semana con sesiones usa SU TSS en su día (y los demás días, descanso); sin sesiones, la estimación", () => {
    const colocada = cargaColocada([asignacion({ scheduled_date: "2026-10-21", workout: entreno("ciclismo", null), planned_tss: 120 })]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-11-01" });
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "sesiones", tss: 120 });
    expect(c.semanas.get("2026-10-26")).toEqual({ fuente: "estimación", tss: 490 });
    expect(c.porDia.get("2026-10-19")).toBeUndefined();
    expect(c.porDia.get("2026-10-21")).toBe(120);
    expect(c.porDia.get("2026-10-26")).toBe(70);
  });

  it("una semana con sesiones pero ninguna con TSS sigue siendo «estimación» (sin medir no es cero)", () => {
    const colocada = cargaColocada([asignacion({ scheduled_date: "2026-10-21", workout: entreno("carrera", null) })]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")).toEqual({ fuente: "estimación", tss: 490 });
  });

  it("solo una propuesta de IA sin aceptar: la semana no tiene nada puesto", () => {
    const colocada = cargaColocada([
      asignacion({ scheduled_date: "2026-10-21", workout: entreno("ciclismo", null), planned_tss: 300, generated_status: "pending" }),
    ]);
    const c = cargaDiariaDelPlan({ colocada, estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
    expect(c.semanas.get("2026-10-19")!.fuente).toBe("estimación");
  });

  it("sin nada puesto (un borrador) es la estimación entera; una ventana al revés, nada", () => {
    const c = cargaDiariaDelPlan({ colocada: null, estimacion, desde: "2026-10-19", hasta: "2026-11-01" });
    expect([...c.semanas.values()].every((s) => s.fuente === "estimación")).toBe(true);
    expect(c.porDia.size).toBe(14);
    expect(cargaDiariaDelPlan({ colocada: null, estimacion, desde: "2026-11-01", hasta: "2026-10-19" }).porDia.size).toBe(0);
  });
});
