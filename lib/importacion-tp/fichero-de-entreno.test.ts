// @vitest-environment node
import { describe, expect, it } from "vitest";

import { crcFit, escalon, fitSintetico, gz, zipCon } from "@/tests/fixtures/fit-sintetico";
import { serieDeRegistrosFit } from "@/lib/actividades/serie";
import { trazaDeLaFila } from "@/lib/actividades/traza-resumida";
import { camino, salidaPor } from "@/lib/segmentos/salida-inventada";
import { deporteDeFit, leerEntreno, pareceFit, registrosParaLaSerie, sinHuecosEnMarcha, trazaDelFichero } from "./fichero-de-entreno";

/** Un sábado de mayo a las 07:30 UTC (09:30 en Madrid). */
const INICIO = new Date("2026-05-09T07:30:00Z");

async function leido(bytes: Uint8Array, nombre = "salida.fit", zona = "UTC") {
  const r = await leerEntreno(nombre, bytes, zona);
  if (!r.ok) throw new Error(`no se leyó: ${r.motivo}`);
  return r.entreno;
}

describe("leerEntreno — un .FIT con potencia conocida", () => {
  it("saca el día local, el deporte, la duración del cronómetro y la MMP", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 600, vatios: escalon }));
    expect(e.dia).toBe("2026-05-09");
    expect(e.deporte).toBe("Ride");
    expect(e.duracionS).toBe(600);
    expect(e.inicioMs).toBe(INICIO.getTime());
    // 300 s a 200 W + 300 s a 300 W.
    expect(e.mmp).toEqual({ "5": 300, "10": 300, "30": 300, "60": 300, "120": 300, "300": 300, "600": 250 });
    // Nada a 20 min ni a 1 h: la salida dura 10 min (no es un cero, es que no hay dato).
    expect(e.mmp?.["1200"]).toBeUndefined();
    // La NP (el TSS de bici la pide: el CSV no la trae), de la MISMA serie: por encima de la media (250 W).
    expect(e.np).toBeGreaterThan(255);
    expect(e.np).toBeLessThan(300);
  });

  it("igual comprimido en .fit.gz", async () => {
    const e = await leido(gz(fitSintetico({ inicio: INICIO, segundos: 600, vatios: escalon })), "salida.fit.gz");
    expect(e.mmp?.["600"]).toBe(250);
  });

  it("sin vatios: se lee (casa con su sesión) pero sin MMP", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 1800, deporte: "running" }));
    expect(e).toMatchObject({ deporte: "Run", duracionS: 1800, mmp: null, np: null });
  });

  it("una carrera trae su ritmo por distancia, de la velocidad del reloj (sin vatios: sin MMP)", async () => {
    // 30 min a 4 m/s: 400 m en 100 s, 1 km en 250 s, 5 km en 1250 s; 7,2 km en total, sin 10 km.
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 1800, deporte: "running", velocidad: () => 4 }));
    expect(e).toMatchObject({ deporte: "Run", mmp: null });
    expect(e.ritmo).toEqual({ "400": 100, "800": 200, "1000": 250, "3000": 750, "5000": 1250 });
  });

  it("el ritmo es solo de las carreras: una bici con velocidad no lo trae", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 600, vatios: escalon, velocidad: () => 9 }));
    expect(e.ritmo).toBeNull();
    expect(e.mmp?.["600"]).toBe(250);
  });

  it("una carrera sin velocidad ni distancia: sin ritmo", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 1800, deporte: "running" }));
    expect(e.ritmo).toBeNull();
  });

  it("las pausas no cuentan: ni en la duración ni en la MMP (como en Strava)", async () => {
    // 900 s con 300 s parados en medio: 600 s en marcha a 250 W.
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 900, pausa: [300, 600], vatios: () => 250 }));
    expect(e.duracionS).toBe(600);
    expect(e.mmp?.["600"]).toBe(250);
    expect(e.np).toBe(250);
  });

  it("un segundo sin dato de potencia cuenta como 0 W (lo mismo que un hueco del stream)", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 10, vatios: (t) => (t === 4 ? null : 100) }));
    expect(e.mmp?.["5"]).toBe(100);
    expect(e.mmp?.["10"]).toBe(90);
  });
});

