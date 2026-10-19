import { describe, it, expect } from "vitest";

import { resolveDeloadByMicrocycle, type SupabaseLike } from "./deload-by-microcycle";
import { makeCannedChain } from "./test-helpers/fake-supabase";

const MESO = "m1";
const weeks = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"];
const micro = (i: number, type: string | null) => ({
  id: `w${i}`,
  mesocycle_id: MESO,
  week_start: weeks[i]!,
  microcycle_type: type,
});

/** Cliente sin plan legible: `fetchCicloDeRecuperacion` devuelve null (3+1 por defecto). */
const sinCiclo: SupabaseLike = {
  from: () => makeCannedChain({ data: null, error: null }, ["select", "eq", "maybeSingle"]),
};

describe("resolveDeloadByMicrocycle — qué semanas son de descarga", () => {
  it("el tipo PERSISTIDO manda: REC, RECU y AJUSTE son descarga; C no", async () => {
    const micros = [micro(0, "C"), micro(1, "REC"), micro(2, "recu"), micro(3, "AJUSTE")];
    const out = await resolveDeloadByMicrocycle(sinCiclo, "p", [{ id: MESO, phaseCode: "base" }], micros, "test");
    expect([...micros.map((m) => out.get(m.id))]).toEqual([false, true, true, true]);
  });

  it("las semanas a NULL se DERIVAN: un 3+1 sin tipar marca la 4.ª como descarga", async () => {
    const micros = [micro(0, null), micro(1, null), micro(2, null), micro(3, null)];
    const out = await resolveDeloadByMicrocycle(sinCiclo, "p", [{ id: MESO, phaseCode: "base" }], micros, "test");
    expect(micros.map((m) => out.get(m.id))).toEqual([false, false, false, true]);
  });

  it("el persistido SIEMPRE gana a la derivación (una 4.ª tipada «C» no es descarga)", async () => {
    const micros = [micro(0, null), micro(1, null), micro(2, null), micro(3, "C")];
    const out = await resolveDeloadByMicrocycle(sinCiclo, "p", [{ id: MESO, phaseCode: "base" }], micros, "test");
    expect(out.get("w3")).toBe(false);
  });

  it("FAIL-SOFT: si BD revienta no lanza y el tipo persistido sigue mandando", async () => {
    const roto: SupabaseLike = {
      from: () => {
        throw new Error("boom");
      },
    };
    const micros = [micro(0, "REC"), micro(1, "C")];
    // fetchCicloDeRecuperacion es fail-soft por sí misma (null → ciclo por
    // defecto); el try/catch de fuera protege además de una derivación que lance.
    const out = await resolveDeloadByMicrocycle(roto, "p", [{ id: MESO, phaseCode: "base" }], micros, "test");
    expect(out.get("w0")).toBe(true);
    expect(out.get("w1")).toBe(false);
  });
});
