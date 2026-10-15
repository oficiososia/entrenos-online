import { describe, expect, it } from "vitest";

import type { ActividadConPulso } from "./max-hr";
import {
  DIFERENCIA_MINIMA_LPM,
  finDeLaVentana,
  inicioDeLaVentana,
  proponerFc,
  textoDelRespaldo,
  valoresAUsar,
} from "./fc-del-historico";

/** Una sesión de 1 h. TrainingPeaks no trae hora: la medianoche de su día. */
const sesion = (dia: string, maxHr: number, sportType = "Run"): ActividadConPulso => ({
  sportType,
  maxHeartrate: maxHr,
  startDateLocal: `${dia}T00:00:00+00:00`,
  movingTimeS: 3600,
});

/** N carreras, una por semana hacia atrás desde `hasta`, con los pulsos dados (o 170). */
function carreras(hasta: string, pulsos: number[]): ActividadConPulso[] {
  const fin = Date.parse(`${hasta}T00:00:00Z`);
  return pulsos.map((p, i) => sesion(new Date(fin - i * 7 * 86_400_000).toISOString().slice(0, 10), p));
}

const VACIA = { maxHr: null, thresholdHr: null };
const AHORA = new Date("2026-10-15T10:00:00Z");

describe("proponerFc — la ventana acaba en la ÚLTIMA actividad", () => {
  it("un histórico importado que acabó hace meses SÍ da propuesta, con su año entero", () => {
    // Importado de TrainingPeaks: acaba el 30-jun-2026; hoy es 15-oct.
    // Ocho de las diez carreras son anteriores al 15-oct-2025: con el reloj de
    // hoy solo quedarían dos y no habría propuesta.
    const acts = [
      sesion("2025-08-01", 190), sesion("2025-08-15", 188), sesion("2025-09-01", 185),
      sesion("2025-09-15", 183), sesion("2025-09-20", 180), sesion("2025-09-25", 178),
      sesion("2025-10-01", 176), sesion("2025-10-05", 175), sesion("2026-05-01", 170),
      sesion("2026-06-30", 169),
    ];
    const p = proponerFc({ actividades: acts, ultimaActividad: "2026-06-30T00:00:00+00:00", ahora: AHORA, sexo: null, actual: VACIA });
    expect(p).not.toBeNull();
    expect(p!.sesiones).toBe(10);
    expect(p!.maxHr).toEqual({ estado: "proponer", lpm: 185 });
    expect(p!.hasta).toBe("2026-06-30");
    expect(p!.antigua).toBe(true);
    expect(textoDelRespaldo(p!)).toBe("3.ª más alta de 10 sesiones de carrera del año hasta jun 2026");
  });

  it("lo anterior a 12 meses antes de la última actividad no cuenta", () => {
    const viejas = carreras("2024-12-01", [205, 204, 203]); // 19 meses antes: fuera
    const recientes = carreras("2026-06-30", [190, 189, 188, 187, 186, 185, 184, 183]);
    const p = proponerFc({ actividades: [...viejas, ...recientes], ultimaActividad: "2026-06-30", ahora: AHORA, sexo: null, actual: VACIA });
    expect(p!.sesiones).toBe(8);
    expect(p!.maxHr).toMatchObject({ lpm: 188 });
  });

  it("con actividad reciente dice «del último año»", () => {
    const p = proponerFc({
      actividades: carreras("2026-10-14", [190, 189, 188, 187, 186, 185, 184, 183]),
      ultimaActividad: "2026-10-14T07:30:00+00:00",
      ahora: AHORA,
      sexo: null,
      actual: VACIA,
    });
    expect(p!.antigua).toBe(false);
    expect(textoDelRespaldo(p!)).toBe("3.ª más alta de 8 sesiones de carrera del último año");
  });

  it("sin última actividad no hay ventana ni propuesta", () => {
    expect(proponerFc({ actividades: [], ultimaActividad: null, ahora: AHORA, sexo: null, actual: VACIA })).toBeNull();
    expect(finDeLaVentana("no es una fecha")).toBeNull();
  });

  it("la ventana se pide desde 12 meses antes del fin", () => {
    expect(inicioDeLaVentana(new Date("2026-06-30T00:00:00Z"))).toBe("2025-06-30");
  });
});

