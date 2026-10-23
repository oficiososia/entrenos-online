import { describe, expect, it } from "vitest";

import type { EstructuraDelPlan } from "@/lib/grupos/estructura-del-plan";
import { esFuerzaDelMotor } from "@/lib/periodization/semanas-del-entrenador";
import {
  distanciasARellenar,
  estructuraConSemanasPrevias,
  libreDeSesionPlanificada,
  yaEsta,
  type SesionPlanificada,
} from "./planificadas-al-calendario";

const s = (p: Partial<SesionPlanificada>): SesionPlanificada => ({
  workout_day: "2026-10-07",
  tipo: "Run",
  titulo: "Running",
  descripcion: "",
  duracion_planificada_h: 0.5,
  ...p,
});

describe("libreDeSesionPlanificada", () => {
  it("con texto: la disciplina arriba y su texto TAL CUAL debajo; el título por defecto de TP no entra", () => {
    const r = libreDeSesionPlanificada(s({ descripcion: `16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`, duracion_planificada_h: 0.9 }));
    expect(r).toEqual({
      ok: true,
      libre: { fecha: "2026-10-07", texto: `Carrera\n16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`, duracionS: 3240, distanciaM: null, clase: "carrera", rodaje: false },
    });
  });

  it("el título suyo (RODILLO) sí entra en la cabecera", () => {
    const r = libreDeSesionPlanificada(s({ tipo: "Bike", titulo: "RODILLO", descripcion: "4x15' faciles.", duracion_planificada_h: 1.2 }));
    expect(r.ok && r.libre.texto).toBe("Ciclismo · RODILLO\n4x15' faciles.");
  });

  it("bici/carrera sin texto: el rodaje en Z1 por su duración (sesion-sin-texto.ts)", () => {
    const r = libreDeSesionPlanificada(s({ tipo: "Bike", titulo: "Road Cycling", descripcion: "", duracion_planificada_h: 2 }));
    expect(r).toEqual({ ok: true, libre: { fecha: "2026-10-07", texto: "Ciclismo\n120'Z1", duracionS: 7200, distanciaM: null, clase: "ciclismo", rodaje: true } });
  });

  it("fuerza: «Fuerza · <su dosis>», para que la app NO la tome por fuerza del motor", () => {
    const r = libreDeSesionPlanificada(
      s({ tipo: "Strength", titulo: "3 x 8 (20) ~65% 1RM. R:1m30", descripcion: "Trabajo acumulado: Cargada Press de banca", duracion_planificada_h: 0.75 }),
    );
    expect(r.ok && r.libre.texto).toBe("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca");
    expect(r.ok && r.libre.clase).toBe("fuerza");
    expect(r.ok && esFuerzaDelMotor({ workout_id: null, session_id: null, custom_description: r.libre.texto })).toBe(false);
  });

  it("lo que no tiene que medir no entra, con su motivo", () => {
    expect(libreDeSesionPlanificada(s({ tipo: "Swim", descripcion: "" }))).toMatchObject({ ok: false });
    expect(libreDeSesionPlanificada(s({ tipo: "Day Off" }))).toMatchObject({ ok: false });
    expect(libreDeSesionPlanificada(s({ tipo: "Run", descripcion: "", duracion_planificada_h: null }))).toMatchObject({ ok: false });
  });
});

describe("yaEsta", () => {
  it("misma fecha y mismo texto = ya está; otro texto el mismo día no", () => {
    const l = { fecha: "2026-10-07", texto: "Carrera\n30'Z1" };
    expect(yaEsta(l, [{ scheduled_date: "2026-10-07", custom_description: "Carrera\n30'Z1" }])).toBe(true);
    expect(yaEsta(l, [{ scheduled_date: "2026-10-07", custom_description: "Carrera\n40'Z1" }])).toBe(false);
    expect(yaEsta(l, [{ scheduled_date: "2026-10-08", custom_description: "Carrera\n30'Z1" }])).toBe(false);
  });
});

