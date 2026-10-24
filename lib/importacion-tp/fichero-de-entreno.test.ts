// @vitest-environment node
import { describe, expect, it } from "vitest";

import { crcFit, escalon, fitSintetico, gz, zipCon } from "@/tests/fixtures/fit-sintetico";
import { deporteDeFit, leerEntreno, pareceFit } from "./fichero-de-entreno";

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
