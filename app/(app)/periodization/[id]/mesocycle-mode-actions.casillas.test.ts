// @vitest-environment node
/**
 * `saveBlockIntents` contra la casilla del MAPA, en un Postgres de verdad en
 * memoria (PGlite): las dos escriben `mesocycle_discipline_intent` y antes
 * `saveBlockIntents` borraba los deportes que no traía. Ahora el mapa es el
 * único editor de qué entra en un bloque: una fila que escribió el mapa
 * sobrevive entera a un `saveBlockIntents` que no la nombra, y la que sí nombra
 * solo cambia de énfasis y banda.
 *
 * El recálculo de zonas y el re-render de la Foto se mockean (tienen sus
 * tests); aquí interesa la tabla.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { bdEnMemoria, clienteDe, type ClienteDePrueba } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { guardarCasillas, leerCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";

const PLAN = "33333333-3333-4333-8333-333333333333";
const MESO = "44444444-4444-4444-8444-444444444444";

let db: PGlite;
let sb: ClienteDePrueba;

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./dial-actions", () => ({ fetchCoachDials: vi.fn(async () => ({})) }));
vi.mock("@/lib/periodization/coach-dial-recompute", () => ({
  recomputeZoneTargetsForDials: vi.fn(async () => ({ ok: true, inverseActive: false, diffs: [] })),
}));
vi.mock("@/lib/periodization/foto-fill-core", () => ({ fillFotoGridCore: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => sb) }));

import { saveBlockIntents } from "./mesocycle-mode-actions";

const ESQUEMA = `
create table public.periodizations (id uuid primary key, is_inverse_active boolean not null default false);
create table public.mesocycles (
  id uuid primary key,
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  coach_block_mode text,
  coach_limiter_discipline text,
  coach_block_objective text,
  coach_block_adjusted boolean not null default false
);
create table public.microcycles (id uuid primary key default gen_random_uuid(), mesocycle_id uuid not null references public.mesocycles(id) on delete cascade);
create table public.mesocycle_discipline_intent (
  mesocycle_id     uuid     not null references public.mesocycles(id) on delete cascade,
  discipline_code  text     not null,
  intent_text      text     null,
  quality_emphasis smallint not null default 0,
  quality_band     text     null,
  phase_code       text     null,
  focus_zone       text     null,
  load_mode        text     null,
  updated_at       timestamptz not null default now(),
  primary key (mesocycle_id, discipline_code)
);
insert into public.periodizations (id) values ('${PLAN}');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
insert into public.microcycles (mesocycle_id) values ('${MESO}');
`;

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA);
  sb = clienteDe(db);
});

describe("saveBlockIntents no borra lo que escribió el mapa", () => {
  it("una casilla del mapa que no nombra sobrevive entera; la que nombra solo cambia de énfasis", async () => {
    // El mapa: la bici entra con zona de foco y nota; la carrera, en «sin carga»; fuerza NO entra.
    const mapa = await guardarCasillas(sb, [
      {
        mesocycleId: MESO,
        tipos: {
          ciclismo: { zona_foco: "Z3", nota: "rodillo martes" },
          carrera: { carga: "sin_carga" },
          gimnasio: null,
        },
      },
    ]);
    expect(mapa.ok).toBe(true);
    const casillasAntes = (await leerCasillas(sb, [MESO])).porBloque.get(MESO);

    // «Objetivos de los bloques» solo trae la carrera (antes: borraba nado y bici).
    const r = await saveBlockIntents(PLAN, [
      {
        mesocycleId: MESO,
        mode: "calidad",
        disciplines: [{ disciplineCode: "carrera", intentText: "otra frase", qualityEmphasis: 2, qualityBand: "high" }],
      },
    ]);
    expect(r.ok).toBe(true);

    const { rows } = await db.query<Record<string, unknown>>(
      `select discipline_code, intent_text, quality_emphasis, quality_band, focus_zone, load_mode
         from mesocycle_discipline_intent order by discipline_code`,
    );
    expect(rows.map((f) => f.discipline_code)).toEqual(["carrera", "ciclismo", "natacion"]);
    expect(rows.find((f) => f.discipline_code === "ciclismo")).toEqual({
      discipline_code: "ciclismo",
      intent_text: "rodillo martes",
      quality_emphasis: 0,
      quality_band: null,
      focus_zone: "Z3",
      load_mode: null,
    });
    expect(rows.find((f) => f.discipline_code === "carrera")).toEqual({
      discipline_code: "carrera",
      intent_text: null,
      quality_emphasis: 2,
      quality_band: "high",
      focus_zone: null,
      load_mode: "sin_carga",
    });
    // El mapa lee EXACTAMENTE lo que había escrito.
    expect((await leerCasillas(sb, [MESO])).porBloque.get(MESO)).toEqual(casillasAntes);
  });

  it("una lista de disciplinas vacía no quita nada", async () => {
    await guardarCasillas(sb, [{ mesocycleId: MESO, tipos: { natacion: { zona_foco: "Z2" }, gimnasio: null } }]);
    const r = await saveBlockIntents(PLAN, [{ mesocycleId: MESO, disciplines: [] }]);
    expect(r.ok).toBe(true);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from mesocycle_discipline_intent");
    expect(rows[0]!.n).toBe(3);
  });
});
