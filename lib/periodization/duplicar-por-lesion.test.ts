/**
 * «Duplicar semana» del atleta con una lesión: la copia de cada semana pasa
 * por la lesión con la etapa de ESA semana; lo quitado y lo por decidir no se
 * copian; lo adaptado cambia de entreno. Puro.
 */
import { describe, expect, it } from "vitest";

import { entrada, lesionSinCarrera } from "@/lib/athletes/lesiones/datos-de-prueba";
import type { CopyableAssignmentFields } from "./duplicate-week";
import { claveDeCopia, filasConLesion, lineasDeLasCopias } from "./duplicar-por-lesion";

const fila = (over: Partial<CopyableAssignmentFields>): CopyableAssignmentFields => ({
  id: "o1",
  scheduled_date: "2026-10-21",
  scheduled_time: null,
  workout_id: 304,
  session_id: null,
  custom_description: null,
  override_warmup_session_id: null,
  override_cooldown_session_id: null,
  planned_duration_s: 3600,
  planned_tss: 70,
  ...over,
});

const SOURCE = { week_start: "2026-10-19" };
const T1 = { id: "t1", week_start: "2026-10-26" };

describe("lineasDeLasCopias · filasConLesion", () => {
  it("la carrera de la copia pasa a bici a su nivel; el resto se copia igual", () => {
    const e = entrada();
    const filas = [fila({}), fila({ id: "o2", workout_id: 104, scheduled_date: "2026-10-22" }), fila({ id: "o3", workout_id: null, custom_description: "Libre" })];
    const lineas = lineasDeLasCopias(filas, SOURCE, T1, e.catalogo.index, e);
    expect([...lineas.keys()]).toEqual([claveDeCopia("t1", "o1")]);
    const out = filasConLesion(filas, "t1", lineas);
    expect(out.map((f) => f.workout_id)).toEqual([204, 104, null]);
    expect(out[0]).toMatchObject({ planned_tss: null, session_id: null, planned_duration_s: 3600 });
  });

  it("por decidir (sin plan) no se copia; «Sin adaptar» se copia tal cual", () => {
    const sinPlan = entrada({ lesiones: [lesionSinCarrera({ objetivo_gestion: null })] });
    const filas = [fila({})];
    expect(filasConLesion(filas, "t1", lineasDeLasCopias(filas, SOURCE, T1, sinPlan.catalogo.index, sinPlan))).toEqual([]);
    const igual = entrada({
      lesiones: [lesionSinCarrera({ objetivo_gestion: null })],
      decisiones: new Map([[claveDeCopia("t1", "o1"), { tipo: "sin_adaptar" }]]),
    });
    expect(filasConLesion(filas, "t1", lineasDeLasCopias(filas, SOURCE, T1, igual.catalogo.index, igual))).toEqual(filas);
  });

  it("con la etapa de ESA semana: si en la destino ya está de alta, no se adapta", () => {
    const l = lesionSinCarrera({}, { fin_previsto: "2026-10-25" });
    l.etapas.push({ ...l.etapas[0]!, id: "e2", orden: 2, etapa: "alta", inicio_previsto: "2026-10-26", inicio_real: null, fin_previsto: null, fin_real: null, restrictions: [], solo_aviso: [] });
    const e = entrada({ lesiones: [l] });
    expect(lineasDeLasCopias([fila({})], SOURCE, T1, e.catalogo.index, e).size).toBe(0);
  });

  it("lo que cae antes de hoy no se adapta (tampoco se copia)", () => {
    const e = entrada({ hoy: "2026-10-29" });
    expect(lineasDeLasCopias([fila({})], SOURCE, T1, e.catalogo.index, e).size).toBe(0);
  });
});
