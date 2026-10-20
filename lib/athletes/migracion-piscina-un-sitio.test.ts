// @vitest-environment node
/**
 * La migración 20261020210000_piscina_un_sitio.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite): copia a la columna `athletes.pool_length_m`
 * lo que había en `equipment_profile.pool_length_m` (25 o 50, y solo donde la
 * columna está vacía), quita la clave del JSON (`{}` → NULL), deja el 33 donde
 * está, y es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020210000_piscina_un_sitio.sql"),
  "utf8",
);

const ESQUEMA = `
create table public.athletes (
  id text primary key,
  pool_length_m smallint null check (pool_length_m in (25, 50)),
  equipment_profile jsonb null
);
insert into public.athletes values
  ('solo_json_25',  null, '{"pool_length_m": 25, "rodillo": true}'),
  ('solo_json_50',  null, '{"pool_length_m": 50}'),
  ('json_33',       null, '{"pool_length_m": 33, "rodillo": true}'),
  ('json_33_y_col', 50,   '{"pool_length_m": 33}'),
  ('col_manda',     50,   '{"pool_length_m": 25, "cinta": true}'),
  ('json_basura',   null, '{"pool_length_m": 30, "cinta": true}'),
  ('sin_nada',      null, null),
  ('solo_col',      25,   '{"rodillo": true}'),
  ('json_array',    null, '[1,2]');
`;

async function base(): Promise<PGlite> {
  return pgliteCon([ESQUEMA]);
}

async function estado(db: PGlite) {
  const { rows } = await db.query<{ id: string; pool_length_m: number | null; equipment_profile: unknown }>(
    "select id, pool_length_m, equipment_profile from public.athletes order by id",
  );
  return Object.fromEntries(rows.map((r) => [r.id, { col: r.pool_length_m, json: r.equipment_profile }]));
}

describe("migración piscina_un_sitio", () => {
  it("copia a la columna, quita la clave y deja el 33", async () => {
    const db = await base();
    await db.exec(MIGRACION);
    const e = await estado(db);

    expect(e.solo_json_25).toEqual({ col: 25, json: { rodillo: true } });
    // `{}` tras quitar la clave ⇒ NULL
    expect(e.solo_json_50).toEqual({ col: 50, json: null });
    // el 33 no cabe: se queda en el JSON y la columna a NULL
    expect(e.json_33).toEqual({ col: null, json: { pool_length_m: 33, rodillo: true } });
    // con la columna ya puesta manda la columna; la clave sobra
    expect(e.json_33_y_col).toEqual({ col: 50, json: null });
    expect(e.col_manda).toEqual({ col: 50, json: { cinta: true } });
    // un valor basura no se migra, pero la clave sí se retira
    expect(e.json_basura).toEqual({ col: null, json: { cinta: true } });
    // intactos
    expect(e.sin_nada).toEqual({ col: null, json: null });
    expect(e.solo_col).toEqual({ col: 25, json: { rodillo: true } });
    expect(e.json_array).toEqual({ col: null, json: [1, 2] });
  });

  it("es idempotente", async () => {
    const db = await base();
    await db.exec(MIGRACION);
    const primera = await estado(db);
    await db.exec(MIGRACION);
    expect(await estado(db)).toEqual(primera);
  });
});
