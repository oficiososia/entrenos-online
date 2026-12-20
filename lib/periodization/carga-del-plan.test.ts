/**
 * La carga del plan (`carga-del-plan.ts`): lo puesto en TSS y horas por día,
 * con la cuenta única decidiendo qué cuenta, y por semana ISO lo puesto MÁS la
 * estimación del mapa para las horas que aún no están puestas, diciendo de
 * dónde sale.
 */
import { describe, expect, it } from "vitest";

import { marcoDeLaSesion } from "@/lib/library/pedido/marco";
import { estimatePlannedTss, formaPrevista } from "@/lib/actividades/metrics";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure } from "@/lib/workouts/structure";
import {
  cargaColocada,
  cargaDiariaDelPlan,
  esEstimada,
  medidaDeCarga,
  pedidoDeLaAsignacion,
  tssDeAsignacion,
  tssDelMarco,
  tssDelMarcoDeLaSesion,
  tssDeTramo,
  type AsignacionConCarga,
  type EstimacionDelDia,
} from "./carga-del-plan";
import { computeZoneWeightedTss } from "./target-tss";
import type { AssignmentRow, SessionSegmentSummary, SessionSummary, WorkoutSummary } from "./queries";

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
    // 1 h a Z4 = IF 1,00 → 100 (21-oct-2026: IF = centro de la banda de la zona (ifDeLaZona, lib/zones.ts); antes 0,88 → 77).
    expect(tssDeTramo({ code: "carrera", segundos: 3600, estructura: null, zona: "Z4" })).toBe(100);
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

  it("una opcional (decisión 15) no suma a lo puesto; hecha, sí", () => {
    const c = cargaColocada([
      asignacion({ scheduled_date: "2026-10-19", workout: entreno("ciclismo", null), planned_tss: 60 }),
      asignacion({ scheduled_date: "2026-10-20", workout: entreno("ciclismo", null), planned_tss: 40, opcional: true }),
      asignacion({ scheduled_date: "2026-10-21", workout: entreno("ciclismo", null), planned_tss: 30, opcional: true, status: "completed" }),
    ]);
    expect(c.porDia).toEqual({ "2026-10-19": 60, "2026-10-21": 30 });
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

describe("una sesión de biblioteca: la principal + SU MARCO, el que se copia (componerElMarco)", () => {
  // Él escribe la principal y la duración aparte: el catálogo trae solo la principal.
  const PRINCIPAL = "4x12' PZ4 r=4' PZ1";
  const ESTRUCTURA = parseWorkoutDescription(PRINCIPAL, "ciclismo").structure;
  const CALENTAMIENTO = "pieza-cal";
  const VUELTA = "pieza-vuelta";
  const pieza = (id: string, texto: string, segundos: number): SessionSummary => ({
    id,
    name: id,
    notes: null,
    total_duration_estimate_s: null,
    discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
    segments: [
      { id: `${id}-1`, position: 1, segment_kind: "warmup", workout: null, custom_description: texto, duration_seconds: segundos, volume_meters: null, notes: null },
    ],
  });
  const seriesZ4 = (
    planned: number | null,
    opciones: { objetivo?: number | null; principal?: string; conPiezas?: boolean } = {},
  ) =>
    asignacion({
      scheduled_date: "2026-10-21",
      planned_duration_s: planned,
      workout: {
        id: 900,
        description: opciones.principal ?? PRINCIPAL,
        structure: ESTRUCTURA,
        block: {
          id: 900,
          disc_code: "ciclismo",
          zone_code: "Z4",
          level_n: 10,
          target_duration_seconds: opciones.objetivo ?? null,
          target_volume_meters: null,
          default_warmup_session_id: opciones.conPiezas ? CALENTAMIENTO : null,
          default_cooldown_session_id: opciones.conPiezas ? VUELTA : null,
        },
      } as unknown as WorkoutSummary,
      piezas_del_bloque: opciones.conPiezas
        ? { calentamiento: pieza(CALENTAMIENTO, "10' Z1 · 3' Z2 · 2' Z3", 900), vuelta: pieza(VUELTA, "10' Z1", 600) }
        : undefined,
    });
  const soloLaPrincipal = () => tssDe(ESTRUCTURA, "ciclismo");
  /** Lo que valen unos minutos en unas zonas, con la fórmula de la principal. */
  const tssDeZonas = (tramos: Array<[segundos: number, zona: string]>) =>
    tssDe({ version: 1, steps: tramos.map(([s, z]) => ({ type: "interval", duration_s: s, target: { zone: z } })) }, "ciclismo");

  it("CON sus piezas: cuenta las del bloque (no la doctrina), y el resto se mide contra ellas", () => {
    expect(isValidStructure(ESTRUCTURA)).toBe(true);
    const m = medidaDeCarga(seriesZ4(7200, { conPiezas: true }))!;
    expect(m.horas).toBe(2);
    // Principal 64′ + calentamiento 15′ + vuelta 10′ = 89′: el resto, 31′ → 30′ (grano de 5′), 15′ y 15′.
    // Cada parte por su cuenta (la fórmula redondea a la décima por parte).
    const marco =
      tssDeZonas([[450, "Z1"], [450, "Z2"]]) + // resto antes (Z1-Z2)
      tssDeZonas([[600, "Z1"], [180, "Z2"], [120, "Z3"]]) + // SU calentamiento
      tssDeZonas([[450, "Z1"], [450, "Z2"]]) + // resto después
      tssDeZonas([[600, "Z1"]]); // SU vuelta
    expect(m.tss).toBeCloseTo(soloLaPrincipal() + marco, 6);
  });

  it("CON sus piezas y sin duración pedida: también las cuenta (van en lo que se copia), sin resto", () => {
    const m = medidaDeCarga(seriesZ4(null, { conPiezas: true }))!;
    expect(m.tss).toBeCloseTo(soloLaPrincipal() + tssDeZonas([[600, "Z1"], [180, "Z2"], [120, "Z3"]]) + tssDeZonas([[600, "Z1"]]), 6);
  });

  it("SIN piezas, con duración pedida: el respaldo de la doctrina (calentamiento progresivo, 10′ Z1) y el resto", () => {
    const m = medidaDeCarga(seriesZ4(7200))!;
    const doctrina = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 64 * 60, pedido: 7200 });
    const esperado =
      tssDeZonas([[doctrina.restoAntes / 2, "Z1"], [doctrina.restoAntes / 2, "Z2"]]) +
      tssDeZonas([[doctrina.calentamiento / 2, "Z1"], [doctrina.calentamiento / 2, "Z2"]]) +
      tssDeZonas([[doctrina.restoDespues / 2, "Z1"], [doctrina.restoDespues / 2, "Z2"]]) +
      tssDeZonas([[doctrina.vuelta, "Z1"]]);
    expect(doctrina.resto).toBeGreaterThan(0);
    expect(m.tss).toBeCloseTo(soloLaPrincipal() + esperado, 6);
  });

  it("sin piezas y sin pedida, o pedida que la principal ya llena (el marco no cabe): solo la principal", () => {
    expect(medidaDeCarga(seriesZ4(null))!.tss).toBe(soloLaPrincipal());
    expect(medidaDeCarga(seriesZ4(64 * 60))!.tss).toBe(soloLaPrincipal());
  });

  it("pedida MÁS CORTA que la principal o bloque con otra duración: sin resto ni respaldo", () => {
    expect(medidaDeCarga(seriesZ4(1800))!.tss).toBe(soloLaPrincipal());
    // El bloque declara otra duración: la del plan ya reescala la principal; no hay resto.
    expect(medidaDeCarga(seriesZ4(7200, { objetivo: 3840 }))!.tss).toBe(soloLaPrincipal());
  });

  it("la pieza cuyas series no se leyeron no cuenta (ni se inventa la doctrina en su sitio)", () => {
    const a = seriesZ4(null, { conPiezas: true });
    const sinLeer = { ...a, piezas_del_bloque: undefined };
    expect(medidaDeCarga(sinLeer)!.tss).toBe(soloLaPrincipal());
    expect(pedidoDeLaAsignacion(sinLeer)!.piezas).toMatchObject({ origenCalentamiento: "block_default", calentamiento: null });
  });

  it("nado: sus piezas en metros cuentan con la fórmula de la principal (sin resto)", () => {
    const texto = '10x100 Z4 r=20"';
    const nado = parseWorkoutDescription(texto, "natacion").structure;
    const calentamiento: SessionSummary = {
      ...pieza("pieza-nado", "400 Z1", 0),
      segments: [{ id: "n1", position: 1, segment_kind: "warmup", workout: null, custom_description: "400 Z1", duration_seconds: null, volume_meters: 400, notes: null }],
    };
    const a = asignacion({
      planned_duration_s: 3600,
      workout: {
        id: 901,
        description: texto,
        structure: nado,
        block: { id: 901, disc_code: "natacion", zone_code: "Z4", level_n: 10, target_duration_seconds: null, target_volume_meters: 1000, default_warmup_session_id: "pieza-nado", default_cooldown_session_id: null },
      } as unknown as WorkoutSummary,
      piezas_del_bloque: { calentamiento, vuelta: null },
    });
    const principal = tssDeTramo({ code: "natacion", segundos: 3600, estructura: nado, zona: "Z4" })!;
    const suave = tssDe(parseWorkoutDescription("400 Z1", "natacion").structure, "natacion");
    expect(suave).toBeGreaterThan(0);
    expect(medidaDeCarga(a)!.tss).toBeCloseTo(principal + suave, 6);
  });

  it("la forma prevista de su semana sube con el marco (más CTL y ATL al domingo, menos TSB)", () => {
    const estimacion = new Map<string, EstimacionDelDia>(
      Array.from({ length: 7 }, (_, i) => [new Date(Date.UTC(2026, 9, 19 + i)).toISOString().slice(0, 10), { tss: 40, horas: 1 }] as const),
    );
    const ancla = { fecha: "2026-10-18", ctl: 50, atl: 50 };
    const forma = (a: AsignacionConCarga) => {
      const c = cargaDiariaDelPlan({ colocada: cargaColocada([a]), estimacion, desde: "2026-10-19", hasta: "2026-10-25" });
      return { dia: c.porDia.get("2026-10-21")!, domingo: formaPrevista(ancla, c.porDia, "2026-10-19", "2026-10-25").at(-1)! };
    };
    const antes = forma(seriesZ4(null));
    const ahora = forma(seriesZ4(null, { conPiezas: true }));
    const delMarco = tssDelMarcoDeLaSesion("ciclismo", "Z4", pedidoDeLaAsignacion(seriesZ4(null, { conPiezas: true })));
    expect(delMarco).toBeGreaterThan(0);
    expect(ahora.dia - antes.dia).toBeCloseTo(delMarco, 6);
    expect(ahora.domingo.ctl).toBeGreaterThan(antes.domingo.ctl);
    expect(ahora.domingo.atl).toBeGreaterThan(antes.domingo.atl);
    expect(ahora.domingo.tsb).toBeLessThan(antes.domingo.tsb);
  });
});

