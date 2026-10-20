import { describe, expect, it } from "vitest";

import {
  cadenasMultideporte,
  carrerasRapidasSinPlan,
  detectarCompeticiones,
  percentil,
  PARAMETROS_DE_COMPETICIONES,
  type FicheroParaDetectar,
  type FilaParaDetectar,
} from "./competiciones";
import type { Hecho } from "./filas";

/* Datos inventados: un atleta de pruebas, nada real. */

const MIN = 60_000;
/** Un fichero que empieza `desdeMin` minutos después de las 9:00 UTC de ese día y dura `durMin`. */
function fit(dia: string, deporte: string | null, desdeMin: number, durMin: number): FicheroParaDetectar {
  return { dia, deporte, inicioMs: Date.parse(`${dia}T09:00:00Z`) + desdeMin * MIN, duracionS: durMin * 60 };
}

function carrera(dia: string, min: number, km: number, plan = false): FilaParaDetectar {
  return {
    dia,
    tipo: "Run",
    planificado: plan ? { duracionH: min / 60, distanciaM: null } : null,
    hecho: { duracionH: min / 60, distanciaM: km * 1000 } as Hecho,
  };
}

/** 40 rodajes planificados de 50 min y 8-10 km (2,7-3,3 m/s): la base del percentil. */
const rodajes: FilaParaDetectar[] = Array.from({ length: 40 }, (_, i) =>
  carrera(`2025-0${1 + (i % 9)}-${String(1 + (i % 27)).padStart(2, "0")}`, 50, 8 + (i % 5) * 0.5, true),
);

describe("cadenasMultideporte", () => {
  it("un triatlón: nado → bici → carrera con transiciones de 2-3 min → alta", () => {
    const r = cadenasMultideporte([fit("2025-06-15", "Swim", 0, 12), fit("2025-06-15", "Ride", 14, 32), fit("2025-06-15", "Run", 49, 17)]);
    expect(r).toEqual([
      { dia: "2025-06-15", tipo: "triatlon", duracionMin: 66, tramos: "N-B-C", senales: ["cadena_multideporte"], confianza: "alta" },
    ]);
  });

  it("un duatlón C-B-C → alta; sin el segundo tramo a pie (C-B) → media", () => {
    const completo = cadenasMultideporte([fit("2025-03-16", "Run", 0, 16), fit("2025-03-16", "Ride", 17, 28), fit("2025-03-16", "Run", 46, 9)]);
    expect(completo[0]).toMatchObject({ tipo: "duatlon", tramos: "C-B-C", confianza: "alta" });
    const corto = cadenasMultideporte([fit("2025-04-05", "Run", 0, 20), fit("2025-04-05", "Ride", 22, 55)]);
    expect(corto[0]).toMatchObject({ tipo: "duatlon", tramos: "C-B", confianza: "media" });
  });

  it("un brick de entreno (empieza por bici) o con huecos de 10-15 min no es cadena", () => {
    expect(cadenasMultideporte([fit("2025-05-10", "Ride", 0, 90), fit("2025-05-10", "Run", 92, 20)])).toEqual([]);
    expect(cadenasMultideporte([fit("2025-05-11", "Run", 0, 20), fit("2025-05-11", "Ride", 32, 60), fit("2025-05-11", "Run", 104, 15)])).toEqual([]);
  });

  it("un fichero de transición sin deporte no rompe la cadena ni cuenta como tramo", () => {
    const r = cadenasMultideporte([
      fit("2025-07-12", "Swim", 0, 11),
      fit("2025-07-12", null, 11, 2),
      fit("2025-07-12", "Ride", 13, 30),
      fit("2025-07-12", "Run", 44, 16),
    ]);
    expect(r[0]).toMatchObject({ tramos: "N-B-C", duracionMin: 60, confianza: "alta" });
  });

  it("el mismo fichero en dos ZIP cuenta una vez", () => {
    const xs = [fit("2025-06-29", "Swim", 0, 12), fit("2025-06-29", "Ride", 13, 35), fit("2025-06-29", "Run", 50, 18)];
    expect(cadenasMultideporte([...xs, ...xs])).toHaveLength(1);
  });

  it("los parámetros se pueden cambiar: con transiciones de 15 min el brick con huecos sí sale", () => {
    const xs = [fit("2025-05-11", "Run", 0, 20), fit("2025-05-11", "Ride", 32, 60), fit("2025-05-11", "Run", 104, 15)];
    expect(cadenasMultideporte(xs, { ...PARAMETROS_DE_COMPETICIONES, transicionMaxMin: 15 })).toHaveLength(1);
  });
});

