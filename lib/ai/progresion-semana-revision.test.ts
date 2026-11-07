/**
 * «Revisar con IA»: cada corrección del modelo se valida con las reglas de
 * siempre ANTES de enseñarla. Sin modelo: las respuestas están escritas aquí.
 */
import { describe, expect, it } from "vitest";

import type { HuecoNuevoDeCopia } from "@/lib/grupos/duplicar-huecos";
import type { HuecoDelGrupo } from "@/lib/grupos/hueco";
import type { SesionDelBanco } from "@/lib/periodization/evaluar-progresion-semana";
import {
  correccionesDeLaIA,
  leerRespuestaDelModelo,
  mensajeDeLaRevision,
  sesionDeLaCopia,
  sesionDelHueco,
} from "./progresion-semana-revision";
import { sinLasDeIA } from "./progresion-semana-ediciones";

const SEMANA = "sem-2";

function hueco(id: string, dia: number, disciplina: string, titulo: string | null, extra: Partial<HuecoDelGrupo> = {}): HuecoDelGrupo {
  return {
    id,
    microcycleId: "sem-1",
    weekStart: "2026-10-19",
    dia,
    orden: 0,
    hora: null,
    disciplina,
    zona: null,
    familyId: null,
    peldano: null,
    workoutId: null,
    nivelRef: null,
    titulo,
    fijado: true,
    notas: null,
    revision: 1,
    borrado: false,
    ...extra,
  };
}

/** La copia del código: la de origen tal cual (o con lo que se le pase). */
function copia(h: HuecoDelGrupo, extra: Partial<HuecoNuevoDeCopia> = {}): HuecoNuevoDeCopia {
  return {
    origenId: h.id,
    microcycleId: SEMANA,
    dia: h.dia,
    orden: h.orden,
    hora: null,
    disciplina: h.disciplina,
    zona: null,
    familyId: h.familyId,
    peldano: h.peldano,
    workoutId: h.workoutId,
    nivelRef: h.nivelRef,
    titulo: h.titulo,
    fijado: true,
    notas: null,
    carreraId: null,
    duracionPedidaS: h.duracionPedidaS ?? null,
    distanciaPedidaM: h.distanciaPedidaM ?? null,
    motivo: null,
    motivoDelTexto: "meseta",
    porQue: "meseta",
    ...extra,
  };
}

// La semana N: martes de series en bici, miércoles de rodaje, viernes de tempo en bici, sábado de series a pie y la fuerza.
const MARTES = hueco("mar", 2, "ciclismo", "Ciclismo\n20'Z1 3x10'Z3/3'Z1 10'Z1", { duracionPedidaS: 3540 });
const MIERCOLES = hueco("mie", 3, "carrera", "Carrera\n45'Z1", { duracionPedidaS: 2700 });
const VIERNES = hueco("vie", 5, "ciclismo", "Ciclismo\n30'Z1 20'Z3 10'Z1", { duracionPedidaS: 3600 });
const SABADO = hueco("sab", 6, "carrera", "Carrera\n15'Z1 6x4'Z4/2'Z1 10'Z1", { duracionPedidaS: 3600 });
const FUERZA = hueco("fue", 2, "gimnasio", "Fuerza A", { orden: 1 });
const ORIGEN = [MARTES, MIERCOLES, VIERNES, SABADO, FUERZA];
const COPIAS = ORIGEN.map((h) => copia(h));

/** La semana que devuelve el modelo: la del código, con lo que se le cambie por día. */
function respuesta(cambios: Record<string, Partial<SesionDelBanco>> = {}): SesionDelBanco[] {
  return COPIAS.map((n) => ({ ...sesionDeLaCopia(n)!, cambio: "igual", ...(cambios[n.origenId] ?? {}) }));
}

const revisar = (propuestas: SesionDelBanco[], copias: HuecoNuevoDeCopia[] = COPIAS) =>
  correccionesDeLaIA({ semana: SEMANA, copias, huecosDelOrigen: ORIGEN, propuestas, pasos: 1 });

