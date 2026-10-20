import { describe, expect, it } from "vitest";

import type { ResumenTemporada } from "@/lib/ai/resumen-temporada-historica";
import { coserTemporadas, type FilaParaCoser, type TemporadaParaCoser } from "./continuidad";

const SIN_CITAS = { semanas: [], sesiones: [] };
const DESCARTES = { sin_evidencia: 0, fuera_de_temporada: 0, sesion_desconocida: 0, incompleta: 0 };

function resumen(r: Partial<ResumenTemporada>): ResumenTemporada {
  return { version: 1, idea: null, bloques: [], competiciones: [], calendario_club: null, progresiones: [], descartes: DESCARTES, ...r };
}

// Corte del 1-nov: 2025-11-01 es sábado, así que la semana del lunes 2025-10-27 la parte el corte.
const T2425 = (r: ResumenTemporada | null = null): TemporadaParaCoser => ({ id: "t24", desde: "2024-11-01", hasta: "2025-10-31", etiqueta: "24/25", resumen: r });
const T2526 = (r: ResumenTemporada | null = null): TemporadaParaCoser => ({ id: "t25", desde: "2025-11-01", hasta: "2026-10-31", etiqueta: "25/26", resumen: r });

const fila = (dia: string, h: number | null = 1): FilaParaCoser => ({ workout_day: dia, duracion_planificada_h: h });

describe("coserTemporadas — la carga a los dos lados del corte", () => {
  it("una frontera por par consecutivo, en orden de fechas aunque lleguen desordenadas", () => {
    const t23: TemporadaParaCoser = { id: "t23", desde: "2023-11-01", hasta: "2024-10-31", etiqueta: "23/24", resumen: null };
    const f = coserTemporadas([T2526(), t23, T2425()], []);
    expect(f.map((x) => [x.antes.etiqueta, x.despues.etiqueta, x.diasEntreMedias])).toEqual([
      ["23/24", "24/25", 0],
      ["24/25", "25/26", 0],
    ]);
  });

  it("las semanas de antes, la que el corte parte y las de después, con horas y sesiones de TODO el perfil", () => {
    const filas = [
      fila("2025-10-20", 2), // la semana anterior a la partida
      fila("2025-10-28", 1.5), // martes de la semana partida (antes del corte)
      fila("2025-11-02", 1), // domingo de la semana partida (después del corte)
      fila("2025-11-03", 3), // lunes de la primera semana entera de después
      fila("2025-11-04", null), // sin duración: cuenta como sesión, no como horas
    ];
    const [f] = coserTemporadas([T2425(), T2526()], filas, 2);
    expect(f.semanas.map((s) => [s.lunes, s.lado, s.horas, s.sesiones])).toEqual([
      ["2025-10-13", "antes", 0, 0],
      ["2025-10-20", "antes", 2, 1],
      ["2025-10-27", "partida", 2.5, 2],
      ["2025-11-03", "despues", 3, 2],
      ["2025-11-10", "despues", 0, 0],
    ]);
    expect(f.horasPorSemana).toEqual({ antes: 1, despues: 1.5 });
  });

  it("un corte en lunes no deja semana partida", () => {
    const a: TemporadaParaCoser = { id: "a", desde: "2024-09-02", hasta: "2025-08-31", etiqueta: "24/25", resumen: null };
    const b: TemporadaParaCoser = { id: "b", desde: "2025-09-01", hasta: "2026-08-31", etiqueta: "25/26", resumen: null };
    const [f] = coserTemporadas([a, b], [], 1);
    expect(f.semanas.map((s) => [s.lunes, s.lado])).toEqual([
      ["2025-08-25", "antes"],
      ["2025-09-01", "despues"],
    ]);
    expect(f.horasPorSemana).toEqual({ antes: null, despues: null });
  });

  it("temporadas con un hueco o solapadas (cortes distintos) lo dicen en días", () => {
    const a: TemporadaParaCoser = { id: "a", desde: "2024-07-01", hasta: "2025-06-30", etiqueta: "24/25", resumen: null };
    const [hueco] = coserTemporadas([a, T2526()], []);
    expect(hueco.diasEntreMedias).toBe(123);
    const [solape] = coserTemporadas([{ ...a, hasta: "2025-12-31" }, T2526()], []);
    expect(solape.diasEntreMedias).toBeLessThan(0);
  });
});

