import { describe, it, expect } from "vitest";
import {
  signInSchema,
  signUpSchema,
  workoutInsertSchema,
  workoutUpdateSchema,
  athleteCreateSchema,
  periodizationCreateSchema,
  assignmentCreateSchema,
} from "@/lib/schemas";

describe("signInSchema", () => {
  it("acepta email + password >= 6 caracteres", () => {
    const res = signInSchema.safeParse({
      email: "coach@example.com",
      password: "secret1",
    });
    expect(res.success).toBe(true);
  });

  it("rechaza email vacío", () => {
    const res = signInSchema.safeParse({ email: "", password: "secret1" });
    expect(res.success).toBe(false);
  });

  it("rechaza email mal formado", () => {
    const res = signInSchema.safeParse({
      email: "not-an-email",
      password: "secret1",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza password con menos de 6 caracteres", () => {
    const res = signInSchema.safeParse({
      email: "a@b.com",
      password: "12345",
    });
    expect(res.success).toBe(false);
  });
});

describe("signUpSchema", () => {
  it("acepta input válido", () => {
    const res = signUpSchema.safeParse({
      display_name: "Borja",
      email: "borja@example.com",
      password: "secret-pass",
    });
    expect(res.success).toBe(true);
  });

  it("rechaza display_name con menos de 2 caracteres", () => {
    const res = signUpSchema.safeParse({
      display_name: "B",
      email: "b@e.com",
      password: "secret-pass",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza password con menos de 8 caracteres", () => {
    const res = signUpSchema.safeParse({
      display_name: "Borja",
      email: "b@e.com",
      password: "1234567",
    });
    expect(res.success).toBe(false);
  });
});

describe("workoutInsertSchema", () => {
  const valid = {
    disciplineId: 1,
    zoneId: 2,
    objectiveId: 3,
    levelId: 4,
    description: "Series 4x500m Z3",
    target_duration_seconds: 1800,
    target_volume_meters: 2000,
    notes: null,
  };

  it("acepta input válido", () => {
    const res = workoutInsertSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it("rechaza descripción vacía", () => {
    const res = workoutInsertSchema.safeParse({ ...valid, description: "  " });
    expect(res.success).toBe(false);
  });

  it("rechaza descripción > 2000 caracteres", () => {
    const res = workoutInsertSchema.safeParse({
      ...valid,
      description: "a".repeat(2001),
    });
    expect(res.success).toBe(false);
  });

  it("rechaza disciplineId no positivo", () => {
    const res = workoutInsertSchema.safeParse({ ...valid, disciplineId: 0 });
    expect(res.success).toBe(false);
  });

  it("normaliza targets opcionales a null cuando faltan", () => {
    const res = workoutInsertSchema.safeParse({
      disciplineId: 1,
      zoneId: 1,
      objectiveId: 1,
      levelId: 1,
      description: "Test",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.target_duration_seconds).toBeNull();
      expect(res.data.target_volume_meters).toBeNull();
      expect(res.data.notes).toBeNull();
    }
  });
});

describe("workoutUpdateSchema", () => {
  it("acepta input mínimo válido (sólo description)", () => {
    const res = workoutUpdateSchema.safeParse({ description: "Cambio" });
    expect(res.success).toBe(true);
  });

  it("rechaza description vacía", () => {
    const res = workoutUpdateSchema.safeParse({ description: "" });
    expect(res.success).toBe(false);
  });
});

describe("athleteCreateSchema", () => {
  const valid = {
    first_name: "Miguel",
    last_name: "Benito",
    email: "miguel@example.com",
    birthdate: "2003-01-15",
    notes: null,
    available_days: [1, 2, 3, 4, 5],
    weekly_hours_target: 10,
  };

  it("acepta atleta válido", () => {
    const res = athleteCreateSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it("rechaza first_name vacío", () => {
    const res = athleteCreateSchema.safeParse({ ...valid, first_name: "" });
    expect(res.success).toBe(false);
  });

  it("rechaza birthdate mal formada", () => {
    const res = athleteCreateSchema.safeParse({
      ...valid,
      birthdate: "01-01-2000",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza email mal formado (si presente)", () => {
    const res = athleteCreateSchema.safeParse({
      ...valid,
      email: "no-email",
    });
    expect(res.success).toBe(false);
  });

  it("normaliza email vacío a null", () => {
    const res = athleteCreateSchema.safeParse({ ...valid, email: "" });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.email).toBeNull();
  });

  it("default available_days = todos los días si está ausente", () => {
    const res = athleteCreateSchema.safeParse({
      first_name: "X",
      last_name: "Y",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.available_days).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it("rechaza weekly_hours_target > 40", () => {
    const res = athleteCreateSchema.safeParse({
      ...valid,
      weekly_hours_target: 41,
    });
    expect(res.success).toBe(false);
  });

  it("rechaza weekly_hours_target negativo", () => {
    const res = athleteCreateSchema.safeParse({
      ...valid,
      weekly_hours_target: -1,
    });
    expect(res.success).toBe(false);
  });
});

describe("periodizationCreateSchema", () => {
  const validMeso = {
    phase_code: "base" as const,
    start_date: "2026-01-01",
    end_date: "2026-02-28",
    notes: null,
    weekly_hours_target: 8,
  };

  const valid = {
    athlete_id: "11111111-1111-4111-8111-111111111111",
    name: "Plan IM Vichy 2026",
    start_date: "2026-01-01",
    end_date: "2026-08-15",
    notes: null,
    mesocycles: [validMeso],
  };

  it("acepta una periodización válida", () => {
    const res = periodizationCreateSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it("rechaza athlete_id no-uuid", () => {
    const res = periodizationCreateSchema.safeParse({
      ...valid,
      athlete_id: "not-a-uuid",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza name vacío", () => {
    const res = periodizationCreateSchema.safeParse({ ...valid, name: " " });
    expect(res.success).toBe(false);
  });

  it("rechaza sin mesociclos", () => {
    const res = periodizationCreateSchema.safeParse({
      ...valid,
      mesocycles: [],
    });
    expect(res.success).toBe(false);
  });

  // El enum `phaseCode` es el CONTRATO DE SERVIDOR del alta: debe admitir las 6
  // fases que existen en `training_phases`, ni una más ni una menos. Admitir de
  // menos hacía inalcanzable el camino A (createPeriodization) para las
  // plantillas con bloque de mantenimiento; admitir de más dejaría pasar un
  // código que el mapeo code→id no sabría resolver a phase_id.
  it("acepta las 6 fases del catálogo, `mantenimiento` incluida", () => {
    for (const phase_code of [
      "base",
      "especifico",
      "pico",
      "descarga",
      "transicion",
      "mantenimiento",
    ]) {
      const res = periodizationCreateSchema.safeParse({
        ...valid,
        mesocycles: [{ ...validMeso, phase_code }],
      });
      expect(res.success, `fase ${phase_code}`).toBe(true);
    }
  });

  it("rechaza una fase que no está en el catálogo", () => {
    const res = periodizationCreateSchema.safeParse({
      ...valid,
      mesocycles: [{ ...validMeso, phase_code: "afilamiento" }],
    });
    expect(res.success).toBe(false);
  });
});

describe("assignmentCreateSchema", () => {
  const base = {
    microcycle_id: "22222222-2222-4222-8222-222222222222",
    scheduled_date: "2026-05-27",
  };

  it("acepta workout_id sin custom_description", () => {
    const res = assignmentCreateSchema.safeParse({ ...base, workout_id: 42 });
    expect(res.success).toBe(true);
  });

  it("acepta custom_description sin workout_id", () => {
    const res = assignmentCreateSchema.safeParse({
      ...base,
      custom_description: "Rodaje suave Z2 60'",
    });
    expect(res.success).toBe(true);
  });

  it("rechaza sin workout_id ni custom_description", () => {
    const res = assignmentCreateSchema.safeParse({ ...base });
    expect(res.success).toBe(false);
  });

  it("rechaza scheduled_date mal formada", () => {
    const res = assignmentCreateSchema.safeParse({
      ...base,
      scheduled_date: "27/05/2026",
      workout_id: 1,
    });
    expect(res.success).toBe(false);
  });
});