describe("correccionesDeLaIA — lo que pasa sus reglas entra como edición de IA", () => {
  it("la semana igual: nada que enseñar", () => {
    const r = revisar(respuesta());
    expect(r).toMatchObject({ ediciones: [], aceptadas: [], descartadas: [], iguales: 5 });
  });

  it("una corrección dentro de su techo y con sus zonas: una edición «texto» con ia y la cabecera de su hueco", () => {
    const r = revisar(respuesta({ mar: { texto: "20'Z1 3x12'Z3/3'Z1 10'Z1", duracion_s: 3900, cambio: "+2' por pieza" } }));
    expect(r.ediciones).toEqual([
      { semana: SEMANA, origen: "mar", accion: "texto", titulo: "Ciclismo\n20'Z1 3x12'Z3/3'Z1 10'Z1", duracionS: 3900, ia: true },
    ]);
    expect(r.aceptadas).toEqual([
      { origen: "mar", dia: 2, disciplina: "ciclismo", antes: "20'Z1 3x10'Z3/3'Z1 10'Z1", despues: "20'Z1 3x12'Z3/3'Z1 10'Z1", cambio: "+2' por pieza" },
    ]);
    expect(r.descartadas).toEqual([]);
  });

  it("tira la que pasa su techo medido (6x4' → 10x4') y lo cuenta", () => {
    const r = revisar(respuesta({ sab: { texto: "15'Z1 10x4'Z4/2'Z1 10'Z1", duracion_s: 4980 } }));
    expect(r.ediciones).toEqual([]);
    expect(r.descartadas).toEqual([expect.objectContaining({ origen: "sab", motivo: "salto_sobre_techo" })]);
  });

  it("tira la que cambia las zonas de una sesión suave (un rodaje Z1 con cambios a Z5)", () => {
    const r = revisar(respuesta({ mie: { texto: "45'Z1 4x20\" Z5" } }));
    expect(r.ediciones).toEqual([]);
    expect(r.descartadas).toEqual([expect.objectContaining({ origen: "mie", motivo: "zonas_en_suave" })]);
  });

  it("tira la que clona la forma de OTRA sesión de la semana (el tempo del viernes pasa a ser las series del martes)", () => {
    const r = revisar(respuesta({ vie: { texto: "20'Z1 3x10'Z3/3'Z1 10'Z1", duracion_s: 3540 } }));
    expect(r.ediciones).toEqual([]);
    expect(r.descartadas).toEqual([expect.objectContaining({ origen: "vie", motivo: "clon" })]);
  });

  it("tira lo que no se lee, lo que mueve de día, lo de fuerza y lo que ya editó él", () => {
    const editadas = COPIAS.map((n) => (n.origenId === "mar" ? { ...n, editado: "texto" as const } : n));
    const propuestas = respuesta({
      mar: { texto: "20'Z1 3x11'Z3/3'Z1 10'Z1" },
      mie: { texto: "esto no es un entreno" },
      sab: { dia: 7 },
      fue: { texto: "Fuerza B" },
    });
    const r = revisar(propuestas, editadas);
    expect(r.ediciones).toEqual([]);
    const motivos = Object.fromEntries(r.descartadas.filter((d) => d.dia !== 6).map((d) => [`${d.dia}-${d.origen ?? "nueva"}`, d.motivo]));
    expect(motivos).toEqual({ "2-mar": "editada_por_ti", "3-mie": "ilegible", "7-nueva": "sin_pareja", "2-fue": "no_editable" });
    // La copia que el modelo «movió» se queda como la hizo el código.
    expect(r.descartadas).toContainEqual(expect.objectContaining({ origen: "sab", motivo: "sin_pareja" }));
  });

  it("dos correcciones no se clonan entre sí, y una buena sigue entrando aunque otra se tire", () => {
    const r = revisar(
      respuesta({
        mar: { texto: "20'Z1 3x12'Z3/3'Z1 10'Z1", duracion_s: 3900 },
        sab: { texto: "15'Z1 12x4'Z4/2'Z1 10'Z1", duracion_s: 5700 },
      }),
    );
    expect(r.ediciones.map((e) => e.origen)).toEqual(["mar"]);
    expect(r.descartadas.map((d) => d.motivo)).toEqual(["salto_sobre_techo"]);
    expect(mensajeDeLaRevision(r)).toBe("La IA corrige 1 sesión (marcadas con «IA»). Quité 1 propuesta de la IA: 1 porque pasaba su techo.");
  });
});

