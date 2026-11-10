/**
 * `fichaDeportivaParaPrompt` saca el «Largo de piscina» de la COLUMNA
 * `athletes.pool_length_m` (fail-soft), no del JSON `equipment_profile`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Resp = { data: unknown; error: { code?: string; message?: string } | null };
let piscina: Resp;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from: (table: string): any => {
      const chain = {
        select: (cols?: string) => {
          (chain as { cols?: string }).cols = cols;
          return chain;
        },
        eq: () => chain,
        maybeSingle: async (): Promise<Resp> =>
          (chain as { cols?: string }).cols === "pool_length_m"
            ? piscina
            : { data: { equipment_profile: { rodillo: true, pool_length_m: 33 } }, error: null },
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
          Promise.resolve(table === "athlete_injuries" ? { data: [], error: null } : { data: [], error: null }).then(ok, ko),
      };
      return chain;
    },
  }),
}));

import { fichaDeportivaParaPrompt } from "./injuries-queries";

const CONSENTIDO = { permitido: true, motivo: "consentido" } as const;

describe("fichaDeportivaParaPrompt — la piscina viene de la columna", () => {
  beforeEach(() => {
    piscina = { data: { pool_length_m: 50 }, error: null };
  });

  it("pone la línea con el valor de la columna (y no el 33 viejo del JSON)", async () => {
    const t = await fichaDeportivaParaPrompt("a1", CONSENTIDO);
    expect(t).toContain("Largo de piscina: 50 m");
    expect(t).not.toContain("33");
  });

  it("columna a NULL: no hay línea", async () => {
    piscina = { data: { pool_length_m: null }, error: null };
    expect(await fichaDeportivaParaPrompt("a1", CONSENTIDO)).not.toContain("Largo de piscina");
  });

  it("sin la columna (42703) o con error: no hay línea y no revienta", async () => {
    piscina = { data: null, error: { code: "42703", message: "column athletes.pool_length_m does not exist" } };
    expect(await fichaDeportivaParaPrompt("a1", CONSENTIDO)).not.toContain("Largo de piscina");
    piscina = { data: null, error: { code: "57014", message: "timeout" } };
    expect(await fichaDeportivaParaPrompt("a1", CONSENTIDO)).not.toContain("Largo de piscina");
  });
});