describe("coserTemporadas — lo que dicen los resúmenes a los dos lados", () => {
  const bloque = (desde: string, hasta: string, fase: "base" | "construccion" | null, cierre: "descarga" | null) => ({
    desde,
    hasta,
    fase,
    foco: "base aeróbica",
    cierre,
    citas: SIN_CITAS,
  });

  it("el bloque que cierra y el que abre; si el de antes llega al final sin cierre y el de después sigue con la misma fase, el corte lo parte", () => {
    const a = resumen({ bloques: [bloque("2025-06-02", "2025-08-31", "construccion", "descarga"), bloque("2025-09-01", "2025-11-02", "base", null)] });
    const b = resumen({ bloques: [bloque("2025-10-27", "2025-12-14", "base", "descarga")] });
    const [f] = coserTemporadas([T2425(a), T2526(b)], []);
    expect(f.bloqueQueCierra?.desde).toBe("2025-09-01");
    expect(f.bloqueQueAbre?.desde).toBe("2025-10-27");
    expect(f.bloquePartido).toBe(true);
  });

  it("un cierre visto (descarga) o una fase distinta: el corte NO parte el bloque", () => {
    const conCierre = resumen({ bloques: [bloque("2025-09-01", "2025-11-02", "base", "descarga")] });
    const b = resumen({ bloques: [bloque("2025-11-03", "2025-12-14", "base", null)] });
    expect(coserTemporadas([T2425(conCierre), T2526(b)], [])[0].bloquePartido).toBe(false);
    const otraFase = resumen({ bloques: [bloque("2025-11-03", "2025-12-14", "construccion", null)] });
    const sinCierre = resumen({ bloques: [bloque("2025-09-01", "2025-11-02", "base", null)] });
    expect(coserTemporadas([T2425(sinCierre), T2526(otraFase)], [])[0].bloquePartido).toBe(false);
  });

  it("sin resúmenes, solo la carga: nada de bloques, progresiones ni competiciones inventadas", () => {
    const [f] = coserTemporadas([T2425(), T2526()], [fila("2025-11-03")]);
    expect(f).toMatchObject({ bloqueQueCierra: null, bloqueQueAbre: null, bloquePartido: false, progresiones: [], competiciones: [], club: { antes: null, despues: null } });
  });

  it("las progresiones: la que sigue (misma disciplina y zona a los dos lados), la que se corta y la que empieza", () => {
    const prog = (disciplina: "natacion" | "ciclismo" | "carrera", zona: string | null, peldanos: string, desde: string, hasta: string) => ({
      disciplina,
      zona,
      peldanos,
      desde,
      hasta,
      citas: SIN_CITAS,
    });
    const a = resumen({
      progresiones: [
        prog("natacion", "Z6", "3x(6x200) → 3x(8x200)", "2025-09-15", "2025-10-26"),
        prog("ciclismo", "Z4", "4x8' → 3x12'", "2025-09-01", "2025-10-19"),
        prog("carrera", "Z2", "40' → 60'", "2025-03-01", "2025-04-30"), // lejos del corte: no cuenta
      ],
    });
    const b = resumen({
      progresiones: [
        prog("natacion", "z6", "2x[3x400+6x200]", "2025-11-03", "2025-11-30"),
        prog("carrera", "Z4", "5x1000 → 4x1500", "2025-11-10", "2025-12-21"),
      ],
    });
    const [f] = coserTemporadas([T2425(a), T2526(b)], []);
    expect(f.progresiones.map((p) => [p.disciplina, p.estado, p.antes?.peldanos ?? null, p.despues?.peldanos ?? null])).toEqual([
      ["natacion", "sigue", "3x(6x200) → 3x(8x200)", "2x[3x400+6x200]"],
      ["ciclismo", "se_corta", "4x8' → 3x12'", null],
      ["carrera", "empieza", null, "5x1000 → 4x1500"],
    ]);
  });

  it("las competiciones cerca del corte, con su lado, y el club si cruza la frontera", () => {
    const comp = (fecha: string) => ({ fecha, prueba: "70.3", senales: ["fila" as const], citas: SIN_CITAS });
    const a = resumen({
      competiciones: [comp("2025-10-19"), comp("2025-05-10")],
      calendario_club: { desde: "2025-09-15", hasta: "2025-10-31", nota: "club", citas: SIN_CITAS },
    });
    const b = resumen({
      competiciones: [comp("2025-11-09")],
      calendario_club: { desde: "2025-11-01", hasta: "2026-05-31", nota: "club", citas: SIN_CITAS },
    });
    const [f] = coserTemporadas([T2425(a), T2526(b)], []);
    expect(f.competiciones.map((c) => [c.fecha, c.lado])).toEqual([
      ["2025-10-19", "antes"],
      ["2025-11-09", "despues"],
    ]);
    expect(f.club.antes?.hasta).toBe("2025-10-31");
    expect(f.club.despues?.desde).toBe("2025-11-01");
  });

  it("una sola temporada no tiene fronteras", () => {
    expect(coserTemporadas([T2425()], [])).toEqual([]);
  });
});

