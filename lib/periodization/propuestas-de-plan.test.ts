/**
 * Tests de propuestas-de-plan.ts — las propuestas que ahora salen de un botón
 * y no del chat.
 *
 * Cuatro capas:
 *  1. LA SALVAGUARDA DE DOCTRINA: el cap de rampa vive duplicado (aquí y en
 *     lib/ai/tools.ts, que este trabajo no puede tocar). El test LEE el literal
 *     del otro fichero y falla si dejan de coincidir. Es la red contra el
 *     defecto que ya costó caro una vez: una copia vieja de un parámetro de
 *     doctrina aplicándose en silencio durante seis semanas.
 *  2. Resolución de alcance — pura, con `hoy` inyectado.
 *  3. Precondiciones (`leerCapacidadesDelPlan`) contra un fake de Supabase con
 *     la forma exacta del plan vivo: sin metodología, sin % por zona, sin horas.
 *     Es el estado real medido en la base, no uno inventado.
 *  4. Las tres propuestas contra el mismo fake: qué proponen, qué NO tocan
 *     (edición manual), y que un fallo de consulta se ve COMO FALLO y no como
 *     "no hay datos".
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  CAP_RAMPA_PCT,
  cargarEsqueletoDelPlan,
  leerCapacidadesDelPlan,
  proponerFormaDeZonas,
  proponerInversa,
  proponerVolumenGlobal,
  resolverAlcanceDeVolumen,
  resumirDeltaDeZonas,
  type SemanaDelPlan,
} from "./propuestas-de-plan";

const PLAN_ID = "d7ef68d1-30cb-47d9-bf32-1578c27c97a2";

/* -------------------------------------------------------------------------- */
/* 1. La salvaguarda de doctrina                                              */
/* -------------------------------------------------------------------------- */

