import { describe, expect, it } from "vitest";

import {
  actividadDeCadaSesion,
  actividadSegunLoPlanificado,
  casarSueltasDelDia,
  esSegunLoPlanificado,
  estadoDelHecho,
  hayDatoDelDia,
  marcadasSinDatos,
  segunLoPlanificadoDeLasMarcadas,
} from "./hecho-del-dia";
import { esDeporteDeFuerza, sportToDiscipline } from "./discipline";

describe("casarSueltasDelDia — lo hecho por TrainingPeaks contra el plan", () => {
  const lunes = "2026-10-19";
  it("casa por día y deporte; la fuerza con la fuerza; cada actividad una vez", () => {
    const r = casarSueltasDelDia(
      [
        { id: "carrera", fecha: lunes, disciplina: "carrera", esFuerza: false },
        { id: "fuerza", fecha: lunes, disciplina: null, esFuerza: true },
        { id: "nado", fecha: lunes, disciplina: "natacion", esFuerza: false },
        { id: "nado2", fecha: lunes, disciplina: "natacion", esFuerza: false },
      ],
      [
        { id: "tp-1", fecha: lunes, disciplina: null, esFuerza: true },
        { id: "tp-2", fecha: lunes, disciplina: "carrera", esFuerza: false },
        { id: "tp-3", fecha: lunes, disciplina: "natacion", esFuerza: false },
      ],
    );
    expect(Object.fromEntries(r)).toEqual({ carrera: "tp-2", fuerza: "tp-1", nado: "tp-3" });
  });

  it("otro día u otro deporte no casan; sin deporte conocido, no se adivina", () => {
    const r = casarSueltasDelDia(
      [
        { id: "bici", fecha: "2026-10-20", disciplina: "ciclismo", esFuerza: false },
        { id: "libre", fecha: "2026-10-20", disciplina: null, esFuerza: false },
      ],
      [
        { id: "tp-x", fecha: "2026-10-21", disciplina: "ciclismo", esFuerza: false },
        { id: "tp-y", fecha: "2026-10-20", disciplina: "carrera", esFuerza: false },
      ],
    );
    expect(r.size).toBe(0);
  });
});

describe("hayDatoDelDia — solo se juzga dentro del tramo con datos", () => {
  const tramo = { primera: "2026-10-01T06:00:00", ultima: "2026-10-20" };
  it("dentro del tramo, sí (también los bordes)", () => {
    expect(hayDatoDelDia("2026-10-01", tramo)).toBe(true);
    expect(hayDatoDelDia("2026-10-12", tramo)).toBe(true);
    expect(hayDatoDelDia("2026-10-20", tramo)).toBe(true);
  });
  it("antes de su primera actividad (su histórico no está aquí), no", () => {
    expect(hayDatoDelDia("2026-09-30", tramo)).toBe(false);
  });
  it("después de la última (no nos ha llegado nada), no", () => {
    expect(hayDatoDelDia("2026-10-21", tramo)).toBe(false);
  });
  it("sin ninguna actividad, ningún día", () => {
    expect(hayDatoDelDia("2026-10-12", null)).toBe(false);
  });
});

describe("estadoDelHecho — (a) con actividad, (b) marcada sin datos, (c) no hecha", () => {
  it("las tres, y la saltada es (c) aunque tenga actividad", () => {
    expect(estadoDelHecho("completed", true)).toBe("con-actividad");
    expect(estadoDelHecho("planned", true)).toBe("con-actividad");
    expect(estadoDelHecho("completed", false)).toBe("marcado-sin-datos");
    expect(estadoDelHecho("planned", false)).toBe("no-hecho");
    expect(estadoDelHecho("skipped", true)).toBe("no-hecho");
  });
});

describe("marcadasSinDatos — el caso de Alejandro (26-oct)", () => {
  const dia = "2026-10-26";
  const nado = { id: "nado", fecha: dia, disciplina: "natacion" as const, esFuerza: false, status: "completed" };
  const fuerza = { id: "fuerza", fecha: dia, disciplina: null, esFuerza: true, status: "completed" };
  it("marcó el nado y la fuerza y no grabó nada: las dos son (b)", () => {
    expect(marcadasSinDatos([nado, fuerza], []).map((s) => s.id)).toEqual(["nado", "fuerza"]);
  });
  it("si llega la actividad de ese día y deporte (suelta o emparejada), deja de serlo: manda la real", () => {
    const suelta = { id: "tp-1", fecha: dia, disciplina: "natacion" as const, esFuerza: false, matched_assignment_id: null };
    const emparejada = { id: "icu-1", fecha: "2026-10-27", disciplina: null, esFuerza: true, matched_assignment_id: "fuerza" };
    expect(marcadasSinDatos([nado, fuerza], [suelta, emparejada])).toEqual([]);
    expect(Object.fromEntries(actividadDeCadaSesion([nado, fuerza], [suelta, emparejada]))).toEqual({ nado: "tp-1", fuerza: "icu-1" });
  });
  it("una actividad emparejada con OTRA sesión no está suelta", () => {
    const deOtra = { id: "icu-2", fecha: dia, disciplina: "natacion" as const, esFuerza: false, matched_assignment_id: "otra" };
    expect(marcadasSinDatos([nado], [deOtra]).map((s) => s.id)).toEqual(["nado"]);
  });
});

describe("actividadSegunLoPlanificado — (b) rellenada con lo planificado", () => {
  it("su día, su deporte reconocible, su duración, su distancia y su TSS; marcada como plan", () => {
    const a = actividadSegunLoPlanificado({
      id: "nado",
      fecha: "2026-10-26",
      disciplina: "natacion",
      esFuerza: false,
      status: "completed",
      duracionS: 3117,
      metros: 3200,
      tss: 40,
    });
    expect(a).toMatchObject({ start_date_local: "2026-10-26T00:00:00", moving_time_s: 3117, distance_m: 3200, tss: 40, matched_assignment_id: "nado" });
    expect(sportToDiscipline(a.sport_type)).toBe("natacion");
    expect(esSegunLoPlanificado(a)).toBe(true);
    expect(esSegunLoPlanificado({ id: "x" })).toBe(false);
  });
  it("la fuerza es fuerza; lo que falta, null (no un cero)", () => {
    const a = actividadSegunLoPlanificado({
      id: "f",
      fecha: "2026-10-26",
      disciplina: null,
      esFuerza: true,
      status: "completed",
      duracionS: 2700,
      metros: null,
      tss: null,
    });
    expect(esDeporteDeFuerza(a.sport_type)).toBe(true);
    expect(a).toMatchObject({ moving_time_s: 2700, distance_m: null, tss: null });
  });
  it("segunLoPlanificadoDeLasMarcadas: solo las (b), contra las actividades leídas", () => {
    const s = (id: string, disciplina: "natacion" | "carrera") => ({
      id,
      fecha: "2026-10-26",
      disciplina,
      esFuerza: false,
      status: "completed",
      duracionS: 1800,
      metros: null,
      tss: 30,
    });
    const r = segunLoPlanificadoDeLasMarcadas(
      [s("nado", "natacion"), s("carrera", "carrera")],
      [{ id: "tp", start_date_local: "2026-10-26T08:00:00", sport_type: "Run", matched_assignment_id: null }],
    );
    expect(r.map((x) => x.matched_assignment_id)).toEqual(["nado"]);
  });
});
