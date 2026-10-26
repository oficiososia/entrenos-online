import { describe, expect, it } from "vitest";

import { formatDuration, formatVolume } from "@/lib/format";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import { cargaDelCambio, type CambioVisible, type HuecoVista, type RecibeElAtleta } from "./plan-del-grupo-queries";
import { cargaDeHueco, huecosPorDia, tarjetaDeHueco, totalesComoAtleta, totalesDeHuecos } from "./semana-del-grupo";

/**
 * La semana del GRUPO con las piezas de la semana del atleta: el hueco como
 * tarjeta (lo que pinta `WorkoutCardBody`) y como carga de la columna de
 * TOTAL — por la MISMA cuenta que las asignaciones de un atleta.
 */

const SEMANA = "m-1";

function hueco(over: Partial<HuecoVista> = {}): HuecoVista {
  return {
    id: "h-1",
    microcycleId: SEMANA,
    weekStart: "2026-10-19",
    dia: 2,
    orden: 0,
    hora: null,
    disciplina: "carrera",
    zona: "Z4",
    familyId: "fam-umbral",
    peldano: 3,
    workoutId: 501,
    nivelRef: 5,
    titulo: null,
    fijado: false,
    notas: null,
    revision: 1,
    borrado: false,
    carreraId: null,
    tituloVisible: "6×1000 Z4 r1'",
    escalera: "Series de umbral",
    textoEscalera: "peldaño 3/8 · N5",
    duracionS: 3600,
    metros: null,
    ...over,
  };
}

function recibe(over: Partial<RecibeElAtleta> = {}): RecibeElAtleta {
  return {
    workoutId: 777,
    titulo: "5×1000 Z4 r1'",
    texto: "peldaño 3/8 · N3",
    nota: null,
    duracionS: 3000,
    metros: null,
    enSuPlan: null,
    ...over,
  };
}

describe("tarjetaDeHueco — el hueco con el aspecto de una sesión", () => {
  it("vista del grupo: el entreno de referencia, su medida y su peldaño", () => {
    const t = tarjetaDeHueco(hueco(), null, false);
    expect(t).toEqual({
      disciplina: "carrera",
      zona: "Z4",
      medida: formatDuration(3600),
      texto: "6×1000 Z4 r1'",
      peldano: "peldaño 3/8 · N5",
      fijado: false,
      noLeLlega: false,
    });
  });

  it("natación se mide en metros: los metros mandan sobre el tiempo", () => {
    const t = tarjetaDeHueco(hueco({ disciplina: "natacion", metros: 3000, duracionS: null }), null, false);
    expect(t.medida).toBe(formatVolume(3000));
  });

  it("texto libre sin entreno: sin medida (no se inventa)", () => {
    const t = tarjetaDeHueco(
      hueco({ disciplina: "gimnasio", workoutId: null, titulo: "Fuerza A", tituloVisible: "Fuerza A", duracionS: null, zona: null }),
      null,
      false,
    );
    expect(t.medida).toBeNull();
    expect(t.texto).toBe("Fuerza A");
  });

  it("«ver como Luis»: lo que RECIBE él, con su medida", () => {
    const t = tarjetaDeHueco(hueco(), recibe(), true);
    expect(t.texto).toBe("5×1000 Z4 r1'");
    expect(t.peldano).toBe("peldaño 3/8 · N3");
    expect(t.medida).toBe(formatDuration(3000));
  });

  it("«ver como» un hueco de una carrera a la que no va: no le llega", () => {
    expect(tarjetaDeHueco(hueco(), recibe({ noLeLlega: true }), true).noLeLlega).toBe(true);
  });

  it("«ver como» sin nada resuelto para él: lo del grupo, sin peldaño", () => {
    const t = tarjetaDeHueco(hueco(), null, true);
    expect(t.texto).toBe("6×1000 Z4 r1'");
    expect(t.peldano).toBeNull();
  });
});

