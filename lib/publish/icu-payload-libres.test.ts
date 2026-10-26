/**
 * Los LIBRES al publicar en intervals.icu (26-oct-2026): asignaciones sin
 * entreno ni sesión, con la disciplina en la primera línea y la duración y la
 * distancia en `planned_*`. Antes salían «Other», sin `moving_time` y sin
 * pasos. Los textos son los REALES de la semana del 26-oct (leídos de su base,
 * solo lectura); aquí no se publica nada.
 */
import { describe, expect, it } from "vitest";

import { assignmentToIcuEvent, toIcuType, weekToIcuEvents, type OpcionesDeEvento } from "@/lib/publish/icu-payload";
import { SEPARADOR } from "@/lib/publish/fichero-entreno";
import { medirNotacion, medirNotacionEntera } from "@/lib/publish/medir-notacion";
import { disciplinaDeUnLibre } from "@/lib/periodization/disciplina-del-libre";
import type { AssignmentRow } from "@/lib/periodization/queries";

function libre(input: {
  id: string;
  date: string;
  texto: string;
  duracionS: number | null;
  distanciaM?: number | string | null;
  discipline?: string | null;
}): AssignmentRow {
  return {
    id: input.id,
    microcycle_id: "mc-1",
    scheduled_date: input.date,
    scheduled_time: null,
    workout_id: null,
    session_id: null,
    custom_description: input.texto,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    planned_duration_s: input.duracionS,
    planned_distance_m: input.distanciaM ?? null,
    ...(input.discipline !== undefined ? { discipline: input.discipline } : {}),
    session: null,
    workout: null,
  } as unknown as AssignmentRow;
}

/* Los textos reales de la semana del 26-oct (uno por forma). */
const NADO_3200 =
  'Natación\n6x100/10" AL Z1\n3x200/20". 100X-100C3C5\n8x75/10" 25 Pn estilos - 50 Z1\n6x100/15" 50PROG 1-3 / 50Z1\n200 Z1';
const CARRERA_45 = "Carrera\n45'Z1";
const BICI_ALL_OUT = 'Ciclismo\n2x(6x10" ALL OUT)';
const FUERZA =
  "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Peso muerto Press de banca Sentadillas Press de Hombro Dorsal remo";
const RODAJE_ONDULADO = "Carrera\nrodaje por terreno ondulado";
const CARRERA_MIERCOLES = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";

const SERVIDOR: OpcionesDeEvento = { medir: medirNotacion, medirEntera: medirNotacionEntera };

const nado = libre({ id: "b52d848b", date: "2026-10-26", texto: NADO_3200, duracionS: 3117, distanciaM: "3200" });
const carrera = libre({ id: "7b3f689e", date: "2026-10-26", texto: CARRERA_45, duracionS: 2700, distanciaM: "8710" });
const bici = libre({ id: "554f8882", date: "2026-10-29", texto: BICI_ALL_OUT, duracionS: 5160 });
const fuerza = libre({ id: "976f943a", date: "2026-10-26", texto: FUERZA, duracionS: 2700 });
const rodaje = libre({ id: "bddb2e0f", date: "2026-11-01", texto: RODAJE_ONDULADO, duracionS: 4200, distanciaM: "13600" });
const miercoles = libre({ id: "5c1fe693", date: "2026-10-28", texto: CARRERA_MIERCOLES, duracionS: 3690, distanciaM: "11800" });

const pasosDe = (d: string | undefined) => (d ?? "").split(SEPARADOR)[1]?.trim() ?? "";

describe("Libres al publicar: el tipo sale de su cabecera", () => {
  it("cada texto real lleva su deporte de intervals.icu", () => {
    for (const [a, tipo] of [
      [nado, "Swim"],
      [carrera, "Run"],
      [bici, "Ride"],
      [fuerza, "WeightTraining"],
      [rodaje, "Run"],
      [miercoles, "Run"],
    ] as const) {
      expect(assignmentToIcuEvent(a, null, SERVIDOR)?.type, a.custom_description ?? "").toBe(tipo);
    }
  });

  it("la fuerza es WeightTraining, y lo que no se puede afirmar sigue Other", () => {
    expect(toIcuType("gimnasio")).toBe("WeightTraining");
    expect(toIcuType(null)).toBe("Other");
    const aMano = libre({ id: "x", date: "2026-10-26", texto: "Carrera suave 40'", duracionS: 2400 });
    expect(assignmentToIcuEvent(aMano, null, SERVIDOR)?.type).toBe("Other");
  });

  it("la disciplina PROPIA de la asignación manda sobre la cabecera; sin ella, la cabecera", () => {
    expect(disciplinaDeUnLibre({ discipline: "ciclismo", custom_description: CARRERA_45 })).toBe("ciclismo");
    expect(disciplinaDeUnLibre({ discipline: null, custom_description: CARRERA_45 })).toBe("carrera");
    expect(disciplinaDeUnLibre({ discipline: "inventada", custom_description: CARRERA_45 })).toBe("carrera");
    const sinCabecera = libre({ id: "h", date: "2026-10-26", texto: "45'Z1", duracionS: 2700, discipline: "carrera" });
    const ev = assignmentToIcuEvent(sinCabecera, null, SERVIDOR)!;
    expect(ev.type).toBe("Run");
    expect(pasosDe(ev.description)).toMatch(/45m/);
  });
});

