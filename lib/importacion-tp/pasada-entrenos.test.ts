import { describe, expect, it } from "vitest";

import type { EntrenoLeido, TrazaDelFichero } from "./fichero-de-entreno";
import { leerFilasDeTp, type FilaTp } from "./filas";
import { completaLaFila, entrenosAEnviar, entrenosConTrazaAEnviar, pasadaDeRecorridos, recorridosQueEntran, mmpQueCorrige, npQueCorrige, pasadaDeEntrenos, potenciasQueEntran, potenciasQueSeCompletan, ritmoQueCorrige, type DatosDeEntrenos, type SesionGuardada } from "./pasada-entrenos";

const A1 = "10000000-0000-0000-0000-000000000001";
const MMP = { "5": 400, "60": 320, "300": 280 } as const;

let inicio = Date.parse("2026-05-01T07:00:00Z");
function entreno(dia: string, deporte: string, duracionS: number, mmp: EntrenoLeido["mmp"] = MMP): EntrenoLeido {
  inicio += 3_600_000;
  return { nombre: `${dia}.fit`, inicioMs: inicio, dia, deporte, duracionS, mmp };
}

/** Filas de un CSV de resumen mínimo (título, tipo, día, horas hechas). */
function filas(...lineas: string[]): FilaTp[] {
  const r = leerFilasDeTp(
    ["Title,WorkoutType,WorkoutDay,TimeTotalInHours,WorkoutDescription,PlannedDuration", ...lineas.map((l) => `${l},,`)].join("\n"),
  );
  if (!r.ok) throw new Error(r.error);
  return r.filas;
}

const guardada = (huella: string, dia: string, deporte: string, duracionS: number, conPotencia: boolean): SesionGuardada => ({
  id: huella,
  huella,
  dia,
  deporte,
  duracionS,
  conPotencia,
});

describe("pasadaDeEntrenos — qué pasará con los ficheros de entreno de un atleta", () => {
  const yaTenia = entreno("2026-05-09", "Ride", 600);
  const nuevaDelCsv = entreno("2026-05-10", "Ride", 600);
  const conStrava = entreno("2026-05-11", "Ride", 3600);
  const sinSesion = entreno("2026-05-12", "Ride", 3600);
  const carreraSinVatios = entreno("2026-05-10", "Run", 1800, null);
  const ficheros = [
    { atletaRef: A1, entrenos: [yaTenia, nuevaDelCsv, conStrava, sinSesion, carreraSinVatios] },
    // Otra descarga que repite un fichero (mismo comienzo, misma duración).
    { atletaRef: A1, entrenos: [{ ...nuevaDelCsv, nombre: "copia.fit" }] },
    // De otro atleta: no cuenta aquí.
    { atletaRef: "otro", entrenos: [entreno("2026-05-09", "Ride", 600)] },
  ];
  const csv = [{ nombre: "workouts.csv", atletaRef: A1, filas: filas("Rodillo,Bike,2026-05-10,0.1667", "Rodaje,Run,2026-05-10,0.5") }];
  const datos = {
    guardadas: [guardada("h-vieja", "2026-05-09", "Ride", 600, true), guardada("h-strava", "2026-05-11", "Ride", 3600, false)],
    vivas: [{ dia: "2026-05-11", deporte: "Ride", duracionS: 3590, conPotencia: true }],
  };

  it("cuenta lo que casa, lo que se guarda, lo que ya estaba, lo que no trae vatios y lo que no casa", () => {
    expect(pasadaDeEntrenos(A1, ficheros, csv, datos)).toEqual({
      ficheros: 5,
      repetidos: 1,
      casan: 4,
      aGuardar: 2,
      conPotenciaViva: 1,
      yaEstaban: 1,
      aCompletar: 0,
      sinPotencia: 1,
      sinCasar: 1,
    });
  });

  it("las sesiones NUEVAS de los CSV también son candidatas (se guardan antes que la potencia)", () => {
    const sinCsv = pasadaDeEntrenos(A1, ficheros, [], datos);
    // Sin el CSV, la salida y la carrera del 10 no tienen con qué casar.
    expect(sinCsv).toMatchObject({ casan: 2, sinCasar: 3, aGuardar: 1 });
  });

  it("una sesión del CSV que ya estaba guardada cuenta UNA vez (por su huella), con lo que sabe la guardada", () => {
    // La fila del CSV del 9 es la misma que la guardada `h-vieja`… si su huella coincide.
    const csvConLaVieja = [{ nombre: "w.csv", atletaRef: A1, filas: filas("Vieja,Bike,2026-05-09,0.1667") }];
    const huellaDeLaVieja = `${A1}|2026-05-09|bike|vieja|1`;
    const r = pasadaDeEntrenos(A1, [{ atletaRef: A1, entrenos: [yaTenia] }], csvConLaVieja, {
      guardadas: [guardada(huellaDeLaVieja, "2026-05-09", "Ride", 600, true)],
      vivas: [],
    });
    expect(r).toMatchObject({ casan: 1, yaEstaban: 1, aGuardar: 0 });
  });

  it("de un atleta cuyo cruce no se ha leído todavía: null (la pantalla dice «comprobando»), no ceros", () => {
    expect(pasadaDeEntrenos(A1, ficheros, csv, null)).toBeNull();
  });

  it("un atleta que se crea ahora: casa solo con sus CSV", () => {
    const r = pasadaDeEntrenos("linea:1:ana muestra", [{ atletaRef: "linea:1:ana muestra", entrenos: [nuevaDelCsv] }], [{ ...csv[0], atletaRef: "linea:1:ana muestra" }], {
      guardadas: [],
      vivas: [],
    });
    expect(r).toMatchObject({ ficheros: 1, casan: 1, aGuardar: 1 });
  });
});