describe("estructuraConSemanasPrevias", () => {
  const grupo: EstructuraDelPlan = {
    start_date: "2026-10-19",
    end_date: "2026-11-15",
    bloques: [{ phase_id: 1, start_date: "2026-10-19", end_date: "2026-11-15", order_index: 0, loading_pattern: "3+1" }],
    semanas: ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"].map((w, i) => ({
      bloque: 0,
      week_start: w,
      microcycle_type: i === 3 ? "REC" : "CARGA",
    })),
  };

  it("un bloque de base delante desde el lunes de su primera sesión; las semanas del grupo, idénticas", () => {
    const e = estructuraConSemanasPrevias(grupo, "2026-09-30", 1);
    expect(e.start_date).toBe("2026-09-28");
    expect(e.end_date).toBe("2026-11-15");
    expect(e.bloques[0]).toEqual({ phase_id: 1, start_date: "2026-09-28", end_date: "2026-10-18", order_index: 0, loading_pattern: null });
    expect(e.bloques[1]).toMatchObject({ order_index: 1, loading_pattern: "3+1" });
    expect(e.semanas.map((x) => [x.week_start, x.bloque, x.microcycle_type])).toEqual([
      ["2026-09-28", 0, null],
      ["2026-10-05", 0, null],
      ["2026-10-12", 0, null],
      ["2026-10-19", 1, "CARGA"],
      ["2026-10-26", 1, "CARGA"],
      ["2026-11-02", 1, "CARGA"],
      ["2026-11-09", 1, "REC"],
    ]);
  });

  it("si su primera sesión ya está dentro del grupo, la del grupo tal cual (y sin tocar la original)", () => {
    const e = estructuraConSemanasPrevias(grupo, "2026-10-21", 1);
    expect(e).toEqual(grupo);
    expect(e.semanas).not.toBe(grupo.semanas);
  });
});

describe("la distancia planificada de TP", () => {
  it("entra en nado y carrera (la de carrera, la que TP saca del ritmo); la fuerza nunca", () => {
    const nado = libreDeSesionPlanificada(s({ tipo: "Swim", titulo: null, descripcion: "4x400", distancia_planificada_m: 3200 }));
    expect(nado.ok && nado.libre.distanciaM).toBe(3200);
    const carrera = libreDeSesionPlanificada(s({ descripcion: "", duracion_planificada_h: 1, distancia_planificada_m: 11800.4 }));
    expect(carrera.ok && carrera.libre.distanciaM).toBe(11800);
    const fuerza = libreDeSesionPlanificada(s({ tipo: "Strength", titulo: "Core", distancia_planificada_m: 500 }));
    expect(fuerza.ok && fuerza.libre.distanciaM).toBeNull();
    const sin = libreDeSesionPlanificada(s({ descripcion: "Rodaje", distancia_planificada_m: 0 }));
    expect(sin.ok && sin.libre.distanciaM).toBeNull();
  });

  it("el relleno casa por fecha y texto, solo donde falta, y no toca lo ambiguo", () => {
    const libres = [
      { fecha: "2026-10-07", texto: "Natación\n4x400", distanciaM: 3200 },
      { fecha: "2026-10-08", texto: "Carrera\n60'Z1", distanciaM: 11000 },
      { fecha: "2026-10-09", texto: "Natación\nTécnica", distanciaM: 2000 },
      { fecha: "2026-10-10", texto: "Ciclismo\n120'Z1", distanciaM: null },
      { fecha: "2026-10-11", texto: "Natación\nRepe", distanciaM: 1500 },
    ];
    const existentes = [
      { id: "a", scheduled_date: "2026-10-07", custom_description: "Natación\n4x400", planned_distance_m: null },
      { id: "b", scheduled_date: "2026-10-08", custom_description: "Carrera\n60'Z1", planned_distance_m: 9000 },
      { id: "c", scheduled_date: "2026-10-10", custom_description: "Ciclismo\n120'Z1", planned_distance_m: null },
      { id: "d1", scheduled_date: "2026-10-11", custom_description: "Natación\nRepe", planned_distance_m: null },
      { id: "d2", scheduled_date: "2026-10-11", custom_description: "Natación\nRepe", planned_distance_m: null },
      { id: "e", scheduled_date: "2026-10-09", custom_description: "Natación\nOtra cosa", planned_distance_m: null },
    ];
    expect(distanciasARellenar(libres, existentes)).toEqual({ rellenar: [{ id: "a", distanciaM: 3200 }], ambiguas: 1 });
    // Idempotente: con la de «a» ya puesta, nada que hacer.
    const despues = existentes.map((e) => (e.id === "a" ? { ...e, planned_distance_m: 3200 } : e));
    expect(distanciasARellenar(libres, despues).rellenar).toEqual([]);
  });
});
