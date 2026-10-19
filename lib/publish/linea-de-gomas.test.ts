/**
 * La línea de gomas de hombro de los días de nado (decisión 19-oct-2026):
 * derivada al leer, solo en la PRIMERA sesión de nado del día, sin doble línea
 * y sin tocar ni metros ni tiempo.
 */
import { describe, expect, it } from "vitest";

import {
  asignacionesDelDia,
  esPrimeraSesionDeNado,
  lineaDeGomasDelDia,
  textoDeLaLineaDeGomas,
  yaLlevaGomas,
  type AsignacionParaGomas,
} from "@/lib/publish/linea-de-gomas";
import { assignmentToIcuEvent, weekToIcuEvents } from "@/lib/publish/icu-payload";
import { SEPARADOR } from "@/lib/publish/fichero-entreno";
import { unificarEntreno } from "@/lib/publish/entreno-unificado";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { buildExportSessionFromAssignment, sessionToPlainText } from "@/lib/export/trainingpeaks";
import type { AssignmentRow } from "@/lib/periodization/queries";

const LINEA = textoDeLaLineaDeGomas();

function fila(input: {
  id: string;
  date?: string;
  time?: string | null;
  status?: AssignmentRow["status"];
  disc?: string;
  description?: string;
  marcoAntes?: string[];
}): AssignmentRow {
  const disc = input.disc ?? "natacion";
  return {
    id: input.id,
    microcycle_id: "mc-1",
    scheduled_date: input.date ?? "2026-10-20",
    scheduled_time: input.time ?? null,
    workout_id: 1,
    session_id: null,
    custom_description: null,
    status: input.status ?? "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: 50,
    planned_duration_s: 3000,
    session: null,
    marco_editado: input.marcoAntes ? { antes: input.marcoAntes, despues: [] } : null,
    workout: {
      id: 1,
      description: input.description ?? "4x100 c/1'30\"",
      variation_index: 1,
      structure:
        disc === "natacion"
          ? {
              version: 1,
              steps: [
                {
                  type: "repeat",
                  reps: 4,
                  children: [
                    { type: "interval", target: { zone: "Z3" }, distance_m: 100 },
                    { type: "rest", duration_s: 20 },
                  ],
                },
              ],
            }
          : null,
      block: {
        id: 1,
        target_duration_seconds: null,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: disc,
        zone_code: "Z3",
        obj_code: "",
        obj_name: "Umbral",
        level_n: 8,
      },
    },
  } as unknown as AssignmentRow;
}

const cuantasGomas = (t: string) => (t.match(/gomas/gi) ?? []).length;

