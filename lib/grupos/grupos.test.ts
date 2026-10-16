import { describe, expect, it } from "vitest";

import {
  planDeMovimiento,
  textoBorrarGrupo,
  textoCiclo,
  textoDias,
  textoHoras,
  validarHerencia,
  validarNombreGrupo,
  type PertenenciaCruda,
} from "./grupos";

const en = (athlete_id: string, group_id: string, extra: Partial<PertenenciaCruda> = {}): PertenenciaCruda => ({
  athlete_id,
  group_id,
  ciclo_propio: false,
  dias_horas_propios: false,
  ...extra,
});

describe("validarNombreGrupo", () => {
  it("limpia espacios y rechaza vacío o larguísimo", () => {
    expect(validarNombreGrupo("  Grupo   Élite ")).toEqual({ ok: true, nombre: "Grupo Élite" });
    expect(validarNombreGrupo("   ").ok).toBe(false);
    expect(validarNombreGrupo("x".repeat(81)).ok).toBe(false);
  });
});

describe("validarHerencia", () => {
  it("acepta lo que el grupo decide y deja null lo que no", () => {
    expect(validarHerencia({ recovery_cycle_weeks: 3, available_days: [5, 1, 3, 3], weekly_hours_target: "7,5" })).toEqual({
      ok: true,
      herencia: {
        recovery_cycle_weeks: 3,
        available_days: [1, 3, 5],
        weekly_hours_target: 7.5,
        min_weekly_hours: null,
        max_weekly_hours: null,
      },
    });
    expect(validarHerencia({})).toEqual({
      ok: true,
      herencia: {
        recovery_cycle_weeks: null,
        available_days: null,
        weekly_hours_target: null,
        min_weekly_hours: null,
        max_weekly_hours: null,
      },
    });
  });

  it("las horas del grupo con la MISMA forma que la ficha: referencia, mínimo y máximo", () => {
    expect(validarHerencia({ weekly_hours_target: "15", min_weekly_hours: "12", max_weekly_hours: "17,5" })).toMatchObject({
      ok: true,
      herencia: { weekly_hours_target: 15, min_weekly_hours: 12, max_weekly_hours: 17.5 },
    });
    // La curva es LA de la ficha (validateAtpVolumeBand), mismos mensajes.
    expect(validarHerencia({ weekly_hours_target: 15, max_weekly_hours: 13 })).toEqual({
      ok: false,
      error: "El máximo no puede ser menor que las horas/semana.",
    });
    expect(validarHerencia({ weekly_hours_target: 10, min_weekly_hours: 11 })).toEqual({
      ok: false,
      error: "El mínimo no puede superar a las horas/semana.",
    });
    // Un rango sin referencia no decide nada.
    expect(validarHerencia({ max_weekly_hours: 13 }).ok).toBe(false);
    expect(validarHerencia({ weekly_hours_target: 10, min_weekly_hours: 41 }).ok).toBe(false);
  });

  it("rechaza fuera de rango", () => {
    expect(validarHerencia({ recovery_cycle_weeks: 9 }).ok).toBe(false);
    expect(validarHerencia({ available_days: [0, 8] }).ok).toBe(false);
    expect(validarHerencia({ weekly_hours_target: 41 }).ok).toBe(false);
  });
});

describe("planDeMovimiento — un atleta, un grupo", () => {
  const actuales = [en("a1", "g1", { ciclo_propio: true }), en("a2", "g2")];

  it("mover a un grupo: entra limpio (sus excepciones eran del grupo anterior)", () => {
    const p = planDeMovimiento(["a1", "a2", "a3"], "g2", actuales);
    expect(p.borrar).toEqual([]);
    expect(p.sinCambio).toEqual(["a2"]);
    expect(p.escribir).toEqual([en("a1", "g2"), en("a3", "g2")]);
  });

  it("sacar del grupo: solo borra a quien tenía grupo", () => {
    const p = planDeMovimiento(["a1", "a3"], null, actuales);
    expect(p.borrar).toEqual(["a1"]);
    expect(p.sinCambio).toEqual(["a3"]);
    expect(p.escribir).toEqual([]);
  });

  it("ids repetidos o vacíos no se cuelan", () => {
    const p = planDeMovimiento(["a3", "a3", ""], "g1", []);
    expect(p.escribir.map((e) => e.athlete_id)).toEqual(["a3"]);
  });
});

describe("formateo", () => {
  it("ciclo, días y horas como se leen", () => {
    expect(textoCiclo(3)).toBe("3+1");
    expect(textoCiclo(null)).toBe("Por fase");
    expect(textoDias([5, 1, 3])).toBe("L X V");
    expect(textoDias(null)).toBe("—");
    expect(textoHoras(7.5)).toBe("7,5 h");
    expect(textoHoras(null)).toBe("—");
  });
});

describe("textoBorrarGrupo", () => {
  // Barrido funcional 13-oct: decía «Sus 1 atleta quedan» y callaba que el
  // PLAN DE TEMPORADA del grupo (con todos sus huecos) se borra con él
  // (periodizations.group_id on delete cascade).
  it("concuerda en singular y avisa de que el plan del grupo se borra", () => {
    const t = textoBorrarGrupo("Élite", 1);
    expect(t).toContain("Su atleta queda sin grupo");
    expect(t).toMatch(/plan de temporada.*se borran con él/);
  });

  it("plural y sin atletas", () => {
    expect(textoBorrarGrupo("Élite", 3)).toContain("Sus 3 atletas quedan sin grupo");
    expect(textoBorrarGrupo("Élite", 0)).not.toMatch(/quedan? sin grupo/);
  });
});