describe("leerEntreno — el día LOCAL", () => {
  it("con la hora local del reloj: una salida a las 23:30 UTC del 9 es del 10 en Madrid", async () => {
    const tarde = new Date("2026-05-09T23:30:00Z");
    expect((await leido(fitSintetico({ inicio: tarde, segundos: 60, desfaseLocalS: 7200 }))).dia).toBe("2026-05-10");
    expect((await leido(fitSintetico({ inicio: tarde, segundos: 60, desfaseLocalS: 0 }))).dia).toBe("2026-05-09");
  });

  it("sin hora local en el fichero: la zona del navegador", async () => {
    const tarde = new Date("2026-05-09T23:30:00Z");
    const bytes = fitSintetico({ inicio: tarde, segundos: 60, desfaseLocalS: null });
    expect((await leido(bytes, "x.fit", "Europe/Madrid")).dia).toBe("2026-05-10");
    expect((await leido(bytes, "x.fit", "UTC")).dia).toBe("2026-05-09");
  });
});

describe("leerEntreno — lo que no se puede usar dice por qué", () => {
  it("un TCX: no hay lector", async () => {
    const tcx = new TextEncoder().encode('<?xml version="1.0"?><TrainingCenterDatabase/>');
    expect(await leerEntreno("a.tcx", tcx)).toMatchObject({ ok: false, motivo: "sin_lector" });
    expect(await leerEntreno("a.tcx.gz", gz(tcx))).toMatchObject({ ok: false, motivo: "sin_lector" });
  });

  it("un FIT dañado (su CRC no cuadra)", async () => {
    const bytes = fitSintetico({ inicio: INICIO, segundos: 60, vatios: () => 200 });
    bytes[100] ^= 0xff;
    expect(await leerEntreno("roto.fit", bytes)).toMatchObject({ ok: false, motivo: "danado" });
  });

  it("un FIT cortado (la descarga se quedó a medias): dañado", async () => {
    const bytes = fitSintetico({ inicio: INICIO, segundos: 60, vatios: () => 200 });
    expect(await leerEntreno("cortado.fit", bytes.slice(0, Math.floor(bytes.length / 2)))).toMatchObject({ ok: false, motivo: "danado" });
    // Solo le falta el CRC del final.
    expect(await leerEntreno("sin-crc.fit", bytes.slice(0, bytes.length - 2))).toMatchObject({ ok: false, motivo: "danado" });
  });

  it("un FIT con la cabecera tocada (su CRC de cabecera no cuadra): dañado", async () => {
    const bytes = fitSintetico({ inicio: INICIO, segundos: 60, vatios: () => 200 });
    bytes[12] ^= 0xff;
    expect(await leerEntreno("cabecera.fit", bytes)).toMatchObject({ ok: false, motivo: "danado" });
  });

  it("un FIT con su CRC bueno pero que no se puede decodificar: dañado", async () => {
    // El primer registro de datos apunta a un tipo local que nadie definió, y el CRC se rehace para que cuadre.
    const bytes = fitSintetico({ inicio: INICIO, segundos: 60, vatios: () => 200 });
    const primerDato = 14 + 6 + 5 * 3; // cabecera + definición de file_id (6 + 5 campos × 3)
    expect(bytes[primerDato]).toBe(0); // el dato de file_id, tipo local 0
    bytes[primerDato] = 0x0f;
    const crc = crcFit(bytes, 0, bytes.length - 2);
    bytes[bytes.length - 2] = crc & 0xff;
    bytes[bytes.length - 1] = crc >> 8;
    expect(await leerEntreno("raro.fit", bytes)).toMatchObject({ ok: false, motivo: "danado" });
  });

  it("un .FIT que no es una actividad (un entreno planificado)", async () => {
    const bytes = fitSintetico({ inicio: INICIO, segundos: 0, tipo: "workout", deporte: null, desfaseLocalS: null });
    expect(await leerEntreno("plan.fit", bytes)).toMatchObject({ ok: false, motivo: "sin_actividad" });
  });

  it("un ZIP dentro del ZIP, o algo que no es un entreno", async () => {
    expect(await leerEntreno("otro.zip", zipCon([{ nombre: "a.txt", bytes: "hola" }]))).toMatchObject({ ok: false, motivo: "zip_dentro" });
    expect(await leerEntreno("leeme.txt", new TextEncoder().encode("hola"))).toMatchObject({ ok: false, motivo: "no_es_entreno" });
  });
});

