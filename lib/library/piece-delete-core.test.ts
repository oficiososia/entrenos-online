import { describe, expect, it } from "vitest";

import { borrarPiezaPropia, type ClienteDePiezas } from "./piece-delete-core";

const YO = "coach-1";
const PIEZA = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";

interface Mundo {
  pieza: { id: string; name: string; owner_user_id: string | null } | null;
  bloques?: number;
  entrenos?: number;
  borradas?: number;
}

/** Un cliente de mentira: cada tabla responde lo que dice el mundo y apunta lo que se le pide. */
function cliente(m: Mundo) {
  const borrados: string[] = [];
  /** Una consulta encadenable que, al esperarla, entrega `res`. */
  const consulta = (res: { data?: unknown; count?: number | null }, extra: Record<string, unknown> = {}) => {
    const q: Record<string, unknown> = {};
    Object.assign(q, {
      eq: () => q,
      or: () => q,
      select: () => q,
      ...extra,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: res.data ?? null, count: res.count ?? null, error: null }).then(ok),
    });
    return q;
  };
  const supabase = {
    from(tabla: string) {
      return {
        select: () => {
          if (tabla === "workout_blocks") return consulta({ count: m.bloques ?? 0 });
          if (tabla === "workout_assignments") return consulta({ count: m.entrenos ?? 0 });
          return consulta({}, { maybeSingle: () => Promise.resolve({ data: m.pieza, error: null }) });
        },
        delete: () => {
          borrados.push(tabla);
          return consulta({ data: Array.from({ length: m.borradas ?? 1 }, () => ({ id: PIEZA })) });
        },
      };
    },
  };
  return { supabase: supabase as unknown as ClienteDePiezas, borrados };
}

describe("borrarPiezaPropia", () => {
  it("borra una pieza propia que nadie usa", async () => {
    const { supabase, borrados } = cliente({ pieza: { id: PIEZA, name: "Mi calentamiento", owner_user_id: YO } });
    const r = await borrarPiezaPropia(supabase, YO, PIEZA);
    expect(r).toEqual({ ok: true, nombre: "Mi calentamiento" });
    expect(borrados).toEqual(["workout_sessions"]);
  });

  it("NUNCA borra lo compartido ni lo de otro", async () => {
    for (const dueno of [null, "otro-coach"]) {
      const { supabase, borrados } = cliente({ pieza: { id: PIEZA, name: "Del catálogo", owner_user_id: dueno } });
      const r = await borrarPiezaPropia(supabase, YO, PIEZA);
      expect(r.ok).toBe(false);
      expect(borrados).toEqual([]);
    }
  });

  it("no borra si la usan bloques o entrenos, y dice cuántos", async () => {
    const { supabase, borrados } = cliente({
      pieza: { id: PIEZA, name: "Usada", owner_user_id: YO },
      bloques: 3,
      entrenos: 1,
    });
    const r = await borrarPiezaPropia(supabase, YO, PIEZA);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/3 bloques y 1 entreno puesto/);
    expect(borrados).toEqual([]);
  });

  it("un borrado de cero filas es un fallo, no un éxito", async () => {
    const { supabase } = cliente({ pieza: { id: PIEZA, name: "Mía", owner_user_id: YO }, borradas: 0 });
    const r = await borrarPiezaPropia(supabase, YO, PIEZA);
    expect(r.ok).toBe(false);
  });

  it("una pieza que no existe se dice", async () => {
    const { supabase } = cliente({ pieza: null });
    const r = await borrarPiezaPropia(supabase, YO, PIEZA);
    expect(r.ok).toBe(false);
  });
});