describe("pasadaDeEntrenos — una carrera con ritmo", () => {
  it("una carrera sin vatios pero con su ritmo SE GUARDA (no cuenta como «sin potencia»)", () => {
    const run = { ...entreno("2026-05-10", "Run", 1800, null), ritmo: { "400": 82 } };
    const sinRitmo = entreno("2026-05-11", "Run", 1800, null);
    const r = pasadaDeEntrenos(A1, [{ atletaRef: A1, entrenos: [run, sinRitmo] }], [], {
      guardadas: [guardada("h1", "2026-05-10", "Run", 1800, false), guardada("h2", "2026-05-11", "Run", 1800, false)],
      vivas: [],
    });
    expect(r).toMatchObject({ casan: 2, aGuardar: 1, sinPotencia: 1 });
  });
});

describe("entrenosAEnviar — lo que viaja al servidor", () => {
  it("todos los ficheros distintos del atleta (con o sin vatios), solo con lo que casa y su MMP", () => {
    const a = { ...entreno("2026-05-09", "Ride", 600), np: 231 };
    const b = { ...entreno("2026-05-10", "Run", 1800, null), ritmo: { "400": 82, "1000": 221 } };
    const r = entrenosAEnviar(
      [
        { atletaRef: A1, entrenos: [a, b] },
        { atletaRef: A1, entrenos: [{ ...a, nombre: "copia.fit" }] },
        { atletaRef: "otro", entrenos: [entreno("2026-05-09", "Ride", 600)] },
      ],
      A1,
    );
    expect(r).toEqual([
      { dia: "2026-05-09", deporte: "Ride", duracionS: 600, mmp: MMP, np: 231, ritmo: null },
      { dia: "2026-05-10", deporte: "Run", duracionS: 1800, mmp: null, np: null, ritmo: { "400": 82, "1000": 221 } },
    ]);
  });
});

describe("potenciasQueEntran — la cifra del botón y del resumen apuntado", () => {
  it("suma lo que se guardará de cada atleta; uno aún sin comprobar (null) no suma; sin atletas, 0", () => {
    const de = (aGuardar: number) => ({ ficheros: 9, repetidos: 0, casan: 9, aGuardar, conPotenciaViva: 0, yaEstaban: 0, aCompletar: 0, sinPotencia: 0, sinCasar: 0 });
    expect(potenciasQueEntran([de(2), null, de(5)])).toBe(7);
    expect(potenciasQueEntran(new Map([["a", de(4)]]).values())).toBe(4);
    expect(potenciasQueEntran([])).toBe(0);
  });
});

