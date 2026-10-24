/**
 * REGRESIÓN — el plan deea0d1f («Adarraga · Liga…», atleta f9c8…), semanas
 * del 19-oct al 15-nov-2026: la Foto decía TSB +3,2 (proyectaba con carga
 * cero: el ECO o el TSS objetivo de una semana sin ellos) y el mapa −31 (≈500
 * TSS/semana estimados de 9,5 h), los dos desde el CTL de hoy puesto en el
 * lunes del plan con ATL = CTL.
 *
 * Datos REALES (SELECT del 15/16-oct-2026, proyecto nlxoxzvtykvjuzbwkubs):
 *   · el plan: 5 bloques sin casillas (base 4 sem 3+1, específico 4 sem 3+1,
 *     específico 3 sem 2+1, pico 3 sem, descarga 1 sem) y sus 15 semanas;
 *     es el ÚNICO plan del atleta (nada cubre del 16 al 18-oct);
 *   · lo puesto: 8 entrenos, un nado (w2486, 4.275 m Z1, sin duración) y una
 *     bici (w1153/1139/1146/1181, bloque de 2.220 s) cada lunes de las
 *     semanas 1-4, sin `planned_tss`;
 *   · el ancla: la serie real del atleta el 15-oct (última actividad el
 *     29-ago): CTL 7,6 y ATL 0,0.
 *
 * Lo que fija:
 *   1. la Foto, el mapa y el PMC del análisis dan el MISMO TSB para esas
 *      semanas;
 *   2. dos sesiones de 9,5 h NO son la semana entera (la revisión del 15-oct):
 *      cada semana proyecta lo puesto MÁS la estimación de las horas que no
 *      están puestas (9,5 h − 37 min de bici; el nado no tiene duración
 *      guardada y no descuenta), y lleva «≈»;
 *   3. los días entre hoy y el lunes del plan no tienen nada puesto ni plan
 *      que los cubra: descanso SUPUESTO, y la primera semana lo dice («≈»).
 */
import { describe, expect, it, vi } from "vitest";

let formaDelFixture: FormaDelPlanLeida | null = null;
vi.mock("./forma-del-plan-queries", () => ({
  leerFormaDelPlan: vi.fn(async () => formaDelFixture),
}));

import { formaPrevista, type AnclaDeForma } from "@/lib/actividades/metrics";
import { cargaColocada, esEstimada, type AsignacionConCarga } from "./carga-del-plan";
import { fetchPeriodizationFotoWithClient } from "./fetch-foto-core";
import { cargaParaLaPrevision, formaDelPlanLeido, type FormaDelPlanLeida } from "./forma-del-plan";
import { shiftIso } from "./utils";
import type { EstructuraGuardada } from "./mapa-temporada/cambios-de-bloques";
import type { AtletaDelMapa } from "./mapa-temporada/fuente";
import type { MapaDelAtletaLeido, PlanDelAtletaEnElMapa } from "./mapa-temporada/fuente-del-atleta";
import type { AssignmentRow, WorkoutSummary } from "./queries";
import { makeFakeSupabase } from "./test-helpers/fake-supabase";

/* ------------------------------------------------------------- Los datos */

const ANCLA: AnclaDeForma = { fecha: "2026-10-15", ctl: 7.6, atl: 0 };

const BLOQUES = [
  { id: "d45b6be6", inicio: "2026-10-19", fin: "2026-11-15", phase_code: "base", loading_pattern: "3+1" },
  { id: "29b9d2db", inicio: "2026-11-16", fin: "2026-12-13", phase_code: "especifico", loading_pattern: "3+1" },
  { id: "f52d6c8c", inicio: "2026-12-14", fin: "2027-01-03", phase_code: "especifico", loading_pattern: "2+1" },
  { id: "502d9f01", inicio: "2027-01-04", fin: "2027-01-24", phase_code: "pico", loading_pattern: null },
  { id: "76f38abe", inicio: "2027-01-25", fin: "2027-01-31", phase_code: "descarga", loading_pattern: null },
];
const SEMANAS: Array<[string, string, string]> = [
  ["2026-10-19", "d45b6be6", "CARGA"],
  ["2026-10-26", "d45b6be6", "CARGA"],
  ["2026-11-02", "d45b6be6", "IMPACTO"],
  ["2026-11-09", "d45b6be6", "REC"],
  ["2026-11-16", "29b9d2db", "CARGA"],
  ["2026-11-23", "29b9d2db", "CARGA"],
  ["2026-11-30", "29b9d2db", "IMPACTO"],
  ["2026-12-07", "29b9d2db", "REC"],
  ["2026-12-14", "f52d6c8c", "CARGA"],
  ["2026-12-21", "f52d6c8c", "IMPACTO"],
  ["2026-12-28", "f52d6c8c", "REC"],
  ["2027-01-04", "502d9f01", "CARGA"],
  ["2027-01-11", "502d9f01", "CARGA"],
  ["2027-01-18", "502d9f01", "IMPACTO"],
  ["2027-01-25", "76f38abe", "AJUSTE"],
];

