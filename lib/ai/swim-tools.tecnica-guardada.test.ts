/**
 * `generate_swim_technique_block` con la TÉCNICA GUARDADA (17-oct-2026): si el
 * turno es de un atleta o de un grupo y se pide técnica sin decir cuál, la
 * tool toma sus carencias guardadas. En el grupo, las del grupo.
 * Sin red ni BD: el cliente y el motor van doblados.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  filas: {} as Record<string, unknown>,
  motor: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabla: string) => ({
      select: (cols: string) => ({
        eq: () => ({ maybeSingle: async () => ({ data: h.filas[`${tabla}:${cols}`] ?? null, error: null }) }),
      }),
    }),
  }),
}));
vi.mock("@/lib/ai/swim/technique-block", () => ({ generateSwimTechniqueBlock: h.motor }));

const { swimTools } = await import("@/lib/ai/swim-tools");

type Exec = (input: Record<string, unknown>, opts: unknown) => Promise<Record<string, unknown>>;
const ejecutar = (input: Record<string, unknown>) =>
  (swimTools.generate_swim_technique_block.execute as unknown as Exec)(input, { toolCallId: "t", messages: [] });

const ATLETA = "3b9f8a3e-0000-4000-8000-000000000001";
const GRUPO = "3b9f8a3e-0000-4000-8000-0000000000aa";

beforeEach(() => {
  h.motor.mockReset();
  h.filas = {
    "athletes:tecnica_natacion": { tecnica_natacion: { carencias: ["patada"], nota: null } },
    "athletes:first_name, last_name": { first_name: "Ana", last_name: "García" },
    "athlete_groups:tecnica_natacion": { tecnica_natacion: { carencias: ["respiracion", "rolido_cadera"] } },
    "athlete_groups:name": { name: "Máster" },
  };
});

describe("generate_swim_technique_block con técnica guardada", () => {
  it("atleta, sin carencia ni metros: pregunta los metros con SU carencia", async () => {
    const r = await ejecutar({ athlete_id: ATLETA });
    expect(r.status).toBe("faltan_metros");
    expect(r.carencia_code).toBe("patada");
    expect(h.motor).not.toHaveBeenCalled();
  });

  it("grupo: pasa al motor las carencias DEL GRUPO", async () => {
    h.motor.mockResolvedValue({ status: "faltan_metros", question: "?", carencia_text: "técnica", warnings: [] });
    await ejecutar({ athlete_id: ATLETA, group_id: GRUPO, meters_m: 600 });
    const params = h.motor.mock.calls[0][1];
    expect(params.tecnica_guardada).toEqual({ carencias: ["respiracion", "rolido_cadera"], nota: null });
    expect(params.tecnica_de).toBe("el grupo Máster");
    expect(params.carencia_text).toBe("técnica");
  });

  it("grupo sin técnica guardada: ninguna", async () => {
    h.filas["athlete_groups:tecnica_natacion"] = { tecnica_natacion: null };
    const r = await ejecutar({ athlete_id: ATLETA, group_id: GRUPO });
    expect(r.carencia_code).toBeNull();
  });

  it("lo que dice el coach manda", async () => {
    const r = await ejecutar({ athlete_id: ATLETA, carencia: "se le cae el codo en el agarre" });
    expect(r.carencia_code).toBe("agarre_codo_caido");
  });
});
