/**
 * A quién llegan el «empujón» de los últimos días y el cierre del mes del
 * grupo (`avisos-metas.ts`, puro): nunca a quien no participa, está excluido
 * en silencio, de descarga o en un grupo demasiado pequeño para cifras; uno
 * por atleta y mes; y nunca un «vais mal».
 */
import { describe, expect, it } from "vitest";

import {
  enVentanaDeCierre,
  enVentanaDeEmpujon,
  filasDeEstado,
  metaPideEmpujon,
  nuevosDe,
  PARAMETROS_AVISOS_POR_DEFECTO as P,
  parametrosDesdeFilas,
  seleccionarCierre,
  seleccionarEmpujon,
  type FilaEstadoMeta,
} from "@/lib/grupo-social/avisos-metas";

const G = "00000000-0000-0000-0000-000000000031";
const G2 = "00000000-0000-0000-0000-000000000032";
const fila = (x: Partial<FilaEstadoMeta> = {}): FilaEstadoMeta => ({
  group_id: G,
  mes: "2026-11",
  clave: "total",
  modo: "auto",
  hecho: 100,
  objetivo: 120,
  alcanzada: false,
  record_batido: false,
  participantes: 5,
  athlete_id: "a",
  participa: true,
  de_descarga: false,
  ...x,
});
// 26-nov (quedan 4 días): esperado = 120 × 26/30 = 104.
const HOY = "2026-11-26";

describe("ventanas", () => {
  it("el empujón, cuando quedan de 1 a 5 días (sin contar hoy)", () => {
    expect(enVentanaDeEmpujon("2026-11-24", P)).toBe(false);
    expect(enVentanaDeEmpujon("2026-11-25", P)).toBe(true);
    expect(enVentanaDeEmpujon("2026-11-29", P)).toBe(true);
    expect(enVentanaDeEmpujon("2026-11-30", P)).toBe(false);
    expect(enVentanaDeEmpujon("2026-02-23", P)).toBe(true); // febrero de 28
  });

  it("el cierre, los primeros 7 días", () => {
    expect(enVentanaDeCierre("2026-12-01")).toBe(true);
    expect(enVentanaDeCierre("2026-12-07")).toBe(true);
    expect(enVentanaDeCierre("2026-12-08")).toBe(false);
  });
});

describe("¿la meta pide empujón?", () => {
  it("por detrás del ritmo pero alcanzable: sí", () => {
    expect(metaPideEmpujon(fila({ hecho: 100 }), HOY, P)).toBe(true);
  });

  it("al ritmo o por delante: no (no hace falta)", () => {
    expect(metaPideEmpujon(fila({ hecho: 104 }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ hecho: 115 }), HOY, P)).toBe(false);
  });

  it("demasiado lejos: no (sería un «vais mal»)", () => {
    // 95 % de 104 = 98,8: con 98 la proyección (113,1) no llega al 95 % de 120.
    expect(metaPideEmpujon(fila({ hecho: 98 }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ hecho: 60 }), HOY, P)).toBe(false);
  });

  it("alcanzada, en descarga, sin meta, sin cifras o sin objetivo: no", () => {
    expect(metaPideEmpujon(fila({ alcanzada: true }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ modo: "descarga" }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ modo: "sin_meta" }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ hecho: null }), HOY, P)).toBe(false);
    expect(metaPideEmpujon(fila({ objetivo: 0 }), HOY, P)).toBe(false);
  });

  it("los umbrales son parámetros", () => {
    expect(metaPideEmpujon(fila({ hecho: 90 }), HOY, { empujonMinimo: 0.8, empujonProyeccion: 0.85 })).toBe(true);
  });
});

