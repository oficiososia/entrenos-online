import { describe, expect, it } from "vitest";

import { agruparFuentes, emparejarTp, resolverActividades, type FilaIntervals, type FilaStrava, type FilaTp as FilaDeFuente } from "@/lib/actividades/fusion";
import type { PhysiologyThresholds } from "@/lib/strava/metrics";
import { columnasDeActividad, filaParaLaFusion } from "./actividad-de-fila";
import { cruzar, vivaDeGrupo, type DatosDelCruce, type SesionNueva, type VivaDelRango } from "./cruce";
import type { FilaTp, Hecho } from "./filas";

const SIN_UMBRALES: PhysiologyThresholds = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };
const CON_PULSO: PhysiologyThresholds = { ...SIN_UMBRALES, thresholdHr: 170 };

const hecho = (extra: Partial<Hecho> = {}): Hecho => ({
  duracionH: 1,
  distanciaM: null,
  fcMedia: null,
  fcMax: null,
  potenciaMedia: null,
  potenciaMax: null,
  energiaKj: null,
  velocidadMedia: null,
  velocidadMax: null,
  cadenciaMedia: null,
  cadenciaMax: null,
  rpe: null,
  sensacion: null,
  comentarioAtleta: "",
  comentarioEntrenador: "",
  ifTp: null,
  tssTp: null,
  ...extra,
});

let n = 0;
/** Una sesión nueva que entra (hecha). */
function nueva(dia: string, tipo: string, h: Partial<Hecho> = {}): SesionNueva {
  const fila: FilaTp = { dia, tipo, titulo: `${tipo} ${++n}`, descripcion: "", planificado: null, hecho: hecho(h), crudo: {} };
  return { fila, huella: `huella-${n}` };
}

const viva = (dia: string, deporte: string | null, duracionS: number | null): VivaDelRango => ({ dia, deporte, duracionS });
const datos = (vivas: VivaDelRango[], umbrales: PhysiologyThresholds | null = CON_PULSO): DatosDelCruce => ({ vivas, umbrales });

describe("cruzar — se funden, entran solas, ya estaban no llegan aquí", () => {
  it("la misma sesión el mismo día, familia y duración ±10 % con una viva SE FUNDE; el resto entra solo", () => {
    const r = cruzar(
      [
        nueva("2026-04-02", "Run", { duracionH: 1, fcMedia: 150 }), // viva: 3.600 s
        nueva("2026-04-03", "Run", { duracionH: 1, fcMedia: 150 }), // otro día: sola
        nueva("2026-04-02", "Swim", { duracionH: 1 }), // otro deporte el mismo día: sola
        nueva("2026-04-04", "Bike", { duracionH: 2 }), // viva de 1 h: fuera de ±10 %
      ],
      datos([viva("2026-04-02", "Run", 3500), viva("2026-04-04", "Ride", 3600)]),
    );
    expect(r.fundidas).toBe(1);
    expect(r.solas).toBe(3);
  });

  it("usa la MISMA regla que la lectura real: el resultado coincide con `emparejarTp` sobre las filas de verdad", () => {
    // Strava (con Strava e intervals.icu de la misma sesión) y dos de TP el mismo día: gana la de duración más cercana.
    const strava = { id: 9, athlete_id: "a1", start_date_local: "2026-04-02T07:00:00+00:00", sport_type: "Run", moving_time_s: 3600 } as FilaStrava;
    const icu = { id: "i9", athlete_id: "a1", source: "COROS", start_date_local: "2026-04-02T07:01:00", type: "Run", moving_time_s: 3590, matched_strava_id: null } as FilaIntervals;
    const grupos = agruparFuentes([strava], [icu]);
    const cercana = nueva("2026-04-02", "Run", { duracionH: 1.0 });
    const lejana = nueva("2026-04-02", "Run", { duracionH: 1.08 });

    const tp: FilaDeFuente[] = [cercana, lejana].map((s) =>
      filaParaLaFusion(columnasDeActividad({ ...s.fila, hecho: s.fila.hecho! })!, { id: s.huella, athleteId: "a1" }),
    );
    const real = emparejarTp(grupos, tp);

    const r = cruzar([cercana, lejana], datos(grupos.flatMap((g) => vivaDeGrupo(g) ?? [])));
    expect(r.fundidas).toBe([...real.values()].filter((g) => g != null).length);
    expect(r.fundidas).toBe(1);
    expect(r.solas).toBe(1);

    // Y la lectura real las deja en una sola actividad fundida + una sola.
    const a = resolverActividades([strava], [icu], tp);
    expect(a).toHaveLength(2);
  });

  it("una viva reclama como mucho UNA sesión de TP (doble sesión del mismo día con una sola viva)", () => {
    const r = cruzar(
      [nueva("2026-04-02", "Run", { duracionH: 1 }), nueva("2026-04-02", "Run", { duracionH: 1 })],
      datos([viva("2026-04-02", "Run", 3600)]),
    );
    expect(r.fundidas).toBe(1);
    expect(r.solas).toBe(1);
  });

  it("sin deporte en la viva no se descarta por eso; sin duración, la pareja vale pero es la peor", () => {
    const r = cruzar([nueva("2026-04-02", "Run", { duracionH: 1 })], datos([viva("2026-04-02", null, null)]));
    expect(r.fundidas).toBe(1);
  });

  it("sin sesiones vivas, todo entra solo", () => {
    const r = cruzar([nueva("2026-04-02", "Run", { fcMedia: 150 }), nueva("2026-04-03", "Bike", { fcMedia: 140 })], datos([]));
    expect(r).toMatchObject({ fundidas: 0, solas: 2 });
  });
});

