// @vitest-environment node
/**
 * La migración 20261220140000_transiciones_multitransicion.sql (NO aplicada)
 * sobre PGlite, encima de lo mínimo de `session_segments`: los tramos de un
 * brick llevan grupo, vueltas y descanso; fuera de un brick no; y el revertir
 * quita las tres columnas sin tocar los tramos.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220140000_transiciones_multitransicion.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_transiciones_multitransicion.sql");

const ANTES = `
create table public.session_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  position int not null,
  segment_kind text not null,
  discipline_id int,
  custom_description text
);
`;
const S = "11111111-1111-1111-1111-111111111111";

let db: PGlite;
const tramo = (pos: number, extra: Record<string, number | null> = {}) => {
  const cols = ["session_id", "position", "segment_kind", ...Object.keys(extra)];
  const vals: unknown[] = [S, pos, "transition", ...Object.values(extra)];
  return db.query(
    `insert into public.session_segments (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")})`,
    vals,
  );
};

beforeEach(async () => {
  db = await pgliteCon([ANTES, MIGRACION]);
}, 30_000);

describe("migración 20261220140000_transiciones_multitransicion", () => {
  it("un brick repetido: sus tramos con grupo, vueltas y descanso", async () => {
    await tramo(1);
    await tramo(2, { brick_grupo: 1, brick_vueltas: 3, brick_descanso_s: 180 });
    await tramo(3, { brick_grupo: 1, brick_vueltas: 3, brick_descanso_s: 180 });
    await tramo(4);
    const r = await db.query<{ n: number }>(`select count(*)::int n from public.session_segments where brick_grupo = 1`);
    expect(r.rows[0]!.n).toBe(2);
  });

  it("vueltas o descanso fuera de un brick, o fuera de rango, se niegan", async () => {
    await expect(tramo(1, { brick_vueltas: 3 })).rejects.toThrow(/session_segments_brick_completo/);
    await expect(tramo(1, { brick_grupo: 1, brick_vueltas: 0 })).rejects.toThrow(/brick_vueltas_rango/);
    await expect(tramo(1, { brick_grupo: 1, brick_descanso_s: -5 })).rejects.toThrow(/brick_descanso_rango/);
  });

  it("el revertir quita las columnas y deja los tramos", async () => {
    await tramo(1, { brick_grupo: 1, brick_vueltas: 2 });
    await db.exec(REVERTIR);
    const cols = await db.query(
      `select column_name from information_schema.columns where table_name = 'session_segments' and column_name like 'brick_%'`,
    );
    expect(cols.rows).toHaveLength(0);
    const r = await db.query<{ n: number }>(`select count(*)::int n from public.session_segments`);
    expect(r.rows[0]!.n).toBe(1);
  });
});