const GUARDADO: EstructuraGuardada = {
  inicio: "2026-10-19",
  fin: "2027-01-31",
  bloques: BLOQUES.map((b) => ({ ...b, objetivo: null, horas: null, tipos: {} })),
  semanas: SEMANAS.map(([lunes, meso, tipo], i) => ({
    id: `mc${i + 1}`,
    lunes,
    mesocycle_id: meso,
    microcycle_type: tipo,
    huecos: i < 4 ? 2 : 0,
  })),
};

// Las estructuras tal cual están en `workouts.structure`.
const NADO_2486 = { version: 1, steps: [{ type: "interval", target: { zone: "Z1" }, distance_m: 4275 }] };
const BICI: Record<number, unknown> = {
  1153: {
    version: 1,
    steps: [
      { type: "interval", target: { zone: "Z4", metric: "power" }, duration_s: 600 },
      { note: "bajada", type: "rest", distance_m: 1 },
      { note: "progresivo", type: "ramp", ramp_to: { zone: "Z5", metric: "power" }, ramp_from: { zone: "Z4", metric: "power" }, duration_s: 420 },
      { note: "bajada", type: "rest", distance_m: 1 },
      { type: "interval", target: { zone: "Z5", metric: "power" }, duration_s: 300 },
      { note: "bajada", type: "rest", distance_m: 1 },
      { type: "interval", target: { zone: "Z6", metric: "power" }, duration_s: 180 },
      { note: "bajada", type: "rest", distance_m: 1 },
      { note: "all out", type: "interval", duration_s: 60 },
    ],
  },
  1139: {
    version: 1,
    steps: [
      {
        reps: 4,
        type: "repeat",
        children: [
          { type: "interval", duration_s: 180 },
          { type: "interval", target: { zone: "Z6", metric: "power", modifier: "cuesta 5-7%" }, duration_s: 60 },
          { note: "3'/2'", type: "rest" },
          { type: "rest", target: { zone: "Z1", metric: "power" }, duration_s: 300 },
        ],
      },
    ],
  },
  1146: {
    version: 1,
    steps: [
      {
        reps: 8,
        type: "repeat",
        children: [
          { note: "cuesta 5-7%", type: "ramp", ramp_to: { zone: "Z6", metric: "power" }, ramp_from: { zone: "Z5", metric: "power" }, duration_s: 120 },
          { note: "bajada", type: "rest", distance_m: 1 },
        ],
      },
    ],
  },
  1181: {
    version: 1,
    steps: [
      {
        reps: 6,
        type: "repeat",
        children: [
          { note: "cuesta 5-7%", type: "ramp", ramp_to: { zone: "Z6", metric: "power" }, ramp_from: { zone: "Z5", metric: "power" }, duration_s: 180 },
          { note: "bajada", type: "rest", distance_m: 1 },
        ],
      },
    ],
  },
};
const BICI_POR_LUNES: Array<[string, number]> = [
  ["2026-10-19", 1153],
  ["2026-10-26", 1139],
  ["2026-11-02", 1146],
  ["2026-11-09", 1181],
];

function entreno(id: number, disc: string, estructura: unknown): WorkoutSummary {
  return {
    id,
    description: `w${id}`,
    variation_index: 0,
    structure: estructura,
    // La bici trae su duración de bloque (2.220 s, real); el nado se mide en metros.
    block: { id, disc_code: disc, zone_code: "Z1", target_duration_seconds: disc === "ciclismo" ? 2220 : null, target_volume_meters: null },
  } as unknown as WorkoutSummary;
}

const PUESTOS: AsignacionConCarga[] = BICI_POR_LUNES.flatMap(([lunes, bici], i) => [
  { id: `n${i}`, microcycle_id: `mc${i + 1}`, scheduled_date: lunes, status: "planned", workout: entreno(2486, "natacion", NADO_2486), session: null, custom_description: null, planned_tss: null, generated_status: null } as unknown as AssignmentRow,
  { id: `b${i}`, microcycle_id: `mc${i + 1}`, scheduled_date: lunes, status: "planned", workout: entreno(bici, "ciclismo", BICI[bici]), session: null, custom_description: null, planned_tss: null, generated_status: null } as unknown as AssignmentRow,
]);