describe("proponerFc — lo que manda la app del atleta (max-hr.ts)", () => {
  it("la cifra es la 3.ª más alta, no el pico (un pico de sensor no fija el techo)", () => {
    const p = proponerFc({
      actividades: carreras("2026-10-14", [212, 199, 194, 180, 179, 178, 177, 176]),
      ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA,
    });
    expect(p!.maxHr).toMatchObject({ lpm: 194 });
    expect(p!.ordinal).toBe(3);
  });

  it("con menos de 8 sesiones no hay propuesta; con 8, sí", () => {
    const siete = carreras("2026-10-14", [190, 189, 188, 187, 186, 185, 184]);
    expect(proponerFc({ actividades: siete, ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA })).toBeNull();
    const ocho = carreras("2026-10-14", [190, 189, 188, 187, 186, 185, 184, 183]);
    expect(proponerFc({ actividades: ocho, ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA })).not.toBeNull();
  });

  it("el nado queda fuera: solo natación (aunque con pulsos altos) no da propuesta", () => {
    const nado = carreras("2026-10-14", [200, 199, 198, 197, 196, 195, 194, 193, 192, 191]).map((a) => ({ ...a, sportType: "Swim" }));
    expect(proponerFc({ actividades: nado, ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA })).toBeNull();
    // Y mezclado con carrera, el nado no sube la cifra.
    const p = proponerFc({
      actividades: [...nado, ...carreras("2026-10-14", [180, 179, 178, 177, 176, 175, 174, 173])],
      ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA,
    });
    expect(p!.maxHr).toMatchObject({ lpm: 178 });
    expect(p!.disciplina).toBe("carrera");
  });

  it("sin carrera, el máximo sale de la bici y lo dice", () => {
    const bici = carreras("2026-10-14", [185, 184, 183, 182, 181, 180, 179, 178]).map((a) => ({ ...a, sportType: "Ride" }));
    const p = proponerFc({ actividades: bici, ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual: VACIA });
    expect(p!.disciplina).toBe("ciclismo");
    expect(textoDelRespaldo(p!)).toContain("sesiones de bici");
  });

  it("el umbral sale del máximo por el ancla de su sexo (sin sexo, el punto medio)", () => {
    const acts = carreras("2026-10-14", [200, 200, 200, 190, 190, 190, 190, 190]);
    const base = { actividades: acts, ultimaActividad: "2026-10-14", ahora: AHORA, actual: VACIA };
    expect(proponerFc({ ...base, sexo: "male" })!.umbral).toEqual({ estado: "proponer", lpm: 180 }); // 200 × 0,899
    expect(proponerFc({ ...base, sexo: "mujer" })!.umbral).toEqual({ estado: "proponer", lpm: 183 }); // 200 × 0,917
    const sinSexo = proponerFc({ ...base, sexo: null })!;
    expect(sinSexo.umbral).toEqual({ estado: "proponer", lpm: 182 }); // 200 × 0,908
    expect(sinSexo.sexoUsado).toBe("desconocido");
  });
});

describe("proponerFc — nunca pisa", () => {
  const acts = carreras("2026-10-14", [200, 200, 200, 190, 190, 190, 190, 190]); // máx 200, umbral ≈ 182
  const con = (actual: { maxHr: number | null; thresholdHr: number | null }) =>
    proponerFc({ actividades: acts, ultimaActividad: "2026-10-14", ahora: AHORA, sexo: null, actual })!;

  it("campo vacío: se propone, y Usar guarda solo los vacíos", () => {
    const p = con({ maxHr: null, thresholdHr: 170 });
    expect(p.maxHr).toEqual({ estado: "proponer", lpm: 200 });
    expect(p.umbral).toEqual({ estado: "difiere", lpm: 182, actual: 170 });
    expect(valoresAUsar(p)).toEqual({ maxHr: 200, thresholdHr: null });
  });

  it(`lleno y a ${DIFERENCIA_MINIMA_LPM} lpm o más: se dice (difiere), sin nada que usar`, () => {
    const p = con({ maxHr: 194, thresholdHr: 175 });
    expect(p.maxHr).toEqual({ estado: "difiere", lpm: 200, actual: 194 });
    expect(p.umbral).toEqual({ estado: "difiere", lpm: 182, actual: 175 });
    expect(valoresAUsar(p)).toBeNull();
  });

  it("lleno y cerca: no se dice nada", () => {
    const p = con({ maxHr: 197, thresholdHr: 180 });
    expect(p.maxHr).toEqual({ estado: "nada" });
    expect(p.umbral).toEqual({ estado: "nada" });
    expect(valoresAUsar(p)).toBeNull();
  });

  it("no propone un umbral por encima del máximo que queda en la ficha", () => {
    const p = con({ maxHr: 180, thresholdHr: null }); // umbral ≈ 182 ≥ 180
    expect(p.umbral).toEqual({ estado: "nada" });
    expect(p.maxHr).toEqual({ estado: "difiere", lpm: 200, actual: 180 });
  });
});