describe("cruzar — el TSS de las que entran solas, con los umbrales de HOY", () => {
  it("con FC umbral y pulso: tiene TSS; sin pulso: no, y dice por qué", () => {
    const r = cruzar(
      [
        nueva("2026-04-02", "Run", { duracionH: 1, fcMedia: 150 }),
        nueva("2026-04-03", "Run", { duracionH: 1 }),
        nueva("2026-04-04", "Strength", { duracionH: 0.75 }),
      ],
      datos([]),
    );
    expect(r.conTss).toBe(1);
    // (a igualdad de frecuencia, por orden alfabético)
    expect(r.sinTss).toEqual([{ motivo: "la sesión no trae pulso", n: 1 }, { motivo: "la sesión no trae pulso ni distancia", n: 1 }]);
  });

  it("un atleta SIN umbrales: nada tiene TSS y el motivo es el umbral que falta (agrupado, el más frecuente primero)", () => {
    const r = cruzar(
      [
        nueva("2026-04-02", "Run", { distanciaM: 10000, fcMedia: 150 }),
        nueva("2026-04-03", "Run", { distanciaM: 8000, fcMedia: 150 }),
        nueva("2026-04-04", "Bike", { potenciaMedia: 200 }),
      ],
      datos([], SIN_UMBRALES),
    );
    expect(r.conTss).toBe(0);
    // Sin ninguno hoy, se PREVÉN los de su histórico (3 sesiones no bastan para ninguno): sigue sin TSS, con su porqué.
    expect(r).toMatchObject({ sinUmbrales: true, conPrevistos: true, temporadasPrevistas: 1 });
    expect(r.sinTss).toEqual([
      { motivo: "falta ritmo umbral o FC umbral", n: 2 },
      { motivo: "falta FTP", n: 1 },
    ]);
  });

  it("un atleta que aún no existe (umbrales null): se prevén los umbrales de su histórico; con una sesión no alcanza y el motivo es el que falta", () => {
    const r = cruzar([nueva("2026-04-02", "Run", { fcMedia: 150 })], datos([], null));
    expect(r).toMatchObject({ fundidas: 0, solas: 1, conTss: 0, sinUmbrales: true, conPrevistos: true, porDisciplina: [] });
    expect(r.sinTss).toEqual([{ motivo: "falta FC umbral", n: 1 }]);
  });

  it("un atleta sin umbrales con histórico suficiente: el TSS se cuenta con los umbrales que se CALCULARÁN (la misma función que el botón)", () => {
    // Cinco carreras sostenidas (40 min, 7 km): el ritmo umbral sale de la mejor.
    const carreras = Array.from({ length: 6 }, (_, i) =>
      nueva(`2026-04-${String(10 + i).padStart(2, "0")}`, "Run", { duracionH: 2 / 3, distanciaM: 7000, fcMedia: 150, fcMax: 170 }),
    );
    const sin = cruzar(carreras, datos([], SIN_UMBRALES));
    expect(sin).toMatchObject({ sinUmbrales: true, conPrevistos: true, solas: 6, conTss: 6, sinTss: [] });
    // Con umbrales hoy NO se prevé nada: la cuenta es con los de hoy.
    const con = cruzar(carreras, datos([], CON_PULSO));
    expect(con).toMatchObject({ sinUmbrales: false, conPrevistos: false, temporadasPrevistas: 0 });
  });

  it("las fundidas no cuentan carga aquí: su TSS vive en la fila viva y no depende de TP", () => {
    const r = cruzar([nueva("2026-04-02", "Run", { duracionH: 1, fcMedia: 150 })], datos([viva("2026-04-02", "Run", 3600)]));
    expect(r).toMatchObject({ fundidas: 1, solas: 0, conTss: 0, sinTss: [] });
  });

  it("nuestro TSS frente al de TP por disciplina, solo con las sesiones que tienen los dos", () => {
    const ftp: PhysiologyThresholds = { ...CON_PULSO, ftpWatts: 200 };
    const r = cruzar(
      [
        // Bici de 1 h a 200 W con FTP 200: IF 1 → TSS 100. TP calculó 90.
        nueva("2026-04-02", "Bike", { duracionH: 1, potenciaMedia: 200, tssTp: 90 }),
        // Otra bici sin TSS de TP: cuenta como con TSS nuestro, pero no entra en la comparación.
        nueva("2026-04-03", "Bike", { duracionH: 1, potenciaMedia: 200 }),
        // Fuerza con pulso: "otras".
        nueva("2026-04-04", "Strength", { duracionH: 1, fcMedia: 170, tssTp: 50 }),
      ],
      datos([], ftp),
    );
    expect(r.conTss).toBe(3);
    expect(r.porDisciplina).toEqual([
      { disciplina: "ciclismo", sesiones: 1, nuestro: 100, tp: 90 },
      { disciplina: "otras", sesiones: 1, nuestro: 100, tp: 50 },
    ]);
  });

  it("una sola vez cada fila: repetir la llamada da lo mismo (es pura)", () => {
    const entrada = [nueva("2026-04-02", "Run", { duracionH: 1, fcMedia: 150, tssTp: 60 })];
    expect(cruzar(entrada, datos([]))).toEqual(cruzar(entrada, datos([])));
  });
});
