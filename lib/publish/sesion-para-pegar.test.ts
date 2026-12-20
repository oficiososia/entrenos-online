import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { assignmentToIcuEvent, weekToIcuEvents } from "@/lib/publish/icu-payload";
import { SEPARADOR } from "@/lib/publish/fichero-entreno";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { textoDeLaLineaDeGomas } from "@/lib/publish/linea-de-gomas";
import {
  conRodilloSiToca,
  disciplinaDeAsignacion,
  entradasDelCompositor,
  sesionDeAsignacionParaPegar,
  sesionesParaPegar,
  textoParaPegar,
  type PartesCompuestas,
} from "@/lib/publish/sesion-para-pegar";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import type { AssignmentRow } from "@/lib/periodization/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const CARRERA = `16'Z1 4x40" 3x(1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1) 10'Z1`;
const BICI_RODILLO = `6x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1 en rodillo`;
const NADO = "3x(2x(1x100Z6 C/1’45 + 3x50Z6 C/1’))200Z1";

let n = 0;
function asignacion(input: {
  id?: string;
  fecha: string;
  disc: DisciplineCode | null;
  descripcion?: string;
  hora?: string | null;
  obj?: string;
  custom?: string | null;
  workoutId?: number;
}): AssignmentRow {
  n += 1;
  const id = input.id ?? `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const disc = input.disc;
  return {
    id,
    microcycle_id: "mc-1",
    scheduled_date: input.fecha,
    scheduled_time: input.hora ?? null,
    workout_id: disc ? (input.workoutId ?? n) : null,
    session_id: null,
    custom_description: input.custom ?? null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    planned_duration_s: null,
    marco_editado: null,
    session: null,
    workout: disc
      ? {
          id: input.workoutId ?? n,
          description: input.descripcion ?? "",
          variation_index: 1,
          structure: parseWorkoutDescription(input.descripcion ?? "", disc).structure ?? null,
          block: {
            id: n,
            target_duration_seconds: null,
            target_volume_meters: null,
            progression_rules: null,
            default_warmup_session_id: null,
            default_cooldown_session_id: null,
            disc_code: disc,
            zone_code: "Z4",
            obj_code: "",
            obj_name: input.obj ?? null,
            level_n: 6,
          },
        }
      : null,
  } as unknown as AssignmentRow;
}

const dual = (laps: string) => ({ laps, description: "" });

/** Lo que el compositor devolvería: calentamiento, vuelta y (en el nado) las gomas. */
function partes(p: Partial<PartesCompuestas>): PartesCompuestas {
  return { calentamiento: null, vueltaALaCalma: null, contexto: null, lineaDeGomas: null, ...p };
}

/* -------------------------------------------------------------------------- */

describe("copiar una sesión para TrainingPeaks", () => {
  it("la principal va en SU notación, con su calentamiento y su vuelta rotulados", () => {
    const a = asignacion({ fecha: "2026-10-20", disc: "carrera", descripcion: CARRERA, obj: "VO2" });
    const s = sesionDeAsignacionParaPegar(a, partes({ calentamiento: dual("15' Z1\n4x20\" progresivos"), vueltaALaCalma: dual("10' Z1") }))!;
    expect(s.deporte).toBe("Carrera");
    expect(s.descripcion).toBe(
      ["Calentamiento:\n15' Z1\n4x20\" progresivos", `Principal:\n${CARRERA}`, "Vuelta a la calma:\n10' Z1"].join("\n\n"),
    );
  });

  it("sin calentamiento ni vuelta, es su notación tal cual (sin rótulos)", () => {
    const a = asignacion({ fecha: "2026-10-20", disc: "carrera", descripcion: CARRERA });
    expect(sesionDeAsignacionParaPegar(a, null)!.descripcion).toBe(CARRERA);
  });

  it("el contexto de ejecución se queda pegado a la principal si no lo dice ya", () => {
    const a = asignacion({ fecha: "2026-10-20", disc: "ciclismo", descripcion: "6x8' PZ4 r'=4' PZ2" });
    const s = sesionDeAsignacionParaPegar(a, partes({ contexto: "subiendo puerto" }))!;
    expect(s.descripcion).toBe("6x8' PZ4 r'=4' PZ2\nsubiendo puerto");
  });
});

describe("copiar un día y una semana", () => {
  const lunes = "2026-10-19";
  const martes = "2026-10-20";
  const bici = asignacion({ fecha: lunes, disc: "ciclismo", descripcion: BICI_RODILLO, hora: "18:00" });
  const nadoManana = asignacion({ fecha: lunes, disc: "natacion", descripcion: NADO, hora: "07:00" });
  const fuerza = asignacion({ fecha: lunes, disc: null, custom: "3 x 8 sentadilla ~65% 1RM" });
  const carrera = asignacion({ fecha: martes, disc: "carrera", descripcion: CARRERA, obj: "VO2" });
  const semana = [carrera, bici, fuerza, nadoManana];

  const gomas = textoDeLaLineaDeGomas();
  const porId = new Map<string, PartesCompuestas | null>([
    [nadoManana.id, partes({ calentamiento: dual(`${gomas}\n400 Z1`), lineaDeGomas: gomas })],
    [bici.id, partes({ calentamiento: dual("15' Z1"), vueltaALaCalma: dual("10' Z1") })],
    [carrera.id, partes({ calentamiento: dual("10' Z1") })],
  ]);

  it("el compositor recibe solo las de catálogo, y sabe cuál es la primera de nado del día", () => {
    const entradas = entradasDelCompositor(semana);
    expect(entradas.map((e) => e.clave).sort()).toEqual([bici.id, carrera.id, nadoManana.id].sort());
    expect(entradas.find((e) => e.clave === nadoManana.id)!.primera_de_nado_del_dia).toBe(true);
    expect(entradas.find((e) => e.clave === bici.id)!.primera_de_nado_del_dia).toBe(false);
  });

  it("una sesión por bloque: el día una vez, deporte · título y su descripción, en el orden del día", () => {
    const texto = textoParaPegar(sesionesParaPegar(semana, porId));
    const dias = texto.split(/\n\n(?=(?:Lun|Mar|Mié|Jue|Vie|Sáb|Dom) \d)/);
    expect(dias).toHaveLength(2);
    expect(dias[0]!.startsWith("Lun 19 oct\n")).toBe(true);
    expect(dias[1]!.startsWith("Mar 20 oct\n")).toBe(true);

    // El lunes: el nado de las 7 antes que la bici de las 18; la fuerza sin hora, al final.
    const lunesTexto = dias[0]!;
    // El título de cada bloque es el `name` del evento de intervals.icu.
    expect(lunesTexto.split("\n")[1]!.startsWith("Natación · ")).toBe(true);
    expect(lunesTexto.indexOf("\nNatación · ")).toBeLessThan(lunesTexto.indexOf("\nCiclismo · "));
    expect(lunesTexto.indexOf("\nCiclismo · ")).toBeLessThan(lunesTexto.indexOf("3 x 8 sentadilla"));
    // Las gomas, la primera línea del calentamiento del nado.
    expect(lunesTexto).toContain(`Calentamiento:\n${gomas}\n400 Z1\n\nPrincipal:\n${NADO}`);
    // La bici, en su notación (rodillo incluido).
    expect(lunesTexto).toContain(`Principal:\n${BICI_RODILLO}`);
    // La fuerza, con su texto.
    expect(lunesTexto).toContain("3 x 8 sentadilla ~65% 1RM");
    // El martes, la carrera con su calentamiento.
    expect(dias[1]).toContain(`Calentamiento:\n10' Z1\n\nPrincipal:\n${CARRERA}`);
  });

  it("copiar un día es la misma cuenta acotada a ese día", () => {
    const delMartes = semana.filter((a) => a.scheduled_date === martes);
    const texto = textoParaPegar(sesionesParaPegar(delMartes, porId));
    expect(texto.split("\n")[0]).toBe("Mar 20 oct");
    expect(texto).not.toContain("Lun 19 oct");
    expect(texto).toContain(CARRERA);
  });

  it("lo que se publica en intervals.icu lleva ENCIMA de sus pasos lo mismo que se copia", () => {
    const eventos = weekToIcuEvents(semana, null, { partes: porId, medir: medirNotacion });
    for (const a of [bici, nadoManana, carrera]) {
      const copiada = sesionDeAsignacionParaPegar(a, porId.get(a.id))!.descripcion;
      const ev = eventos.find((e) => e.external_id === `eo-${a.id}`)!;
      expect(ev.description!.split(`\n\n${SEPARADOR}\n\n`)[0]).toBe(copiada);
    }
  });
});