const ATLETA: AtletaDelMapa = {
  id: "f9c80290",
  nombre: "Atleta",
  horas: 9.5,
  origenHoras: "atleta",
  horasMaximas: 13,
  ciclo: null,
  ctl: ANCLA.ctl,
  forma: ANCLA,
  colocada: null,
  modalidad: "triathlon",
  edad: 23,
  incluyeGimnasio: true,
  carreras: [],
  niveles: {},
};

function leido(conPuestos: boolean): Extract<MapaDelAtletaLeido, { estado: "ok" }> {
  const plan: PlanDelAtletaEnElMapa = {
    id: "deea0d1f",
    nombre: "Adarraga",
    inicio: GUARDADO.inicio,
    fin: GUARDADO.fin,
    metodologiaId: null,
    guardado: GUARDADO,
    trabajoPorSemana: {},
    bloquesAMano: {},
    entrenos: 8,
    hechos: 0,
    aMano: 0,
    casillasCompletas: true,
    vinculo: null,
  };
  return {
    estado: "ok",
    hoy: "2026-10-15",
    atleta: { ...ATLETA, colocada: conPuestos ? cargaColocada(PUESTOS) : null },
    plan,
    otrosPlanes: [],
    carreras: [],
    mezclasPorBanda: { short: {}, long: {}, all: {} },
    metodologia: null,
    grupo: null,
    avisosDeLectura: [],
  };
}

/** La Foto del mismo plan, con la forma que leería `leerFormaDelPlan`. */
async function foto(forma: FormaDelPlanLeida) {
  formaDelFixture = forma;
  const fases = ["base", "especifico", "pico", "descarga"].map((code, i) => ({ id: i + 1, code, name: code, order_index: i }));
  const { client } = makeFakeSupabase({
    periodizations: [
      {
        id: "deea0d1f",
        name: "Adarraga",
        start_date: GUARDADO.inicio,
        end_date: GUARDADO.fin,
        recovery_cycle_weeks_override: null,
        methodology_id: null,
        athletes: { id: "f9c80290", first_name: "A", last_name: "B", weekly_hours_target: 9.5, min_weekly_hours: null, max_weekly_hours: 13, recovery_cycle_weeks: null },
      },
    ],
    mesocycles: BLOQUES.map((b, i) => ({
      id: b.id,
      periodization_id: "deea0d1f",
      phase_id: fases.find((f) => f.code === b.phase_code)!.id,
      start_date: b.inicio,
      end_date: b.fin,
      order_index: i,
      coach_block_objective: null,
    })),
    microcycles: GUARDADO.semanas.map((s) => ({
      id: s.id,
      mesocycle_id: s.mesocycle_id,
      week_start: s.lunes,
      target_tss: null,
      notes: null,
      microcycle_type: s.microcycle_type,
    })),
    training_phases: fases,
  });
  return (await fetchPeriodizationFotoWithClient(client, "deea0d1f"))!;
}

/* ------------------------------------------------------------- Las pruebas */

