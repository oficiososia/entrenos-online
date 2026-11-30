// @vitest-environment node
/**
 * LA 43 (20261130120000_cifras_64kb.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 39 y la 42 (30-nov, la v4 de Carla no cabía):
 *   1. el CHECK de `cifras` de la versión y de la fila pasa a 64 KB (uno por
 *      tabla, con su nombre de siempre) y pegarla dos veces no rompe nada;
 *   2. unas `cifras` de 20 KB entran en la versión y en la fila; de más de
 *      64 KB, no (el mismo CHECK);
 *   3. el tope del servidor (`TOPES_DE_LA_VERSION.cifras`) es el del SQL;
 *   4. la copia del entregable es idéntica y solo toca esos dos CHECK.
 *
 * El esquema mínimo, el de migracion-generacion-colgada.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

import { bytesComoLaBase, columnaQueNoCabe, TOPES_DE_LA_VERSION } from "./motor/servidor";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const leer = (f: string) => readFileSync(path.join(DIR, f), "utf8");
const CADENA = [
  "20261127100000_preparar_carrera.sql",
  "20261127110000_preparar_carrera_a_mano.sql",
  "20261128100000_entorno_y_logistica.sql",
  "20261128120000_chat_carrera.sql",
  "20261128130000_chat_carrera_a_mano.sql",
  "20261128140000_seguridad_formulario.sql",
  "20261128150000_chat_por_ficha.sql",
  "20261128160000_motor_unico.sql",
  "20261128170000_motor_unico_a_mano.sql",
  "20261128180000_seguridad_motor_unico.sql",
  "20261128190000_seguridad_fase2.sql",
  "20261128200000_d7_contexto.sql",
  "20261128210000_ciclo_arreglos.sql",
  "20261129100000_motor_rol_prueba.sql",
  "20261129120000_productos_nutricion.sql",
  "20261129150000_d7_revisar.sql",
];
const LA_42 = "20261130110000_generacion_colgada.sql";
const LA_43 = "20261130120000_cifras_64kb.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(3);
const U_ANA = u(11);
const A_ANA = u(21);
const CAT = u(1001);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_secret is null or p_secret <> 'x' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles (id uuid primary key, role text not null);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid, is_test boolean not null default false);
create table public.carreras (id uuid primary key default gen_random_uuid(), coach_id uuid not null, nombre text, fecha date not null);
create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid, alta_id uuid, coach_id uuid,
  tipo text not null, version text not null, otorgado boolean not null, texto text,
  origen text not null, user_id uuid, en timestamptz not null default clock_timestamp(), bloqueada_en timestamptz
);
create table public.carrera_de (user_id uuid, carrera_id uuid);

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
create function public.fn_mis_carreras() returns setof uuid language sql stable security definer set search_path = public as $$
  select carrera_id from carrera_de where user_id = (select auth.uid());
$$;
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;
create function public.fn_es_entrenador() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin', 'prueba'));
$$;
revoke all on function public.fn_es_entrenador() from public, anon;
grant execute on function public.fn_es_entrenador() to authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO}', 'coach');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false);
`;

let db: PGlite;
let ANA: string;

async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await admin(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

/** Unas `cifras` de unos `kb` KB (como las mide el CHECK). */
const cifrasDe = (kb: number) => ({ plan: { tomas: "x".repeat(kb * 1024 - 40) }, avisos: [] });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await db.exec(leer(LA_42));
  // Pegarla dos veces.
  await db.exec(leer(LA_43));
  await db.exec(leer(LA_43));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${COACH}', false); set role authenticated;`);
  await db.query(`select public.encargo_aceptar($1, $2)`, [VERSION_ENCARGO, textoDelEncargo()]);
  const [f] = (await db.query<{ r: string }>(`select public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, $3) as r`, [JSON.stringify({ tipo: "atleta", athlete_id: A_ANA }), CAT, true])).rows;
  ANA = f!.r;
}, 60_000);

describe("1 · el CHECK de `cifras` es de 64 KB en la versión y en la fila", () => {
  it.each(["informes_carrera_versiones", "informes_carrera"])("%s: uno solo, con su nombre, a 65536", async (tabla) => {
    const filas = await admin<{ conname: string; def: string }>(
      `select c.conname, pg_get_constraintdef(c.oid) as def from pg_constraint c
        where c.conrelid = ('public.' || $1)::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%cifras%'`,
      [tabla],
    );
    expect(filas.map((f) => f.conname)).toEqual([`${tabla}_cifras_check`]);
    expect(filas[0]!.def).toContain("65536");
    expect(filas[0]!.def).not.toContain("16384");
  });
});

describe("2 · lo que cabe", () => {
  it("20 KB entran en la versión y en la fila; más de 64 KB, no", async () => {
    const veinte = cifrasDe(20);
    expect(bytesComoLaBase(veinte)).toBeGreaterThan(16_384);
    await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, cifras) values ($1, 1, 'solicitud', 'borrador', $2::jsonb)`, [ANA, JSON.stringify(veinte)]);
    const [v] = await admin<{ b: number }>(`select octet_length(cifras::text) as b from public.informes_carrera_versiones where informe_id = $1 and n = 1`, [ANA]);
    expect(v!.b).toBe(bytesComoLaBase(veinte));
    await admin(`update public.informes_carrera set cifras = $2::jsonb where id = $1`, [ANA, JSON.stringify(veinte)]);

    const grande = cifrasDe(65);
    expect(bytesComoLaBase(grande)).toBeGreaterThan(65_536);
    expect(await falla(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, cifras) values ($1, 2, 'solicitud', 'borrador', $2::jsonb)`, [ANA, JSON.stringify(grande)])).toMatch(
      /informes_carrera_versiones_cifras_check/,
    );
    expect(await falla(`update public.informes_carrera set cifras = $2::jsonb where id = $1`, [ANA, JSON.stringify(grande)])).toMatch(/informes_carrera_cifras_check/);
    // Sigue sin dejar algo que no sea un objeto.
    expect(await falla(`update public.informes_carrera set cifras = '[]'::jsonb where id = $1`, [ANA])).toMatch(/informes_carrera_cifras_check/);
  });
});

describe("3 · el servidor mide con el mismo tope", () => {
  it("TOPES_DE_LA_VERSION.cifras = el del SQL; 20 KB caben, 65 KB no", () => {
    const sql = leer(LA_43);
    const vistos = [...sql.matchAll(/octet_length\(cifras::text\) <= (\d+)/g)].map((m) => Number(m[1]));
    expect(vistos).toEqual([65_536, 65_536]);
    expect(TOPES_DE_LA_VERSION.cifras).toBe(65_536);
    expect(columnaQueNoCabe({ cifras: cifrasDe(20) })).toBeNull();
    expect(columnaQueNoCabe({ cifras: cifrasDe(65) })).toMatch(/^demasiado_grande:cifras:\d+:65536$/);
  });
});

describe("4 · la copia del entregable", () => {
  it("43-cifras-64kb.sql es idéntica a la migración y solo cambia esos dos CHECK", () => {
    const sql = leer(LA_43);
    expect(readFileSync(path.join(ENTREGABLES, "43-cifras-64kb.sql"), "utf8")).toBe(sql);
    const sinComentarios = sql.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\s+(table|column|function)\b|\bcreate\b|\bgrant\b|\brevoke\b|\bupdate\b|\binsert\b/i);
    const drops = [...sinComentarios.matchAll(/drop constraint if exists (\w+)/g)].map((m) => m[1]);
    expect(drops).toEqual(["informes_carrera_versiones_cifras_check", "informes_carrera_cifras_check"]);
  });
});
