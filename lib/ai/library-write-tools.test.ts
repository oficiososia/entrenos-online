/**
 * N1 (auditoría de seguridad 13-dic-2026): las tools de escritura de la
 * biblioteca NUNCA escriben, aunque el modelo mande `confirm: true`. Solo el
 * botón (`guardarPropuestaDelCopiloto`) escribe, y valida la propuesta entera.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const escrituras = vi.hoisted(() => ({
  createPiece: vi.fn(async () => ({ ok: true as const, target: "session" as const, session_id: "s1" })),
  createSession: vi.fn(async () => ({ ok: true as const, data: { session_id: "s2" } })),
  setCatalogLadder: vi.fn(async () => ({ ok: true as const, data: { block_id: 7, count: 2 } })),
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/app/(app)/library/new-piece-actions", () => ({ createPiece: escrituras.createPiece }));
vi.mock("@/app/(app)/sessions/actions", () => ({ createSession: escrituras.createSession }));
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({ setCatalogLadder: escrituras.setCatalogLadder }));
vi.mock("@/lib/auth", () => ({ requireCoach: escrituras.requireCoach }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 3 } }) }) }) }),
  }),
}));

import { libraryWriteTools } from "@/lib/ai/library-write-tools";
import { leerSalidaDePropuesta, PENDIENTE_DEL_BOTON } from "@/lib/ai/library-write-propuesta";
import { guardarPropuestaDelCopiloto } from "@/app/(app)/library/copiloto-escritura-actions";

const opts = { toolCallId: "t1", messages: [] };

const pieza = {
  kind: "warmup" as const,
  name: "Calentamiento",
  discipline_code: "natacion" as const,
  blocks: [{ reps: 1, zone: "Z1", volume_m: 400 }],
};
const sesion = {
  name: "Sesión",
  discipline_code: "carrera" as const,
  segments: [{ segment_kind: "main" as const, custom_description: "6x1000 Z4" }],
};
const escalera = {
  discipline_code: "ciclismo" as const,
  zone_code: "Z4",
  objective_code: "desarrollo_progresion",
  level_n: 10,
  peldanos: [
    { peldano: 1, text: "3x8' Z4" },
    { peldano: 2, text: "3x10' Z4" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("las tools de escritura solo proponen (N1)", () => {
  it.each([
    ["create_library_piece", pieza],
    ["create_library_session", sesion],
    ["edit_ladder", escalera],
  ] as const)("%s con confirm=true NO escribe: devuelve una propuesta pendiente del botón", async (nombre, datos) => {
    const t = libraryWriteTools[nombre];
    // El modelo intenta saltarse la compuerta como antes.
    const out = await t.execute!({ ...datos, confirm: true } as never, opts);

    expect(escrituras.createPiece).not.toHaveBeenCalled();
    expect(escrituras.createSession).not.toHaveBeenCalled();
    expect(escrituras.setCatalogLadder).not.toHaveBeenCalled();

    expect(out).toMatchObject({ pendiente: PENDIENTE_DEL_BOTON, propuesta: { accion: nombre } });
    expect(JSON.stringify(out)).not.toContain('"confirm"');
    // La tarjeta la lee sin fiarse y la reconoce.
    expect(leerSalidaDePropuesta(out)?.propuesta.accion).toBe(nombre);
  });

  it("el esquema que ve el modelo ya no tiene `confirm`", () => {
    for (const t of [libraryWriteTools.create_library_piece, libraryWriteTools.create_library_session, libraryWriteTools.edit_ladder]) {
      const schema = t.inputSchema as unknown as { shape: Record<string, unknown> };
      expect(Object.keys(schema.shape)).not.toContain("confirm");
    }
  });

  it("la tarjeta no pinta botón para algo que no es una propuesta válida", () => {
    expect(leerSalidaDePropuesta({ created: true })).toBeNull();
    expect(leerSalidaDePropuesta({ pendiente: PENDIENTE_DEL_BOTON, propuesta: { accion: "borrar_todo", datos: {} } })).toBeNull();
    expect(
      leerSalidaDePropuesta({ pendiente: PENDIENTE_DEL_BOTON, propuesta: { accion: "edit_ladder", datos: { ...escalera, level_n: 99 } } }),
    ).toBeNull();
  });
});

describe("guardarPropuestaDelCopiloto: el botón (N1)", () => {
  it("exige la puerta de entrenador y escribe por la misma acción que el formulario", async () => {
    const r = await guardarPropuestaDelCopiloto({ accion: "edit_ladder", datos: escalera });
    expect(escrituras.requireCoach).toHaveBeenCalledTimes(1);
    expect(escrituras.setCatalogLadder).toHaveBeenCalledWith(escalera);
    expect(r).toEqual({ ok: true, accion: "edit_ladder", block_id: 7, peldanos: 2 });
  });

  it("pieza y sesión", async () => {
    await expect(guardarPropuestaDelCopiloto({ accion: "create_library_piece", datos: pieza })).resolves.toMatchObject({
      ok: true,
      session_id: "s1",
    });
    expect(escrituras.createPiece).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "warmup", structure: { blocks: [{ reps: 1, zone: "Z1", duration_s: null, volume_m: 400 }] } }),
    );
    await expect(guardarPropuestaDelCopiloto({ accion: "create_library_session", datos: sesion })).resolves.toMatchObject({
      ok: true,
      session_id: "s2",
    });
    expect(escrituras.createSession).toHaveBeenCalledWith(expect.objectContaining({ discipline_id: 3, name: "Sesión" }));
  });

  it("una propuesta mal formada no escribe nada", async () => {
    await expect(guardarPropuestaDelCopiloto({ accion: "edit_ladder", datos: { ...escalera, peldanos: [] } })).resolves.toEqual({
      ok: false,
      error: "La propuesta no es válida.",
    });
    await expect(guardarPropuestaDelCopiloto("nada")).resolves.toMatchObject({ ok: false });
    expect(escrituras.setCatalogLadder).not.toHaveBeenCalled();
  });
});
