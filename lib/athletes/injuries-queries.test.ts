/**
 * injuries-queries.test.ts — fija el contrato de `loadEngineConstraints`
 * (audit/errores-tragados-como-vacio, engram proyecto entrenos-online).
 *
 * EL BUG QUE ESTO FIJA: antes, un fallo REAL (timeout 57014, conexión, RLS…)
 * en la query de lesiones o de material devolvía `available: true` con
 * `constraints` VACÍO — indistinguible de un atleta genuinamente sano. Un
 * atleta LESIONADO podía leerse como sano por un simple fallo de lectura.
 *
 * Ahora `loadEngineConstraints` devuelve una unión discriminada de 3 estados
 * (`'ok' | 'not_deployed' | 'unknown'`) y `constraints` SOLO existe en la
 * rama `'ok'` — un fallo real cae SIEMPRE en `'unknown'`, nunca en `'ok'`.
 */
import { describe, it, expect } from "vitest";

import { loadEngineConstraints } from "./injuries-queries";
import { etapaDesdeEstado } from "./lesiones/etapas";

type Row = Record<string, unknown>;
type FakeError = { code?: string; message?: string } | null;

function makeSupabase(opts: {
  injuriesData?: Row[];
  injuriesError?: FakeError;
  athleteData?: Row | null;
  athleteError?: FakeError;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      maybeSingle: async () => {
        if (table !== "athletes") throw new Error(`unexpected maybeSingle() on ${table}`);
        return { data: opts.athleteData ?? null, error: opts.athleteError ?? null };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(
          table === "athlete_injuries"
            ? { data: opts.injuriesData ?? [], error: opts.injuriesError ?? null }
            : table === "injury_stages"
              ? { data: (opts.injuriesData ?? []).map(etapaDeLaFila), error: null }
              : { data: [], error: null },
        ).then(onOk, onErr),
    };
    return chain;
  };
  return { from };
}

/** La etapa única de una fila de prueba con `restrictions` (la regla de la migración). */
function etapaDeLaFila(r: Row) {
  return etapaDesdeEstado({
    id: `${String(r.id)}-e1`,
    injuryId: String(r.id),
    status: r.status as "activa",
    started_on: (r.started_on as string | null) ?? null,
    resolved_on: (r.resolved_on as string | null) ?? null,
    restrictions: (r.restrictions as string[]) ?? [],
  });
}

function injuryRow(over: Row = {}): Row {
  return {
    id: "inj-1",
    athlete_id: "AT1",
    body_zone: "rodilla",
    side: null,
    status: "activa",
    severity: null,
    title: "Tendinopatía rotuliana",
    notes: null,
    restrictions: ["sin:carrera"],
    started_on: "2026-01-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

describe("loadEngineConstraints — sin athleteId (caso trivial, no un fallo)", () => {
  it("devuelve 'ok' con restricciones vacías sin tocar supabase", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const boom = { from: () => { throw new Error("no debería llamarse"); } } as any;
    const result = await loadEngineConstraints(boom, "");
    expect(result.status).toBe("ok");
  });
});

describe("loadEngineConstraints — lectura correcta", () => {
  it("lesión activa con restricción dura → 'ok', con la restricción aplicada", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({ injuriesData: [injuryRow()], athleteData: { equipment_profile: null } }),
      "AT1",
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.constraints.excludedDisciplines.has("carrera")).toBe(true);
    expect(result.constraints.appliedInjuries).toHaveLength(1);
  });

  it("sin lesiones ni material → 'ok', constraints vacío DE VERDAD (esto NO es el bug)", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({ injuriesData: [], athleteData: { equipment_profile: null } }),
      "AT1",
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.constraints.excludedDisciplines.size).toBe(0);
    expect(result.constraints.appliedInjuries).toEqual([]);
  });
});

describe("loadEngineConstraints — ficha no desplegada (fail-soft DELIBERADO)", () => {
  it("42P01 en athlete_injuries → 'not_deployed', SIN campo `constraints`", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({
        injuriesError: { code: "42P01", message: 'relation "athlete_injuries" does not exist' },
      }),
      "AT1",
    );
    expect(result.status).toBe("not_deployed");
    expect(result).not.toHaveProperty("constraints");
  });

  it("PGRST205 (tabla aún no en la caché de esquema) también → 'not_deployed'", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({
        injuriesError: { code: "PGRST205", message: "Could not find the table" },
      }),
      "AT1",
    );
    expect(result.status).toBe("not_deployed");
  });
});

describe("loadEngineConstraints — FALLO REAL (el bug que esto cierra)", () => {
  it("57014 (timeout) en lesiones → 'unknown', JAMÁS 'ok' — un lesionado no puede leerse como sano", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({
        injuriesError: { code: "57014", message: "canceling statement due to statement timeout" },
      }),
      "AT1",
    );
    expect(result.status).toBe("unknown");
    expect(result.status).not.toBe("ok");
    expect(result).not.toHaveProperty("constraints");
  });

  it("error de conexión (sin código 42P01/PGRST205) en lesiones → 'unknown'", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({ injuriesError: { code: "08006", message: "connection failure" } }),
      "AT1",
    );
    expect(result.status).toBe("unknown");
  });

  it("fallo REAL leyendo material (equipment) con lesiones OK → también 'unknown', no se descarta en silencio", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({
        injuriesData: [injuryRow()],
        athleteError: { code: "53300", message: "too many connections" },
      }),
      "AT1",
    );
    expect(result.status).toBe("unknown");
  });

  it("material 'no desplegado' (42703) con lesiones OK → sigue siendo 'ok' (las lesiones SÍ se leyeron bien)", async () => {
    const result = await loadEngineConstraints(
      makeSupabase({
        injuriesData: [injuryRow()],
        athleteError: { code: "42703", message: 'column "equipment_profile" does not exist' },
      }),
      "AT1",
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected ok");
    // La restricción de la lesión (que SÍ se pudo leer) no se pierde por un
    // material que todavía no está desplegado.
    expect(result.constraints.excludedDisciplines.has("carrera")).toBe(true);
  });
});