describe("con el marco que él aceptó: el resto son SUS líneas (lo que se copia y se publica)", () => {
  const PRINCIPAL = "6x4' Z4";
  const ESTRUCTURA = parseWorkoutDescription(PRINCIPAL, "ciclismo").structure;
  const conMarco = (marco: AssignmentRow["marco_editado"]) =>
    asignacion({
      scheduled_date: "2026-10-21",
      planned_duration_s: 4500,
      marco_editado: marco,
      workout: {
        id: 901,
        description: PRINCIPAL,
        structure: ESTRUCTURA,
        block: { id: 901, disc_code: "ciclismo", zone_code: "Z4", level_n: 10, target_duration_seconds: null, target_volume_meters: null },
      } as unknown as WorkoutSummary,
    });

  it("calentamiento, vuelta y recuperaciones, cada uno en su zona, con la fórmula de la principal; no la doctrina", () => {
    const marco = { antes: ["20′ progresivo Z1 a Z2"], despues: ["10′ Z1"], recuperacion: "r=2′ Z1" };
    const esperado =
      tssDe(parseWorkoutDescription("20′ progresivo Z1 a Z2", "ciclismo").structure, "ciclismo") +
      tssDe(parseWorkoutDescription("10′ Z1", "ciclismo").structure, "ciclismo") +
      tssDe({ version: 1, steps: [{ type: "interval", duration_s: 6 * 120, target: { zone: "Z1" } }] }, "ciclismo");
    expect(tssDelMarcoDeLaSesion("ciclismo", "Z4", pedidoDeLaAsignacion(conMarco(marco)))).toBeCloseTo(esperado, 6);
    expect(tssDelMarco("ciclismo", marco, PRINCIPAL)).toBeCloseTo(esperado, 6);
  });

  it("el marco vacío («sin marco») no suma nada", () => {
    expect(tssDelMarcoDeLaSesion("ciclismo", "Z4", pedidoDeLaAsignacion(conMarco({ antes: [], despues: [] })))).toBe(0);
  });
});
