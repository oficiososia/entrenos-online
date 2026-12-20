import { describe, expect, it } from "vitest";

import type { AssignmentRow } from "@/lib/periodization/queries";
import { diasDeLaSemana, horasDeLasAsignaciones, tarjetaDeSesion } from "./semana";

const HOY = "2027-01-20";

function asignacion(extra: Partial<AssignmentRow> & { disc?: string; zona?: string; dur?: number | null; metros?: number | null }): AssignmentRow {
  const { disc = "carrera", zona = "Z2", dur = 3000, metros = null, ...resto } = extra;
  return {
    id: "a1",
    microcycle_id: "m1",
    scheduled_date: "2027-01-18",
    scheduled_time: null,
    workout_id: 1,
    session_id: null,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    workout: {
      id: 1,
      description: "",
      variation_index: 1,
      structure: null,
      block: {
        id: 1,
        target_duration_seconds: dur,
        target_volume_meters: metros,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: disc,
        zone_code: zona,
        obj_code: "x",
        obj_name: "x",
        level_n: 4,
      },
    },
    session: null,
    ...resto,
  } as AssignmentRow;
}

describe("tarjetaDeSesion", () => {
  it("dos líneas: disciplina; duración · zona", () => {
    const t = tarjetaDeSesion({ asignacion: asignacion({}), hecho: null, delGrupo: false, hoy: HOY });
    expect(t.titulo).toBe("Carrera");
    expect(t.detalle).toMatch(/50.*· Z2/);
    expect(t.cumplimiento.estado).toBe("no_hecha");
    expect(t.etiqueta).toBe("No hecha");
  });

  it("en natación manda la distancia", () => {
    const t = tarjetaDeSesion({ asignacion: asignacion({ disc: "natacion", metros: 3200, dur: 3600 }), hecho: null, delGrupo: true, hoy: HOY });
    expect(t.titulo).toBe("Natación");
    expect(t.detalle).toBe("3200 m · Z2");
    expect(t.delGrupo).toBe(true);
  });

  it("la duración del plan manda sobre la del bloque, y el cumplimiento se mide con ella", () => {
    const t = tarjetaDeSesion({
      asignacion: asignacion({ planned_duration_s: 6000 }),
      hecho: { moving_time_s: 4200, distance_m: null, tss: null },
      delGrupo: false,
      hoy: HOY,
    });
    expect(t.cumplimiento).toEqual({ estado: "parcial", pct: 70 });
    expect(t.etiqueta).toBe("Parcial · 70 %");
  });
});

describe("diasDeLaSemana", () => {
  it("siete días con su rótulo, hoy marcado y cada sesión en su día", () => {
    const dias = diasDeLaSemana({
      lunes: "2027-01-18",
      asignaciones: [asignacion({ id: "x", scheduled_date: "2027-01-20" }), asignacion({ id: "y", scheduled_date: "2027-01-24" })],
      hechoPorAsignacion: {},
      delGrupo: (id) => id === "y",
      hoy: HOY,
    });
    expect(dias.map((d) => d.rotulo)).toEqual(["Lun 18", "Mar 19", "Mié 20", "Jue 21", "Vie 22", "Sáb 23", "Dom 24"]);
    expect(dias[2].esHoy).toBe(true);
    expect(dias[2].sesiones.map((s) => [s.id, s.etiqueta])).toEqual([["x", "Hoy"]]);
    expect(dias[6].sesiones.map((s) => [s.id, s.delGrupo, s.etiqueta])).toEqual([["y", true, ""]]);
  });
});

describe("horasDeLasAsignaciones", () => {
  it("suma lo previsto y lo hecho", () => {
    const r = horasDeLasAsignaciones(
      [asignacion({ id: "a", dur: 3600 }), asignacion({ id: "b", dur: 1800, status: "completed" })],
      { a: { moving_time_s: 3600, distance_m: null, tss: null } },
    );
    expect(r).toEqual({ previstas: 1.5, hechas: 1.5 });
  });
});

describe("sesión opcional (decisión 15)", () => {
  it("una opcional pasada y sin hacer no sale «No hecha»: sale «Opcional»", () => {
    const t = tarjetaDeSesion({ asignacion: asignacion({ opcional: true }), hecho: null, delGrupo: false, hoy: HOY });
    expect(t.opcional).toBe(true);
    expect(t.cumplimiento.estado).toBe("opcional");
    expect(t.etiqueta).toBe("Opcional");
  });

  it("una opcional futura también dice «Opcional»; una hecha, «Opcional · Hecha»", () => {
    const futura = tarjetaDeSesion({ asignacion: asignacion({ opcional: true, scheduled_date: "2027-01-24" }), hecho: null, delGrupo: true, hoy: HOY });
    expect(futura.etiqueta).toBe("Opcional");
    const hecha = tarjetaDeSesion({
      asignacion: asignacion({ opcional: true }),
      hecho: { moving_time_s: 3000, distance_m: null, tss: null },
      delGrupo: false,
      hoy: HOY,
    });
    expect(hecha.cumplimiento.estado).toBe("hecha");
    expect(hecha.etiqueta).toBe("Opcional · Hecha");
  });

  it("sin la columna (ausente) no es opcional", () => {
    const t = tarjetaDeSesion({ asignacion: asignacion({}), hecho: null, delGrupo: false, hoy: HOY });
    expect(t.opcional).toBe(false);
  });

  it("no suma a las horas previstas; si se hizo, lo hecho sí suma", () => {
    const r = horasDeLasAsignaciones(
      [
        asignacion({ id: "a", dur: 3600 }),
        asignacion({ id: "b", dur: 1800, opcional: true }),
        asignacion({ id: "c", dur: 1800, opcional: true }),
      ],
      { c: { moving_time_s: 1800, distance_m: null, tss: null } },
    );
    expect(r).toEqual({ previstas: 1, hechas: 0.5 });
  });
});