describe("el cap de rampa no puede separarse de su otra copia", () => {
  it("vale lo mismo aquí que en lib/ai/tools.ts", () => {
    const tools = readFileSync(
      join(process.cwd(), "lib", "ai", "tools.ts"),
      "utf8",
    );
    const encontrado = tools.match(
      /const\s+GLOBAL_VOLUME_RAMP_CAP_PCT\s*=\s*(\d+(?:\.\d+)?)\s*;/u,
    );

    // Si la constante se renombra o se mueve, esto también tiene que saltar:
    // no encontrarla es exactamente el escenario en el que las dos copias
    // pueden separarse sin que nadie se entere.
    expect(
      encontrado,
      "no se encuentra GLOBAL_VOLUME_RAMP_CAP_PCT en lib/ai/tools.ts: si se movió, mueve también esta comprobación",
    ).not.toBeNull();

    expect(Number(encontrado![1])).toBe(CAP_RAMPA_PCT);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Alcance                                                                  */
/* -------------------------------------------------------------------------- */

function semana(weekStart: string, phaseCode: string, id = weekStart): SemanaDelPlan {
  const fase =
    phaseCode === "especifico"
      ? "build"
      : phaseCode === "pico"
        ? "peak"
        : phaseCode === "descarga"
          ? "race"
          : "base";
  return { microcycleId: id, weekStart, phaseCode, fase };
}

const SEMANAS: SemanaDelPlan[] = [
  semana("2026-01-05", "base"),
  semana("2026-01-12", "base"),
  semana("2026-01-19", "especifico"),
  semana("2026-01-26", "pico"),
];

describe("resolverAlcanceDeVolumen", () => {
  it("«las semanas que quedan» arranca en la semana de hoy, no en la siguiente", () => {
    const r = resolverAlcanceDeVolumen("remaining_weeks", SEMANAS, {
      hoy: new Date("2026-01-12T10:00:00Z"),
    });
    expect(r.ok && r.valor.map((s) => s.weekStart)).toEqual([
      "2026-01-12",
      "2026-01-19",
      "2026-01-26",
    ]);
  });

  it("con el plan entero en el pasado cae a la última semana en vez de quedarse vacío", () => {
    const r = resolverAlcanceDeVolumen("remaining_weeks", SEMANAS, {
      hoy: new Date("2027-06-01T10:00:00Z"),
    });
    expect(r.ok && r.valor.map((s) => s.weekStart)).toEqual(["2026-01-26"]);
  });

  it("por fase coge solo las semanas de esa fase", () => {
    const r = resolverAlcanceDeVolumen("phase", SEMANAS, {
      fase: "base",
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok && r.valor.map((s) => s.weekStart)).toEqual(["2026-01-05", "2026-01-12"]);
  });

  it("un rango al revés se dice, no se traga", () => {
    const r = resolverAlcanceDeVolumen("date_range", SEMANAS, {
      desde: "2026-01-26",
      hasta: "2026-01-05",
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/anterior/u);
  });
});

describe("resumirDeltaDeZonas", () => {
  it("da el formato exacto que las cards saben parsear", () => {
    expect(resumirDeltaDeZonas({ Z1: 18, Z2: 52, Z4: 20 }, { Z1: 24, Z2: 58, Z4: 12 })).toBe(
      "Z1 18->24, Z2 52->58, Z4 20->12",
    );
  });

  it("una zona que no cambia sale sin flecha, y las dos a cero no salen", () => {
    expect(resumirDeltaDeZonas({ Z1: 40, Z8: 0 }, { Z1: 40, Z8: 0 })).toBe("Z1 40");
  });
});

/* -------------------------------------------------------------------------- */
/* 3-4. Fake de Supabase                                                       */
/* -------------------------------------------------------------------------- */

interface EstadoFalso {
  inversaActiva?: boolean;
  mesociclos?: Array<{
    id: string;
    order_index: number;
    /** Codigo de fase; se traduce a phase_id contra el catalogo de abajo. */
    code: string | null;
    semanas: Array<{ id: string; week_start: string }>;
  }>;
  zoneTargets?: Array<{ microcycle_id: string; zone_code: string; target_pct: number }>;
  planVolume?: Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_duration_s: number | null;
    planned_sessions_count: number | null;
    is_manual_override: boolean;
  }>;
  /** Tabla que debe responder con error (para probar que se ve como fallo). */
  tablaRota?: string;
}

/** Catalogo real de training_phases (codigos en espanol). */
const FASES_DB = [
  { id: 1, code: "base" },
  { id: 2, code: "especifico" },
  { id: 3, code: "pico" },
  { id: 4, code: "descarga" },
  { id: 5, code: "transicion" },
];

/**
 * Fake minimo con la forma EXACTA de las llamadas que hace el modulo tras
 * aplanar la consulta anidada (ver el docblock de `cargarEsqueletoDelPlan`):
 *   periodizations   .select().eq().maybeSingle()
 *   mesocycles       .select().eq().order().range()
 *   training_phases  .select()                        (await directo)
 *   microcycles      .select().in().range()
 *   microcycle_*     .select().in().range()
 *   disciplines      .select()                        (await directo)
 */
function fakeSupabase(estado: EstadoFalso): SupabaseClient {
  const disciplinas = [
    { id: 1, code: "natacion" },
    { id: 2, code: "ciclismo" },
    { id: 3, code: "carrera" },
  ];
  const idPorCodigo = new Map(FASES_DB.map((f) => [f.code, f.id]));

  const from = (tabla: string) => {
    if (estado.tablaRota === tabla) {
      const err = { message: "permission denied for table" };
      const roto: Record<string, unknown> = {};
      roto.select = () => roto;
      roto.eq = () => roto;
      roto.in = () => roto;
      roto.order = () => roto;
      roto.range = async () => ({ data: null, error: err });
      roto.maybeSingle = async () => ({ data: null, error: err });
      roto.then = (res: (v: unknown) => unknown) =>
        Promise.resolve({ data: null, error: err }).then(res);
      return roto;
    }

    if (tabla === "periodizations") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: PLAN_ID, is_inverse_active: estado.inversaActiva ?? false },
              error: null,
            }),
          }),
        }),
      };
    }

    if (tabla === "mesocycles") {
      const filas = (estado.mesociclos ?? []).map((m) => ({
        id: m.id,
        order_index: m.order_index,
        phase_id: m.code == null ? null : (idPorCodigo.get(m.code) ?? null),
      }));
      return {
        select: () => ({
          eq: () => ({
            order: () => ({ range: async () => ({ data: filas, error: null }) }),
          }),
        }),
      };
    }

    if (tabla === "training_phases") {
      return { select: async () => ({ data: FASES_DB, error: null }) };
    }

    if (tabla === "microcycles") {
      const filas = (estado.mesociclos ?? []).flatMap((m) =>
        m.semanas.map((sem) => ({ ...sem, mesocycle_id: m.id })),
      );
      return {
        select: () => ({
          in: (_col: string, ids: string[]) => ({
            range: async () => ({
              data: filas.filter((f) => ids.includes(f.mesocycle_id)),
              error: null,
            }),
          }),
        }),
      };
    }

    if (tabla === "disciplines") {
      return { select: async () => ({ data: disciplinas, error: null }) };
    }

    const filas =
      tabla === "microcycle_zone_targets"
        ? (estado.zoneTargets ?? [])
        : (estado.planVolume ?? []);

    return {
      select: () => ({
        in: (_col: string, ids: string[]) => ({
          range: async () => ({
            data: filas.filter((f) => ids.includes(f.microcycle_id)),
            error: null,
          }),
        }),
      }),
    };
  };

  return { from } as unknown as SupabaseClient;
}

