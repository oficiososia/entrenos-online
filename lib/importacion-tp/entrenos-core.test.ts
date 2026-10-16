import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import { deshacerImportacion } from "./deshacer-core";
import { borrarPotencias, contarPotencias, guardarEntrenos, leerSesionesParaEntrenos } from "./entrenos-core";
import type { EntrenoAEnviar } from "./pasada-entrenos";

// Ids INVENTADOS.
const COACH = "coach-1";
const A1 = "a1";
const IMP_CSV = "imp-csv";
const IMP_FIT = "imp-fit";
const MMP = { "5": 400, "60": 320, "300": 280 };

const sesion = (id: string, dia: string, sport_type: string, moving_time_s: number, importacion_id = IMP_CSV) => ({
  id,
  athlete_id: A1,
  importacion_id,
  huella: `${A1}|${dia}|${id}`,
  workout_day: dia,
  start_date_local: `${dia}T00:00:00+00:00`,
  sport_type,
  moving_time_s,
});

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [{ id: A1, coach_id: COACH, first_name: "Ana", last_name: "Muestra" }],
    tp_importaciones: [
      { id: IMP_CSV, coach_id: COACH, deshecha_at: null, atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: {} },
      { id: IMP_FIT, coach_id: COACH, deshecha_at: null, atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: {} },
      { id: "imp-ajena", coach_id: "otro", deshecha_at: null, atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: {} },
    ],
    trainingpeaks_activities: [
      sesion("tp-1", "2026-05-09", "Ride", 600),
      sesion("tp-2", "2026-05-10", "Ride", 3600),
      sesion("tp-3", "2026-05-10", "Run", 1800),
      sesion("tp-fuera", "2026-06-20", "Ride", 600),
    ],
  });
}

const entrenos: EntrenoAEnviar[] = [
  { dia: "2026-05-09", deporte: "Ride", duracionS: 610, mmp: MMP },
  { dia: "2026-05-10", deporte: "Ride", duracionS: 3550, mmp: { ...MMP, "1200": 250 } },
  { dia: "2026-05-10", deporte: "Run", duracionS: 1800, mmp: null },
  { dia: "2026-05-12", deporte: "Ride", duracionS: 3600, mmp: MMP },
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("guardarEntrenos — la potencia de cada fichero, en su sesión", () => {
  it("casa en el servidor (día, familia, duración) y guarda la MMP de los que traen vatios, con el sello de SU importación", async () => {
    const bd = baseDeDatos();
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    expect(r).toEqual({ ok: true, casan: 3, guardadas: 2, yaEstaban: 0, sinPotencia: 1, sinCasar: 1 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.importacion_id, f.mmp])).toEqual([
      ["tp-1", IMP_FIT, MMP],
      ["tp-2", IMP_FIT, { ...MMP, "1200": 250 }],
    ]);
    // Solo lee las sesiones de los días de los ficheros.
    const lectura = bd.hechas("select", "trainingpeaks_activities").at(-1)!;
    expect(lectura.filtros).toEqual(expect.arrayContaining([["gte", "workout_day", "2026-05-09"], ["lte", "workout_day", "2026-05-12"]]));
  });

  it("reintentar (o volver a importar el mismo ZIP) no duplica ni pisa: todo «ya estaba»", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    const otra = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[0], mmp: { "5": 999 } }, entrenos[1]]);
    expect(otra).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 2 });
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(2);
    expect(bd.filas("trainingpeaks_mmp")[0]).toMatchObject({ importacion_id: IMP_FIT, mmp: MMP });
  });

  it("un choque con la clave (otra pestaña) no es un error: relee y sigue", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_mmp", "insert", { code: "23505", message: "duplicate key" }, { veces: 1 });
    expect(await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos)).toMatchObject({ ok: true, guardadas: 2 });
  });

  it("sin la tabla (migración sin aplicar): un error dicho, nunca «0 guardadas»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_mmp");
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/potencia/);
  });

  it("una importación ajena o deshecha, o un atleta que no es suyo: no escribe nada", async () => {
    const bd = baseDeDatos();
    expect(await guardarEntrenos(bd.cliente(), COACH, "imp-ajena", A1, entrenos)).toMatchObject({ ok: false, guardadas: 0 });
    bd.tablas.tp_importaciones[1].deshecha_at = "2026-10-15T10:00:00Z";
    expect(await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos)).toMatchObject({ ok: false, error: expect.stringMatching(/deshecha/) });
    expect(await guardarEntrenos(bd.cliente(), "otro", IMP_CSV, A1, entrenos)).toMatchObject({ ok: false });
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(0);
  });
});

