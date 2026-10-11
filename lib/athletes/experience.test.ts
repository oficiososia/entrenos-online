import { describe, expect, it } from "vitest";

import {
  parseYearsExperienceFields,
  yearsExperienceFieldName,
} from "./experience";

function entries(obj: Record<string, string>): Array<[string, string]> {
  return Object.entries(obj);
}

describe("parseYearsExperienceFields", () => {
  it("lee un campo por disciplina y deja fuera el resto del formulario", () => {
    const r = parseYearsExperienceFields(
      entries({
        first_name: "Ana",
        [yearsExperienceFieldName(1)]: "12",
        [yearsExperienceFieldName(3)]: "2",
      }),
    );
    expect(r).toEqual({
      ok: true,
      values: [
        { disciplineId: 1, years: 12 },
        { disciplineId: 3, years: 2 },
      ],
    });
  });

  it("vacío es «sin declarar» (null), nunca 0", () => {
    const r = parseYearsExperienceFields(entries({ [yearsExperienceFieldName(2)]: "  " }));
    expect(r).toEqual({ ok: true, values: [{ disciplineId: 2, years: null }] });
  });

  it("0 declarado es 0", () => {
    const r = parseYearsExperienceFields(entries({ [yearsExperienceFieldName(2)]: "0" }));
    expect(r).toEqual({ ok: true, values: [{ disciplineId: 2, years: 0 }] });
  });

  it("rechaza decimales, negativos y valores imposibles", () => {
    for (const bad of ["2.5", "-1", "81", "muchos"]) {
      const r = parseYearsExperienceFields(entries({ [yearsExperienceFieldName(1)]: bad }));
      expect(r.ok, bad).toBe(false);
    }
  });

  it("ignora nombres con un id que no es de disciplina", () => {
    const r = parseYearsExperienceFields(entries({ years_experience_x: "3", years_experience_0: "3" }));
    expect(r).toEqual({ ok: true, values: [] });
  });
});
