// @vitest-environment node
/**
 * La migración 20261108170000_picos_persistidos.sql ejecutada DE VERDAD sobre
 * PGlite: la tabla `athlete_picos` y sus tres funciones (estado, reservar,
 * guardar). Fija lo que importa de ella:
 *   · la clave de invalidación cambia cuando entra una actividad, un detalle o
 *     una MMP, y cuando cambia el día/versión que pasa la app;
 *   · la reserva del recálculo es atómica (la segunda petición no la consigue)
 *     y caduca;
 *   · cada atleta ve y escribe SOLO lo suyo; el entrenador lee la de sus
 *     atletas pero no escribe; nadie escribe por la tabla;
 *   · un payload que no es objeto o pesa de más se rechaza.
 * El esquema es el mínimo de las tablas que lee la clave.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261108170000_picos_persistidos.sql"),
  "utf8",
);

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.intervals_activities (id text primary key, athlete_id uuid not null, fetched_at timestamptz);
create table public.intervals_activity_details (activity_id text primary key, streams jsonb, updated_at timestamptz);
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid not null, start_date_local timestamptz);
create table public.trainingpeaks_mmp (actividad_id text primary key, mmp jsonb);
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}');
grant usage on schema public to authenticated, anon;
`;

let db: PGlite;

async function como(uid: string | null) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
type Estado = { clave: string; guardada: string | null; payload: Record<string, unknown> | null; calculando: boolean } | null;
async function estado(atleta: string, extra = "v1|2026-11-09"): Promise<Estado> {
  const r = await q<{ e: Estado }>(`select public.fn_picos_estado($1, $2) as e`, [atleta, extra]);
  return r[0]!.e;
}
async function guardar(atleta: string, clave: string, payload: unknown): Promise<boolean> {
  const r = await q<{ ok: boolean }>(`select public.fn_picos_guardar($1, $2, $3::jsonb) as ok`, [
    atleta,
    clave,
    payload === null ? null : JSON.stringify(payload),
  ]);
  return r[0]!.ok;
}
async function reservar(atleta: string): Promise<boolean> {
  return (await q<{ ok: boolean }>(`select public.fn_picos_reservar($1) as ok`, [atleta]))[0]!.ok;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
  // La migración es idempotente: aplicarla dos veces no rompe nada.
  await db.exec(MIGRACION);
  await db.exec(`
    grant select, insert, update, delete on public.athletes, public.intervals_activities,
      public.intervals_activity_details, public.trainingpeaks_activities, public.trainingpeaks_mmp to authenticated;
  `);
});

describe("athlete_picos — la clave de invalidación", () => {
  it("sin nada guardado: hay clave y no hay fila", async () => {
    await como(U_ANA);
    const e = await estado(A_ANA);
    expect(e?.clave).toMatch(/^[0-9a-f]{32}$/);
    expect(e?.guardada).toBeNull();
    expect(e?.payload).toBeNull();
    expect(e?.calculando).toBe(false);
  });

  it("cambia cuando entra una actividad, un detalle o una MMP, y no con los de otro atleta", async () => {
    await como(U_ANA);
    const c0 = (await estado(A_ANA))!.clave;
    await db.exec(`insert into intervals_activities values ('i1', '${A_ANA}', '2026-11-01T10:00:00Z')`);
    const c1 = (await estado(A_ANA))!.clave;
    expect(c1).not.toBe(c0);
    await db.exec(`insert into intervals_activity_details values ('i1', '{"watts":[1]}', '2026-11-01T10:05:00Z')`);
    const c2 = (await estado(A_ANA))!.clave;
    expect(c2).not.toBe(c1);
    await db.exec(`insert into trainingpeaks_activities values ('tp-1', '${A_ANA}', '2025-03-01T00:00:00Z')`);
    const c3 = (await estado(A_ANA))!.clave;
    expect(c3).not.toBe(c2);
    await db.exec(`insert into trainingpeaks_mmp values ('tp-1', '{"5":900}')`);
    const c4 = (await estado(A_ANA))!.clave;
    expect(c4).not.toBe(c3);
    // Una actividad de Bea no mueve la clave de Ana.
    await db.exec(`insert into intervals_activities values ('i-bea', '${A_BEA}', '2026-11-02T10:00:00Z')`);
    expect((await estado(A_ANA))!.clave).toBe(c4);
    // Re-sincronizar (fetched_at nuevo) y re-escribir el detalle también la mueven.
    await db.exec(`update intervals_activities set fetched_at = '2026-11-03T00:00:00Z' where id = 'i1'`);
    const c5 = (await estado(A_ANA))!.clave;
    expect(c5).not.toBe(c4);
    await db.exec(`update intervals_activity_details set updated_at = '2026-11-03T00:00:00Z' where activity_id = 'i1'`);
    expect((await estado(A_ANA))!.clave).not.toBe(c5);
  });

  it("cambia con el día o la versión que pasa la app; con lo mismo, es estable", async () => {
    await como(U_ANA);
    const a = (await estado(A_ANA, "v1|2026-11-09"))!.clave;
    expect((await estado(A_ANA, "v1|2026-11-09"))!.clave).toBe(a);
    expect((await estado(A_ANA, "v1|2026-11-10"))!.clave).not.toBe(a);
    expect((await estado(A_ANA, "v2|2026-11-09"))!.clave).not.toBe(a);
  });
});

describe("athlete_picos — reservar y guardar", () => {
  it("la segunda reserva seguida NO la consigue; guardar suelta la reserva", async () => {
    await como(U_ANA);
    expect(await reservar(A_ANA)).toBe(true);
    expect(await reservar(A_ANA)).toBe(false);
    expect((await estado(A_ANA))!.calculando).toBe(true);
    const clave = (await estado(A_ANA))!.clave;
    expect(await guardar(A_ANA, clave, { v: 1, porPeriodo: { todo: {} } })).toBe(true);
    const e = (await estado(A_ANA))!;
    expect(e.guardada).toBe(clave);
    expect(e.payload).toEqual({ v: 1, porPeriodo: { todo: {} } });
    expect(e.calculando).toBe(false);
    expect(await reservar(A_ANA)).toBe(true);
  });

  it("la reserva caduca a los 45 s (el que se cayó no bloquea para siempre)", async () => {
    await como(U_ANA);
    await db.exec(`update public.athlete_picos set calculando_desde = now() - interval '46 seconds' where athlete_id = '${A_ANA}'`);
    expect((await estado(A_ANA))!.calculando).toBe(false);
    expect(await reservar(A_ANA)).toBe(true);
  });

  it("guardar con payload null solo suelta la reserva y conserva lo guardado", async () => {
    await como(U_ANA);
    const antes = (await estado(A_ANA))!;
    expect(antes.calculando).toBe(true);
    expect(await guardar(A_ANA, "x", null)).toBe(true);
    const e = (await estado(A_ANA))!;
    expect(e.calculando).toBe(false);
    expect(e.guardada).toBe(antes.guardada);
    expect(e.payload).toEqual(antes.payload);
  });

  it("rechaza un payload que no es objeto o pesa más de 256 kB", async () => {
    await como(U_ANA);
    const antes = (await estado(A_ANA))!;
    expect(await guardar(A_ANA, "k", [1, 2, 3])).toBe(false);
    expect(await guardar(A_ANA, "k", { x: "a".repeat(300_000) })).toBe(false);
    expect(await guardar(A_ANA, "k".repeat(80), { v: 1 })).toBe(false);
    expect((await estado(A_ANA))!.payload).toEqual(antes.payload);
  });
});

describe("activity_sparklines — las miniaturas del feed", () => {
  const guardarMiniaturas = async (atleta: string, items: unknown) =>
    (await q<{ n: number }>(`select public.fn_sparklines_guardar($1, $2::jsonb) as n`, [atleta, JSON.stringify(items)]))[0]!.n;
  const linea = { activity_id: "i1", metric: "watts", points: [1, 2, 3, 4] };

  it("el atleta guarda las de SUS actividades; las ajenas y las mal formadas se ignoran", async () => {
    await db.exec(`insert into intervals_activities values ('i2', '${A_ANA}', null) on conflict do nothing`);
    await como(U_ANA);
    const items = [
      linea,
      { activity_id: "i2", metric: "heartrate", points: [1] }, // una sola muestra: no vale
      { activity_id: "i-bea", metric: "watts", points: [1, 2] }, // de Bea
      { activity_id: "i1", metric: "cadencia", points: [1, 2] }, // métrica desconocida
      { activity_id: "i2", metric: "watts", points: "no" }, // no es lista
    ];
    expect(await guardarMiniaturas(A_ANA, items)).toBe(1);
    expect(await q(`select activity_id, metric, points from public.activity_sparklines`)).toEqual([
      { activity_id: "i1", metric: "watts", points: [1, 2, 3, 4] },
    ]);
    // Volver a guardar la misma la actualiza (una fila por actividad).
    expect(await guardarMiniaturas(A_ANA, [{ ...linea, points: [9, 8] }])).toBe(1);
    expect((await q<{ n: number }>(`select count(*)::int n from public.activity_sparklines`))[0]!.n).toBe(1);
  });

  it("no es objeto/lista o trae más de 60: no guarda nada; otro atleta no guarda en nombre de Ana", async () => {
    await como(U_ANA);
    expect(await guardarMiniaturas(A_ANA, { activity_id: "i1" })).toBe(0);
    expect(await guardarMiniaturas(A_ANA, Array.from({ length: 61 }, () => linea))).toBe(0);
    await como(U_BEA);
    expect(await guardarMiniaturas(A_ANA, [linea])).toBe(0);
  });

  it("RLS: cada uno lee las suyas, el entrenador las de sus atletas; nadie escribe por la tabla", async () => {
    await db.exec(`set role authenticated`);
    try {
      await como(U_ANA);
      expect((await q(`select 1 from public.activity_sparklines`)).length).toBe(1);
      await como(U_BEA);
      expect(await q(`select 1 from public.activity_sparklines`)).toEqual([]);
      await como(COACH);
      expect((await q(`select 1 from public.activity_sparklines`)).length).toBe(1);
      await como(COACH2);
      expect(await q(`select 1 from public.activity_sparklines`)).toEqual([]);
      await como(U_ANA);
      await expect(q(`insert into public.activity_sparklines (activity_id, athlete_id, metric, points) values ('i2', '${A_ANA}', 'watts', '[1,2]')`)).rejects.toThrow(/permission denied/);
      await expect(q(`update public.activity_sparklines set points = '[1,1]'`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("borrar la actividad borra su miniatura", async () => {
    await db.exec(`delete from intervals_activities where id = 'i1'`);
    expect(await q(`select 1 from public.activity_sparklines`)).toEqual([]);
  });
});

describe("athlete_picos — quién ve y quién escribe", () => {
  it("el atleta ve SU fila por la tabla y no la de otro; el entrenador, las de sus atletas", async () => {
    await como(U_BEA);
    const clave = (await estado(A_BEA))!.clave;
    expect(await reservar(A_BEA)).toBe(true);
    expect(await guardar(A_BEA, clave, { v: 1, de: "bea" })).toBe(true);

    await db.exec(`set role authenticated`);
    try {
      await como(U_ANA);
      expect((await q<{ athlete_id: string }>(`select athlete_id from public.athlete_picos`)).map((r) => r.athlete_id)).toEqual([A_ANA]);
      await como(U_BEA);
      expect((await q<{ athlete_id: string }>(`select athlete_id from public.athlete_picos`)).map((r) => r.athlete_id)).toEqual([A_BEA]);
      await como(COACH);
      expect((await q<{ athlete_id: string }>(`select athlete_id from public.athlete_picos order by 1`)).map((r) => r.athlete_id)).toEqual([A_ANA, A_BEA]);
      await como(COACH2);
      expect(await q(`select athlete_id from public.athlete_picos`)).toEqual([]);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("nadie escribe por la tabla; las funciones solo sirven al dueño (el entrenador lee pero no escribe)", async () => {
    await db.exec(`set role authenticated`);
    try {
      await como(U_ANA);
      await expect(q(`insert into public.athlete_picos (athlete_id, clave) values ('${A_BEA}', 'x')`)).rejects.toThrow(/permission denied/);
      await expect(q(`update public.athlete_picos set clave = 'x'`)).rejects.toThrow(/permission denied/);
      await expect(q(`delete from public.athlete_picos`)).rejects.toThrow(/permission denied/);

      // Ana no ve ni escribe lo de Bea.
      expect(await q<{ e: Estado }>(`select public.fn_picos_estado('${A_BEA}', 'v1') as e`)).toEqual([{ e: null }]);
      expect(await reservar(A_BEA)).toBe(false);
      expect(await guardar(A_BEA, "robada", { v: 1 })).toBe(false);

      // El entrenador sí pide el estado de sus atletas, pero no reserva ni guarda.
      await como(COACH);
      expect((await estado(A_BEA))?.clave).toMatch(/^[0-9a-f]{32}$/);
      expect(await reservar(A_BEA)).toBe(false);
      expect(await guardar(A_BEA, "del-coach", { v: 1 })).toBe(false);
      // Otro entrenador, nada.
      await como(COACH2);
      expect(await q<{ e: Estado }>(`select public.fn_picos_estado('${A_BEA}', 'v1') as e`)).toEqual([{ e: null }]);

      // `fn_picos_clave` no es de nadie salvo del servicio.
      await como(U_ANA);
      await expect(q(`select public.fn_picos_clave('${A_ANA}', 'v1')`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
    // Lo de Bea sigue como lo dejó ella.
    expect((await q<{ payload: { de: string } }>(`select payload from public.athlete_picos where athlete_id = '${A_BEA}'`))[0]!.payload).toEqual({ v: 1, de: "bea" });
  });

  it("anon no toca nada", async () => {
    await db.exec(`set role anon`);
    try {
      await expect(q(`select * from public.athlete_picos`)).rejects.toThrow(/permission denied/);
      await expect(q(`select public.fn_picos_estado('${A_ANA}', 'v1')`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("borrar al atleta borra su fila (RGPD)", async () => {
    await db.exec(`delete from public.athletes where id = '${A_BEA}'`);
    expect(await q(`select 1 from public.athlete_picos where athlete_id = '${A_BEA}'`)).toEqual([]);
  });
});