describe("pasadaDeEntrenos — reimportar el ZIP de lo que ya estaba guardado (completar)", () => {
  const run = { ...entreno("2026-05-11", "Run", 1800, null), ritmo: { "1000": 230 } };
  const bici = entreno("2026-05-10", "Ride", 3600, { "5": 400, "7200": 220 });
  const base = (g: Partial<SesionGuardada>[]): DatosDeEntrenos => ({
    guardadas: [
      { ...guardada("h-bici", "2026-05-10", "Ride", 3600, true), ...g[0] },
      { ...guardada("h-run", "2026-05-11", "Run", 1800, true), ...g[1] },
    ],
    vivas: [],
  });

  it("cuenta como «se completarán» lo que a una fila guardada le falta o tiene distinto (NP, ritmo, MMP), y «ya estaban» lo que no necesita nada", () => {
    const f = [{ atletaRef: A1, entrenos: [{ ...bici, np: 250 }, run] }];
    const mmpBici = { "5": 400, "7200": 220 };
    // Bici sin NP guardada; carrera sin ritmo: las dos se completan, ninguna es «nueva».
    const r1 = pasadaDeEntrenos(A1, f, [], base([{ npGuardada: null, ritmoVacio: false, mmpGuardada: mmpBici }, { ritmoVacio: true, mmpGuardada: null }]));
    expect(r1).toMatchObject({ aGuardar: 0, yaEstaban: 0, aCompletar: 2 });
    // Todo lo que el fichero trae ya está, igual: nada que completar.
    const r2 = pasadaDeEntrenos(A1, f, [], base([{ npGuardada: 250, ritmoVacio: false, mmpGuardada: { ...mmpBici } }, { ritmoVacio: false, mmpGuardada: null }]));
    expect(r2).toMatchObject({ aGuardar: 0, yaEstaban: 2, aCompletar: 0 });
    // Una MMP guardada que acaba en 1 h se sustituye por la del fichero, que llega a 2 h.
    const r3 = pasadaDeEntrenos(A1, f, [], base([{ npGuardada: 250, mmpGuardada: { "5": 400, "3600": 250 } }, { ritmoVacio: false, mmpGuardada: null }]));
    expect(r3).toMatchObject({ yaEstaban: 1, aCompletar: 1 });
    // Las mismas duraciones con otros vatios (la cuenta de antes del 26-oct): se corrige.
    const r4 = pasadaDeEntrenos(A1, f, [], base([{ npGuardada: 250, mmpGuardada: { "5": 380, "7200": 190 } }, { ritmoVacio: false, mmpGuardada: null }]));
    expect(r4).toMatchObject({ yaEstaban: 1, aCompletar: 1 });
    // Una NP guardada distinta de la del fichero: se corrige.
    const r5 = pasadaDeEntrenos(A1, f, [], base([{ npGuardada: 231, mmpGuardada: { ...mmpBici } }, { ritmoVacio: false, mmpGuardada: null }]));
    expect(r5).toMatchObject({ yaEstaban: 1, aCompletar: 1 });
  });

  it("sin detalle de la fila guardada (no se sabe): no promete completar nada", () => {
    expect(pasadaDeEntrenos(A1, [{ atletaRef: A1, entrenos: [bici] }], [], base([{}, {}]))).toMatchObject({ yaEstaban: 1, aCompletar: 0 });
  });

  it("potenciasQueSeCompletan suma los atletas y no cuenta al que aún se comprueba", () => {
    const de = (aCompletar: number) => ({ ficheros: 1, repetidos: 0, casan: 1, aGuardar: 0, conPotenciaViva: 0, yaEstaban: 0, aCompletar, sinPotencia: 0, sinCasar: 0 });
    expect(potenciasQueSeCompletan([de(3), null, de(4)])).toBe(7);
  });
});

describe("completaLaFila — el ritmo guardado con una cuenta vieja", () => {
  const ritmo = { "400": 82, "1000": 221, "5000": 1210 };
  it("si el fichero cubre distancias que el guardado no tiene, lo corrige", () => {
    expect(completaLaFila({ ritmoVacio: false, ritmoGuardado: { "400": 82, "1000": 221 } }, { mmp: null, np: null, ritmo })).toBe(true);
  });
  it("con las mismas distancias y otros tiempos, también (la cuenta de antes del 25-oct)", () => {
    expect(completaLaFila({ ritmoVacio: false, ritmoGuardado: { "400": 90, "1000": 250, "5000": 1300 } }, { mmp: null, np: null, ritmo })).toBe(true);
  });
  it("igual al del fichero, no lo toca", () => {
    expect(completaLaFila({ ritmoVacio: false, ritmoGuardado: { ...ritmo } }, { mmp: null, np: null, ritmo })).toBe(false);
  });
});

describe("mmpQueCorrige y npQueCorrige — lo del fichero sustituye a una cuenta vieja", () => {
  it("la MMP del fichero, ENTERA, si difiere en algo; si es igual, nada", () => {
    const nueva = { "5": 999, "120": 400, "3600": 260, "7200": 220 };
    expect(mmpQueCorrige({ "5": 800, "60": 450, "3600": 250 }, nueva)).toEqual(nueva);
    expect(mmpQueCorrige({ "5": 999, "120": 400, "3600": 250, "7200": 220 }, nueva)).toEqual(nueva);
    expect(mmpQueCorrige({ ...nueva }, nueva)).toBeNull();
  });
  it("sin guardada (una carrera que solo tenía su ritmo), la nueva entera; sin nueva o sin saber, nada", () => {
    expect(mmpQueCorrige(null, { "5": 500 })).toEqual({ "5": 500 });
    expect(mmpQueCorrige({ "5": 800 }, null)).toBeNull();
    expect(mmpQueCorrige(undefined, { "5": 500 })).toBeNull();
  });
  it("la NP, si la del fichero es válida y la guardada está vacía o es otra", () => {
    expect(npQueCorrige(null, 250)).toBe(true);
    expect(npQueCorrige(231, 250)).toBe(true);
    expect(npQueCorrige(250, 250)).toBe(false);
    expect(npQueCorrige(231, null)).toBe(false);
    expect(npQueCorrige(231, 0)).toBe(false);
    expect(npQueCorrige(undefined, 250)).toBe(false);
  });
});