describe("pareceFit y deporteDeFit", () => {
  it("reconoce la cabecera de un FIT por sus bytes", () => {
    expect(pareceFit(fitSintetico({ inicio: INICIO, segundos: 1 }))).toBe(true);
    expect(pareceFit(new TextEncoder().encode("no soy un fit, aunque me llame así"))).toBe(false);
  });

  it("el deporte del fichero llega con su nombre del perfil FIT (el que espera deporteDeFit)", async () => {
    expect((await leido(fitSintetico({ inicio: INICIO, segundos: 60, deporte: "cycling", subDeporte: "mountain" }))).deporte).toBe("MountainBikeRide");
    expect((await leido(fitSintetico({ inicio: INICIO, segundos: 60, deporte: "training", subDeporte: "strength_training" }))).deporte).toBe("WeightTraining");
    expect((await leido(fitSintetico({ inicio: INICIO, segundos: 60, deporte: "cross_country_skiing" }))).deporte).toBe("NordicSki");
    expect((await leido(fitSintetico({ inicio: INICIO, segundos: 60, deporte: "e_biking" }))).deporte).toBe("EBikeRide");
  });

  it("traduce al vocabulario de Strava; multideporte y genérico van sin deporte", () => {
    expect(deporteDeFit("cycling", "road")).toBe("Ride");
    expect(deporteDeFit("cycling", "mountain")).toBe("MountainBikeRide");
    expect(deporteDeFit("training", "strength_training")).toBe("WeightTraining");
    expect(deporteDeFit("multisport", null)).toBeNull();
    expect(deporteDeFit("generic", null)).toBeNull();
    // Lo que no se conoce va con su nombre: una familia propia, no casa con otro deporte.
    expect(deporteDeFit("paddling", null)).toBe("paddling");
  });
});

describe("leerEntreno — el detalle reconstruido (mapa, perfil, parciales)", () => {
  // Un bucle INVENTADO de 7,2 km a 4 m/s alrededor de un punto de Madrid, con una cuesta de 20 m.
  const R = 1146; // m: 2πR ≈ 7,2 km
  const pos = (t: number) => {
    const a = (4 * t) / R;
    return [40.4 + ((R * Math.sin(a)) / 6_371_000) * (180 / Math.PI), -3.7 + ((R * (1 - Math.cos(a))) / 4_855_000) * (180 / Math.PI)] as const;
  };

  it("una carrera con GPS: la salida, la traza, el perfil y los parciales por km", async () => {
    const e = await leido(
      fitSintetico({
        inicio: INICIO,
        segundos: 1800,
        deporte: "running",
        velocidad: () => 4,
        posicion: pos,
        distancia: (t) => 4 * t,
        altitud: (t) => 650 + 10 * Math.sin((4 * t) / R),
      }),
    );
    const d = e.detalle!;
    expect(d.salida.instante).toBe(INICIO.toISOString());
    expect(d.salida.lat).toBeCloseTo(40.4, 4);
    expect(d.traza).toBeTruthy();
    expect(d.altitud?.subida_m).toBeGreaterThan(5);
    expect(d.parciales?.cada_m).toBe(1000);
    expect(d.parciales?.tramos.map((t) => t.tiempo_s).slice(0, 2)).toEqual([250, 250]);
  });

  it("sin GPS ni distancia (un rodillo sin velocidad): sin detalle", async () => {
    const e = await leido(fitSintetico({ inicio: INICIO, segundos: 600, vatios: escalon }));
    expect(e.detalle).toBeNull();
  });
});