describe("seleccionarEmpujon", () => {
  it("uno por atleta y mes, juntando sus metas en orden (Total primero)", () => {
    const r = seleccionarEmpujon([fila({ clave: "ciclismo" }), fila({ clave: "total" }), fila({ athlete_id: "b" })], HOY, P);
    expect(r).toEqual([
      { athlete_id: "a", motivo: "empujon_mes", item_id: `${G}:2026-11:empujon`, aviso: { tipo: "empujon", mes: "2026-11", metas: ["total", "ciclismo"] } },
      { athlete_id: "b", motivo: "empujon_mes", item_id: `${G}:2026-11:empujon`, aviso: { tipo: "empujon", mes: "2026-11", metas: ["total"] } },
    ]);
  });

  it("solo en las metas en las que participa (sin referencia o excluido en silencio: fuera)", () => {
    const r = seleccionarEmpujon(
      [fila({ athlete_id: "a", clave: "natacion", participa: false }), fila({ athlete_id: "a", clave: "total" }), fila({ athlete_id: "x", participa: false })],
      HOY,
      P,
    );
    expect(r.map((x) => [x.athlete_id, x.aviso])).toEqual([["a", { tipo: "empujon", mes: "2026-11", metas: ["total"] }]]);
  });

  it("a quien está de descarga esta semana, nada", () => {
    expect(seleccionarEmpujon([fila({ de_descarga: true })], HOY, P)).toEqual([]);
  });

  it("grupo pequeño (menos de 3 OTROS): nada, delataría a los demás", () => {
    expect(seleccionarEmpujon([fila({ participantes: 3 })], HOY, P)).toEqual([]);
    expect(seleccionarEmpujon([fila({ participantes: 4 })], HOY, P)).toHaveLength(1);
  });

  it("con el interruptor a 0 o fuera de la ventana, nada", () => {
    expect(seleccionarEmpujon([fila()], HOY, { ...P, empujon: 0 })).toEqual([]);
    expect(seleccionarEmpujon([fila({ hecho: 50, objetivo: 120 })], "2026-11-10", P)).toEqual([]);
  });
});

describe("seleccionarCierre", () => {
  const oct = (x: Partial<FilaEstadoMeta>) => fila({ mes: "2026-10", ...x });

  it("X de Y metas (fuera las «sin meta») y los récords; a todos los que comparten, uno por atleta", () => {
    const filas = [
      oct({ clave: "total", alcanzada: true }),
      oct({ clave: "natacion", record_batido: true }),
      oct({ clave: "fuerza", modo: "sin_meta", alcanzada: true }),
      oct({ clave: "total", athlete_id: "b", participa: false, alcanzada: true }),
      oct({ clave: "natacion", athlete_id: "b", record_batido: true }),
    ];
    const r = seleccionarCierre(filas, "2026-11-01", P);
    const aviso = { tipo: "cierre", mes: "2026-10", conseguidas: 1, total: 2, records: ["natacion"] };
    expect(r).toEqual([
      { athlete_id: "a", motivo: "cierre_mes", item_id: `${G}:2026-10:cierre`, aviso },
      { athlete_id: "b", motivo: "cierre_mes", item_id: `${G}:2026-10:cierre`, aviso },
    ]);
  });

  it("sin ninguna meta conseguida ni récord: no hay cierre (nunca «vais mal»)", () => {
    expect(seleccionarCierre([oct({}), oct({ clave: "ciclismo" })], "2026-11-01", P)).toEqual([]);
  });

  it("cada grupo con su resumen", () => {
    const r = seleccionarCierre([oct({ alcanzada: true }), oct({ group_id: G2, athlete_id: "c" })], "2026-11-01", P);
    expect(r.map((x) => x.athlete_id)).toEqual(["a"]);
  });

  it("con el interruptor a 0 o pasado el día 7, nada", () => {
    expect(seleccionarCierre([oct({ alcanzada: true })], "2026-11-01", { cierre: 0 })).toEqual([]);
    expect(seleccionarCierre([oct({ alcanzada: true })], "2026-11-08", P)).toEqual([]);
  });
});

describe("lectura de la base", () => {
  it("filasDeEstado valida y convierte (numeric llega como texto)", () => {
    const r = filasDeEstado([
      { ...fila(), mes: "2026-11-01", hecho: "100.5", objetivo: "120", participantes: 5 },
      { ...fila(), clave: "remo" },
      { ...fila(), modo: "otro" },
      null,
    ]);
    expect(r).toEqual([fila({ hecho: 100.5 })]);
  });

  it("parametrosDesdeFilas: lo que falte, por defecto; lo raro, fuera", () => {
    expect(parametrosDesdeFilas(null)).toEqual(P);
    expect(
      parametrosDesdeFilas([
        { clave: "metas_aviso_empujon", valor: "0" },
        { clave: "metas_empujon_dias", valor: 3 },
        { clave: "meta_minimo_participantes", valor: "4" },
        { clave: "otra", valor: 9 },
        { clave: "metas_aviso_cierre", valor: "x" },
      ]),
    ).toEqual({ ...P, empujon: 0, empujonDias: 3, minimoParticipantes: 4 });
  });

  it("nuevosDe: solo lo que la base dio por nuevo (idempotente)", () => {
    const c = seleccionarEmpujon([fila(), fila({ athlete_id: "b" })], HOY, P);
    expect(nuevosDe(c, [{ athlete_id: "b", motivo: "empujon_mes", item_id: `${G}:2026-11:empujon` }]).map((x) => x.athlete_id)).toEqual(["b"]);
    expect(nuevosDe(c, null)).toEqual([]);
  });
});