describe("coserTemporadas — la línea continua: cortes mezclados y huecos, por las FECHAS", () => {
  // Las del 1-jul guardadas antes del 20-oct, el trozo recortado jul-oct y la de noviembre.
  const julio: TemporadaParaCoser = { id: "jul", desde: "2025-07-01", hasta: "2026-06-30", etiqueta: "25/26", resumen: null };
  const trozo: TemporadaParaCoser = { id: "trozo", desde: "2026-07-01", hasta: "2026-10-31", etiqueta: "2026", resumen: null };
  const nov: TemporadaParaCoser = { id: "nov", desde: "2026-11-01", hasta: "2027-10-31", etiqueta: "26/27", resumen: null };

  it("cortes mezclados seguidos: cada frontera en el primer día real de la de después, sin hueco ni solape", () => {
    const filas = [fila("2026-06-29", 2), fila("2026-07-01", 1), fila("2026-10-30", 3), fila("2026-11-02", 1)];
    const f = coserTemporadas([nov, julio, trozo], filas, 1);
    expect(f.map((x) => [x.antes.id, x.despues.id, x.diasEntreMedias])).toEqual([
      ["jul", "trozo", 0],
      ["trozo", "nov", 0],
    ]);
    // 2026-07-01 es miércoles: la semana del lunes 29-jun la parte el corte, y sale UNA vez con sus dos lados.
    expect(f[0].semanas.map((s) => [s.lunes, s.lado, s.horas])).toEqual([
      ["2026-06-22", "antes", 0],
      ["2026-06-29", "partida", 3],
      ["2026-07-06", "despues", 0],
    ]);
    // 2026-11-01 es domingo: la semana del lunes 26-oct la parte.
    expect(f[1].semanas.find((s) => s.lado === "partida")).toMatchObject({ lunes: "2026-10-26", horas: 3, sesiones: 1 });
    expect(f[1].semanas.find((s) => s.lunes === "2026-11-02")).toMatchObject({ lado: "despues", horas: 1 });
  });

  it("con hueco: la carga de antes ACABA con la de antes y la de después EMPIEZA con la de después (no se mide el hueco)", () => {
    const a: TemporadaParaCoser = { id: "a", desde: "2024-07-01", hasta: "2025-06-30", etiqueta: "24/25", resumen: null };
    const filas = [fila("2025-06-23", 2), fila("2025-06-30", 1), fila("2025-11-03", 4)];
    const [f] = coserTemporadas([a, T2526()], filas, 2);
    expect(f.diasEntreMedias).toBe(123);
    expect(f.semanas.map((s) => [s.lunes, s.lado, s.horas])).toEqual([
      ["2025-06-23", "antes", 2],
      ["2025-06-30", "antes", 1],
      ["2025-10-27", "despues", 0],
      ["2025-11-03", "despues", 4],
    ]);
    expect(f.horasPorSemana).toEqual({ antes: 1.5, despues: 2 });
  });

  it("a través de un hueco largo ni el bloque se da por partido ni la progresión «sigue»", () => {
    const a: TemporadaParaCoser = {
      id: "a",
      desde: "2024-07-01",
      hasta: "2025-06-30",
      etiqueta: "24/25",
      resumen: resumen({
        bloques: [{ desde: "2025-05-01", hasta: "2025-06-30", fase: "base", foco: "x", cierre: null, citas: SIN_CITAS }],
        progresiones: [{ disciplina: "natacion", zona: "Z6", peldanos: "a", desde: "2025-05-01", hasta: "2025-06-29", citas: SIN_CITAS }],
      }),
    };
    const b = T2526(
      resumen({
        bloques: [{ desde: "2025-11-01", hasta: "2025-12-14", fase: "base", foco: "x", cierre: null, citas: SIN_CITAS }],
        progresiones: [{ disciplina: "natacion", zona: "Z6", peldanos: "b", desde: "2025-11-03", hasta: "2025-11-30", citas: SIN_CITAS }],
      }),
    );
    const [f] = coserTemporadas([a, b], []);
    expect(f.bloquePartido).toBe(false);
    expect(f.progresiones.map((p) => p.estado)).toEqual(["se_corta", "empieza"]);
  });
});
