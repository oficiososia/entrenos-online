/**
 * La fuente del mapa de temporada de UN atleta, en puro: que cada dato sale de
 * su fuente única (horas grupo → ficha, ciclo plan → excepción → grupo →
 * ficha), que los datos del mapa y la entrada del motor son los del atleta (su CTL, sus horas, su
 * ciclo, sus carreras) y qué plan se abre. Y las reglas propias del plan del
 * atleta (`revisarCambiosDelAtleta`).
 */
import { describe, expect, it } from "vitest";

import type { ConVentana } from "@/lib/carreras/leer-carreras";
import type { ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import type { PertenenciaAGrupo } from "@/lib/grupos/pertenencia";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { borradorEnBlanco, dividirBloque, unirConSiguiente, type BorradorDelMapa } from "./borrador";
import { borradorDesdeGuardado, planificarCambios, type EstructuraGuardada } from "./cambios-de-bloques";
import { entradaDelMapa } from "./fuente";
import { atletaDelMapa, carrerasDelAtletaParaPintar, datosDelMapaDelAtleta, edadEn, planElegido } from "./fuente-del-atleta";
import { calcularMapaTemporada } from "./mapa-temporada";
import { revisarCambiosDelAtleta } from "./plan-del-atleta";

const HOY = "2026-10-14";

function carrera(p: Partial<ParticipacionLeida> & { event_date: string }): ConVentana<ParticipacionLeida> {
  const f: ParticipacionLeida = { name: "Carrera", priority: "A", distance: "olimpico", ...p };
  return { ...f, ventana: ventanaDeCarrera(f as Parameters<typeof ventanaDeCarrera>[0]) };
}

function pertenencia(extra: Partial<PertenenciaAGrupo["excepciones"]> = {}): PertenenciaAGrupo {
  return {
    grupo: { id: "g1", nombre: "Adarraga", color: "azul", recovery_cycle_weeks: 2, available_days: null, weekly_hours_target: 9 } as PertenenciaAGrupo["grupo"],
    excepciones: { ciclo: false, diasHoras: false, ...extra },
  };
}

const FICHA = {
  first_name: "Ana",
  last_name: "Ruiz",
  modality: "triathlon",
  weekly_hours_target: "7.5",
  max_weekly_hours: 12,
  includes_gym: false,
  birthdate: "1990-10-15",
  recovery_cycle_weeks: 3,
};

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

describe("atletaDelMapa", () => {
  it("sin grupo: horas y ciclo de su ficha; con override del plan, manda el plan", () => {
    const a = atletaDelMapa({ id: "a1", ficha: FICHA, pertenencia: null, cicloDelPlan: null, ctl: 48, niveles: { natacion: 4 }, carreras: [], hoy: HOY });
    expect(a).toMatchObject({ nombre: "Ana Ruiz", horas: 7.5, origenHoras: "atleta", ciclo: 3, ctl: 48, horasMaximas: 12, incluyeGimnasio: false, edad: 35 });
    expect(atletaDelMapa({ id: "a1", ficha: FICHA, pertenencia: null, cicloDelPlan: 2, ctl: null, niveles: {}, carreras: [], hoy: HOY }).ciclo).toBe(2);
  });

  it("en un grupo: manda el grupo salvo excepción", () => {
    const delGrupo = atletaDelMapa({ id: "a1", ficha: FICHA, pertenencia: pertenencia(), cicloDelPlan: null, ctl: null, niveles: {}, carreras: [], hoy: HOY });
    expect(delGrupo).toMatchObject({ horas: 9, origenHoras: "grupo", ciclo: 2 });
    const suyo = atletaDelMapa({
      id: "a1",
      ficha: FICHA,
      pertenencia: pertenencia({ ciclo: true, diasHoras: true }),
      cicloDelPlan: null,
      ctl: null,
      niveles: {},
      carreras: [],
      hoy: HOY,
    });
    expect(suyo).toMatchObject({ horas: 7.5, ciclo: 3 });
  });

  it("el máximo del aviso es el de QUIEN MANDA, con su referencia (nunca grupo + ficha)", () => {
    const enGrupo = (max: number | null, diasHoras = false): PertenenciaAGrupo => ({
      grupo: { ...pertenencia().grupo, weekly_hours_target: 15, min_weekly_hours: null, max_weekly_hours: max },
      excepciones: { ciclo: false, diasHoras },
    });
    const base = { id: "a1", ficha: FICHA, cicloDelPlan: null, ctl: null, niveles: {}, carreras: [], hoy: HOY };
    // El 16-oct: 15 h del grupo con el máximo 12 de la ficha → «15 h/sem, máximo 12 h». Ya no.
    expect(atletaDelMapa({ ...base, pertenencia: enGrupo(null) })).toMatchObject({ horas: 15, horasMaximas: null });
    expect(atletaDelMapa({ ...base, pertenencia: enGrupo(17) })).toMatchObject({ horas: 15, horasMaximas: 17 });
    expect(atletaDelMapa({ ...base, pertenencia: enGrupo(17, true) })).toMatchObject({ horas: 7.5, horasMaximas: 12 });
    // La entrada del motor (de donde sale el aviso «N h/sem, máximo M h»):
    // «ver como» un atleta, su máximo resuelto; «ver como» el grupo, el del grupo.
    const entrada = (atleta: ReturnType<typeof atletaDelMapa> | null, grupoMax: number | null) =>
      entradaDelMapa({
        borrador: ok(borradorEnBlanco("2026-10-19", "2027-01-31")),
        atleta,
        grupo: { horas: 15, horasMaximas: grupoMax, ciclo: null },
        carrerasDelGrupo: [],
        mezclasPorBanda: {} as Parameters<typeof entradaDelMapa>[0]["mezclasPorBanda"],
      });
    expect(entrada(atletaDelMapa({ ...base, pertenencia: enGrupo(null) }), 17)).toMatchObject({
      horas_semana_referencia: 15,
      horas_maximas_semana: null,
    });
    expect(entrada(null, 17)).toMatchObject({ horas_semana_referencia: 15, horas_maximas_semana: 17 });
  });

  it("sus carreras pasan al motor y se pintan con él como único que va", () => {
    const eventos = [carrera({ event_date: "2027-01-10", name: "Triatlón de Getxo" })];
    const a = atletaDelMapa({ id: "a1", ficha: FICHA, pertenencia: null, cicloDelPlan: null, ctl: 40, niveles: {}, carreras: eventos, hoy: HOY });
    expect(a.carreras).toEqual([expect.objectContaining({ nombre: "Triatlón de Getxo", fecha: "2027-01-10", prioridad: "A", distancia: "olympic" })]);
    const pintadas = carrerasDelAtletaParaPintar({ id: "a1", nombre: a.nombre }, eventos);
    expect(pintadas).toHaveLength(1);
    expect(pintadas[0]!.van.map((v) => v.nombre)).toEqual(["Ana Ruiz"]);
  });

  it("edadEn cuenta años cumplidos", () => {
    expect(edadEn("1990-10-14", HOY)).toBe(36);
    expect(edadEn("1990-10-15", HOY)).toBe(35);
    expect(edadEn(null, HOY)).toBeNull();
  });
});

describe("datosDelMapaDelAtleta", () => {
  it("el atleta es el dueño y el único de «CTL de»; la entrada del motor es la suya y el mapa se calcula", () => {
    const a = atletaDelMapa({
      id: "a1",
      ficha: FICHA,
      pertenencia: null,
      cicloDelPlan: null,
      ctl: 40,
      niveles: {},
      carreras: [carrera({ event_date: "2027-01-10" })],
      hoy: HOY,
    });
    const datos = datosDelMapaDelAtleta({
      estado: "ok",
      hoy: HOY,
      atleta: a,
      plan: null,
      otrosPlanes: [],
      carreras: carrerasDelAtletaParaPintar({ id: "a1", nombre: a.nombre }, [carrera({ event_date: "2027-01-10" })]),
      mezclasPorBanda: { short: {}, long: {}, all: {} },
      metodologia: null,
      grupo: null,
      avisosDeLectura: [],
    });
    expect(datos.dueno).toMatchObject({ nombre: "Ana Ruiz", ciclo: 3, horas: 7.5 });
    // La forma del dueño es solo la del GRUPO: en su plan, el atleta va en «CTL de» una vez.
    expect(datos.dueno.forma).toBeUndefined();
    expect(datos.atletas.map((x) => x.id)).toEqual(["a1"]);
    expect(datos.plan).toBeNull();
    // En su plan, sus carreras son «del dueño» (no de un subgrupo).
    expect(datos.carreras.every((c) => c.delGrupo)).toBe(true);
    const b = ok(borradorEnBlanco("2026-10-19", "2027-01-10"));
    const e = entradaDelMapa({
      borrador: b,
      atleta: datos.atletas[0]!,
      grupo: datos.dueno,
      carrerasDelGrupo: datos.carrerasParaMotor,
      mezclasPorBanda: datos.mezclasPorBanda,
    });
    expect(e).toMatchObject({ ctl_inicial: 40, horas_semana_referencia: 7.5, ciclo_semanas_de_carga: 3, incluye_gimnasio: false, edad_atleta: 35 });
    expect(e.carreras).toHaveLength(1);
    const mapa = calcularMapaTemporada(e);
    expect(mapa.semanas.length).toBe(12);
  });
});

describe("planElegido", () => {
  const planes = [
    { id: "p3", start_date: "2027-03-01", end_date: "2027-06-30" },
    { id: "p2", start_date: "2026-09-01", end_date: "2026-12-31" },
    { id: "p1", start_date: "2026-01-01", end_date: "2026-06-30" },
  ];
  it("el pedido; si no, el que cubre hoy; si no, el más reciente", () => {
    expect(planElegido(planes, "p1", HOY)?.id).toBe("p1");
    expect(planElegido(planes, "otro", HOY)).toBeNull();
    expect(planElegido(planes, null, HOY)?.id).toBe("p2");
    expect(planElegido(planes, null, "2028-01-01")?.id).toBe("p3");
    expect(planElegido([], null, HOY)).toBeNull();
  });
});

describe("revisarCambiosDelAtleta", () => {
  function plan(): EstructuraGuardada {
    return {
      inicio: "2026-10-19",
      fin: "2026-11-15",
      bloques: [
        { id: "m1", inicio: "2026-10-19", fin: "2026-11-01", phase_code: "base", objetivo: "Base", horas: null, tipos: {} },
        { id: "m2", inicio: "2026-11-02", fin: "2026-11-15", phase_code: "base", objetivo: "Duatlón", horas: null, tipos: {} },
      ],
      semanas: [
        { id: "s1", lunes: "2026-10-19", mesocycle_id: "m1", microcycle_type: "CARGA", huecos: 0 },
        { id: "s2", lunes: "2026-10-26", mesocycle_id: "m1", microcycle_type: "CARGA", huecos: 0 },
        { id: "s3", lunes: "2026-11-02", mesocycle_id: "m2", microcycle_type: "CARGA", huecos: 0 },
        { id: "s4", lunes: "2026-11-09", mesocycle_id: "m2", microcycle_type: "CARGA", huecos: 0 },
      ],
    };
  }
  // El borrador con el que se abre: el del plan guardado (con sus semanas a mano).
  const borrador: BorradorDelMapa = borradorDesdeGuardado(plan());

  it("sin cambios no dice nada ni pide confirmar, aunque venga del grupo", () => {
    const g = plan();
    const c = planificarCambios(g, borrador, null, { de: "atleta" });
    const r = revisarCambiosDelAtleta(
      { guardado: g, bloquesAMano: {}, entrenos: 3, hechos: 1, aMano: 0, vinculo: { planDelGrupoId: "gp", planDelGrupoNombre: null, grupoId: null, grupoNombre: null } },
      c,
    );
    expect(c.sinCambios).toBe(true);
    expect(r).toEqual({ frases: [], bloqueos: [], confirmarVinculo: false });
  });

  it("bloquea quitar un bloque con ajustes a mano y no el que se queda", () => {
    const g = plan();
    const unido = ok(unirConSiguiente(borrador, 0));
    const c = planificarCambios(g, unido, null, { de: "atleta" });
    expect(c.bloquesQueSeQuitan).toEqual(["m2"]);
    const conM2 = revisarCambiosDelAtleta({ guardado: g, bloquesAMano: { m2: { modo: null, limitador: "carrera", ajustado: true } }, entrenos: 0, hechos: 0, aMano: 0, vinculo: null }, c);
    expect(conM2.bloqueos).toEqual([expect.stringMatching(/^«Duatlón» tiene a mano su limitador \(«carrera»\)/)]);
    const conM1 = revisarCambiosDelAtleta({ guardado: g, bloquesAMano: { m1: { modo: "x", limitador: null, ajustado: false } }, entrenos: 0, hechos: 0, aMano: 0, vinculo: null }, c);
    expect(conM1.bloqueos).toEqual([]);
  });

  it("en palabras del atleta: una semana con entrenos que sale es un bloqueo de «Semanas», no del grupo", () => {
    const g = plan();
    g.semanas[3]!.huecos = 2;
    const corto = ok(dividirBloque(borrador, 1, 1));
    const sinUltima: BorradorDelMapa = { ...corto, bloques: corto.bloques.slice(0, 2) };
    const c = planificarCambios(g, sinUltima, null, { de: "atleta" });
    expect(c.bloqueos).toEqual([expect.stringMatching(/tiene 2 entrenos y saldría del plan: quítalos antes en Semanas/)]);
    expect(planificarCambios(g, sinUltima, null).bloqueos[0]).toMatch(/huecos del plan del grupo/);
  });
});