describe("leerEntreno — el recorrido (la traza resumida): solo bici y carrera al aire libre", () => {
  // El mismo bucle INVENTADO de 7,2 km alrededor de un punto de Madrid, ahora en bici a 8 m/s y 200 W.
  const R = 1146;
  const pos = (t: number) => {
    const a = (8 * t) / R;
    return [40.4 + ((R * Math.sin(a)) / 6_371_000) * (180 / Math.PI), -3.7 + ((R * (1 - Math.cos(a))) / 4_855_000) * (180 / Math.PI)] as const;
  };
  const salida = (extra: Partial<Parameters<typeof fitSintetico>[0]> = {}) =>
    fitSintetico({ inicio: INICIO, segundos: 900, deporte: "cycling", vatios: () => 200, posicion: pos, distancia: (t) => 8 * t, altitud: () => 650, ...extra });

  it("una salida con GPS da una traza cuyas medias salen de dos restas", async () => {
    const e = await leido(salida());
    expect(e.sinTraza).toBeNull();
    const traza = trazaDeLaFila(e.traza!)!;
    const n = traza.t_s.length - 1;
    // Viaja sin ids: los pone el servidor al casarla con su sesión.
    expect(Object.keys(e.traza!).sort()).toEqual(["canales", "max_lat", "max_lon", "min_lat", "min_lon", "polilinea", "version"]);
    expect(traza.t_s[0]).toBe(0);
    expect(traza.t_s[n]).toBe(899);
    expect(traza.d_m[n]).toBeCloseTo(8 * 899, 0);
    // De un vértice a otro: la potencia es Δtrabajo / Δmov y el pulso 60·Δlatidos / Δmov.
    const a = Math.floor(n / 3);
    const b = Math.floor((2 * n) / 3);
    const mov = traza.mov_s[b] - traza.mov_s[a];
    expect(mov).toBe(traza.t_s[b] - traza.t_s[a]);
    expect((traza.trabajo_j![b] - traza.trabajo_j![a]) / mov).toBeCloseTo(200, 0);
    expect((60 * (traza.latidos![b] - traza.latidos![a])) / mov).toBeCloseTo(140, 0);
  });

  it("rodillo, cinta y mundo virtual no dan traza aunque el fichero traiga posiciones", async () => {
    expect(await leido(salida({ subDeporte: "indoor_cycling" }))).toMatchObject({ traza: null, sinTraza: "interior" });
    expect(await leido(salida({ subDeporte: "virtual_activity" }))).toMatchObject({ traza: null, sinTraza: "interior" });
    expect(await leido(salida({ deporte: "running", subDeporte: "treadmill" }))).toMatchObject({ traza: null, sinTraza: "interior" });
  });

  it("un GPS que no se mueve del sitio, o sin GPS: sin recorrido", async () => {
    expect(await leido(salida({ posicion: () => [40.4, -3.7] }))).toMatchObject({ traza: null, sinTraza: "sin_recorrido" });
    expect(await leido(salida({ posicion: undefined }))).toMatchObject({ traza: null, sinTraza: "sin_recorrido" });
  });

  it("otro deporte (nado en aguas abiertas, senderismo, bici eléctrica) no la lleva: fuera del alcance", async () => {
    for (const deporte of ["swimming", "hiking", "e_biking", "walking"]) {
      expect(await leido(salida({ deporte })), deporte).toMatchObject({ traza: null, sinTraza: "otro_deporte" });
    }
    expect((await leido(salida({ deporte: "running" }))).traza).toBeTruthy();
    expect((await leido(salida({ subDeporte: "mountain" }))).traza).toBeTruthy();
  });

  it("una parada del cronómetro sigue siendo una pausa: el tiempo en marcha no la cuenta", async () => {
    const traza = trazaDeLaFila((await leido(salida({ pausa: [300, 600] }))).traza!)!;
    const n = traza.t_s.length - 1;
    expect(traza.t_s[n]).toBe(899);
    // 299 s antes de la parada y 299 s después: los 300 s parado no cuentan.
    expect(traza.mov_s[n]).toBe(598);
  });
});

describe("trazaDelFichero", () => {
  const serie = salidaPor(camino([[0, 0], [3000, 400]]));
  const base = { serie, deporte: "Ride", enInterior: false, multideporte: false, desfaseS: 0 };

  it("un fichero con varios deportes (un triatlón) no da traza", () => {
    expect(trazaDelFichero({ ...base, multideporte: true })).toEqual({ traza: null, sinTraza: "multideporte" });
    expect(trazaDelFichero({ ...base, deporte: null })).toEqual({ traza: null, sinTraza: "otro_deporte" });
  });

  it("el tiempo cuenta desde el comienzo de la sesión: si el primer registro llega después, la traza lo lleva", () => {
    const sin = trazaDeLaFila(trazaDelFichero(base).traza!)!;
    const con = trazaDeLaFila(trazaDelFichero({ ...base, desfaseS: 7.4 }).traza!)!;
    expect(con.t_s[0]).toBe(sin.t_s[0] + 7);
    expect(con.t_s.at(-1)).toBe(sin.t_s.at(-1)! + 7);
    // La duración de cualquier trozo no cambia.
    expect(con.mov_s).toEqual(sin.mov_s);
    // Un reloj con la hora rota (horas de desfase) no da una traza fiable.
    expect(trazaDelFichero({ ...base, desfaseS: 7 * 3600 })).toEqual({ traza: null, sinTraza: "sin_recorrido" });
  });
});