describe("Libres al publicar: moving_time y distancia del plan", () => {
  it("moving_time = planned_duration_s y distance = planned_distance_m (en metros)", () => {
    const n = assignmentToIcuEvent(nado, null, SERVIDOR)!;
    expect(n.moving_time).toBe(3117);
    expect(n.distance).toBe(3200);
    const c = assignmentToIcuEvent(carrera, null, SERVIDOR)!;
    expect(c.moving_time).toBe(2700);
    expect(c.distance).toBe(8710);
    expect(assignmentToIcuEvent(fuerza, null, SERVIDOR)!.moving_time).toBe(2700);
    expect(assignmentToIcuEvent(fuerza, null, SERVIDOR)!.distance).toBeUndefined();
    expect(assignmentToIcuEvent(bici, null, SERVIDOR)!.moving_time).toBe(5160);
    expect(assignmentToIcuEvent(rodaje, null, SERVIDOR)!.moving_time).toBe(4200);
    expect(assignmentToIcuEvent(miercoles, null, SERVIDOR)!.moving_time).toBe(3690);
  });
});

describe("Libres al publicar: pasos solo si el lector lo lee ENTERO", () => {
  it("lo que se lee entero lleva pasos debajo del separador, y su texto arriba sin la cabecera", () => {
    for (const a of [carrera, bici, miercoles]) {
      const ev = assignmentToIcuEvent(a, null, SERVIDOR)!;
      expect(ev.description, a.custom_description ?? "").toContain(SEPARADOR);
      expect(pasosDe(ev.description).split("\n").some((l) => l.startsWith("- ")), a.custom_description ?? "").toBe(true);
      const cuerpo = a.custom_description!.split("\n").slice(1).join("\n");
      expect(ev.description!.startsWith(cuerpo)).toBe(true);
    }
  });

  it("el nado de 3200 m: pasos si lo lee entero; si no, ninguno", () => {
    const ev = assignmentToIcuEvent(nado, null, SERVIDOR)!;
    const leidoEntero = medirNotacionEntera("natacion")(NADO_3200.split("\n").slice(1).join("\n")) != null;
    expect(ev.description!.includes(SEPARADOR)).toBe(leidoEntero);
  });

  it("lo que el lector no lee entero va con tipo, duración y su texto, sin pasos inventados", () => {
    const ev = assignmentToIcuEvent(rodaje, null, SERVIDOR)!;
    expect(ev.type).toBe("Run");
    expect(ev.moving_time).toBe(4200);
    expect(ev.description).toBe("rodaje por terreno ondulado");
    expect(ev.description).not.toContain(SEPARADOR);
  });

  it("sin el medir estricto, un Libre no dibuja pasos (se queda corto, nunca miente)", () => {
    const ev = assignmentToIcuEvent(carrera, null, { medir: medirNotacion })!;
    expect(ev.type).toBe("Run");
    expect(ev.moving_time).toBe(2700);
    expect(ev.description).not.toContain(SEPARADOR);
  });

  it("la fuerza va con su texto de siempre y sin pasos", () => {
    const ev = assignmentToIcuEvent(fuerza, null, SERVIDOR)!;
    expect(ev.description).toContain("3 x 8 (20) ~65% 1RM");
    expect(ev.description).not.toContain(SEPARADOR);
  });

  it("con su marco aceptado, el camino del marco sigue mandando", () => {
    const conMarco = {
      ...carrera,
      marco_editado: { antes: ["10′ progresivo Z1 a Z2"], despues: ["10′ Z1"], recuperacion: null },
    } as unknown as AssignmentRow;
    const ev = assignmentToIcuEvent(conMarco, null, SERVIDOR)!;
    expect(ev.type).toBe("Run");
    expect(ev.description).toContain("Calentamiento:");
    expect(ev.description).toContain(SEPARADOR);
  });

  it("la semana entera sale en orden, todas con tipo de deporte", () => {
    const eventos = weekToIcuEvents([rodaje, fuerza, nado, miercoles, bici, carrera], null, SERVIDOR);
    expect(eventos.map((e) => e.type)).not.toContain("Other");
    expect(eventos.every((e) => (e.moving_time ?? 0) > 0)).toBe(true);
  });
});
