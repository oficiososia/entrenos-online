// @vitest-environment node
/**
 * LA 50 (20261201230000_nombre_del_formulario.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 41 y la 49:
 *   1. el nombre de cada formulario: Borja nace con el suyo; forma (2–80, sin
 *      saltos); sin nombre, su display_name;
 *   2. la página: `{ nombre }` solo con la dirección encendida (la regla de la
 *      49) y con secreto; apagada, desconocida o sin nombre, null;
 *   3. el enlace personal: el nombre del entrenador de ESA petición, también
 *      con el formulario apagado; ficha mala, null;
 *   4. pegarla dos veces no rompe nada y la copia del entregable es idéntica;
 *   5. la 51: `formulario_publico_del_entrenador` da también el `nombre` del
 *      formulario (el de la tabla, sin caer al display_name) para la guía.
 * El esquema mínimo y la cadena, los de migracion-formulario-por-entrenador.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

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
  "20261129130000_chat_lo_ve_el_entrenador.sql",
  "20261129140000_carreras_mapa_base.sql",
  "20261129150000_d7_revisar.sql",
  "20261129160000_productos_variantes.sql",
  "20261130100000_formulario_sin_correo.sql",
];
const LA_49 = "20261201190000_formulario_por_entrenador.sql";
const LA_50 = "20261201230000_nombre_del_formulario.sql";
const LA_51 = "20261202090000_nombre_en_la_guia.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const OTRO = u(3);
const SIN_ENCARGO = u(4);
const ATLETA = u(5);
const CAT = u(1001);
const HEX64 = /^[0-9a-f]{64}$/;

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

create table public.profiles (id uuid primary key, role text not null, display_name text);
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

insert into public.profiles values ('${BORJA}', 'coach'), ('${OTRO}', 'coach'), ('${SIN_ENCARGO}', 'coach'), ('${ATLETA}', 'athlete');
`;

let db: PGlite;
async function como(uid: string | null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
}
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function sql<T = Record<string, unknown>>(uid: string | null, s: string, params: unknown[] = []): Promise<T[]> {
  await como(uid);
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
async function fallaComoAdmin(s: string): Promise<string> {
  try {
    await admin(s);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

let ipN = 0;
const ip = () => (++ipN).toString(16).padStart(64, "b");
const INFORME = { tipo: "informe_carrera", version: "pc-condiciones-borrador-2026-11-27.1", otorgado: true, texto: "He leído…" };
const NEXO_NO = { tipo: "comunicaciones_entrenador", version: "pc-nexo-borrador-2026-11-30.1", otorgado: false, texto: "Sí, quiero que…" };

async function pedir(slug: string | null, ipHuella = ip()): Promise<Record<string, unknown>> {
  const [r] = await sql<{ r: Record<string, unknown> }>(
    null,
    `select public.informe_publico_pedir(p_secreto => $1, p_ip_huella => $2, p_entrenador_slug => $3, p_catalogo_id => $4,
       p_tramo_edad => $5, p_actualizar_d7 => $6, p_respuestas => $7::jsonb, p_consentimientos => $8::jsonb) as r`,
    ["x", ipHuella, slug, CAT, "18_o_mas", true, JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }), JSON.stringify([INFORME, NEXO_NO])],
  );
  return r!.r;
}
const encendida = async (slug: string, secreto = "x") =>
  (await sql<{ r: boolean }>(null, `select public.informe_publico_entrenador($1, $2) as r`, [secreto, slug]))[0]!.r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await admin(`update private.informes_parametros set valor = 1 where clave = 'formulario_publico_activo'`);
  await db.exec(leer(LA_49));
  await db.exec(leer(LA_50));
  await db.exec(leer(LA_50));
  await db.exec(leer(LA_51));
  await db.exec(leer(LA_51));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  for (const c of [BORJA, OTRO, SIN_ENCARGO]) {
    if (c !== SIN_ENCARGO) await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [c, VERSION_ENCARGO, textoDelEncargo()]);
  }
  await admin(`update public.profiles set display_name = 'Ana del Club' where id = $1`, [OTRO]);
  await admin(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, 'club-otro-2', true), ($2, 'sin-encargo', true)`, [OTRO, SIN_ENCARGO]);
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia')`);
}, 90_000);

const formulario = async (slug: string, secreto = "x") =>
  (await sql<{ r: unknown }>(null, `select public.informe_publico_formulario($1, $2) as r`, [secreto, slug]))[0]!.r;
const deLaFicha = async (ficha: string | null, secreto = "x") =>
  (await sql<{ r: string | null }>(null, `select public.peticion_informe_entrenador($1, $2) as r`, [secreto, ficha]))[0]!.r;

describe("1 · el nombre de cada formulario", () => {
  it("Borja nace con «Borja Langarica Gines» (una sola vez aunque se pegue dos veces)", async () => {
    expect(await admin(`select slug, nombre from public.formularios_publicos where coach_id = $1`, [BORJA])).toEqual([{ slug: "borja", nombre: "Borja Langarica Gines" }]);
  });

  it("2–80 caracteres y sin saltos de línea", async () => {
    // En SQL con E'…': «\n» y «\t» son el salto y el tabulador de verdad.
    for (const malo of ["B", " ", "a".repeat(81), "Borja\\nOtro", "Borja\\tX"]) {
      expect(await fallaComoAdmin(`update public.formularios_publicos set nombre = E'${malo}' where slug = 'club-otro-2'`), malo).toMatch(/formularios_publicos_nombre_forma/);
    }
  });

  it("nadie con sesión la escribe", async () => {
    expect(await falla(OTRO, `update public.formularios_publicos set nombre = 'Yo' where slug = 'club-otro-2'`)).toMatch(/permission denied/);
  });
});

describe("2 · la página del formulario", () => {
  it("la del proxy (boolean, la 49) no cambia", async () => {
    expect(await encendida("borja")).toBe(true);
    expect(await encendida("no-existe")).toBe(false);
  });

  it("encendida: su nombre; sin nombre propio, su display_name", async () => {
    expect(await formulario("borja")).toEqual({ nombre: "Borja Langarica Gines" });
    expect(await formulario("club-otro-2")).toEqual({ nombre: "Ana del Club" });
  });

  it("apagada, desconocida o sin encargo: null; sin secreto, error", async () => {
    expect(await formulario("no-existe")).toBeNull();
    expect(await formulario("sin-encargo")).toBeNull();
    await admin(`update public.formularios_publicos set activo = false where slug = 'club-otro-2'`);
    expect(await formulario("club-otro-2")).toBeNull();
    await admin(`update public.formularios_publicos set activo = true where slug = 'club-otro-2'`);
    expect(await falla(null, `select public.informe_publico_formulario('mal', 'borja')`)).toMatch(/secreto no válido/);
  });

  it("encendida pero sin ningún nombre: null (404, no un formulario sin responsable)", async () => {
    await admin(`update public.profiles set display_name = null where id = $1`, [OTRO]);
    expect(await formulario("club-otro-2")).toBeNull();
    await admin(`update public.profiles set display_name = 'Ana del Club' where id = $1`, [OTRO]);
  });
});

describe("3 · el enlace personal", () => {
  it("el nombre del entrenador de ESA petición, también con su formulario apagado", async () => {
    const r = await pedir("club-otro-2");
    expect(r.resultado).toBe("ok");
    const ficha = String(r.ficha);
    expect(ficha).toMatch(HEX64);
    expect(await deLaFicha(ficha)).toBe("Ana del Club");
    await admin(`update public.formularios_publicos set nombre = 'Ana Pérez Ruiz', activo = false where slug = 'club-otro-2'`);
    expect(await deLaFicha(ficha)).toBe("Ana Pérez Ruiz");
  });

  it("ficha mala o desconocida: null; sin secreto, error", async () => {
    expect(await deLaFicha("zz")).toBeNull();
    expect(await deLaFicha(null)).toBeNull();
    expect(await deLaFicha("a".repeat(64))).toBeNull();
    expect(await falla(null, `select public.peticion_informe_entrenador('mal', $1)`, ["a".repeat(64)])).toMatch(/secreto no válido/);
  });
});

describe("4 · la copia y la forma", () => {
  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop` ni `delete`", () => {
    expect(readFileSync(path.join(ENTREGABLES, "50-nombre-del-formulario.sql"), "utf8")).toBe(leer(LA_50));
    const sinComentarios = leer(LA_50).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
  });
});

describe("5 · la 51: el nombre del formulario para la guía", () => {
  const delEntrenador = async (uid: string | null, coach: string | null) =>
    (await sql<{ r: unknown }>(uid, `select public.formulario_publico_del_entrenador($1::uuid) as r`, [coach]))[0]!.r;

  it("con la clave de servicio, la de cualquiera: { slug, encendido, nombre }", async () => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role service_role;`);
    expect((await db.query<{ r: unknown }>(`select public.formulario_publico_del_entrenador($1::uuid) as r`, [BORJA])).rows[0]!.r).toEqual({ slug: "borja", encendido: true, nombre: "Borja Langarica Gines" });
  });

  it("sin nombre propio: nombre null (la caída al perfil la hace la app); sin fila, null", async () => {
    await admin(`update public.formularios_publicos set nombre = null where slug = 'club-otro-2'`);
    expect(await delEntrenador(OTRO, OTRO)).toEqual({ slug: "club-otro-2", encendido: false, nombre: null });
    expect(await delEntrenador(ATLETA, ATLETA)).toBeNull();
  });

  it("con sesión, solo la suya", async () => {
    expect(await falla(OTRO, `select public.formulario_publico_del_entrenador($1::uuid)`, [BORJA])).toMatch(/no_es_tuyo/);
  });

  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop` ni `delete`", () => {
    expect(readFileSync(path.join(ENTREGABLES, "51-nombre-en-la-guia.sql"), "utf8")).toBe(leer(LA_51));
    const sinComentarios = leer(LA_51).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
  });
});
