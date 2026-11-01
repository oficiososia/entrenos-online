/**
 * Los mensajes que el entrenador lee cuando el catálogo no le deja escribir
 * (`readableSupabaseError`, de catalog-cell-core.ts).
 */
import { describe, expect, it } from "vitest";

import { readableSupabaseError } from "./catalog-cell-core";

describe("readableSupabaseError", () => {
  it("el error de RLS dice que no tienes permisos (no «valores no válidos»)", () => {
    expect(
      readableSupabaseError('new row violates row-level security policy for table "workout_blocks"'),
    ).toBe("No tienes permisos para editar el catálogo.");
  });

  it("una clave foránea sigue diciendo valores no válidos", () => {
    expect(
      readableSupabaseError('insert violates foreign key constraint "x_fkey"'),
    ).toBe("Alguno de los valores seleccionados no es válido.");
  });

  it("un duplicado y un mensaje vacío conservan su texto", () => {
    expect(readableSupabaseError("duplicate key value")).toBe("Ya existe un registro con esos datos.");
    expect(readableSupabaseError(undefined)).toMatch(/^Error al guardar/);
  });
});