describe("leerSesionesParaEntrenos — lo que la pasada en seco necesita", () => {
  it("las sesiones del rango, por su HUELLA, y si ya tienen su potencia", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [entrenos[0]]);
    const r = await leerSesionesParaEntrenos(bd.cliente(), A1, "2026-05-01", "2026-05-31");
    expect(r.ok && r.sesiones.map((s) => [s.huella, s.dia, s.deporte, s.duracionS, s.conPotencia])).toEqual([
      [`${A1}|2026-05-09|tp-1`, "2026-05-09", "Ride", 600, true],
      [`${A1}|2026-05-10|tp-2`, "2026-05-10", "Ride", 3600, false],
      [`${A1}|2026-05-10|tp-3`, "2026-05-10", "Run", 1800, false],
    ]);
  });

  it("sin la tabla de la potencia: error (la pasada no puede decir qué entraría), no «ninguna tiene»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_mmp");
    expect(await leerSesionesParaEntrenos(bd.cliente(), A1, "2026-05-01", "2026-05-31")).toMatchObject({ ok: false });
  });
});

describe("deshacer — la potencia se va por SU sello", () => {
  it("deshacer la importación de los ficheros quita la potencia y deja las sesiones (son de otra importación)", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    const r = await deshacerImportacion(bd.cliente(), COACH, IMP_FIT);
    expect(r).toMatchObject({ ok: true, potenciasBorradas: 2, sesionesBorradas: 0 });
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(0);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(4);
    expect(bd.filas("tp_importaciones")[1].resumen).toMatchObject({ potenciasBorradas: 2 });
  });

  it("deshacer la del CSV se lleva sus sesiones, y con ellas su potencia (aunque la pusiera otra importación)", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    const r = await deshacerImportacion(bd.cliente(), COACH, IMP_CSV);
    expect(r).toMatchObject({ ok: true, sesionesBorradas: 4, potenciasBorradas: 0 });
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(0);
  });

  it("sin la tabla (migración sin aplicar), deshacer no la echa de menos: esa importación no pudo guardar nada en ella", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_mmp");
    expect(await borrarPotencias(bd.cliente(), COACH, IMP_FIT)).toEqual({ ok: true, borradas: 0 });
    expect(await deshacerImportacion(bd.cliente(), COACH, IMP_CSV)).toMatchObject({ ok: true, sesionesBorradas: 4 });
  });

  it("si no puede borrarla, para y lo dice: no se borra nada más", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    bd.fallar("trainingpeaks_mmp", "delete", { code: "57014", message: "statement timeout" });
    const r = await deshacerImportacion(bd.cliente(), COACH, IMP_FIT);
    expect(r.ok).toBe(false);
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(2);
    expect(bd.filas("tp_importaciones")[1].deshecha_at).toBeNull();
  });
});

describe("contarPotencias — UN recuento por sello (el de «Deshacer» y el de «Importaciones anteriores»)", () => {
  it("cuenta las MMP que guardó ESA importación; un fallo vuelve como error, nunca como 0", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    expect(await contarPotencias(bd.cliente(), IMP_FIT)).toEqual({ ok: true, n: 2 });
    // Las sesiones son de la del CSV, pero la potencia no es suya.
    expect(await contarPotencias(bd.cliente(), IMP_CSV)).toEqual({ ok: true, n: 0 });
    bd.fallar("trainingpeaks_mmp", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    expect(await contarPotencias(bd.cliente(), IMP_FIT)).toMatchObject({ ok: false, error: { code: "57014" } });
  });
});