describe("totalesDeHuecos — el total de la semana con la ÚNICA cuenta", () => {
  it("cada hueco cuenta por su entreno de referencia; lo que no trae duración va aparte", () => {
    const t = totalesDeHuecos([
      hueco({ id: "a", duracionS: 3600 }),
      hueco({ id: "b", dia: 4, duracionS: 1800 }),
      hueco({ id: "c", disciplina: "natacion", duracionS: null, metros: 3000 }),
      hueco({ id: "d", disciplina: "gimnasio", workoutId: null, titulo: "Fuerza A", duracionS: null }),
      hueco({ id: "e", disciplina: "carrera", workoutId: null, titulo: "Test 3 km en pista", duracionS: null }),
    ]);
    expect(t.carrera).toEqual({ duration: 5400, volume: 0, sessions: 3, sinDuracion: 1 });
    expect(t.natacion).toEqual({ duration: 0, volume: 3000, sessions: 1, sinDuracion: 1 });
    expect(t.fuerza.sessions).toBe(1);
    expect(t.ciclismo.sessions).toBe(0);
    expect(t.duracionTotal).toBe(5400);
    expect(t.sesionesTotales).toBe(5);
    // La fuerza nunca se mide en horas: no es un hueco de duración.
    expect(t.sinDuracionTotal).toBe(2);
  });

  it("es la misma cuenta que la de un atleta: un hueco suma lo mismo que la asignación de su entreno", () => {
    const asignacion = {
      id: "x",
      workout: { id: 501, description: "6×1000", variation_index: 3, structure: null, block: { id: 1, target_duration_seconds: 3600, target_volume_meters: null, disc_code: "carrera" } },
      session: null,
      planned_duration_s: null,
      strength_items: null,
      custom_description: null,
    } as unknown as AssignmentRow;
    expect(totalesDeHuecos([hueco()])).toEqual(totalesDeAsignaciones([asignacion]));
  });

  it("la fuerza solo cuenta sesiones", () => {
    expect(cargaDeHueco(hueco({ disciplina: "gimnasio", duracionS: 2700 }))).toEqual({
      code: "gimnasio",
      duration: 2700,
      volume: 0,
      fuerza: true,
    });
    const t = totalesDeHuecos([hueco({ disciplina: "gimnasio", duracionS: 2700 })]);
    expect(t.fuerza.sessions).toBe(1);
    expect(t.carrera.sessions).toBe(0);
  });
});

describe("la duración PEDIDA («Pide un entreno»: «2 h bici series Z4») cuenta en vez de la del entreno", () => {
  it("en la tarjeta, en el TOTAL del grupo y en «ver como Luis» (le llega la misma)", () => {
    const pedido = hueco({ id: "a", disciplina: "ciclismo", duracionS: 2400, duracionPedidaS: 7200 });
    const libre = hueco({ id: "b", disciplina: "ciclismo", workoutId: null, titulo: "Bici", duracionS: null, duracionPedidaS: 3600 });
    expect(tarjetaDeHueco(pedido, null, false).medida).toBe(formatDuration(7200));
    expect(tarjetaDeHueco(pedido, recibe({ duracionS: 1800 }), true).medida).toBe(formatDuration(7200));
    const t = totalesDeHuecos([pedido, libre, hueco({ id: "c", disciplina: "ciclismo", duracionS: 1800 })]);
    expect(t.ciclismo).toEqual({ duration: 7200 + 3600 + 1800, volume: 0, sessions: 3, sinDuracion: 0 });
    const luis = totalesComoAtleta([pedido], { a: recibe({ duracionS: 1800 }) }, new Map());
    expect(luis.ciclismo.duration).toBe(7200);
  });
});

describe("el NADO de texto suma en el TOTAL lo que enseña su tarjeta (`metrosDelNado`)", () => {
  // Un hueco de texto de Adarraga: sus 3000 m los mide el lector.
  const TEXTO = `Natación
6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`;
  const deCatalogo = hueco({ id: "a", disciplina: "natacion", duracionS: null, metros: 2000 });
  const leido = hueco({ id: "b", disciplina: "natacion", workoutId: null, titulo: TEXTO, tituloVisible: TEXTO, duracionS: null, metros: null });
  const pedido = hueco({ id: "c", disciplina: "natacion", workoutId: null, titulo: "Nado", tituloVisible: "Nado", duracionS: null, metros: null, distanciaPedidaM: 2500 });

  it("la distancia pedida y los metros leídos del texto cuentan, como en la tarjeta", () => {
    for (const h of [deCatalogo, leido, pedido]) {
      expect(formatVolume(cargaDeHueco(h).volume)).toBe(tarjetaDeHueco(h, null, false).medida);
    }
    expect(totalesDeHuecos([deCatalogo, leido, pedido]).natacion.volume).toBe(2000 + 3000 + 2500);
  });

  it("«ver como Luis»: la distancia pedida le llega igual y el texto es el suyo", () => {
    const t = totalesComoAtleta([leido, pedido], { b: recibe({ workoutId: null, titulo: TEXTO, metros: null }) }, new Map());
    expect(t.natacion.volume).toBe(3000 + 2500);
  });

  it("fuera del nado no se leen metros del texto", () => {
    const rodaje = hueco({ disciplina: "carrera", workoutId: null, titulo: "10 km Z2", tituloVisible: "10 km Z2", metros: null });
    expect(cargaDeHueco(rodaje).volume).toBe(0);
  });
});

