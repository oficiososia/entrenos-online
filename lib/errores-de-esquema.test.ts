import { describe, it, expect } from "vitest";

import { isMissingColumnError, isMissingRelationError } from "./errores-de-esquema";

/**
 * Los detectores de columna/tabla ausente (movidos desde
 * lib/periodization/validation-queue.test.ts al borrar «Por validar»).
 */
describe("isMissingColumnError", () => {
  it("true para SQLSTATE 42703 (undefined_column) y PGRST204 (caché de esquema)", () => {
    expect(
      isMissingColumnError({
        code: "42703",
        message: 'column "generated_status" of relation "workout_assignments" does not exist',
      }),
    ).toBe(true);
    expect(isMissingColumnError({ code: "PGRST204", message: "Could not find the column" })).toBe(true);
  });

  it("true por el texto del mensaje aunque el SQLSTATE no sea 42703", () => {
    expect(
      isMissingColumnError({
        code: "XX000",
        message: "column workout_assignments.generated_status does not exist",
      }),
    ).toBe(true);
  });

  it("false para un error no relacionado (permiso RLS, etc.)", () => {
    expect(isMissingColumnError({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("false para null/undefined (sin error)", () => {
    expect(isMissingColumnError(null)).toBe(false);
    expect(isMissingColumnError(undefined)).toBe(false);
  });
});

describe("isMissingRelationError", () => {
  it("true para 42P01, PGRST205 y el texto de tabla ausente", () => {
    expect(isMissingRelationError({ code: "42P01", message: "" })).toBe(true);
    expect(isMissingRelationError({ code: "PGRST205", message: "" })).toBe(true);
    expect(isMissingRelationError({ code: "XX000", message: 'relation "x" does not exist' })).toBe(true);
    expect(isMissingRelationError({ code: "XX000", message: "Could not find the table 'public.x' in the schema cache" })).toBe(true);
  });

  it("false para una columna ausente (son errores distintos) y sin error", () => {
    expect(isMissingRelationError({ code: "42703", message: "column x does not exist" })).toBe(false);
    expect(isMissingRelationError(null)).toBe(false);
  });
});