describe("carrerasRapidasSinPlan", () => {
  it("una carrera sin plan por encima del p95 de sus carreras: confianza por duración", () => {
    const r = carrerasRapidasSinPlan([
      ...rodajes,
      carrera("2026-01-11", 32, 10.1), // 10K: 5,26 m/s, 32 min → alta
      carrera("2025-12-31", 17, 5), // 5K → media
      carrera("2025-12-10", 9, 3), // 3 km → baja (¿un test?)
    ]);
    expect(r.map((c) => [c.dia, c.confianza, c.duracionMin])).toEqual([
      ["2026-01-11", "alta", 32],
      ["2025-12-31", "media", 17],
      ["2025-12-10", "baja", 9],
    ]);
  });

  it("si está planificada no dispara, por rápida que sea", () => {
    expect(carrerasRapidasSinPlan([...rodajes, carrera("2026-02-08", 15, 5, true)])).toEqual([]);
  });

  it("una velocidad imposible a pie (bici mal etiquetada) no cuenta", () => {
    expect(carrerasRapidasSinPlan([...rodajes, carrera("2026-02-09", 30, 20)])).toEqual([]);
  });

  it("con pocas carreras el percentil no dice nada y no dispara", () => {
    expect(carrerasRapidasSinPlan([carrera("2026-01-11", 32, 10.1), ...rodajes.slice(0, 5)])).toEqual([]);
  });

  it("el título, el IF, el RPE no entran: un rodaje con RPE 10 y título de prueba no es competición", () => {
    const fila = { ...carrera("2025-04-01", 50, 9), hecho: { duracionH: 50 / 60, distanciaM: 9000, rpe: 10, ifTp: 1.1 } as Hecho };
    expect(carrerasRapidasSinPlan([...rodajes, fila])).toEqual([]);
  });
});

describe("detectarCompeticiones", () => {
  it("una por día: la cadena manda y la carrera rápida del mismo día se suma como señal", () => {
    const filas = [...rodajes, carrera("2025-03-22", 16, 5.2)];
    const ficheros = [fit("2025-03-22", "Run", 0, 16), fit("2025-03-22", "Ride", 17, 28), fit("2025-03-22", "Run", 46, 9)];
    const r = detectarCompeticiones(filas, ficheros);
    expect(r).toEqual([
      {
        dia: "2025-03-22",
        tipo: "duatlon",
        duracionMin: 55,
        tramos: "C-B-C",
        senales: ["cadena_multideporte", "carrera_rapida_sin_plan"],
        confianza: "alta",
      },
    ]);
  });

  it("en orden de fecha, y sin ficheros sale solo lo de las filas", () => {
    const r = detectarCompeticiones([...rodajes, carrera("2026-06-07", 32, 10), carrera("2025-12-31", 17, 5)], []);
    expect(r.map((c) => c.dia)).toEqual(["2025-12-31", "2026-06-07"]);
  });
});

describe("percentil", () => {
  it("el de la posición ⌊q·n⌋", () => {
    expect(percentil([5, 1, 3, 2, 4], 0.95)).toBe(5);
    expect(percentil([1, 2, 3, 4], 0.5)).toBe(3);
    expect(percentil([], 0.5)).toBeNull();
  });
});