describe("plan deea0d1f, semanas 1-4: Foto, mapa y análisis dicen el MISMO TSB", () => {
  const forma = formaDelPlanLeido(leido(true));
  if (forma.estado !== "ok") throw new Error("el fixture tiene plan");
  const semanas = forma.mapa.semanas.slice(0, 4);

  it("cada semana proyecta lo puesto MÁS la estimación de las horas que faltan, y lleva «≈»", () => {
    // Dos sesiones no son la semana: antes eran «sesiones» y se proyectaban solas.
    expect(semanas.map((s) => s.fuente_carga)).toEqual(["mixta", "mixta", "mixta", "mixta"]);
    expect(semanas.every((s) => esEstimada(s.fuente_carga))).toBe(true);
    expect(forma.mapa.semanas[4]!.fuente_carga).toBe("estimación");
    // Lo mismo a mano: lo puesto cada lunes + la estimación × (1 − 37 min / horas de la semana).
    const puesto = cargaColocada(PUESTOS);
    const aMano = new Map<string, number>();
    for (const s of semanas) {
      const dias = forma.mapa.dias.filter((d) => d.fecha >= s.inicio && d.fecha <= shiftIso(s.inicio, 6));
      const horas = dias.reduce((a, d) => a + d.horas, 0);
      const factor = Math.max(0, 1 - puesto.porSemana[s.inicio]!.horas / horas);
      expect(puesto.porSemana[s.inicio]!.horas).toBeCloseTo(2220 / 3600);
      for (const d of dias) aMano.set(d.fecha, (puesto.porDia[d.fecha] ?? 0) + d.tss * factor);
      // El TSS de la semana: lo puesto + lo que falta de la estimación (no lo puesto solo).
      expect(s.tss_forma).toBeGreaterThan(Math.round(puesto.porDia[s.inicio]!) + 100);
    }
    const domingos = ["2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15"];
    const proyectada = formaPrevista(ANCLA, aMano, "2026-10-19", "2026-11-15");
    semanas.forEach((s, i) => {
      const d = proyectada.find((p) => p.fecha === domingos[i])!;
      // `d.tss` del mapa va redondeado a la décima: la cuenta a mano cae a ±0,2.
      expect(Math.abs(s.tsb! - d.tsb)).toBeLessThan(0.25);
      expect(Math.abs(s.ctl! - d.ctl)).toBeLessThan(0.25);
    });
  });

  it("los días entre hoy y el lunes del plan: nada puesto ni plan que los cubra → descanso supuesto", () => {
    // La carga con la que se proyecta empieza el día después del ancla; del 16
    // al 18 no hay nada.
    expect(Object.keys(forma.mapa.carga_forma).sort()[0]).toBe("2026-10-19");
    // Y con la semana 1 entera puesta, seguiría llevando «≈» por esos días.
    const llena = formaDelPlanLeido({
      ...leido(false),
      atleta: {
        ...ATLETA,
        colocada: { porDia: { "2026-10-19": 400 }, porSemana: { "2026-10-19": { conTss: 1, sinTss: 0, horas: 20 } } },
      },
    });
    if (llena.estado !== "ok") throw new Error("plan");
    expect(llena.mapa.semanas[0]!.fuente_carga).toBe("mixta");
  });

  it("la Foto pinta exactamente el TSB y el CTL del mapa en esas semanas, con «≈»", async () => {
    const f = await foto(forma);
    expect(f.weeks.slice(0, 4).map((w) => w.coach_metrics.tsb_projected)).toEqual(semanas.map((s) => s.tsb));
    expect(f.weeks.slice(0, 4).map((w) => w.coach_metrics.ctl_projected)).toEqual(semanas.map((s) => s.ctl));
    expect(f.weeks.slice(0, 4).every((w) => esEstimada(w.coach_metrics.fuente_carga))).toBe(true);
    expect(f.periodization.athlete.current_ctl).toBe(7.6);
  });

  it("el PMC del análisis, con la carga del mapa, cae en el mismo número el domingo 25", () => {
    // Lo que hace `leerPrevisionDelPmc`: la carga del mapa (`cargaParaLaPrevision`).
    const carga = cargaParaLaPrevision(forma, "2026-10-16", "2026-12-14");
    const pmc = formaPrevista(ANCLA, carga, "2026-10-16", "2026-10-25");
    expect(Math.round(pmc.at(-1)!.tsb * 10) / 10).toBe(semanas[0]!.tsb);
  });

  it("ni la estimación sola de 9,5 h ni el lunes del plan con ATL = CTL", () => {
    const tsb1 = semanas[0]!.tsb!;
    // Sin lo puesto, el mismo mapa se proyecta con la estimación entera: otro número.
    const soloEstimacion = formaDelPlanLeido(leido(false));
    if (soloEstimacion.estado !== "ok") throw new Error("plan");
    expect(soloEstimacion.mapa.semanas[0]!.fuente_carga).toBe("estimación");
    expect(soloEstimacion.mapa.semanas[0]!.tsb).not.toBe(tsb1);
    // Y reiniciar en el lunes del plan con el ancla (lo de antes) tampoco da esto.
    const reiniciado = formaPrevista(
      { fecha: "2026-10-18", ctl: ANCLA.ctl, atl: ANCLA.ctl },
      new Map(Object.entries(forma.mapa.carga_forma)),
      "2026-10-25",
      "2026-10-25",
    )[0]!;
    expect(Math.abs(Math.round(reiniciado.tsb * 10) / 10 - tsb1)).toBeGreaterThan(0.5);
  });
});

describe("las mini semanas del plan entran en la forma", () => {
  it("el TSS previsto es el del mapa CON sus mini semanas (un bloque de solo suaves es «sin carga»)", () => {
    const sin = formaDelPlanLeido(leido(false));
    const suaves = (["natacion", "ciclismo", "carrera"] as const).map((disciplina, i) => ({
      id: `s${i}`, dia: i + 1, orden: 0, disciplina, tipo: "suave" as const, zonas: [], caracter: null, duracionS: null, nota: null,
    }));
    const con = formaDelPlanLeido({
      ...leido(false),
      miniSemanas: [{ mesocicloId: "d45b6be6", inicio: "2026-10-19", fin: "2026-11-15", propia: true, sesiones: suaves }],
    });
    if (sin.estado !== "ok" || con.estado !== "ok") throw new Error("plan");
    expect(con.mapa.semanas[0]!.tss).toBeLessThan(sin.mapa.semanas[0]!.tss);
    // Los bloques sin mini semana propia no cambian.
    expect(con.mapa.semanas[5]!.tss).toBe(sin.mapa.semanas[5]!.tss);
  });
});