describe("intervals.icu: las tres sesiones del encargo", () => {
  it("carrera: los 4x40\" no se pierden, cada zona con el % de SU tabla de carrera, y el 3x(…) como bloque", () => {
    const a = asignacion({ fecha: "2026-10-21", disc: "carrera", descripcion: CARRERA });
    const ev = assignmentToIcuEvent(a, null, { partes: new Map([[a.id, null]]), medir: medirNotacion })!;
    expect(ev.type).toBe("Run");
    const [notacion, pasos] = ev.description!.split(`\n\n${SEPARADOR}\n\n`);
    expect(notacion).toBe(CARRERA);
    expect(pasos).toBe(
      [
        "- 16m 60-86% Pace",
        "",
        "4x",
        "- 40s",
        "",
        "3x",
        "- 1m 102-111% Pace",
        "- 1m 60-86% Pace intensity=rest",
        "- 1m 111-116% Pace",
        "- 1m 60-86% Pace intensity=rest",
        "- 30s 116-130% Pace",
        "- 1m 60-86% Pace intensity=rest",
        "",
        "- 10m 60-86% Pace",
      ].join("\n"),
    );
    // 16' + 4x40" + 3x5'30" + 10' = 960 + 160 + 990 + 600.
    expect(ev.moving_time).toBe(2710);
    expect(ev.indoor).toBeUndefined();
  });

  it("bici de rodillo: % del FTP de SU tabla de bici, el descanso del bloque dentro del bloque, e `indoor`", () => {
    const a = asignacion({ fecha: "2026-10-22", disc: "ciclismo", descripcion: BICI_RODILLO });
    const p = partes({ calentamiento: dual("15' Z1"), vueltaALaCalma: dual("10' Z1") });
    const ev = assignmentToIcuEvent(a, null, { partes: new Map([[a.id, p]]), medir: medirNotacion })!;
    expect(ev.type).toBe("Ride");
    expect(ev.indoor).toBe(true);
    const pasos = ev.description!.split(`\n\n${SEPARADOR}\n\n`)[1]!;
    expect(pasos.startsWith("- 15m 60-73%")).toBe(true);
    expect(pasos).toContain("6x\n- 1m 123-129%\n- 1m 60-73% intensity=rest\n- 40s 129-150%\n- 3m 60-73% intensity=rest");
    expect(pasos.endsWith("- 10m 60-73%")).toBe(true);
    // En bici el % es del FTP: sin «Pace».
    expect(pasos).not.toContain("Pace");
    expect(ev.moving_time).toBe(900 + 6 * (60 + 60 + 40 + 180) + 600);
  });

  it("nado: metros en `mtr`, % de la CSS de SU tabla de nado, la salida en el comentario y la repetición anidada en UN bloque", () => {
    const a = asignacion({ fecha: "2026-10-23", disc: "natacion", descripcion: NADO });
    const gomas = textoDeLaLineaDeGomas();
    const p = partes({ calentamiento: dual(`${gomas}\n400 Z1`), lineaDeGomas: gomas });
    const ev = assignmentToIcuEvent(a, null, { partes: new Map([[a.id, p]]), medir: medirNotacion })!;
    expect(ev.type).toBe("Swim");
    const [notacion, pasos] = ev.description!.split(`\n\n${SEPARADOR}\n\n`);
    // Las gomas se LEEN arriba pero no son un paso (no le cambian el tiempo al nado).
    expect(notacion).toContain(gomas);
    expect(pasos).not.toContain(gomas);
    const bloque = ["- 100 mtr 122-128% Pace // c/1m45", ...Array(3).fill("- 50 mtr 122-128% Pace // c/1m")];
    expect(pasos).toBe(
      ["Piscina 25 m", "", "- 400 mtr 60-82% Pace", "", "3x", ...bloque, ...bloque, "- 200 mtr 60-82% Pace intensity=rest"].join("\n"),
    );
    // Por distancia no hay tiempo que sumar sin inventar una velocidad.
    expect(ev.moving_time).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* «En rodillo»: la bici de los días en que la lesión la deja solo en rodillo  */
/* -------------------------------------------------------------------------- */

describe("«En rodillo» en lo que se copia", () => {
  const BICI = "4x8'Z4 r:3'Z1";
  const fechas = new Set(["2026-10-21"]);

  it("la bici de un día con rodillo lleva la línea arriba; la del día siguiente no", () => {
    const hoy = asignacion({ fecha: "2026-10-21", disc: "ciclismo", descripcion: BICI });
    const manana = asignacion({ fecha: "2026-10-22", disc: "ciclismo", descripcion: BICI });
    const [a, b] = sesionesParaPegar([hoy, manana], new Map(), fechas);
    expect(a!.descripcion.split("\n")[0]).toBe("En rodillo");
    expect(a!.descripcion).toContain(BICI);
    expect(b!.descripcion).not.toContain("En rodillo");
  });

  it("solo la bici: la carrera del mismo día sale igual", () => {
    const carrera = asignacion({ fecha: "2026-10-21", disc: "carrera", descripcion: CARRERA });
    expect(sesionDeAsignacionParaPegar(carrera, null, fechas)!.descripcion).not.toContain("En rodillo");
  });

  it("si su notación ya dice rodillo, no se repite", () => {
    const bici = asignacion({ fecha: "2026-10-21", disc: "ciclismo", descripcion: BICI_RODILLO });
    const d = sesionDeAsignacionParaPegar(bici, null, fechas)!.descripcion;
    expect(d.match(/rodillo/gi)).toHaveLength(1);
  });

  it("es la misma línea que el evento de intervals.icu", () => {
    const bici = asignacion({ fecha: "2026-10-21", disc: "ciclismo", descripcion: BICI });
    const [evento] = weekToIcuEvents([bici], null, { biciEnRodillo: fechas });
    const pegado = sesionDeAsignacionParaPegar(bici, null, fechas)!.descripcion;
    expect(evento!.description!.split("\n")[0]).toBe(pegado.split("\n")[0]);
  });

  it("conRodilloSiToca y disciplinaDeAsignacion", () => {
    const bici = asignacion({ fecha: "2026-10-21", disc: "ciclismo", descripcion: BICI });
    expect(disciplinaDeAsignacion(bici)).toBe("ciclismo");
    const carrera = asignacion({ fecha: "2026-10-21", disc: "carrera", descripcion: CARRERA });
    expect(conRodilloSiToca("x", bici, fechas)).toBe("En rodillo\n\nx");
    expect(conRodilloSiToca("x", carrera, fechas)).toBe("x");
    expect(conRodilloSiToca("x", bici, null)).toBe("x");
  });

  it("un Libre de bici («Ciclismo · …», lo que entra de TP) también, igual que en intervals.icu", () => {
    const libre = asignacion({ fecha: "2026-10-21", disc: null, custom: "Ciclismo · Rodaje\n1h30' Z2" });
    expect(disciplinaDeAsignacion(libre)).toBe("ciclismo");
    expect(sesionDeAsignacionParaPegar(libre, null, fechas)!.descripcion.split("\n")[0]).toBe("En rodillo");
    const [evento] = weekToIcuEvents([libre], null, { biciEnRodillo: fechas });
    expect(evento!.indoor).toBe(true);
    expect(evento!.description!.split("\n")[0]).toBe("En rodillo");
    const libreDeCarrera = asignacion({ fecha: "2026-10-21", disc: null, custom: "Carrera\n40' Z1" });
    expect(sesionDeAsignacionParaPegar(libreDeCarrera, null, fechas)!.descripcion).not.toContain("En rodillo");
  });
});