describe("ritmoQueCorrige", () => {
  it("sin guardado o sin nuevo, nada que corregir", () => {
    expect(ritmoQueCorrige(null, { "400": 80 })).toBe(false);
    expect(ritmoQueCorrige({ "400": 80 }, null)).toBe(false);
  });
  it("una distancia de menos en el nuevo también es corregir (otra cuenta)", () => {
    expect(ritmoQueCorrige({ "400": 80, "1000": 230 }, { "400": 80 })).toBe(true);
  });
  it("el orden de las claves no cuenta", () => {
    expect(ritmoQueCorrige({ "1000": 230, "400": 80 }, { "400": 80, "1000": 230 })).toBe(false);
  });
});

describe("pasadaDeRecorridos — qué pasará con los recorridos (GPS): solo bici y carrera al aire libre", () => {
  const TRAZA: TrazaDelFichero = { version: 1, polilinea: "_p~iF~ps|U_ulLnnqC", canales: { t_s: "?I", d_m: "?g@", mov_s: "?I" }, min_lat: 40, min_lon: -4, max_lat: 41, max_lon: -3 };
  const con = (e: EntrenoLeido): EntrenoLeido => ({ ...e, traza: TRAZA, sinTraza: null });
  const sin = (e: EntrenoLeido, sinTraza: NonNullable<EntrenoLeido["sinTraza"]>): EntrenoLeido => ({ ...e, traza: null, sinTraza });

  const yaLaTenia = con(entreno("2026-06-01", "Ride", 3600));
  const nueva = con(entreno("2026-06-02", "Ride", 3600));
  const nuevaDelCsv = con(entreno("2026-06-03", "Run", 1800));
  const sinSesion = con(entreno("2026-06-04", "Ride", 3600));
  const rodillo = sin(entreno("2026-06-05", "Ride", 3600), "interior");
  const sinGps = sin(entreno("2026-06-06", "Run", 1800), "sin_recorrido");
  const triatlon = sin(entreno("2026-06-07", "Run", 7200), "multideporte");
  const nado = sin(entreno("2026-06-08", "Swim", 1800), "otro_deporte");
  const ficheros = [{ atletaRef: A1, entrenos: [yaLaTenia, nueva, nuevaDelCsv, sinSesion, rodillo, sinGps, triatlon, nado] }];
  const csv = [{ nombre: "workouts.csv", atletaRef: A1, filas: filas("Rodaje,Run,2026-06-03,0.5") }];
  const datos: DatosDeEntrenos = {
    guardadas: [
      { ...guardada("h1", "2026-06-01", "Ride", 3600, true), conTraza: true },
      { ...guardada("h2", "2026-06-02", "Ride", 3600, true), conTraza: false },
      guardada("h5", "2026-06-05", "Ride", 3600, true),
    ],
    vivas: [],
  };

  it("cuenta los nuevos, los que ya estaban, los que no casan y por qué no llevan recorrido los demás; el nado ni se nombra", () => {
    expect(pasadaDeRecorridos(A1, ficheros, csv, datos)).toEqual({ nuevos: 2, yaEstaban: 1, sinCasar: 1, interior: 1, sinGps: 1, multideporte: 1 });
    expect(recorridosQueEntran([pasadaDeRecorridos(A1, ficheros, csv, datos), null])).toBe(2);
  });

  it("sin saber aún lo que tiene el atleta: `null`, no un cero", () => {
    expect(pasadaDeRecorridos(A1, ficheros, csv, null)).toBeNull();
  });

  it("al servidor viajan TODOS los ficheros (el casado es uno a uno), con su comienzo y su traza o `null`", () => {
    const enviados = entrenosConTrazaAEnviar(ficheros, A1);
    expect(enviados).toHaveLength(8);
    expect(enviados[0]).toEqual({ dia: "2026-06-01", deporte: "Ride", duracionS: 3600, inicioMs: yaLaTenia.inicioMs, traza: TRAZA });
    expect(enviados[4]).toMatchObject({ dia: "2026-06-05", traza: null });
  });
});