describe("sinHuecosEnMarcha — la «grabación inteligente» no es una pausa", () => {
  const T0 = Date.parse("2026-05-09T07:30:00Z");
  const en = (s: number, extra: Record<string, unknown> = {}) => ({ timestamp: new Date(T0 + s * 1000), power: 200, heart_rate: 140, ...extra });
  const evento = (s: number, tipo: string) => ({ timestamp: new Date(T0 + s * 1000), event: "timer", event_type: tipo });
  const segundos = (rs: ReadonlyArray<Record<string, unknown>>) => rs.map((r) => ((r.timestamp as Date).getTime() - T0) / 1000);

  it("un hueco de más de 10 s SIN parada del cronómetro se rellena con muestras que repiten la que lo cierra", () => {
    const registros = [en(0), en(5), en(30, { power: 250, position_lat: 40.4, distance: 240 }), en(35)];
    const r = sinHuecosEnMarcha(registros, [evento(0, "start"), evento(35, "stop_all")]);
    const t = segundos(r);
    expect(t[0]).toBe(0);
    expect(t.at(-1)).toBe(35);
    // Ningún hueco pasa ya de 10 s.
    expect(Math.max(...t.slice(1).map((x, i) => x - t[i]))).toBeLessThanOrEqual(10);
    const relleno = r.filter((x) => !registros.includes(x as never));
    expect(relleno.length).toBeGreaterThanOrEqual(2);
    // El relleno lleva la potencia de la muestra que cierra el hueco, y ni posición ni distancia.
    expect(relleno.every((x) => x.power === 250 && x.position_lat === undefined && x.distance === undefined)).toBe(true);
    // Con él, la serie cuenta esos 25 s como tiempo en marcha.
    const serie = serieDeRegistrosFit(r)!;
    let mov = 0;
    for (let i = 1; i < serie.t.length; i++) mov += serie.t[i] - serie.t[i - 1] <= 10 ? serie.t[i] - serie.t[i - 1] : 0;
    expect(mov).toBe(35);
  });

  it("un hueco que cae en una parada del cronómetro se queda: es una pausa de verdad", () => {
    const registros = [en(0), en(5), en(65), en(70)];
    const r = sinHuecosEnMarcha(registros, [evento(0, "start"), evento(6, "stop_all"), evento(64, "start"), evento(70, "stop_all")]);
    expect(r).toBe(registros);
  });

  it("sin eventos del cronómetro no se sabe qué hueco es una parada: no se toca nada", () => {
    const registros = [en(0), en(5), en(30), en(35)];
    expect(sinHuecosEnMarcha(registros, [])).toBe(registros);
  });
});

describe("registrosParaLaSerie — el árbitro del relleno es el cronómetro del propio reloj", () => {
  const T0 = Date.parse("2026-05-09T07:30:00Z");
  const en = (s: number) => ({ timestamp: new Date(T0 + s * 1000), power: 200 });
  const evento = (s: number, tipo: string) => ({ timestamp: new Date(T0 + s * 1000), event: "timer", event_type: tipo });
  // 0-5 s, un hueco de 25 s sin evento de parada, y 30-35 s.
  const registros = [en(0), en(1), en(2), en(3), en(4), en(5), en(30), en(31), en(32), en(33), en(34), en(35)];
  const eventos = [evento(0, "start"), evento(35, "stop_all")];

  it("si el reloj dice que estuvo en marcha los 35 s, el hueco era «grabación inteligente»: se rellena", () => {
    expect(registrosParaLaSerie(registros, eventos, 35)).not.toBe(registros);
  });

  it("si el reloj dice 10 s, se paró solo sin apuntar el evento: el hueco se queda como pausa", () => {
    expect(registrosParaLaSerie(registros, eventos, 10)).toBe(registros);
  });

  it("sin cronómetro con que comparar no se toca nada", () => {
    expect(registrosParaLaSerie(registros, eventos, null)).toBe(registros);
  });
});