describe("leer lo que contesta el modelo", () => {
  it("acepta el array con ``` alrededor y rechaza lo que no es su esquema", () => {
    const ok = leerRespuestaDelModelo('```json\n[{"dia":2,"disciplina":"ciclismo","texto":"60\'Z1","duracion_s":3600,"distancia_m":null,"cambio":"igual"}]\n```');
    expect(ok).toMatchObject({ ok: true, sesiones: [{ dia: 2, disciplina: "ciclismo", texto: "60'Z1", duracion_s: 3600 }] });
    expect(leerRespuestaDelModelo("Aquí tienes la semana: …").ok).toBe(false);
    expect(leerRespuestaDelModelo('[{"dia":9,"disciplina":"remo","texto":""}]')).toMatchObject({ ok: false });
  });
});

describe("las sesiones del plan como las ve el prompt", () => {
  it("un hueco de texto pierde su cabecera y guarda su título propio; uno de la biblioteca enseña su entreno", () => {
    expect(sesionDelHueco(hueco("x", 4, "ciclismo", "Ciclismo · RODILLO\n60'Z1", { duracionPedidaS: 3600 }))).toEqual({
      dia: 4,
      disciplina: "ciclismo",
      texto: "60'Z1",
      duracion_s: 3600,
      distancia_m: null,
      titulo_tp: "RODILLO",
    });
    expect(sesionDelHueco(hueco("y", 2, "carrera", null, { workoutId: 501 }), (id) => (id === 501 ? "8x400 Z4" : undefined))).toMatchObject({ texto: "8x400 Z4" });
    expect(sesionDeLaCopia(copia(MIERCOLES, { porQue: "racha" }))).toMatchObject({ texto: "45'Z1", cambio: "racha" });
  });

  it("«Deshacer IA» quita solo las ediciones de la IA", () => {
    const suyas = { semana: SEMANA, origen: "mar", accion: "igual" as const };
    const deIA = { semana: SEMANA, origen: "sab", accion: "texto" as const, titulo: "Carrera\n50'Z1", ia: true };
    expect(sinLasDeIA([suyas, deIA])).toEqual([suyas]);
    expect(sinLasDeIA(undefined)).toEqual([]);
  });
});

describe("correccionesDeLaIA — la MISMA red que la del código (ronda 3b, 4-nov-2026)", () => {
  const PISTA = hueco("pis", 1, "carrera", "Carrera\n2x(8x200Z6 r=30\"Z1)R=5'Z1", { duracionPedidaS: 3000 });
  const propuesta: SesionDelBanco = { dia: 1, disciplina: "carrera", texto: "2x(9x200Z6 r=30\"Z1)R=5'Z1", duracion_s: 3300, distancia_m: null, cambio: "+1 rep" };
  const conPasos = (pasos: number) => correccionesDeLaIA({ semana: SEMANA, copias: [copia(PISTA)], huecosDelOrigen: [PISTA], propuestas: [propuesta], pasos });

  it("con la duración del hueco: la repetición de más que el código daría (×1,125 en una carrera corta) entra", () => {
    expect(conPasos(1).ediciones).toHaveLength(1);
  });

  it("y con los pasos desde la base: en la primera semana de un bloque nuevo (0) no entra", () => {
    expect(conPasos(0).ediciones).toHaveLength(0);
    expect(conPasos(0).descartadas).toEqual([expect.objectContaining({ origen: "pis", motivo: "doctrina" })]);
  });
});
