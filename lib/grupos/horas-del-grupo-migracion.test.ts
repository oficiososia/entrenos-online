// @vitest-environment node
/**
 * La migración 20261016210000_horas_del_grupo_rango.sql, ejecutada DE VERDAD
 * sobre un Postgres en memoria (PGlite) con `athlete_groups` como en
 * producción (sus columnas y CHECK leídos de `information_schema` y
 * `pg_constraint` el 16-oct):
 *  · añade el mínimo y el máximo del grupo, nulos, sin tocar lo que había;
 *  · la curva (mínimo ≤ referencia ≤ máximo) se impone por pares;
 *  · es idempotente;
 *  · el código guarda el rango con ella y, sin ella, guarda lo demás o niega
 *    el rango diciendo qué falta (`guardarHerenciaDelGrupo`);
 *  · el ensayo lleva el cuerpo LITERAL, termina en error con el resultado y no
 *    deja nada.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { FALTA_MIGRACION_RANGO_DEL_GRUPO, guardarHerenciaDelGrupo } from "./grupos-escritura";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261016210000_horas_del_grupo_rango.sql"),
  "utf8",
);
const ENSAYO = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/ENSAYO_20261016210000_horas_del_grupo_rango.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-0000000000c1";
const GRUPO = "00000000-0000-0000-0000-0000000000a1";

/** `athlete_groups` como en producción el 16-oct (sin el rango), con el grupo Adarraga. */
const ESQUEMA = `
create schema if not exists auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  color text not null default 'azul',
  recovery_cycle_weeks smallint check (recovery_cycle_weeks between 1 and 8),
  available_days integer[],
  weekly_hours_target numeric(4, 1)
    check (weekly_hours_target is null or weekly_hours_target between 0 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into auth.users values ('${COACH}');
insert into public.athlete_groups (id, coach_id, name, weekly_hours_target, available_days)
  values ('${GRUPO}', '${COACH}', 'Adarraga', 15, '{1,2,3,4,5,6,7}');
`;

type Cliente = Parameters<typeof guardarHerenciaDelGrupo>[0];

async function inserta(db: PGlite, ref: number | null, min: number | null, max: number | null): Promise<string> {
  try {
    await db.query(
      `insert into public.athlete_groups (coach_id, name, weekly_hours_target, min_weekly_hours, max_weekly_hours) values ($1, $2, $3, $4, $5)`,
      [COACH, `G ${ref}-${min}-${max}`, ref, min, max],
    );
    return "permitido";
  } catch {
    return "bloqueado";
  }
}

async function grupo(db: PGlite) {
  return (await db.query<Record<string, unknown>>(`select * from public.athlete_groups where id = '${GRUPO}'`)).rows[0]!;
}

describe("migración 20261016210000 · el rango de horas del grupo", () => {
  it("añade mínimo y máximo nulos sin tocar lo que había, y la curva se impone por pares", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    const g = await grupo(db);
    expect(g.min_weekly_hours).toBeNull();
    expect(g.max_weekly_hours).toBeNull();
    expect(Number(g.weekly_hours_target)).toBe(15);
    expect(await inserta(db, 10, 6, 13)).toBe("permitido");
    expect(await inserta(db, 10, null, null)).toBe("permitido");
    expect(await inserta(db, null, 6, 13)).toBe("permitido");
    expect(await inserta(db, 10, 11, null)).toBe("bloqueado");
    expect(await inserta(db, 15, null, 13)).toBe("bloqueado");
    expect(await inserta(db, null, 14, 13)).toBe("bloqueado");
    expect(await inserta(db, 10, 6, 41)).toBe("bloqueado");
  });

  it("es idempotente", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await db.exec(MIGRACION);
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint where conname = 'athlete_groups_horas_curva_check'`,
    );
    expect(n.rows[0]!.n).toBe(1);
  });
});

describe("guardar lo que decide el grupo, con y sin la migración", () => {
  it("con ella: guarda referencia, mínimo y máximo", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    const c = clienteDe(db) as unknown as Cliente;
    expect(await guardarHerenciaDelGrupo(c, GRUPO, { weekly_hours_target: "15", min_weekly_hours: "12", max_weekly_hours: "17,5" })).toEqual({ ok: true });
    const g = await grupo(db);
    expect([Number(g.weekly_hours_target), Number(g.min_weekly_hours), Number(g.max_weekly_hours)]).toEqual([15, 12, 17.5]);
  });

  it("sin ella: guarda lo demás si no se fija rango; con rango, lo niega diciendo qué migración falta", async () => {
    const db = await pgliteCon([ESQUEMA]);
    const c = clienteDe(db) as unknown as Cliente;
    expect(await guardarHerenciaDelGrupo(c, GRUPO, { weekly_hours_target: "14", recovery_cycle_weeks: 3 })).toEqual({ ok: true });
    const g = await grupo(db);
    expect([Number(g.weekly_hours_target), g.recovery_cycle_weeks]).toEqual([14, 3]);
    expect(await guardarHerenciaDelGrupo(c, GRUPO, { weekly_hours_target: "14", max_weekly_hours: "16" })).toEqual({
      ok: false,
      error: FALTA_MIGRACION_RANGO_DEL_GRUPO,
    });
    expect(Number((await grupo(db)).weekly_hours_target)).toBe(14);
  });
});

describe("el ensayo de la migración", () => {
  it("lleva el cuerpo de la migración LITERAL", () => {
    const cuerpo = MIGRACION.slice(MIGRACION.indexOf("alter table public.athlete_groups\n  add column")).trim();
    expect(ENSAYO.replace(/\r\n/g, "\n")).toContain(cuerpo.replace(/\r\n/g, "\n"));
  });

  it("termina en error con el resultado en el mensaje, y no deja NADA", async () => {
    const db = await pgliteCon([ESQUEMA]);
    let mensaje = "";
    try {
      await db.exec(ENSAYO);
    } catch (e) {
      mensaje = e instanceof Error ? e.message : String(e);
    }
    expect(mensaje).toBe(
      "ENSAYO (nada se ha guardado): columnas=2 curva=1 grupos_intactos=1 rango_valido=permitido minimo_sobre_ref=bloqueado ref_sobre_maximo=bloqueado",
    );
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns where table_name = 'athlete_groups' and column_name in ('min_weekly_hours', 'max_weekly_hours')`,
    );
    expect(n.rows[0]!.n).toBe(0);
    const grupos = await db.query<{ n: number }>(`select count(*)::int as n from public.athlete_groups`);
    expect(grupos.rows[0]!.n).toBe(1);
  }, 30_000);
});