describe("la plantilla es la fuente del texto", () => {
  it("la línea sale de `gomas_hombro`, no de otro sitio", () => {
    expect(LINEA).toMatch(/gomas/);
    expect(LINEA).toMatch(/10'/);
  });
});

describe("lineaDeGomasDelDia · solo nado, solo la primera del día", () => {
  it("un día con nado: la línea; con bici o carrera y sin nado: ninguna", () => {
    const nado = fila({ id: "n" });
    expect(lineaDeGomasDelDia(nado, [nado])).toBe(LINEA);
    const bici = fila({ id: "b", disc: "ciclismo" });
    const carrera = fila({ id: "c", disc: "carrera" });
    expect(lineaDeGomasDelDia(bici, [bici, carrera])).toBeNull();
    expect(lineaDeGomasDelDia(carrera, [bici, carrera])).toBeNull();
  });

  it("un día con bici y nado: el nado la lleva y la bici no", () => {
    const nado = fila({ id: "n" });
    const bici = fila({ id: "b", disc: "ciclismo" });
    expect(lineaDeGomasDelDia(nado, [bici, nado])).toBe(LINEA);
    expect(lineaDeGomasDelDia(bici, [bici, nado])).toBeNull();
  });

  it("dos nados el mismo día: solo la primera por hora; la hora gana a la que no la tiene", () => {
    const tarde = fila({ id: "a", time: "18:00:00" });
    const manana = fila({ id: "z", time: "07:00:00" });
    const sinHora = fila({ id: "0" });
    const dia = [tarde, sinHora, manana];
    expect(lineaDeGomasDelDia(manana, dia)).toBe(LINEA);
    expect(lineaDeGomasDelDia(tarde, dia)).toBeNull();
    expect(lineaDeGomasDelDia(sinHora, dia)).toBeNull();
  });

  it("sin hora, por id: determinista aunque cambie el orden en que llegan", () => {
    const x = fila({ id: "id-1" });
    const y = fila({ id: "id-2" });
    for (const dia of [
      [x, y],
      [y, x],
    ]) {
      expect(lineaDeGomasDelDia(x, dia)).toBe(LINEA);
      expect(lineaDeGomasDelDia(y, dia)).toBeNull();
    }
  });

  it("otro día no cuenta: el nado de mañana no le quita la línea al de hoy, ni al revés", () => {
    const hoy = fila({ id: "h", date: "2026-10-20" });
    const manana = fila({ id: "m", date: "2026-10-21" });
    expect(esPrimeraSesionDeNado(hoy, [hoy, manana])).toBe(true);
    expect(esPrimeraSesionDeNado(manana, [hoy, manana])).toBe(true);
    expect(asignacionesDelDia([hoy, manana], "2026-10-21").map((a) => a.id)).toEqual(["m"]);
  });

  it("si se salta el primer nado del día, la línea pasa al siguiente (19-oct)", () => {
    const primera = fila({ id: "p", time: "07:00:00", status: "skipped" });
    const segunda = fila({ id: "s", time: "18:00:00" });
    const dia = [primera, segunda];
    expect(lineaDeGomasDelDia(primera, dia)).toBeNull();
    expect(lineaDeGomasDelDia(segunda, dia)).toBe(LINEA);
  });

  it("si están saltadas las dos, ninguna lleva la línea", () => {
    const a = fila({ id: "a", time: "07:00:00", status: "skipped" });
    const b = fila({ id: "b", time: "18:00:00", status: "skipped" });
    expect(lineaDeGomasDelDia(a, [a, b])).toBeNull();
    expect(lineaDeGomasDelDia(b, [a, b])).toBeNull();
  });

  it("completada o planificada sigue contando; sin estado se comporta como antes", () => {
    const hecha = fila({ id: "h", time: "07:00:00", status: "completed" });
    const otra = fila({ id: "o", time: "18:00:00" });
    expect(lineaDeGomasDelDia(hecha, [hecha, otra])).toBe(LINEA);
    expect(lineaDeGomasDelDia(otra, [hecha, otra])).toBeNull();
    const x: AsignacionParaGomas = { id: "x", scheduled_date: "2026-10-20", scheduled_time: "07:00:00", session: { discipline: { code: "natacion" } } };
    const y: AsignacionParaGomas = { id: "y", scheduled_date: "2026-10-20", scheduled_time: "18:00:00", session: { discipline: { code: "natacion" } } };
    expect(lineaDeGomasDelDia(x, [x, y])).toBe(LINEA);
    expect(lineaDeGomasDelDia(y, [x, y])).toBeNull();
  });

  it("sirve una sesión compuesta de nado", () => {
    const s: AsignacionParaGomas = {
      id: "s",
      scheduled_date: "2026-10-20",
      session: { discipline: { code: "natacion" }, segments: [] },
    };
    expect(lineaDeGomasDelDia(s, [s])).toBe(LINEA);
  });
});

describe("yaLlevaGomas · sin doble línea", () => {
  it("lo que él escribe a su manera cuenta", () => {
    expect(yaLlevaGomas(["Gomas"])).toBe(true);
    expect(yaLlevaGomas(["10' gomas de hombro"])).toBe(true);
    expect(yaLlevaGomas(["10 min gomas"])).toBe(true);
    expect(yaLlevaGomas(["Prevención de hombros con gomas"])).toBe(true);
    expect(yaLlevaGomas(["400 Z1\nGOMAS 10’\n4x100"])).toBe(true);
  });

  it("la nuestra, con otra comilla o espacios de más, también", () => {
    expect(yaLlevaGomas([`  ${LINEA.replace(/'/g, "’")}  `])).toBe(true);
  });

  it("una goma de material dentro de una serie NO es la prevención", () => {
    expect(yaLlevaGomas(["8x50 patada con goma en los tobillos"])).toBe(false);
    expect(yaLlevaGomas(["4x100 c/1'30\"", null, undefined])).toBe(false);
  });

  it("si el marco que él editó ya las trae, no se añade otra", () => {
    const a = fila({ id: "n", marcoAntes: ["Gomas 10'", "400 Z1"] });
    expect(lineaDeGomasDelDia(a, [a])).toBeNull();
  });

  it("si la principal ya empieza por gomas, tampoco", () => {
    const a = fila({ id: "n", description: "Gomas 10'\n4x100" });
    expect(lineaDeGomasDelDia(a, [a])).toBeNull();
  });
});

describe("intervals.icu · la línea no cambia metros ni tiempo y no se lee como paso", () => {
  const nado = fila({ id: "n1", time: "07:00:00" });
  const segundoNado = fila({ id: "n2", time: "19:00:00" });
  const bici = fila({ id: "b1", disc: "ciclismo", description: "60' Z2" });
  const semana = [bici, segundoNado, nado];

  it("la primera sesión de nado del día la lleva; la segunda y la bici no", () => {
    const eventos = weekToIcuEvents(semana, null, { medir: medirNotacion });
    const porId = (id: string) => eventos.find((e) => e.external_id.endsWith(id))!;
    expect(porId("n1").description).toContain(LINEA);
    expect(porId("n2").description).not.toContain(LINEA);
    expect(porId("b1").description ?? "").not.toContain(LINEA);
  });

  it("sin las otras asignaciones del día no hay línea: no se sabe si es la primera", () => {
    expect(assignmentToIcuEvent(nado)!.description).not.toContain(LINEA);
  });

  it("moving_time y los pasos son IDÉNTICOS con y sin la línea (con `medir` también)", () => {
    for (const opciones of [{}, { medir: medirNotacion }]) {
      const sin = assignmentToIcuEvent(nado, null, opciones)!;
      const con = assignmentToIcuEvent(nado, null, { ...opciones, delDia: semana })!;
      expect(con.description).toContain(LINEA);
      expect(con.moving_time).toBe(sin.moving_time);
      expect(con.moving_time).toBeGreaterThan(0);
      // Lo de debajo del separador (los pasos que lee ICU) no se mueve ni una letra.
      expect(con.description!.split(SEPARADOR)[1]).toBe(sin.description!.split(SEPARADOR)[1]);
    }
  });

  it("va como texto ANTES del separador y no empieza por `-` ni por `Nx`", () => {
    const con = assignmentToIcuEvent(nado, null, { delDia: semana })!;
    const sin = assignmentToIcuEvent(nado)!;
    expect(LINEA).not.toMatch(/^\s*-/);
    expect(LINEA).not.toMatch(/^\s*\d+\s*x/i);
    expect(con.description!.indexOf(LINEA)).toBeLessThan(con.description!.indexOf(SEPARADOR));
    // Lo único que cambia en la descripción es la línea nueva, y no es un paso.
    const lineasSin = new Set(sin.description!.split("\n"));
    const nuevas = con.description!.split("\n").filter((l) => !lineasSin.has(l) && l.trim() !== "");
    expect(nuevas.every((l) => !l.trim().startsWith("-"))).toBe(true);
    expect(nuevas.join("\n")).toContain(LINEA);
  });

  it("con el marco que él editó: la línea va la primera y su marco entero detrás", () => {
    const a = fila({ id: "m1", marcoAntes: ["400 Z1", "6x50 técnica"] });
    const d = assignmentToIcuEvent(a, null, { delDia: [a] })!.description!;
    expect(d.indexOf(LINEA)).toBeGreaterThanOrEqual(0);
    expect(d.indexOf(LINEA)).toBeLessThan(d.indexOf("400 Z1"));
    expect(d).toContain("6x50 técnica");
  });

  it("si su marco ya trae las gomas, no hay doble línea", () => {
    const a = fila({ id: "m2", marcoAntes: ["Gomas 10'", "400 Z1"] });
    const d = assignmentToIcuEvent(a, null, { delDia: [a] })!.description!;
    expect(d).not.toContain(LINEA);
    expect(cuantasGomas(d)).toBe(1);
  });
});

describe("unificarEntreno · la pieza `sinMedir` no se mide", () => {
  it("el «10'» de la línea no se convierte en un paso de diez minutos", () => {
    const medir = (n: string) => (/10'/.test(n) ? [{ type: "interval" as const, duration_s: 600 }] : null);
    const r = unificarEntreno({
      piezas: [
        { parte: "warmup", notacion: LINEA, sinMedir: true },
        { parte: "main", notacion: "4x100" },
      ],
      medir,
    });
    expect(r.pasos).toHaveLength(0);
    expect(r.descripcion).toContain(LINEA);
  });
});

describe("exportación a TrainingPeaks", () => {
  const nado = fila({ id: "n1", time: "07:00:00" });

  it("la línea es la primera del calentamiento y no toca duraciones ni metros", () => {
    const sin = buildExportSessionFromAssignment(nado)!;
    const con = buildExportSessionFromAssignment(nado, null, LINEA)!;
    expect(con.segments[0]).toMatchObject({ kind: "warmup", description: LINEA, durationSeconds: null, volumeMeters: null });
    expect(con.segments.slice(1)).toEqual(sin.segments);
    expect(con.totalDurationSeconds).toBe(sin.totalDurationSeconds);
    expect(sessionToPlainText({ session: con })).toContain(LINEA);
    expect(sessionToPlainText({ session: sin })).not.toContain(LINEA);
  });

  it("se suma al calentamiento del marco que él editó (una sola pieza)", () => {
    const a = fila({ id: "m", marcoAntes: ["400 Z1"] });
    const con = buildExportSessionFromAssignment(a, null, LINEA)!;
    const calentamientos = con.segments.filter((s) => s.kind === "warmup");
    expect(calentamientos).toHaveLength(1);
    expect(calentamientos[0]!.description).toBe(`${LINEA}\n400 Z1`);
  });

  it("sin línea, todo como antes", () => {
    expect(buildExportSessionFromAssignment(nado, null, null)).toEqual(buildExportSessionFromAssignment(nado));
  });
});