/** El plan vivo, tal cual está hoy en la base: 1 bloque base, 3 semanas, nada más. */
const PLAN_VIVO: EstadoFalso = {
  mesociclos: [
    {
      id: "meso-1",
      order_index: 1,
      code: "base",
      semanas: [
        { id: "mc-1", week_start: "2026-08-10" },
        { id: "mc-2", week_start: "2026-08-17" },
        { id: "mc-3", week_start: "2026-08-24" },
      ],
    },
  ],
};

/** Un plan con dos fases y todo sembrado: el caso en que las tres se pueden usar. */
const PLAN_COMPLETO: EstadoFalso = {
  mesociclos: [
    {
      id: "meso-1",
      order_index: 1,
      code: "base",
      semanas: [
        { id: "mc-1", week_start: "2026-01-05" },
        { id: "mc-2", week_start: "2026-01-12" },
      ],
    },
    {
      id: "meso-2",
      order_index: 2,
      code: "pico",
      semanas: [{ id: "mc-3", week_start: "2026-01-19" }],
    },
  ],
  zoneTargets: [
    { microcycle_id: "mc-1", zone_code: "Z1", target_pct: 30 },
    { microcycle_id: "mc-1", zone_code: "Z2", target_pct: 60 },
    { microcycle_id: "mc-1", zone_code: "Z4", target_pct: 10 },
    { microcycle_id: "mc-2", zone_code: "Z1", target_pct: 30 },
    { microcycle_id: "mc-2", zone_code: "Z2", target_pct: 60 },
    { microcycle_id: "mc-2", zone_code: "Z4", target_pct: 10 },
    { microcycle_id: "mc-3", zone_code: "Z1", target_pct: 10 },
    { microcycle_id: "mc-3", zone_code: "Z2", target_pct: 40 },
    { microcycle_id: "mc-3", zone_code: "Z4", target_pct: 50 },
  ],
  planVolume: [
    {
      microcycle_id: "mc-1",
      discipline_id: 2,
      planned_duration_s: 36000,
      planned_sessions_count: 4,
      is_manual_override: false,
    },
    {
      microcycle_id: "mc-2",
      discipline_id: 2,
      planned_duration_s: 36000,
      planned_sessions_count: 4,
      is_manual_override: false,
    },
    {
      microcycle_id: "mc-3",
      discipline_id: 2,
      planned_duration_s: 18000,
      planned_sessions_count: 3,
      is_manual_override: true,
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* 3. Precondiciones                                                           */
/* -------------------------------------------------------------------------- */

describe("leerCapacidadesDelPlan — qué se puede hacer hoy", () => {
  it("el plan vivo (sin % por zona ni horas) no ofrece ninguna de las tres, y dice por qué", async () => {
    const r = await leerCapacidadesDelPlan(fakeSupabase(PLAN_VIVO), PLAN_ID);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.valor.semanas).toBe(3);
    expect(r.valor.volumenGlobal.disponible).toBe(false);
    expect(r.valor.volumenGlobal.motivo).toMatch(/Rellenar foto/u);
    expect(r.valor.formaDeZonas.disponible).toBe(false);
    expect(r.valor.formaDeZonas.motivo).toMatch(/metodología/u);
    expect(r.valor.inversa.disponible).toBe(false);
    expect(r.valor.inversa.motivo).toMatch(/metodología/u);
  });

  it("un plan sin semanas lo dice en vez de ofrecer nada", async () => {
    const r = await leerCapacidadesDelPlan(fakeSupabase({ mesociclos: [] }), PLAN_ID);
    expect(r.ok && r.valor.semanas).toBe(0);
    expect(r.ok && r.valor.inversa.motivo).toMatch(/macrociclo/u);
  });

  it("con dos fases sembradas y horas puestas, las tres se ofrecen", async () => {
    const r = await leerCapacidadesDelPlan(fakeSupabase(PLAN_COMPLETO), PLAN_ID);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.volumenGlobal.disponible).toBe(true);
    expect(r.valor.formaDeZonas.disponible).toBe(true);
    expect(r.valor.inversa.disponible).toBe(true);
  });

  it("con % por zona en una sola fase, la inversa se apaga y las otras dos no", async () => {
    const soloUnaFase: EstadoFalso = {
      ...PLAN_COMPLETO,
      zoneTargets: PLAN_COMPLETO.zoneTargets!.filter((z) => z.microcycle_id !== "mc-3"),
    };
    const r = await leerCapacidadesDelPlan(fakeSupabase(soloUnaFase), PLAN_ID);
    expect(r.ok && r.valor.inversa.disponible).toBe(false);
    expect(r.ok && r.valor.inversa.motivo).toMatch(/Solo una fase/u);
    expect(r.ok && r.valor.formaDeZonas.disponible).toBe(true);
  });

  it("una consulta que falla se ve como fallo, NUNCA como «no hay datos»", async () => {
    const r = await leerCapacidadesDelPlan(
      fakeSupabase({ ...PLAN_COMPLETO, tablaRota: "microcycle_zone_targets" }),
      PLAN_ID,
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/permission denied/u);
  });
});

describe("cargarEsqueletoDelPlan", () => {
  it("ordena las semanas por fecha aunque los bloques vengan desordenados", async () => {
    const r = await cargarEsqueletoDelPlan(fakeSupabase(PLAN_COMPLETO), PLAN_ID);
    expect(r.ok && r.valor.semanas.map((s) => s.weekStart)).toEqual([
      "2026-01-05",
      "2026-01-12",
      "2026-01-19",
    ]);
    expect(r.ok && r.valor.fasesPresentes).toEqual(["base", "peak"]);
  });

  it("traduce el código de fase español con la fuente única (descarga → competición)", async () => {
    const r = await cargarEsqueletoDelPlan(
      fakeSupabase({
        mesociclos: [
          {
            id: "m",
            order_index: 1,
            code: "descarga",
            semanas: [{ id: "mc", week_start: "2026-03-02" }],
          },
        ],
      }),
      PLAN_ID,
    );
    expect(r.ok && r.valor.semanas[0]!.fase).toBe("race");
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Las tres propuestas                                                      */
/* -------------------------------------------------------------------------- */

describe("proponerInversa", () => {
  it("reasigna el perfil más intenso a la base y el más suave al pico", async () => {
    const r = await proponerInversa(fakeSupabase(PLAN_COMPLETO), PLAN_ID, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    // mc-1/mc-2 son base: reciben el perfil intenso que estaba en pico.
    expect(r.valor.proposed.find((p) => p.microcycleId === "mc-1")!.targets.Z4).toBe(50);
    // mc-3 es pico: recibe el perfil suave que estaba en base.
    expect(r.valor.proposed.find((p) => p.microcycleId === "mc-3")!.targets.Z4).toBe(10);
    expect(r.valor.microcycles_affected).toBe(3);
    expect(r.valor.summary).toContain("base:");
    expect(r.valor.summary).toContain("pico:");
  });

  it("no propone activar lo que ya está activo", async () => {
    const r = await proponerInversa(
      fakeSupabase({ ...PLAN_COMPLETO, inversaActiva: true }),
      PLAN_ID,
      true,
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/ya está activa/u);
  });

  it("con una sola fase lo dice en vez de inventarse un arco", async () => {
    const r = await proponerInversa(
      fakeSupabase({
        ...PLAN_VIVO,
        zoneTargets: [{ microcycle_id: "mc-1", zone_code: "Z2", target_pct: 100 }],
      }),
      PLAN_ID,
      true,
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/al menos dos fases/u);
  });
});

describe("proponerFormaDeZonas", () => {
  it("«más volumen base» sube Z1-Z2 y el total sigue sumando 100", async () => {
    const r = await proponerFormaDeZonas(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      forma: "more_base_volume",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    for (const p of r.valor.proposed) {
      const suma = Object.values(p.targets).reduce((a, b) => a + b, 0);
      expect(suma).toBe(100);
    }
    const mc3 = r.valor.proposed.find((p) => p.microcycleId === "mc-3")!;
    expect(mc3.targets.Z1! + mc3.targets.Z2!).toBeGreaterThan(50);
    expect(r.valor.level).toBe("macro");
  });

  it("acotada a una fase solo toca las semanas de esa fase", async () => {
    const r = await proponerFormaDeZonas(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      forma: "reduce_peak_intensity",
      fase: "peak",
    });
    expect(r.ok && r.valor.proposed.map((p) => p.microcycleId)).toEqual(["mc-3"]);
    expect(r.ok && r.valor.level).toBe("meso");
  });

  it("el énfasis en umbral avisa de su evidencia baja", async () => {
    const r = await proponerFormaDeZonas(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      forma: "emphasize_threshold",
    });
    expect(r.ok && r.valor.caveats.some((c) => /evidencia baja/u.test(c))).toBe(true);
  });

  it("sin % por zona sembrado dice qué falta", async () => {
    const r = await proponerFormaDeZonas(fakeSupabase(PLAN_VIVO), PLAN_ID, {
      forma: "polarize",
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/Rellenar foto/u);
  });
});

describe("proponerVolumenGlobal", () => {
  it("aplica el % y deja intacta la semana editada a mano", async () => {
    const r = await proponerVolumenGlobal(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      alcance: "remaining_weeks",
      deltaPct: 10,
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const mc1 = r.valor.proposed.find((p) => p.microcycleId === "mc-1")!;
    expect(mc1.changes[0]!.before_duration_s).toBe(36000);
    expect(mc1.changes[0]!.after_duration_s).toBe(39600);

    const mc3 = r.valor.proposed.find((p) => p.microcycleId === "mc-3")!;
    expect(mc3.skipped).toBe(true);
    expect(mc3.skipped_reason).toBe("manual_override");
    expect(mc3.total_after_s).toBe(mc3.total_before_s);

    expect(r.valor.weeks_affected).toBe(2);
    expect(r.valor.weeks_locked).toBe(1);
    expect(r.valor.caveats.some((c) => /editadas a mano/u.test(c))).toBe(true);
  });

  it("recorta una subida por encima del cap y lo dice con el número que pediste", async () => {
    const r = await proponerVolumenGlobal(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      alcance: "remaining_weeks",
      deltaPct: 55,
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.delta_pct_requested).toBe(55);
    expect(r.valor.delta_pct_applied).toBe(CAP_RAMPA_PCT);
    expect(r.valor.clipped).toBe(true);
    expect(r.valor.caveats.some((c) => c.includes("+55%"))).toBe(true);
  });

  it("una bajada NO se capa (bajar no tiene el riesgo que tiene subir)", async () => {
    const r = await proponerVolumenGlobal(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      alcance: "remaining_weeks",
      deltaPct: -50,
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok && r.valor.delta_pct_applied).toBe(-50);
    expect(r.ok && r.valor.clipped).toBe(false);
  });

  it("limitado a una disciplina no toca las demás", async () => {
    const conNatacion: EstadoFalso = {
      ...PLAN_COMPLETO,
      planVolume: [
        ...PLAN_COMPLETO.planVolume!,
        {
          microcycle_id: "mc-1",
          discipline_id: 1,
          planned_duration_s: 7200,
          planned_sessions_count: 2,
          is_manual_override: false,
        },
      ],
    };
    const r = await proponerVolumenGlobal(fakeSupabase(conNatacion), PLAN_ID, {
      alcance: "remaining_weeks",
      deltaPct: 20,
      disciplineCode: "natacion",
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const mc1 = r.valor.proposed.find((p) => p.microcycleId === "mc-1")!;
    expect(mc1.changes.map((c) => c.disciplineCode)).toEqual(["natacion"]);
    // El ciclismo entra en el total pero sin cambiar.
    expect(mc1.total_before_s).toBe(43200);
    expect(mc1.total_after_s).toBe(36000 + 8640);
  });

  it("sin horas sembradas dice qué falta, no devuelve una propuesta vacía", async () => {
    const r = await proponerVolumenGlobal(fakeSupabase(PLAN_VIVO), PLAN_ID, {
      alcance: "remaining_weeks",
      deltaPct: -15,
      hoy: new Date("2026-08-01T00:00:00Z"),
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/Rellenar foto/u);
  });

  it("calcula el ECO antes/después cuando la semana tiene % por zona", async () => {
    const r = await proponerVolumenGlobal(fakeSupabase(PLAN_COMPLETO), PLAN_ID, {
      alcance: "phase",
      fase: "base",
      deltaPct: 10,
      hoy: new Date("2026-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const cambio = r.valor.proposed.find((p) => p.microcycleId === "mc-1")!.changes[0]!;
    expect(cambio.eco_before).toBeGreaterThan(0);
    expect(cambio.eco_after).toBeGreaterThan(cambio.eco_before!);
    expect(r.valor.impact).toMatch(/ECO/u);
  });
});
