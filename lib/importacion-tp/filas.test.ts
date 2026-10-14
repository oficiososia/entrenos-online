import { describe, expect, it } from "vitest";

import { COLUMNAS_TP, filaDeCrudo, leerFilasDeTp } from "./filas";

/** Una celda con comillas si hace falta. */
const q = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Un CSV con las columnas que se pidan (en ese orden) y filas por nombre de columna. */
function csv(columnas: readonly string[], filas: Array<Record<string, string>>, fin = "\r\n"): string {
  return [columnas.join(","), ...filas.map((f) => columnas.map((c) => q(f[c] ?? "")).join(","))].join(fin) + fin;
}

const todas = [...COLUMNAS_TP];

const ENTRENO_HECHO = {
  Title: "Rodaje",
  WorkoutType: "Run",
  WorkoutDay: "2025-03-10",
  TimeTotalInHours: "1.0166666",
  DistanceInMeters: "10250",
  HeartRateAverage: "148",
  HeartRateMax: "171",
  TSS: "62.5",
  IF: "0.78",
  Rpe: "6",
  Feeling: "4",
  AthleteComments: "Piernas pesadas",
  PlannedDuration: "1",
};

describe("leerFilasDeTp — cabecera por nombre", () => {
  it("lee las 45 columnas de un export y guarda la fila entera en `crudo`", () => {
    const r = leerFilasDeTp(csv(todas, [ENTRENO_HECHO]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(COLUMNAS_TP).toHaveLength(45);
    expect(r.filas).toHaveLength(1);
    expect(Object.keys(r.filas[0].crudo)).toHaveLength(45);
    expect(r.filas[0].crudo.HeartRateAverage).toBe("148");
    expect(r.filas[0].crudo.HRZone3Minutes).toBe("");
  });

  it("tolera otro orden de columnas: se lee por nombre, no por posición", () => {
    const alReves = [...todas].reverse();
    const r = leerFilasDeTp(csv(alReves, [ENTRENO_HECHO]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas[0].hecho?.fcMedia).toBe(148);
    expect(r.filas[0].titulo).toBe("Rodaje");
  });

  it("tolera columnas de más, y NO las guarda: dice cuáles ha ignorado", () => {
    const r = leerFilasDeTp(csv([...todas, "WeightKg", "SleepHours"], [{ ...ENTRENO_HECHO, WeightKg: "70", SleepHours: "7" }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ignoradas).toEqual(["WeightKg", "SleepHours"]);
    expect(r.filas[0].crudo).not.toHaveProperty("WeightKg");
    expect(JSON.stringify(r.filas[0].crudo)).not.toContain("70");
  });

  it("tolera columnas de menos que no son imprescindibles", () => {
    const sin = todas.filter((c) => !c.startsWith("HRZone") && !c.startsWith("PWRZone") && c !== "PlannedDistanceInMeters");
    const r = leerFilasDeTp(csv(sin, [ENTRENO_HECHO]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas[0].hecho?.duracionH).toBeCloseTo(1.0166666, 6);
  });

  it("cabecera con mayúsculas distintas, espacios y BOM", () => {
    const cab = todas.map((c) => ` ${c.toUpperCase()} `).join(",");
    const cuerpo = todas.map((c) => q(ENTRENO_HECHO[c as keyof typeof ENTRENO_HECHO] ?? "")).join(",");
    const r = leerFilasDeTp("﻿" + cab + "\r\n" + cuerpo + "\r\n");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas[0].tipo).toBe("Run");
    // `crudo` usa el nombre canónico de la columna, no el que traía el fichero.
    expect(r.filas[0].crudo.HeartRateAverage).toBe("148");
  });

  it("si faltan columnas imprescindibles se para y dice cuáles", () => {
    const sin = todas.filter((c) => c !== "TimeTotalInHours" && c !== "WorkoutDay");
    const r = leerFilasDeTp(csv(sin, [ENTRENO_HECHO]));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("WorkoutDay");
    expect(r.error).toContain("TimeTotalInHours");
    expect(r.error).not.toContain("Title,");
  });

  it("un fichero vacío o sin cabecera no es «0 sesiones»: es un error", () => {
    expect(leerFilasDeTp("").ok).toBe(false);
    expect(leerFilasDeTp("\r\n\r\n").ok).toBe(false);
  });
});

describe("leerFilasDeTp — hecho, planificado y lo que se descarta", () => {
  it("hecho = TimeTotalInHours > 0; planificado = duración, distancia o descripción", () => {
    const r = leerFilasDeTp(
      csv(todas, [
        // hecho y planificado
        { ...ENTRENO_HECHO, WorkoutDescription: "10' + 4x(5')" },
        // solo planificado (descripción)
        { Title: "Series", WorkoutType: "Bike", WorkoutDay: "2025-03-11", WorkoutDescription: "5x4'" },
        // solo planificado (duración)
        { Title: "Z2", WorkoutType: "Bike", WorkoutDay: "2025-03-12", PlannedDuration: "1.5" },
        // solo planificado (distancia)
        { Title: "Largo", WorkoutType: "Run", WorkoutDay: "2025-03-13", PlannedDistanceInMeters: "18000" },
        // solo hecho
        { Title: "Libre", WorkoutType: "Swim", WorkoutDay: "2025-03-14", TimeTotalInHours: "0.75" },
        // ni una cosa ni otra: solo un título
        { Title: "Descanso activo", WorkoutType: "Swim", WorkoutDay: "2025-03-15" },
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const marca = r.filas.map((f) => `${f.planificado ? "P" : "-"}${f.hecho ? "H" : "-"}`);
    expect(marca).toEqual(["PH", "P-", "P-", "P-", "-H", "--"]);
    expect(r.vacias).toBe(1);
    expect(r.filas[3].planificado).toEqual({ duracionH: null, distanciaM: 18000 });
    expect(r.filas[2].planificado).toEqual({ duracionH: 1.5, distanciaM: null });
  });

  it("un comentario del atleta sobre una sesión que NO hizo no la vuelve «hecha»", () => {
    const r = leerFilasDeTp(
      csv(todas, [
        {
          Title: "Nado",
          WorkoutType: "Swim",
          WorkoutDay: "2025-03-11",
          WorkoutDescription: "2000 m",
          PlannedDuration: "1",
          AthleteComments: "No pude ir, estaba enfermo",
          Rpe: "",
        },
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas[0].hecho).toBeNull();
    expect(r.filas[0].planificado).not.toBeNull();
  });

  it("TimeTotalInHours = 0 no es hecho", () => {
    const r = leerFilasDeTp(csv(todas, [{ ...ENTRENO_HECHO, TimeTotalInHours: "0" }]));
    expect(r.ok && r.filas[0].hecho).toBeNull();
  });

  it("Day Off sale de las filas y se cuenta aparte; `total` es lo que traía el CSV", () => {
    const r = leerFilasDeTp(
      csv(todas, [
        ENTRENO_HECHO,
        { Title: "Descanso", WorkoutType: "Day Off", WorkoutDay: "2025-03-11" },
        { Title: "Descanso", WorkoutType: "DayOff", WorkoutDay: "2025-03-12" },
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas).toHaveLength(1);
    expect(r.dayOff).toBe(2);
    expect(r.total).toBe(3);
  });

  it("una fila sin fecha legible se descarta y se cuenta; si son TODAS, es un error", () => {
    const algunas = leerFilasDeTp(csv(todas, [ENTRENO_HECHO, { ...ENTRENO_HECHO, WorkoutDay: "10/03/2025" }]));
    expect(algunas.ok).toBe(true);
    if (algunas.ok) {
      expect(algunas.filas).toHaveLength(1);
      expect(algunas.sinDia).toBe(1);
    }
    const todasMal = leerFilasDeTp(csv(todas, [{ ...ENTRENO_HECHO, WorkoutDay: "10/03/2025" }, { ...ENTRENO_HECHO, WorkoutDay: "2025-02-30" }]));
    expect(todasMal.ok).toBe(false);
    if (!todasMal.ok) expect(todasMal.error).toContain("WorkoutDay");
  });

  it("la descripción conserva sus saltos de línea y sus comillas tal cual", () => {
    const desc = 'Calentamiento\r\n4x(200 "fuerte" + 50 suave)\r\nVuelta a la calma, 200';
    const r = leerFilasDeTp(csv(todas, [{ ...ENTRENO_HECHO, WorkoutDescription: desc }]));
    expect(r.ok && r.filas[0].descripcion).toBe(desc);
  });

  it("los números: vacío es null, la coma decimal se acepta, la basura es null", () => {
    const r = leerFilasDeTp(
      csv(todas, [{ ...ENTRENO_HECHO, HeartRateMax: "", PowerAverage: "212,5", Energy: "abc", VelocityAverage: "3.05" }]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const h = r.filas[0].hecho!;
    expect(h.fcMax).toBeNull();
    expect(h.potenciaMedia).toBe(212.5);
    expect(h.energiaKj).toBeNull();
    expect(h.velocidadMedia).toBe(3.05);
    expect(h.rpe).toBe(6);
    expect(h.sensacion).toBe(4);
    expect(h.tssTp).toBe(62.5);
    expect(h.comentarioAtleta).toBe("Piernas pesadas");
  });
});

describe("filaDeCrudo — el mismo sitio donde una fila pasa a hecha o planificada (lo usa también el servidor)", () => {
  const crudoDe = (extra: Record<string, string> = {}): Record<string, string> => ({
    ...Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])),
    ...ENTRENO_HECHO,
    ...extra,
  });

  it("da la misma fila que leerFilasDeTp para la misma fila del CSV", () => {
    const leida = leerFilasDeTp(csv(todas, [ENTRENO_HECHO]));
    expect(leida.ok).toBe(true);
    if (!leida.ok) return;
    const r = filaDeCrudo(leida.filas[0].crudo);
    expect(r.tipo).toBe("fila");
    if (r.tipo === "fila") expect(r.fila).toEqual(leida.filas[0]);
  });

  it("solo con `crudo` (lo que viaja al servidor) reconstruye lo hecho: duración, pulso, RPE, comentarios, TSS de TP", () => {
    const r = filaDeCrudo(crudoDe());
    expect(r.tipo).toBe("fila");
    if (r.tipo !== "fila") return;
    expect(r.fila).toMatchObject({ dia: "2025-03-10", tipo: "Run", titulo: "Rodaje" });
    expect(r.fila.hecho).toMatchObject({ fcMedia: 148, rpe: 6, sensacion: 4, tssTp: 62.5, comentarioAtleta: "Piernas pesadas" });
    expect(r.fila.hecho?.duracionH).toBeCloseTo(1.0166666);
  });

  it("Day Off y fecha ilegible no son fila; una columna que falta cuenta como vacía", () => {
    expect(filaDeCrudo(crudoDe({ WorkoutType: "Day Off" }))).toEqual({ tipo: "day_off" });
    expect(filaDeCrudo(crudoDe({ WorkoutDay: "10/03/2025" }))).toEqual({ tipo: "sin_dia" });
    const r = filaDeCrudo({ WorkoutType: "Bike", WorkoutDay: "2025-03-10", TimeTotalInHours: "2" });
    expect(r.tipo === "fila" && r.fila.hecho?.fcMedia).toBeNull();
    expect(r.tipo === "fila" && r.fila.titulo).toBe("");
  });

  it("sin duración no es hecha (aunque tenga comentario)", () => {
    const r = filaDeCrudo(crudoDe({ TimeTotalInHours: "", AthleteComments: "no pude nadar" }));
    expect(r.tipo === "fila" && r.fila.hecho).toBeNull();
  });
});
