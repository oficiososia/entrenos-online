import { describe, expect, it } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import {
  comprobarValor,
  fundirConLoCorregido,
  umbralesPorTemporada,
  type UmbralesDeTemporada,
} from "./umbrales-por-temporada";

let n = 0;
function act(p: Partial<Actividad> & { dia: string; sport_type: string }): Actividad {
  n++;
  return {
    id: `tp-00000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
    trainingpeaks_id: `tp-00000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
    start_date_local: `${p.dia}T00:00:00`,
    moving_time_s: 3600,
    distance_m: null,
    max_heartrate: null,
    detalle: null,
    ...p,
  } as unknown as Actividad;
}

/** Una temporada con lo justo para los cinco valores. */
function temporada(anio: number, { w20, mejorKm }: { w20: number; mejorKm: number }) {
  const acts: Actividad[] = [];
  const mmpTp = new Map<string, Record<string, number>>();
  const ifTp = new Map<string, number>();
  for (let i = 0; i < 4; i++) {
    const a = act({ dia: `${anio}-12-0${i + 1}`, sport_type: "Ride", max_heartrate: 170 + i });
    acts.push(a);
    mmpTp.set(a.trainingpeaks_id!, { "1200": w20 - i * 10, "60": 400 });
  }
  for (let i = 0; i < 10; i++) {
    // Carreras de 40 min a 4:30/km; la mejor, 10 km a `mejorKm` s/km.
    const lenta = act({ dia: `${anio + 1}-01-${String(i + 10)}`, sport_type: "Run", moving_time_s: 2400, distance_m: 2400 / 270 * 1000, max_heartrate: 180 + i });
    acts.push(lenta);
  }
  acts.push(act({ dia: `${anio + 1}-02-01`, sport_type: "Run", moving_time_s: mejorKm * 10, distance_m: 10000, max_heartrate: 186 }));
  for (let i = 0; i < 6; i++) {
    // Nados de 2000 m en 40 min (2:00/100) con IF 0,75 → CSS 1:30.
    const nado = act({ dia: `${anio + 1}-03-0${i + 1}`, sport_type: "Swim", moving_time_s: 2400, distance_m: 2000 });
    acts.push(nado);
    ifTp.set(nado.trainingpeaks_id!, 0.75);
  }
  return { acts, mmpTp, ifTp };
}

describe("umbralesPorTemporada", () => {
  const a = temporada(2024, { w20: 300, mejorKm: 200 });
  const b = temporada(2025, { w20: 330, mejorKm: 190 });
  const todo = umbralesPorTemporada({
    actividades: [...a.acts, ...b.acts],
    mmpTp: new Map([...a.mmpTp, ...b.mmpTp]),
    ifTp: new Map([...a.ifTp, ...b.ifTp]),
    sexo: "hombre",
  });

  it("una fila por temporada, de la vieja a la nueva, con su ventana hasta la última actividad", () => {
    expect(todo.map((t) => [t.etiqueta, t.desde, t.hasta])).toEqual([
      ["24/25", "2024-11-01", "2025-03-06"],
      ["25/26", "2025-11-01", "2026-03-06"],
    ]);
  });

  it("FTP = 95 % de los mejores 20 min de los 90 días previos, media de la temporada", () => {
    expect(todo.map((t) => t.valores.ftp_watts)).toEqual([285, 314]);
    expect(todo[0].respaldo.ftp_watts).toMatch(/95 % del mejor 20 min de los 90 días previos, media de 4 salidas; pico 300 W/);
  });

  it("ritmo umbral = mejor carrera sostenida + 3 %", () => {
    expect(todo.map((t) => t.valores.threshold_pace_s_per_km)).toEqual([206, 196]);
  });

  it("CSS = la de TrainingPeaks, implícita en el IF de sus nados", () => {
    expect(todo.map((t) => t.valores.css_swim_s_per_100m)).toEqual([90, 90]);
  });

  it("FC máx y umbral, con el cálculo de la ficha, por temporada", () => {
    for (const t of todo) {
      expect(t.valores.max_hr).not.toBeNull();
      expect(t.valores.threshold_hr!).toBeLessThan(t.valores.max_hr!);
    }
  });

  it("lo que el histórico no sostiene sale null con su porqué — nunca un relleno", () => {
    const solo = umbralesPorTemporada({
      actividades: [act({ dia: "2025-01-01", sport_type: "Swim", distance_m: 1000, moving_time_s: 1200 })],
      sexo: null,
    });
    expect(solo[0].valores).toEqual({
      ftp_watts: null,
      threshold_pace_s_per_km: null,
      css_swim_s_per_100m: null,
      threshold_hr: null,
      max_hr: null,
    });
    expect(solo[0].respaldo.ftp_watts).toBe("sin salidas en bici");
    expect(solo[0].respaldo.css_swim_s_per_100m).toMatch(/faltan 5/);
  });

  it("un IF de pulso (disperso) no da CSS", () => {
    const ifs = new Map<string, number>();
    const nados = Array.from({ length: 8 }, (_, i) => {
      const x = act({ dia: `2025-01-0${i + 1}`, sport_type: "Swim", distance_m: 2000, moving_time_s: 2400 });
      ifs.set(x.trainingpeaks_id!, 0.5 + i * 0.07);
      return x;
    });
    const r = umbralesPorTemporada({ actividades: nados, ifTp: ifs, sexo: null });
    expect(r[0].valores.css_swim_s_per_100m).toBeNull();
    expect(r[0].respaldo.css_swim_s_per_100m).toMatch(/no es de ritmo/);
  });
});

