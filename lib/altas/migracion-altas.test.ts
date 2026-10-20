// @vitest-environment node
/**
 * La migración 20261020120000_alta_de_atletas.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite) con lo mínimo de lo que toca (athletes,
 * athlete_groups) y el `auth` de Supabase (`auth.uid()` lee
 * `request.jwt.claim.sub`). Las pruebas de permisos cambian de ROL (`anon`,
 * `authenticated`) para que manden la RLS y los GRANT, como en producción.
 *
 * Comprueba: que el atleta sin sesión solo entra por las dos funciones (no lee
 * ni escribe las tablas), que un código vigente admite el alta y la deja
 * corregir mientras esté pendiente, que caducado / usado / inexistente / sin
 * consentimiento / demasiado grande se rechazan sin escribir, que cada
 * entrenador ve solo lo suyo y no reescribe lo que mandó el atleta, que
 * resolver un alta usa la invitación y no tiene vuelta atrás, y que es
 * idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020120000_alta_de_atletas.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO_COACH = "00000000-0000-0000-0000-0000000000c2";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const GRUPO_AJENO = "20000000-0000-0000-0000-000000000002";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const VIGENTE = "a1b2c3d4e5f6";
const CADUCADO = "0000aaaa1111";
const AJENO = "bbbb22223333";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  first_name text not null,
  last_name text not null
);
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  name text not null
);
-- Lo que Supabase concede por defecto en public: la RLS es la que tiene que parar.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter table public.athletes enable row level security;
alter table public.athlete_groups enable row level security;
create policy a_sel on public.athletes for select using (coach_id = auth.uid());
create policy g_sel on public.athlete_groups for select using (coach_id = auth.uid());

insert into auth.users values ('${COACH}'), ('${OTRO_COACH}');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga'), ('${GRUPO_AJENO}', '${OTRO_COACH}', 'Otro');
insert into public.athletes values ('${ATLETA}', '${COACH}', 'Ana', 'Ruiz');
`;

const INVITACIONES = `
insert into public.alta_invitaciones (codigo, coach_id, grupo_id, caduca_en) values
  ('${VIGENTE}', '${COACH}', '${GRUPO}', now() + interval '10 days'),
  ('${CADUCADO}', '${COACH}', null, now() - interval '1 day'),
  ('${AJENO}', '${OTRO_COACH}', null, now() + interval '10 days');
`;

const DATOS = { version: 1, first_name: "Luis", last_name: "Gómez", email: "luis@example.com" };

function nuevaBase(): Promise<PGlite> {
  return pgliteCon([ESQUEMA, MIGRACION, INVITACIONES]);
}

async function como(db: PGlite, rol: "anon" | "authenticated", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${rol};`);
}

async function enviar(db: PGlite, codigo: string, datos: unknown, consentimiento = true): Promise<string> {
  const r = await db.query<{ r: string }>("select public.enviar_alta($1, $2::jsonb, $3) as r", [
    codigo,
    datos == null ? null : JSON.stringify(datos),
    consentimiento,
  ]);
  return r.rows[0]!.r;
}

async function cuantas(db: PGlite): Promise<number> {
  await db.exec("reset role");
  const r = await db.query<{ n: number }>("select count(*)::int as n from public.altas_pendientes");
  return r.rows[0]!.n;
}

describe("migración 20261020120000_alta_de_atletas", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("genera un código aleatorio de 12 caracteres y caducidad a 30 días", async () => {
    await como(db, "authenticated", COACH);
    const r = await db.query<{ codigo: string; dias: number }>(
      "insert into public.alta_invitaciones default values returning codigo, round(extract(epoch from caduca_en - now()) / 86400)::int as dias",
    );
    expect(r.rows[0]!.codigo).toMatch(/^[0-9a-f]{12}$/);
    expect(r.rows[0]!.dias).toBe(30);
  });

  it("valida el código sin decir de quién es", async () => {
    await como(db, "anon");
    const estado = async (c: string | null) =>
      (await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [c])).rows[0]!.r;
    expect(await estado(VIGENTE)).toBe("vigente");
    expect(await estado(` ${VIGENTE.toUpperCase()} `)).toBe("vigente");
    expect(await estado(CADUCADO)).toBe("caducada");
    expect(await estado("ffffffffffff")).toBe("no_existe");
    expect(await estado("x'; select 1; --")).toBe("no_existe");
    expect(await estado(null)).toBe("no_existe");
  });

  it("el atleta sin sesión no lee ni escribe las tablas, ni llama a la función interna", async () => {
    await como(db, "anon");
    await expect(db.query("select * from public.alta_invitaciones")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from public.altas_pendientes")).rejects.toThrow(/permission denied/);
    await expect(
      db.query(
        `insert into public.altas_pendientes (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en)
         select id, coach_id, '{}', true, now() from public.alta_invitaciones limit 1`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.fn_estado_codigo_alta($1)", [VIGENTE])).rejects.toThrow(/permission denied/);
  });

  it("un código vigente admite el alta, para SU entrenador, y la deja corregir mientras está pendiente", async () => {
    await como(db, "anon");
    expect(await enviar(db, VIGENTE, DATOS)).toBe("enviada");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Luís" })).toBe("enviada");
    expect(await cuantas(db)).toBe(1);
    const [a] = (
      await db.query<{ coach_id: string; nombre: string; consentimiento_salud: boolean; estado: string }>(
        "select coach_id, datos->>'first_name' as nombre, consentimiento_salud, estado from public.altas_pendientes",
      )
    ).rows;
    expect(a).toEqual({ coach_id: COACH, nombre: "Luís", consentimiento_salud: true, estado: "pendiente" });
  });

  it("rechaza sin escribir: caducado, inexistente, sin consentimiento, sin nombre, demasiado grande", async () => {
    await como(db, "anon");
    expect(await enviar(db, CADUCADO, DATOS)).toBe("caducada");
    expect(await enviar(db, "ffffffffffff", DATOS)).toBe("no_existe");
    expect(await enviar(db, VIGENTE, DATOS, false)).toBe("sin_consentimiento");
    expect(await enviar(db, VIGENTE, null)).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, [DATOS])).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "  " })).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, last_name: 3 })).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, notas: "x".repeat(17_000) })).toBe("demasiado_grande");
    expect(await cuantas(db)).toBe(0);
  });

  it("cada entrenador ve solo lo suyo", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await enviar(db, AJENO, { ...DATOS, first_name: "Marta" });

    await como(db, "authenticated", COACH);
    const altas = (await db.query<{ n: string }>("select datos->>'first_name' as n from public.altas_pendientes")).rows;
    expect(altas.map((x) => x.n)).toEqual(["Luis"]);
    const inv = (await db.query<{ codigo: string }>("select codigo from public.alta_invitaciones order by codigo")).rows;
    expect(inv.map((x) => x.codigo)).toEqual([CADUCADO, VIGENTE]);
    // Lo ajeno ni se borra ni se cambia (0 filas tocadas).
    const borradas = await db.query(`delete from public.alta_invitaciones where codigo = '${AJENO}'`);
    expect(borradas.affectedRows).toBe(0);
  });

  it("el entrenador no inventa altas ni reescribe lo que mandó el atleta", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await expect(db.query("update public.altas_pendientes set datos = '{}'")).rejects.toThrow(/permission denied/);
    await expect(
      db.query(
        `insert into public.altas_pendientes (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en)
         select id, coach_id, '{"first_name":"X","last_name":"Y"}', true, now() from public.alta_invitaciones where codigo = '${CADUCADO}'`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("no deja invitaciones en un grupo ajeno ni a nombre de otro", async () => {
    await como(db, "authenticated", COACH);
    await expect(
      db.query(`insert into public.alta_invitaciones (grupo_id) values ('${GRUPO_AJENO}')`),
    ).rejects.toThrow(/row-level security/);
    await expect(
      db.query(`insert into public.alta_invitaciones (coach_id) values ('${OTRO_COACH}')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("crear el atleta usa la invitación: el código muere y el alta no vuelve atrás", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await db.query(`update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}'`);
    const [r] = (
      await db.query<{ usada: boolean; resuelta: boolean }>(
        `select i.usada_en is not null as usada, a.resuelta_en is not null as resuelta
           from public.altas_pendientes a join public.alta_invitaciones i on i.id = a.invitacion_id`,
      )
    ).rows;
    expect(r).toEqual({ usada: true, resuelta: true });
    await expect(db.query("update public.altas_pendientes set estado = 'pendiente'")).rejects.toThrow(/ya resuelta/);

    await como(db, "anon");
    expect((await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [VIGENTE])).rows[0]!.r).toBe("usada");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Otra vez" })).toBe("usada");
  });

  it("no apunta un alta a un atleta de otro entrenador", async () => {
    await como(db, "anon");
    await enviar(db, AJENO, DATOS);
    await como(db, "authenticated", OTRO_COACH);
    await expect(
      db.query(`update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}'`),
    ).rejects.toThrow(/row-level security/);
  });

  it("descartar también usa la invitación", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await db.query("update public.altas_pendientes set estado = 'descartado'");
    await como(db, "anon");
    expect(await enviar(db, VIGENTE, DATOS)).toBe("usada");
  });

  it("es idempotente: aplicarla otra vez no cambia nada", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await db.exec("reset role");
    const antes = (await db.query("select id, codigo, usada_en from public.alta_invitaciones order by codigo")).rows;
    await db.exec(MIGRACION);
    const despues = (await db.query("select id, codigo, usada_en from public.alta_invitaciones order by codigo")).rows;
    expect(despues).toEqual(antes);
    expect(await cuantas(db)).toBe(1);
    const pol = await db.query<{ n: number }>(
      "select count(*)::int as n from pg_policies where tablename in ('alta_invitaciones', 'altas_pendientes')",
    );
    expect(pol.rows[0]!.n).toBe(7);
  });
});