describe("huecosPorDia — días dobles y triples en su orden", () => {
  it("reparte por día y ordena por `orden` (y el id para desempatar); ignora otras semanas", () => {
    const dias = huecosPorDia(
      [
        hueco({ id: "b", dia: 1, orden: 1 }),
        hueco({ id: "a", dia: 1, orden: 1 }),
        hueco({ id: "c", dia: 1, orden: 0 }),
        hueco({ id: "d", dia: 7, orden: 0 }),
        hueco({ id: "z", microcycleId: "otra", dia: 1, orden: 0 }),
      ],
      SEMANA,
    );
    expect(dias).toHaveLength(7);
    expect(dias[0]!.map((h) => h.id)).toEqual(["c", "a", "b"]);
    expect(dias[6]!.map((h) => h.id)).toEqual(["d"]);
    expect(dias.slice(1, 6).every((d) => d.length === 0)).toBe(true);
  });
});

describe("totalesComoAtleta — el TOTAL con «ver como Luis» es lo que recibe Luis", () => {
  const semana = [
    hueco({ id: "a", disciplina: "carrera", duracionS: 3600 }),
    hueco({ id: "b", disciplina: "carrera", duracionS: 3000, carreraId: "c-1" }),
    hueco({ id: "c", disciplina: "ciclismo", duracionS: 5400 }),
    hueco({ id: "d", disciplina: "carrera", duracionS: 2400 }),
    hueco({ id: "e", disciplina: "natacion", duracionS: null, metros: 3000 }),
  ];
  const suyo: Record<string, RecibeElAtleta> = {
    a: recibe({ duracionS: 2700 }),
    b: recibe({ duracionS: 2000, noLeLlega: true }),
    c: recibe({ duracionS: 4800 }),
    d: recibe({ duracionS: 2100 }),
    e: recibe({ duracionS: null, metros: 2500 }),
  };
  const cambio = (slotId: string, carga: CambioVisible["carga"]): [string, Pick<CambioVisible, "carga">] => [slotId, { carga }];

  it("suma SU entreno de cada hueco y no los que no le llegan", () => {
    const t = totalesComoAtleta(semana, suyo, new Map());
    expect(t.carrera.duration).toBe(2700 + 2100);
    expect(t.carrera.sessions).toBe(2);
    expect(t.ciclismo.duration).toBe(4800);
    expect(t.natacion.volume).toBe(2500);
    // No es la cuenta del grupo.
    expect(t.duracionTotal).not.toBe(totalesDeHuecos(semana).duracionTotal);
  });

  it("con sus cambios: quitado no cuenta, cambiado cuenta el suyo, movido cuenta el mismo", () => {
    const cambios = new Map([
      cambio("a", { tipo: "ninguna" }),
      cambio("c", { tipo: "otra", disciplina: "carrera", duracionS: 1800, metros: null }),
      cambio("d", { tipo: "la_que_recibe" }),
    ]);
    const t = totalesComoAtleta(semana, suyo, cambios);
    expect(t.carrera.duration).toBe(1800 + 2100);
    expect(t.carrera.sessions).toBe(2);
    expect(t.ciclismo.sessions).toBe(0);
    expect(t.sesionesTotales).toBe(3);
  });

  it("cargaDelCambio: quitado → nada; movido → lo que recibe; cambiado → el suyo, con su medida o sin medir", () => {
    const fichas = new Map([[42, { duracionS: 1800, metros: null }]]);
    expect(cargaDelCambio("quitado", null, "carrera", fichas)).toEqual({ tipo: "ninguna" });
    expect(cargaDelCambio("movido", { fecha: "2026-10-21", titulo: null, workoutId: 501 }, "carrera", fichas)).toEqual({ tipo: "la_que_recibe" });
    expect(cargaDelCambio("cambiado", { fecha: "2026-10-20", titulo: null, workoutId: 42 }, "carrera", fichas)).toEqual({
      tipo: "otra",
      disciplina: "carrera",
      duracionS: 1800,
      metros: null,
    });
    expect(cargaDelCambio("cambiado", { fecha: "2026-10-20", titulo: "Rodaje suave", workoutId: null, disciplina: "carrera" }, "ciclismo", fichas)).toEqual({
      tipo: "otra",
      disciplina: "carrera",
      duracionS: null,
      metros: null,
    });
  });
});
