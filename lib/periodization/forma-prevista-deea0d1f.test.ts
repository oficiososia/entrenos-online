/**
 * REGRESIÓN — el plan deea0d1f («Adarraga · Liga…», atleta f9c8…), semana del
 * 19-oct-2026: la Foto decía TSB +3,2 (proyectaba con carga cero: el ECO o el
 * TSS objetivo de una semana sin ellos) y el mapa −31 (≈500 TSS/semana
 * estimados de 9,5 h), los dos desde el CTL de hoy puesto en el lunes del plan
 * con ATL = CTL. Ninguno contaba las dos sesiones puestas cada lunes.
 *
 * Datos REALES (SELECT del 15-oct-2026, proyecto nlxoxzvtykvjuzbwkubs):
 *   · el plan: 5 bloques sin casillas (base 4 sem 3+1, específico 4 sem 3+1,
 *     específico 3 sem 2+1, pico 3 sem, descarga 1 sem) y sus 15 semanas;
 *   · lo puesto: 8 entrenos, un nado (w2486, 4.275 m Z1) y una bici
 *     (w1153/1139/1146/1181) cada lunes de las semanas 1-4, sin `planned_tss`;
 *   · el ancla: la serie real del atleta el 15-oct (última actividad el
 *     29-ago): CTL 7,6 y ATL 0,0 (`computePMC` sobre sus actividades fundidas).
 *
 * Lo que fija: la Foto, el mapa y el PMC del análisis dan el MISMO TSB para
 * esa semana, y es el de las sesiones puestas proyectadas desde el ancla de
 * hoy (no desde el lunes del plan, no con la estimación, no con el ECO).
 * Medido: semanas 1-4 con 66/64/43/42 TSS puestos → TSB +3,6 / +2,5 / +3,0 /
 * +3,1 en las tres pantallas. Que la semana 1 quede cerca del +3,2 de la Foto
 * de antes es casualidad (lo puesto es casi descanso): el +3,2 salía de carga
 * CERO y de reiniciar en el lunes con ATL = CTL; este sale de las dos sesiones
 * y de un ATL real de 0,0 tras 47 días sin entrenar. La semana 5, sin nada
 * puesto, ya proyecta con la estimación (324 TSS en este fixture, sin carreras
 * ni mezcla de zonas): TSB −17,7.
 */
import { describe, expect, it, vi } from "vitest";

let formaDelFixture: FormaDelPlanLeida | null = null;
vi.mock("./forma-del-plan-queries", () => ({
  leerFormaDelPlan: vi.fn(async () => formaDelFixture),
}));

import { formaPrevista, type AnclaDeForma } from "@/lib/strava/metrics";
import { cargaColocada, type AsignacionConCarga } from "./carga-del-plan";
import { fetchPeriodizationFotoWithClient } from "./fetch-foto-core";
import { formaDelPlanLeido, type FormaDelPlanLeida } from "./forma-del-plan";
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
    block: { id, disc_code: disc, zone_code: "Z1", target_duration_seconds: null, target_volume_meters: null },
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
    guardado: GUARDADO,
    trabajoPorSemana: {},
    bloquesAMano: {},
    entrenos: 8,
    hechos: 0,
    aMano: 0,
    casillasCompletas: true,
    vinculo: null,
    colocada: conPuestos ? cargaColocada(PUESTOS) : null,
  };
  return {
    estado: "ok",
    hoy: "2026-10-15",
    atleta: ATLETA,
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

  it("las 4 semanas con sesiones proyectan con ELLAS, desde el ancla de hoy", () => {
    expect(semanas.map((s) => s.fuente_carga)).toEqual(["sesiones", "sesiones", "sesiones", "sesiones"]);
    expect(forma.mapa.semanas[4]!.fuente_carga).toBe("estimación");
    // Lo mismo a mano: la forma desde el jueves 15 con solo lo puesto cada lunes.
    const puesto = cargaColocada(PUESTOS).porDia;
    const aMano = formaPrevista(ANCLA, new Map(Object.entries(puesto)), "2026-10-19", "2026-11-15");
    const domingos = ["2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15"];
    semanas.forEach((s, i) => {
      const d = aMano.find((p) => p.fecha === domingos[i])!;
      expect(s.tsb).toBe(Math.round(d.tsb * 10) / 10);
      expect(s.ctl).toBe(Math.round(d.ctl * 10) / 10);
      expect(s.tss_forma).toBe(Math.round(puesto[s.inicio]!));
    });
  });

  it("la Foto pinta exactamente el TSB y el CTL del mapa en esas semanas", async () => {
    const f = await foto(forma);
    expect(f.weeks.slice(0, 4).map((w) => w.coach_metrics.tsb_projected)).toEqual(semanas.map((s) => s.tsb));
    expect(f.weeks.slice(0, 4).map((w) => w.coach_metrics.ctl_projected)).toEqual(semanas.map((s) => s.ctl));
    expect(f.periodization.athlete.current_ctl).toBe(7.6);
  });

  it("el PMC del análisis, con la carga del mapa, cae en el mismo número el domingo 25", () => {
    // Lo que hace `getAthletePmcForecast` con `cargaPorDia` = `mapa.carga_forma`.
    const pmc = formaPrevista(ANCLA, new Map(Object.entries(forma.mapa.carga_forma)), "2026-10-16", "2026-10-25");
    expect(Math.round(pmc.at(-1)!.tsb * 10) / 10).toBe(semanas[0]!.tsb);
  });

  it("lo puesto cuenta y se proyecta desde HOY: ni la estimación de 9,5 h ni el lunes del plan con ATL = CTL", () => {
    const tsb1 = semanas[0]!.tsb!;
    // Sin lo puesto, el mismo mapa se proyecta con la estimación de 9,5 h: otro número.
    const soloEstimacion = formaDelPlanLeido(leido(false));
    if (soloEstimacion.estado !== "ok") throw new Error("plan");
    expect(soloEstimacion.mapa.semanas[0]!.fuente_carga).toBe("estimación");
    expect(soloEstimacion.mapa.semanas[0]!.tsb!).toBeLessThan(tsb1 - 10);
    // Y reiniciar en el lunes del plan con el ancla (lo de antes) tampoco da esto.
    const reiniciado = formaPrevista(
      { fecha: "2026-10-18", ctl: ANCLA.ctl, atl: ANCLA.ctl },
      new Map(Object.entries(cargaColocada(PUESTOS).porDia)),
      "2026-10-25",
      "2026-10-25",
    )[0]!;
    expect(Math.abs(Math.round(reiniciado.tsb * 10) / 10 - tsb1)).toBeGreaterThan(0.5);
  });
});