describe("el FTP de la temporada: la ventana de 90 días, no el pico del año", () => {
  /** Una salida de 2 h con su mejor 20 min. */
  function salida(dia: string, w20: number, mmpTp: Map<string, Record<string, number>>, sport_type = "Ride") {
    const a = act({ dia, sport_type, moving_time_s: 7200 });
    mmpTp.set(a.trainingpeaks_id!, { "1200": w20 });
    return a;
  }

  it("un pico en abril no fija el FTP de las salidas de noviembre ni de septiembre", () => {
    const mmpTp = new Map<string, Record<string, number>>();
    const acts = [
      salida("2025-11-10", 300, mmpTp),
      salida("2025-12-10", 300, mmpTp),
      salida("2026-04-05", 400, mmpTp), // el pico
      salida("2026-04-20", 300, mmpTp),
      salida("2026-09-15", 300, mmpTp), // ya fuera de la ventana del pico
    ];
    const [t] = umbralesPorTemporada({ actividades: acts, mmpTp, sexo: null });
    // Con el pico: 380 W para todo. Con la ventana: 285 · 3 salidas + 380 · 2 → 323 W.
    expect(t.valores.ftp_watts).toBe(Math.round((285 * 3 + 380 * 2) / 5));
    expect(t.respaldo.ftp_watts).toMatch(/de 285 a 380 W\); pico 400 W, 5 abr 26/);
  });

  it("la ventana cruza el corte de temporada: el 1 de noviembre recuerda octubre", () => {
    const mmpTp = new Map<string, Record<string, number>>();
    const acts = [
      salida("2025-10-20", 400, mmpTp),
      salida("2025-10-25", 300, mmpTp),
      salida("2025-10-28", 300, mmpTp),
      salida("2025-11-02", 300, mmpTp),
      salida("2025-11-05", 300, mmpTp),
      salida("2025-11-08", 300, mmpTp),
    ];
    const t = umbralesPorTemporada({ actividades: acts, mmpTp, sexo: null }).find((x) => x.etiqueta === "25/26")!;
    expect(t.valores.ftp_watts).toBe(380);
  });

  it("la potencia de CARRERA (Stryd) no entra en el FTP", () => {
    const mmpTp = new Map<string, Record<string, number>>();
    const acts = [
      salida("2026-01-10", 300, mmpTp),
      salida("2026-01-12", 300, mmpTp),
      salida("2026-01-14", 300, mmpTp),
      salida("2026-01-11", 480, mmpTp, "Run"),
    ];
    const [t] = umbralesPorTemporada({ actividades: acts, mmpTp, sexo: null });
    expect(t.valores.ftp_watts).toBe(285);
  });
});

describe("fundirConLoCorregido", () => {
  const calc: UmbralesDeTemporada = {
    etiqueta: "24/25",
    desde: "2024-11-01",
    hasta: "2025-10-31",
    valores: { ftp_watts: 291, threshold_pace_s_per_km: 199, css_swim_s_per_100m: 90, threshold_hr: 170, max_hr: 188 },
    respaldo: { ftp_watts: "x", threshold_pace_s_per_km: "x", css_swim_s_per_100m: "x", threshold_hr: "x", max_hr: "x" },
  };

  it("lo corregido a mano se queda; lo demás se recalcula", () => {
    const [f] = fundirConLoCorregido([calc], [
      { desde: "2024-11-01", valores: { ...calc.valores, ftp_watts: 280, css_swim_s_per_100m: 95 }, corregidos: ["ftp_watts"] },
    ]);
    expect(f.valores.ftp_watts).toBe(280);
    expect(f.valores.css_swim_s_per_100m).toBe(90);
    expect(f.corregidos).toEqual(["ftp_watts"]);
    expect(f.respaldo.ftp_watts).toBe("a mano");
  });

  it("una temporada nueva entra tal cual", () => {
    expect(fundirConLoCorregido([calc], [])[0]).toMatchObject({ valores: calc.valores, corregidos: [] });
  });
});

describe("comprobarValor", () => {
  it("rangos por columna; vacío vale", () => {
    expect(comprobarValor("ftp_watts", null)).toBeNull();
    expect(comprobarValor("ftp_watts", 300)).toBeNull();
    expect(comprobarValor("ftp_watts", 2000)).toMatch(/Fuera de rango/);
    expect(comprobarValor("css_swim_s_per_100m", 90.5)).toMatch(/entero/);
  });
});
