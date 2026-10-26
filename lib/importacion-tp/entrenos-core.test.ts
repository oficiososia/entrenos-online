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
const RITMO = { "400": 82, "1000": 221, "5000": 1210 };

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
    expect(r).toEqual({ ok: true, casan: 3, guardadas: 2, yaEstaban: 0, completadas: 0, sinPotencia: 1, sinCasar: 1 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.importacion_id, f.mmp])).toEqual([
      ["tp-1", IMP_FIT, MMP],
      ["tp-2", IMP_FIT, { ...MMP, "1200": 250 }],
    ]);
    // Solo lee las sesiones de los días de los ficheros.
    const lectura = bd.hechas("select", "trainingpeaks_activities").at(-1)!;
    expect(lectura.filtros).toEqual(expect.arrayContaining([["gte", "workout_day", "2026-05-09"], ["lte", "workout_day", "2026-05-12"]]));
  });

  it("reintentar (o volver a importar el mismo ZIP) no duplica ni escribe: todo «ya estaba»", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, entrenos);
    const otra = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [entrenos[0], entrenos[1]]);
    expect(otra).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 2, completadas: 0 });
    expect(bd.filas("trainingpeaks_mmp")).toHaveLength(2);
    expect(bd.filas("trainingpeaks_mmp")[0]).toMatchObject({ importacion_id: IMP_FIT, mmp: MMP });
    expect(bd.hechas("update", "trainingpeaks_mmp")).toHaveLength(0);
  });

  it("guarda la NP del fichero con su MMP (el TSS de bici la pide: el CSV no la trae)", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [{ ...entrenos[0], np: 251 }, entrenos[1]]);
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.np_watts])).toEqual([
      ["tp-1", 251],
      ["tp-2", null],
    ]);
  });

  it("volver a dar el ZIP COMPLETA la NP que faltaba y CORRIGE una NP distinta; la MMP igual no se toca", async () => {
    const bd = baseDeDatos();
    // Lo guardado: tp-1 sin NP; tp-2 con una NP de la cuenta vieja (26-oct: cada muestra como 1 s).
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [entrenos[0], { ...entrenos[1], np: 240 }]);
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [
      { ...entrenos[0], np: 251 },
      { ...entrenos[1], np: 262 },
    ]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 0, completadas: 2 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.importacion_id, f.mmp, f.np_watts])).toEqual([
      ["tp-1", IMP_FIT, MMP, 251],
      ["tp-2", IMP_FIT, { ...MMP, "1200": 250 }, 262],
    ]);
    // Solo la NP: la MMP era la misma.
    expect(bd.hechas("update", "trainingpeaks_mmp").map((h) => h.valor)).toEqual([{ np_watts: 251 }, { np_watts: 262 }]);
  });

  it("sin la columna de la NP (migración 20261021100000 sin aplicar): la MMP se guarda igual, sin NP", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_mmp", "insert", { code: "PGRST204", message: "Could not find the 'np_watts' column of 'trainingpeaks_mmp' in the schema cache" }, { veces: 1 });
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [{ ...entrenos[0], np: 251 }, entrenos[1]]);
    expect(r).toMatchObject({ ok: true, guardadas: 2 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => f.np_watts ?? null)).toEqual([null, null]);
  });

  it("una carrera sin potenciómetro entra SOLO con su ritmo (mmp null); la bici no pregunta por el ritmo", async () => {
    const bd = baseDeDatos();
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [entrenos[0], { ...entrenos[2], ritmo: RITMO }]);
    expect(r).toEqual({ ok: true, casan: 2, guardadas: 2, yaEstaban: 0, completadas: 0, sinPotencia: 0, sinCasar: 0 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.mmp, f.ritmo ?? null])).toEqual([
      ["tp-1", MMP, null],
      ["tp-3", null, RITMO],
    ]);
    // La fila de la bici no lleva la columna `ritmo` (sin la migración, no falla por ella).
    expect(Object.keys((bd.hechas("insert", "trainingpeaks_mmp")[0].valor as Array<Record<string, unknown>>)[0])).not.toContain("ritmo");
  });

  it("volver a dar el ZIP COMPLETA el ritmo donde falta y no toca uno guardado IGUAL al del fichero", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [
      { actividad_id: "tp-3", importacion_id: IMP_FIT, mmp: { "5": 300 }, np_watts: null, ritmo: null },
      { actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: MMP, np_watts: null, ritmo: { "400": 90 } },
    ];
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [
      { ...entrenos[2], ritmo: RITMO },
      { ...entrenos[1], mmp: MMP, ritmo: { "400": 90 } },
    ]);
    // tp-3 recibe su ritmo; tp-2 ya tenía el mismo y su MMP no cambia: ni se escribe.
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 1, completadas: 1 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.importacion_id, f.ritmo])).toEqual([
      ["tp-3", IMP_FIT, RITMO],
      ["tp-2", IMP_FIT, { "400": 90 }],
    ]);
    expect(bd.hechas("update", "trainingpeaks_mmp").map((h) => h.valor)).toEqual([{ ritmo: RITMO }]);
  });

  it("volver a dar el ZIP CORRIGE un ritmo con las MISMAS distancias y otros tiempos (la cuenta de antes del 25-oct)", async () => {
    // Simón, 3-jul-25: guardado con la cuenta vieja, cada muestra de la
    // «grabación inteligente» como 1 s; el fichero, con la de hoy.
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-3", importacion_id: IMP_FIT, mmp: null, np_watts: null, ritmo: { "400": 62, "800": 150, "1000": 185 } }];
    const nuevo = { "400": 61, "800": 124, "1000": 156 };
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[2], ritmo: nuevo }]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, completadas: 1 });
    expect(bd.filas("trainingpeaks_mmp")[0].ritmo).toEqual(nuevo);
  });

  it("volver a dar el ZIP CORRIGE un ritmo guardado que no llegaba a las distancias que la carrera cubre", async () => {
    // Guardado con el cálculo de antes de la «grabación inteligente»: solo 400 m y 1 km.
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-3", importacion_id: IMP_FIT, mmp: null, np_watts: null, ritmo: { "400": 86, "1000": 253 } }];
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[2], ritmo: RITMO }]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, completadas: 1 });
    expect(bd.filas("trainingpeaks_mmp")[0].ritmo).toEqual(RITMO);
  });

  it("volver a dar el ZIP SUSTITUYE ENTERA una MMP de la cuenta vieja (la «grabación inteligente», 26-oct)", async () => {
    // Guardada contando cada muestra como 1 s: los «5 min» eran ~25 min y la
    // hora no salía. El fichero, con la cuenta de hoy, llega a la hora y medida.
    const bd = baseDeDatos();
    const deAntes = { "5": 400, "60": 320, "300": 262, "1200": 231 };
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: deAntes, np_watts: 230 }];
    const nueva = { "5": 400, "60": 320, "300": 288, "1200": 255, "3600": 238, "5400": 226 };
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[1], mmp: nueva, np: 230 }]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 0, completadas: 1 });
    const [fila] = bd.filas("trainingpeaks_mmp");
    expect(fila).toMatchObject({ importacion_id: IMP_FIT, np_watts: 230, mmp: nueva });
  });

  it("si la MMP y la NP del fichero son las guardadas, no escribe nada", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: MMP, np_watts: 230 }];
    await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[1], mmp: { ...MMP }, np: 230 }]);
    expect(bd.hechas("update", "trainingpeaks_mmp")).toHaveLength(0);
  });

  it("sin el permiso de UPDATE de la MMP (migración 20261021110000 sin aplicar): no la amplía y no es un error", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: MMP, np_watts: 230 }];
    bd.fallar("trainingpeaks_mmp", "update", { code: "42501", message: "permission denied for table trainingpeaks_mmp" });
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[1], mmp: { ...MMP, "7200": 190 } }]);
    // Sin permiso no se escribió nada: no cuenta como completada ni como «ya estaba».
    expect(r).toMatchObject({ ok: true, completadas: 0 });
    expect(bd.filas("trainingpeaks_mmp")[0].mmp).toEqual(MMP);
  });

  it("un fallo de verdad al completar la MMP se dice, no se calla", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: MMP, np_watts: 230 }];
    bd.fallar("trainingpeaks_mmp", "update", { code: "57014", message: "canceling statement due to statement timeout" });
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [{ ...entrenos[1], mmp: { ...MMP, "7200": 190 } }]);
    expect(r.ok).toBe(false);
  });

  it("sin la columna del ritmo (migración 20261021110000 sin aplicar): la MMP entra sin ritmo y la carrera sin potencia no entra", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_mmp", "insert", { code: "PGRST204", message: "Could not find the 'ritmo' column of 'trainingpeaks_mmp' in the schema cache" }, { veces: 1 });
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [
      { ...entrenos[0], np: 251, ritmo: RITMO },
      { ...entrenos[2], ritmo: RITMO },
    ]);
    expect(r).toEqual({ ok: true, casan: 2, guardadas: 1, yaEstaban: 0, completadas: 0, sinPotencia: 1, sinCasar: 0 });
    expect(bd.filas("trainingpeaks_mmp").map((f) => [f.actividad_id, f.np_watts, f.ritmo ?? null])).toEqual([["tp-1", 251, null]]);
  });

  it("una NP sin sentido no viaja a la base", async () => {
    const bd = baseDeDatos();
    await guardarEntrenos(bd.cliente(), COACH, IMP_FIT, A1, [{ ...entrenos[0], np: 251.5 }]);
    expect(bd.filas("trainingpeaks_mmp")[0].np_watts ?? null).toBeNull();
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

describe("leerSesionesParaEntrenos — qué tiene la fila guardada (para anticipar «se completarán»)", () => {
  it("da su NP, si le falta el ritmo y su MMP", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [
      { actividad_id: "tp-1", importacion_id: IMP_FIT, mmp: MMP, np_watts: 230, ritmo: null },
      { actividad_id: "tp-3", importacion_id: IMP_FIT, mmp: null, np_watts: null, ritmo: RITMO },
    ];
    const r = await leerSesionesParaEntrenos(bd.cliente(), A1, "2026-05-01", "2026-05-31");
    expect(r.ok && r.sesiones.map((s) => [s.conPotencia, s.npGuardada, s.ritmoVacio, s.mmpGuardada])).toEqual([
      [true, 230, true, MMP],
      [false, undefined, undefined, undefined],
      [true, null, false, null],
    ]);
  });
});

describe("guardarEntrenos — reimportar TODO lo que ya estaba (el caso de Gonzalo: 0 nuevas, cientos completadas)", () => {
  it("cuenta las completadas aparte de las que no necesitaban nada, y no escribe donde no hay nada que añadir", async () => {
    const bd = baseDeDatos();
    bd.tablas.trainingpeaks_mmp = [
      { actividad_id: "tp-1", importacion_id: IMP_FIT, mmp: MMP, np_watts: null, ritmo: null }, // le falta la NP
      { actividad_id: "tp-2", importacion_id: IMP_FIT, mmp: MMP, np_watts: 200, ritmo: null }, // completa
      { actividad_id: "tp-3", importacion_id: IMP_FIT, mmp: { "5": 300 }, np_watts: null, ritmo: null }, // le falta el ritmo
    ];
    const r = await guardarEntrenos(bd.cliente(), COACH, IMP_CSV, A1, [
      { ...entrenos[0], mmp: MMP, np: 251 },
      { ...entrenos[1], mmp: MMP, np: 200 },
      { ...entrenos[2], ritmo: RITMO },
    ]);
    expect(r).toEqual({ ok: true, casan: 3, guardadas: 0, yaEstaban: 1, completadas: 2, sinPotencia: 0, sinCasar: 0 });
    // Solo escribió en las dos que lo necesitaban.
    expect(bd.hechas("update", "trainingpeaks_mmp")).toHaveLength(2);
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
