// @vitest-environment node
/**
 * LA 47 (20261201220000_prevision.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 41:
 *   1. la tabla: solo el entrenador dueño la lee; nadie escribe con sesión;
 *   2. el cron (secreto): lista los entregados de la ventana con su última
 *      foto, guarda (sustituye la pendiente, exige la versión entregada),
 *      caduca las de carreras pasadas; sin secreto, nada;
 *   3. el entrenador decide (aprobada · en_revision · descartada) con sus
 *      transiciones; otro entrenador, el atleta o `anon`, no; al decidir, la
 *      foto suelta su estructura;
 *   4. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { RPC_PREVISION, TABLA_PREVISIONES } from "./modelo";

const DIR = path.resolve(__dirname, "../../../supabase/migrations");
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
  "20261129130000_chat_lo_ve_el_entrenador.sql",
  "20261129140000_carreras_mapa_base.sql",
  "20261129150000_d7_revisar.sql",
  "20261129160000_productos_variantes.sql",
  "20261130100000_formulario_sin_correo.sql",
];
const LA_47 = "20261201220000_prevision.sql";
const ENTREGABLE = path.resolve(__dirname, "../../../docs/entregables/aplicar-en-supabase/47-prevision.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(3);
const U_ANA = u(11);
const A_ANA = u(21);
const CAT = u(1001);
const INF = u(2001);
const LEJOS = u(2002);
const PEND = u(2003);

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

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO}', 'coach'), ('${U_ANA}', 'athlete');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false);
`;

let db: PGlite;
async function sql<T = Record<string, unknown>>(uid: string | null, s: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  return (await db.query<T>(s, params)).rows;
}
async function admin<T = Record<string, unknown>>(s: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(s, params)).rows;
}
async function falla(uid: string | null, s: string, params: unknown[] = []): Promise<string> {
  try {
    await sql(uid, s, params);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

const CONTENIDO = (resto: Record<string, unknown> = {}) =>
  JSON.stringify({
    fecha_carrera: "2026-12-06",
    dias_antes: 2,
    clima: { origen: "prevision", aire_max_c: 18 },
    estructura: { entradas: { respuestas: {} }, entradas_ia: {}, cifras: { avisos: [] }, secciones: [], reglas_version: "r1", motor_version: "m1" },
    cambios: { clima: "prevision", carrera_cambio: false },
    conflictos: [],
    resumen: { tipo: "solo_tiempo", filas: [], consejos: [], motivos: [] },
    tipo: "solo_tiempo",
    consultado_at: "2026-12-04T05:45:00Z",
    ...resto,
  });
const GUARDAR = `select public.${RPC_PREVISION.guardar}($1, $2, $3, $4::jsonb) as r`;
const LISTAR = `select * from public.${RPC_PREVISION.paraPrevision}($1, $2::date, $3::date, 50)`;
const DECIDIR = `select public.${RPC_PREVISION.decidir}($1, $2, $3) as r`;
const CADUCAR = `select public.${RPC_PREVISION.caducar}($1, $2::date) as r`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_47));
  await db.exec(leer(LA_47));
  // Lo entregado (v1) de Ana, otro de una carrera lejana y uno sin entregar (una carrera del catálogo cada uno).
  for (const [id, cat, fecha, estado] of [
    [INF, CAT, "2026-12-06", "listo"],
    [LEJOS, u(1002), "2027-03-01", "listo"],
    [PEND, u(1003), "2026-12-05", "pendiente"],
  ] as const) {
    await admin(
      `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
       values ($1::uuid, 'maraton-' || right($3, 4), 2026, 'Maratón', 'run', 'marathon', $2, 'confirmada_oficial', true, '{}')`,
      [cat, fecha, cat],
    );
    await admin(
      `insert into public.informes_carrera (id, athlete_id, coach_id, tipo, catalogo_id, fecha_carrera, version, estado, entradas)
       values ($1, $2, $3, 'personal', $4, $5, 1, $6, '{"respuestas":{}}'::jsonb)`,
      [id, A_ANA, COACH, cat, fecha, estado],
    );
  }
  await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado) values ($1, 1, 'solicitud', 'generando')`, [INF]);
}, 90_000);

describe("1 · el cron lista y guarda (con secreto)", () => {
  it("lista los ENTREGADOS de la ventana, con la última foto (aún ninguna)", async () => {
    const filas = await sql<{ id: string; version: number; fecha_carrera: string; ultima: unknown }>(null, LISTAR, ["x", "2026-12-04", "2026-12-06"]);
    expect(filas.map((f) => f.id)).toEqual([INF]);
    expect(filas[0]).toMatchObject({ version: 1, ultima: null });
  });

  it("sin secreto, o con una ventana absurda, nada", async () => {
    expect(await falla(null, LISTAR, ["mal", "2026-12-04", "2026-12-06"])).toMatch(/secreto no válido/);
    expect(await falla(null, LISTAR, ["x", "2026-12-06", "2026-12-04"])).toMatch(/valor_no_valido/);
    expect(await falla(null, GUARDAR, ["mal", INF, 1, CONTENIDO()])).toMatch(/secreto no válido/);
  });

  it("guarda la foto; contra una versión que ya no es la entregada, o un informe sin entregar, no", async () => {
    const id = (await sql<{ r: string }>(null, GUARDAR, ["x", INF, 1, CONTENIDO()]))[0]!.r;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await falla(null, GUARDAR, ["x", INF, 2, CONTENIDO()])).toMatch(/informe_prevision_guardar: version_vieja/);
    expect(await falla(null, GUARDAR, ["x", PEND, 1, CONTENIDO()])).toMatch(/informe_prevision_guardar: no_listo/);
  });

  it("un contenido mal formado, no", async () => {
    for (const malo of [CONTENIDO({ tipo: "otro" }), CONTENIDO({ dias_antes: 5 }), CONTENIDO({ estructura: { entradas: {} } }), CONTENIDO({ fecha_carrera: "mañana" }), CONTENIDO({ conflictos: {} }), "[]"]) {
      expect(await falla(null, GUARDAR, ["x", INF, 1, malo])).toMatch(/contenido_no_valido/);
    }
  });

  it("la de mañana SUSTITUYE la pendiente (una pendiente por informe) y suelta su estructura", async () => {
    await sql(null, GUARDAR, ["x", INF, 1, CONTENIDO({ dias_antes: 1, tipo: "cambia_consejo" })]);
    const fotos = await admin<{ estado: string; estructura: Record<string, unknown>; dias_antes: number }>(`select estado, estructura, dias_antes from public.${TABLA_PREVISIONES} where informe_id = $1 order by creada_at, dias_antes desc`, [INF]);
    expect(fotos.map((f) => f.estado).sort()).toEqual(["pendiente", "sustituida"]);
    expect(fotos.find((f) => f.estado === "sustituida")!.estructura).toEqual({});
    const [f] = await sql<{ ultima: { estado: string; tipo: string } }>(null, LISTAR, ["x", "2026-12-04", "2026-12-06"]);
    expect(f!.ultima).toMatchObject({ estado: "pendiente", tipo: "cambia_consejo" });
  });
});

describe("2 · quién la ve", () => {
  it("el entrenador dueño, sí; otro entrenador, el atleta y `anon`, no; nadie escribe con sesión", async () => {
    expect((await sql(COACH, `select id from public.${TABLA_PREVISIONES} where informe_id = $1`, [INF])).length).toBe(2);
    expect(await sql(OTRO, `select id from public.${TABLA_PREVISIONES}`)).toEqual([]);
    expect(await sql(U_ANA, `select id from public.${TABLA_PREVISIONES}`)).toEqual([]);
    expect(await falla(null, `select id from public.${TABLA_PREVISIONES}`)).toMatch(/permission denied/);
    expect(await falla(COACH, `update public.${TABLA_PREVISIONES} set estado = 'aprobada'`)).toMatch(/permission denied/);
    expect(await falla(COACH, `insert into public.${TABLA_PREVISIONES} (informe_id) values ($1)`, [INF])).toMatch(/permission denied/);
  });
});

describe("3 · el entrenador decide", () => {
  const pendiente = async () => (await admin<{ id: string }>(`select id from public.${TABLA_PREVISIONES} where informe_id = $1 and estado = 'pendiente'`, [INF]))[0]!.id;

  it("otro entrenador, el atleta o sin sesión, no", async () => {
    const id = await pendiente();
    expect(await falla(OTRO, DECIDIR, [id, "descartada", null])).toMatch(/informe_prevision_decidir: no_es_tuyo/);
    expect(await falla(U_ANA, DECIDIR, [id, "descartada", null])).toMatch(/no_es_tuyo/);
    expect(await falla(null, DECIDIR, [id, "descartada", null])).toMatch(/permission denied/);
  });

  it("aprobada o en revisión, con una versión de ESE informe posterior a la base", async () => {
    const id = await pendiente();
    expect(await falla(COACH, DECIDIR, [id, "aprobada", null])).toMatch(/version_no_valida/);
    expect(await falla(COACH, DECIDIR, [id, "aprobada", 1])).toMatch(/version_no_valida/);
    expect(await falla(COACH, DECIDIR, [id, "aprobada", 7])).toMatch(/version_no_valida/);
    expect(await falla(COACH, DECIDIR, [id, "rara", null])).toMatch(/valor_no_valido/);
    await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado) values ($1, 2, 'regenerar', 'generando')`, [INF]);
    expect((await sql<{ r: boolean }>(COACH, DECIDIR, [id, "en_revision", 2]))[0]!.r).toBe(true);
    const [f] = await admin<{ estado: string; version_n: number; estructura: unknown; decidida_por: string }>(`select estado, version_n, estructura, decidida_por from public.${TABLA_PREVISIONES} where id = $1`, [id]);
    expect(f).toEqual({ estado: "en_revision", version_n: 2, estructura: {}, decidida_por: COACH });
  });

  it("de en revisión a aprobada; después, ya no cambia", async () => {
    const [{ id }] = (await admin<{ id: string }>(`select id from public.${TABLA_PREVISIONES} where informe_id = $1 and estado = 'en_revision'`, [INF])) as [{ id: string }];
    expect(await falla(COACH, DECIDIR, [id, "en_revision", 2])).toMatch(/transicion_no_valida/);
    expect((await sql<{ r: boolean }>(COACH, DECIDIR, [id, "aprobada", 2]))[0]!.r).toBe(true);
    expect(await falla(COACH, DECIDIR, [id, "descartada", null])).toMatch(/transicion_no_valida/);
  });
});

describe("4 · caducar", () => {
  it("las pendientes de carreras pasadas, caducadas y sin estructura; con secreto", async () => {
    await sql(null, GUARDAR, ["x", INF, 1, CONTENIDO()]);
    expect(await falla(null, CADUCAR, ["mal", "2026-12-07"])).toMatch(/secreto no válido/);
    expect((await sql<{ r: number }>(null, CADUCAR, ["x", "2026-12-06"]))[0]!.r).toBe(0);
    expect((await sql<{ r: number }>(null, CADUCAR, ["x", "2026-12-07"]))[0]!.r).toBe(1);
    const [f] = await admin<{ estado: string; estructura: unknown }>(`select estado, estructura from public.${TABLA_PREVISIONES} where informe_id = $1 order by creada_at desc limit 1`, [INF]);
    expect(f).toEqual({ estado: "caducada", estructura: {} });
  });
});

describe("5 · la copia del entregable", () => {
  it("47-prevision.sql es idéntica a la migración y no borra ni altera tablas ajenas", () => {
    const s = leer(LA_47);
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(s);
    const sinComentarios = s.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b|\bdelete\s+from\b|\btruncate\b/i);
    // El único `alter table` es el de su propia tabla (la RLS).
    expect(sinComentarios.match(/\balter\s+table\s+[a-z_.]+/gi)).toEqual(["alter table public.informes_carrera_previsiones"]);
  });
});
