import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/database.types";
import { guardarNotasPrivadas, notasPrivadasDe } from "./notas-privadas";

function clienteFalso() {
  const eq = vi.fn(async () => ({ error: null }));
  const tabla = { delete: vi.fn(() => ({ eq })), upsert: vi.fn(async () => ({ error: null })) };
  const from = vi.fn(() => tabla);
  return { cliente: { from } as unknown as SupabaseClient<Database>, from, tabla, eq };
}

describe("notas privadas del entrenador", () => {
  it("se leen de la fila incrustada; sin nota (o sin permiso) es null", () => {
    expect(notasPrivadasDe({ athlete_coach_notes: { notes: "a" } })).toBe("a");
    expect(notasPrivadasDe({ athlete_coach_notes: [{ notes: "a" }] })).toBe("a");
    expect(notasPrivadasDe({ athlete_coach_notes: null })).toBeNull();
    expect(notasPrivadasDe({})).toBeNull();
  });

  it("con texto se guarda tal cual en su tabla", async () => {
    const { cliente, from, tabla } = clienteFalso();
    expect(await guardarNotasPrivadas(cliente, "a1", " con sangría\n")).toEqual({ error: null });
    expect(from).toHaveBeenCalledWith("athlete_coach_notes");
    expect(tabla.upsert).toHaveBeenCalledWith({ athlete_id: "a1", notes: " con sangría\n" }, { onConflict: "athlete_id" });
  });

  it("vacía o en blanco: se borra la fila (la base no admite una nota vacía)", async () => {
    const { cliente, tabla, eq } = clienteFalso();
    await guardarNotasPrivadas(cliente, "a1", " \n ");
    expect(eq).toHaveBeenCalledWith("athlete_id", "a1");
    expect(tabla.upsert).not.toHaveBeenCalled();
  });
});
