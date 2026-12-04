// @vitest-environment node
/**
 * BATERÍA DE SEGURIDAD DE BASE DE DATOS · «Preparar carrera» · migraciones 44–55 (3-dic-2026).
 * SOLO INFORME: no toca producto ni migraciones, no hace commit, no toca producción.
 * Todo corre en PGlite, en proceso, con la cadena REAL 24 → 55 cargada en orden de nombre de fichero.
 *
 * Cada `it` afirma el comportamiento SEGURO/esperado: un test que FALLA = un hallazgo.
 * Arreglados el 3-dic y movidos junto a su migración: BD-46b y BD-38b (lib/preparacion-carrera/
 * migracion-entrega-con-retraso.test.ts). Los bajos sin arreglar van con `it.fails`.
 *
 *   npx vitest run --config tests/seguridad/vitest.config.ts tests/seguridad/bd-preparar-carrera-44-55.test.ts
 *
 * STUBS (esquema mínimo; ver ESQUEMA): roles anon/authenticated/service_role, auth.uid() por
 * `request.jwt.claim.sub`, profiles/athletes/carreras/consentimientos/carrera_de, las `fn_*` de
 * identidad (copias de las reales) y `private.assert_webhook_secret` con un secreto fijo POR NOMBRE
 * (`preparar_carrera` = 'x', `rgpd_purga` = 'r', cualquier otro nombre = nunca vale).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const leer = (f: string) => readFileSync(path.join(DIR, f), "utf8");

/** La cadena entera en orden de nombre de fichero (lo que aplica Supabase), con 44–55 dentro. */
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
  "20261130110000_generacion_colgada.sql",
  "20261130120000_cifras_64kb.sql",
  "20261201100000_correo_lo_envia_el_entrenador.sql", // 44
  "20261201145000_animadores.sql", // 45
  "20261201190000_formulario_por_entrenador.sql", // 49
  "20261201200000_hotel.sql", // 46
  "20261201220000_prevision.sql", // 47
  "20261201230000_nombre_del_formulario.sql", // 50
  "20261202090000_nombre_en_la_guia.sql", // 51
  "20261202120000_generar_al_recibir.sql", // 52
  "20261203090000_alimentos_de_referencia.sql", // 53
  "20261203100000_bibliotecas_de_hidratos.sql", // 54
  "20261203120000_entrega_con_retraso.sql", // 55
  "20261204110000_bateria_bajas.sql", // 57 (la 56, guías públicas, fuera: a medio hacer)
];
const EN_ALCANCE = CADENA.slice(22); // 44 … 55 y 57

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH_A = u(11);
const COACH_B = u(12);
const COACH_C = u(13); // con formulario pero SIN encargo
const COACH_D = u(14); // con formulario activo = false
const ATLETA_U = u(21); // atleta de A (user_id)
const ATLETA_B_U = u(22); // atleta de B
const SUELTO = u(23); // rol athlete, sin entrenador (su fila de athletes se apunta a sí mismo)
const ATL_FORM = u(24); // rol athlete con una fila de formularios_publicos metida por service_role
const PRUEBA = u(31); // rol 'prueba'
const PRUEBA_FORM = u(32); // rol 'prueba' con formulario
const ATL_A = u(121);
const ATL_B = u(122);
const ATL_S = u(123);
const CAT = u(1001);
const SLUG = "borja-a";
const SLUG_B = "ana-b";
const NADIE = u(9999);
const MAL = "mal";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
declare v_ok text := (case p_name when 'preparar_carrera' then 'x' when 'rgpd_purga' then 'r' else '__nunca__' end);
begin
  if p_secret is null or p_secret <> v_ok then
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

insert into public.profiles values
  ('${COACH_A}', 'coach', 'Borja A'), ('${COACH_B}', 'coach', 'Ana B'), ('${COACH_C}', 'coach', 'Sin Encargo'), ('${COACH_D}', 'coach', 'Apagado'),
  ('${ATLETA_U}', 'athlete', null), ('${ATLETA_B_U}', 'athlete', null), ('${SUELTO}', 'athlete', null), ('${ATL_FORM}', 'athlete', 'Atleta con form'),
  ('${PRUEBA}', 'prueba', 'Prueba'), ('${PRUEBA_FORM}', 'prueba', 'Prueba con form');
insert into public.athletes (id, coach_id, user_id) values
  ('${ATL_A}', '${COACH_A}', '${ATLETA_U}'), ('${ATL_B}', '${COACH_B}', '${ATLETA_B_U}'), ('${ATL_S}', '${SUELTO}', '${SUELTO}');
`;

/* ───────────────────────── arnés ───────────────────────── */

let db: PGlite;
/** null = anon (sin jwt) · "service" = service_role · uuid = authenticated con ese sub. */
type P = string | null;
const SERVICE = "service";

async function poner(p: P) {
  const sub = p && p !== SERVICE ? p : "";
  const rol = p === SERVICE ? "service_role" : p ? "authenticated" : "anon";
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role ${rol};`);
}
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function q<T = Record<string, unknown>>(p: P, sql: string, params: unknown[] = []): Promise<T[]> {
  await poner(p);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role;`);
  }
}
async function rpc<T = unknown>(p: P, expr: string, params: unknown[] = []): Promise<T> {
  return (await q<{ r: T }>(p, `select ${expr} as r`, params))[0]!.r;
}
type Fallo = { code: string; msg: string };
/** null = no falló; si no, { code, msg }. */
async function intenta(p: P, sql: string, params: unknown[] = []): Promise<Fallo | null> {
  try {
    await q(p, sql, params);
    return null;
  } catch (e) {
    const x = e as { message: string; code?: string };
    return { code: x.code ?? "?", msg: x.message };
  }
}
async function fallaRpc(p: P, expr: string, params: unknown[] = []): Promise<Fallo | null> {
  return intenta(p, `select ${expr} as r`, params);
}
async function adminFalla(sql: string, params: unknown[] = []): Promise<Fallo | null> {
  try {
    await admin(sql, params);
    return null;
  } catch (e) {
    const x = e as { message: string; code?: string };
    return { code: x.code ?? "?", msg: x.message };
  }
}
const ver42501 = (f: Fallo | null) => (f ? f.code : "NO FALLÓ");

let ipN = 0;
const ip = () => (++ipN).toString(16).padStart(64, "c");
let mailN = 0;
const correo = () => `buzon${++mailN}@ejemplo.es`;

const CASILLA_NORMAL = { tipo: "informe_carrera", version: "pc-condiciones-borrador-2026-12-01.1", otorgado: true, texto: "He leído…" };
const CASILLA_AUTO = { tipo: "informe_carrera", version: "pc-cond-auto-borrador-2026-12-02.1", otorgado: true, texto: "He leído…" };
const NEXO_NO = { tipo: "comunicaciones_entrenador", version: "pc-nexo-borrador-2026-11-30.1", otorgado: false, texto: "Sí, quiero que…" };
const NEXO_SI = { ...NEXO_NO, otorgado: true };
const RESP_OK = { objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" };

type OpcPedir = {
  slug?: string | null;
  huella?: string | null;
  tramo?: string;
  respuestas?: unknown;
  consentimientos?: unknown;
  email?: string | null;
  aviso?: boolean;
  catalogo?: string;
  d7?: boolean | null;
  secreto?: string | null;
};
/** informe_publico_pedir en bruto (sin afirmar nada). */
async function pedirRaw(o: OpcPedir = {}): Promise<Record<string, unknown>> {
  const tramo = o.tramo ?? "18_o_mas";
  const casillas = o.consentimientos !== undefined ? o.consentimientos : (tramo === "18_o_mas" ? [CASILLA_AUTO, NEXO_NO] : [CASILLA_AUTO]);
  return rpc<Record<string, unknown>>(
    null,
    `public.informe_publico_pedir(p_secreto => $1, p_ip_huella => $2, p_entrenador_slug => $3, p_catalogo_id => $4,
       p_tramo_edad => $5, p_actualizar_d7 => $6, p_respuestas => $7::jsonb, p_consentimientos => $8::jsonb,
       p_email => $9, p_aviso_por_correo => $10)`,
    [
      o.secreto === undefined ? "x" : o.secreto,
      o.huella === undefined ? ip() : o.huella,
      o.slug === undefined ? SLUG : o.slug,
      o.catalogo ?? CAT,
      tramo,
      o.d7 === undefined ? true : o.d7,
      JSON.stringify(o.respuestas ?? RESP_OK),
      JSON.stringify(casillas),
      o.email ?? null,
      o.aviso ?? false,
    ],
  );
}
/** Una petición válida; devuelve { informe, ficha, peticion }. */
async function pedir(o: OpcPedir = {}): Promise<{ informe: string; ficha: string; peticion: string }> {
  const r = await pedirRaw(o);
  expect(r.resultado, JSON.stringify(r)).toBe("ok");
  return { informe: String(r.informe_id), ficha: String(r.ficha), peticion: String(r.peticion_id) };
}

const abrir = (id: string, secreto: string | null = "x") => rpc<Record<string, unknown>>(null, `public.informe_auto_abrir($1, $2)`, [secreto, id]);
const interruptor = (uid: string, activar: boolean | null) => rpc<Record<string, unknown> | null>(uid, `public.formulario_publico_entregar_al_recibir($1)`, [activar]);

const SECCIONES = [{ clave: "resumen", titulo: "Resumen", texto: "Para unas 4 h de prueba.", origen: "ia", visible: true, fuentes: [] }];
const CONTENIDO = { estado: "borrador", entradas: { respuestas: { objetivo: "terminar" } }, cifras: { plan: {} }, secciones: SECCIONES, clima_origen: "tipico", reglas_version: "r-1", motor_version: "pc-motor-1.0" };
const FINAL = { entradas: CONTENIDO.entradas, entradas_ia: null, cifras: CONTENIDO.cifras, secciones: SECCIONES };
const HASH = "b".repeat(64);

const guardar = (id: string, n = 1, contenido: unknown = CONTENIDO) =>
  rpc(null, `public.informe_version_guardar($1, $2, $3, $4::jsonb)`, ["x", id, n, JSON.stringify(contenido)]);
const entregar = (id: string, final: unknown = FINAL, secreto: string | null = "x", n = 1) =>
  rpc<Record<string, unknown>>(null, `public.informe_auto_entregar($1, $2, $3, $4::jsonb, $5)`, [secreto, id, n, JSON.stringify(final), HASH]);
const verFicha = async (ficha: string) => (await rpc<{ informe: Record<string, unknown> | null } | null>(null, `public.peticion_informe_ver($1, $2)`, ["x", ficha]));
const hoy = async (coach = COACH_A) => (await admin<{ n: number }>(`select private.informe_automaticas_hoy($1) as n`, [coach]))[0]!.n;

/** Enciende «generar y entregar al recibir» de A (con su sesión) y deja el retraso a 0 (al momento). */
async function encenderA() {
  await interruptor(COACH_A, true);
}
/** Una petición pública de A ya abierta (versión 1 automática `generando`) y guardada (borrador). */
async function abierta(o: OpcPedir = {}) {
  const p = await pedir(o);
  const r = await abrir(p.informe);
  expect(r.resultado, JSON.stringify(r)).toBe("ok");
  await guardar(p.informe);
  return p;
}
/** Programada: retraso 120, abierta, guardada y entregada → { resultado: 'programada' }. */
async function programada(o: OpcPedir = {}) {
  await admin(`update private.informes_parametros set valor = 120 where clave = 'retraso_entrega_automatica_min'`);
  await encenderA();
  const p = await abierta(o);
  const r = await entregar(p.informe);
  expect(r.resultado, JSON.stringify(r)).toBe("programada");
  return p;
}
/** Simula que ya es la hora de entregarla. */
const vencer = (informe: string) =>
  admin(`update public.informes_carrera_versiones set entregar_a = now() - interval '1 minute' where informe_id = $1 and entregar_a is not null`, [informe]);
const estadoDe = async (informe: string) =>
  (await admin<{ estado: string; version: number; entregar_a: string | null; vestado: string }>(
    `select i.estado, i.version, x.entregar_a, x.estado as vestado from public.informes_carrera i
       left join public.informes_carrera_versiones x on x.informe_id = i.id and x.n = 1 where i.id = $1`,
    [informe],
  ))[0]!;
const entregasAuto = async (informe: string) =>
  Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_entregas where informe_id = $1 and motivo = 'entrega_automatica'`, [informe]))[0]!.n);

const TABLAS_CONTEO = [
  "public.peticiones_informe",
  "public.informes_carrera",
  "public.informes_carrera_versiones",
  "public.informes_carrera_entregas",
  "public.informes_carrera_enmiendas",
  "public.consentimientos",
  "public.destinatarios_comerciales",
  "public.informes_carrera_animadores",
  "public.informes_carrera_previsiones",
  "public.bibliotecas_de_hidratos",
  "private.preparar_envios",
  "private.exclusiones_comerciales",
  "private.informes_avisos_listo",
];
/** Conteo de filas de todo lo que estas RPC podrían tocar (+ la suma de los contadores). */
async function conteos(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of TABLAS_CONTEO) out[t] = Number((await admin<{ n: string }>(`select count(*) as n from ${t}`))[0]!.n);
  out["private.informes_peticiones(suma)"] = Number((await admin<{ n: string }>(`select coalesce(sum(cuenta),0) as n from private.informes_peticiones`))[0]!.n);
  out["private.informes_automaticas(suma)"] = Number((await admin<{ n: string }>(`select coalesce(sum(cuenta),0) as n from private.informes_automaticas`))[0]!.n);
  return out;
}

const PARAMS_BASE: Record<string, number> = {};
/** Límites altos para que los contadores no estorben; el email, 3 al día como en producción. */
async function limitesBase() {
  for (const [k, v] of Object.entries(PARAMS_BASE)) await admin(`update private.informes_parametros set valor = $2 where clave = $1`, [k, v]);
  await admin(
    `update private.informes_parametros set valor = 100000 where clave in ('max_global_hora', 'max_global_dia', 'max_por_ip_hora', 'max_por_ip_dia', 'max_entregas_automaticas_dia')`,
  );
  await admin(`update private.informes_parametros set valor = 0 where clave in ('retraso_entrega_automatica_min', 'entregar_al_recibir_general', 'nutricion_firma_dn_activa')`);
  await admin(`update private.informes_parametros set valor = 50 where clave = 'max_bibliotecas_por_entrenador'`);
  await admin(`update private.informes_parametros set valor = 3 where clave = 'max_por_email_dia'`);
}
async function ponerCoachA() {
  await admin(
    `update public.formularios_publicos set activo = true, entregar_al_recibir = false, entregar_al_recibir_at = null where coach_id = $1`,
    [COACH_A],
  );
  await admin(`update public.formularios_publicos set activo = true, entregar_al_recibir = false, entregar_al_recibir_at = null where coach_id = $1`, [COACH_B]);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  const cargar = async (nombre: string, sql: string) => {
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`NO CARGA ${nombre}: ${(e as Error).message}`);
    }
  };
  // La 55 (versión de las 22:34) usa `extensions.hmac` (pgcrypto de Supabase): aquí pgcrypto REAL de PGlite en el esquema `extensions`.
  await cargar("pgcrypto", `create schema extensions; create extension pgcrypto schema extensions;`);
  await cargar("ESQUEMA", ESQUEMA);
  for (const m of CADENA) await cargar(m, leer(m));
  // «Se puede pegar dos veces»: las de 44–55 otra vez (idempotencia; si una no lo es, esto revienta aquí).
  for (const m of EN_ALCANCE) await cargar(`${m} (2.ª vez)`, leer(m));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  // Encargo vigente: A, B, y también los de rol atleta/prueba con formulario (el encargo solo no basta: debe contar el rol).
  for (const c of [COACH_A, COACH_B, COACH_D, ATL_FORM, PRUEBA_FORM]) {
    await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [c, VERSION_ENCARGO, textoDelEncargo()]);
  }
  await admin(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, $2, true), ($3, $4, true), ($5, 'sin-encargo', true), ($6, 'apagado-d', false), ($7, 'atleta-form', true), ($8, 'prueba-form', true)`, [
    COACH_A, SLUG, COACH_B, SLUG_B, COACH_C, COACH_D, ATL_FORM, PRUEBA_FORM,
  ]);
  for (const r of await admin<{ clave: string; valor: number }>(`select clave, valor from private.informes_parametros`)) PARAMS_BASE[r.clave] = Number(r.valor);
}, 300_000);

beforeEach(async () => {
  await admin(`delete from private.informes_peticiones`);
  await admin(`delete from private.informes_automaticas`);
  await limitesBase();
  await ponerCoachA();
});

afterAll(async () => {
  await db.close();
});

/* ═══════════════════ 1 · BARRIDO GENÉRICO POR CATÁLOGOS ═══════════════════ */

/** Las funciones (schema.nombre) que 44–55 crean o reemplazan, leídas de los propios ficheros. */
function funcionesEnAlcance(): Set<string> {
  const s = new Set<string>();
  for (const f of EN_ALCANCE) {
    for (const m of leer(f).matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.[a-z_0-9]+)\s*\(/gi)) s.add(m[1]!.toLowerCase());
  }
  return s;
}
type FilaFn = { schema: string; nombre: string; args: string; definer: boolean; cfg: string[] | null; anon: boolean; auth: boolean };
async function catalogoFunciones(): Promise<FilaFn[]> {
  const en = funcionesEnAlcance();
  const todas = await admin<FilaFn>(
    `select n.nspname as schema, p.proname as nombre, pg_get_function_identity_arguments(p.oid) as args,
            p.prosecdef as definer, p.proconfig as cfg,
            has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private')`,
  );
  return todas.filter((f) => en.has(`${f.schema}.${f.nombre}`.toLowerCase()));
}

describe("1 · barrido por catálogos", () => {
  it("BD-01 · toda función SECURITY DEFINER de 44–55 fija search_path (secuestro por esquema)", async () => {
    const fns = await catalogoFunciones();
    expect(fns.length).toBeGreaterThan(30);
    const sin = fns.filter((f) => f.definer && !(f.cfg ?? []).some((c) => /^search_path=/.test(c))).map((f) => `${f.schema}.${f.nombre}(${f.args})`);
    expect(sin).toEqual([]);
    // Y que el search_path que fijan es vacío o solo `public` (nunca `public, extensions, …` ni $user).
    const raros = fns.filter((f) => f.definer).filter((f) => !(f.cfg ?? []).some((c) => /^search_path=(""|public|"")$/.test(c.replace(/\s/g, "")) || c === "search_path=''" || c === 'search_path=""')).map((f) => `${f.schema}.${f.nombre}: ${(f.cfg ?? []).join("|")}`);
    expect(raros).toEqual([]);
  });

  /** Lo que se espera que `anon` pueda ejecutar (todo con secreto como primer argumento). */
  const A_CIEGAS = "'" + "a".repeat(64) + "'";
  const LLAMADAS: Record<string, (s: string) => string> = {
    informe_entregar: (s) => `public.informe_entregar(${s}, '${NADIE}'::uuid, 1, 'correo', 'enviado_por_entrenador')`,
    informe_carrera_animadores_ver: (s) => `public.informe_carrera_animadores_ver(${s}, ${A_CIEGAS})`,
    informes_carrera_para_prevision: (s) => `public.informes_carrera_para_prevision(${s}, current_date, current_date, 5)`,
    informe_prevision_guardar: (s) => `public.informe_prevision_guardar(${s}, '${NADIE}'::uuid, 1, '{}'::jsonb)`,
    informes_carrera_previsiones_caducar: (s) => `public.informes_carrera_previsiones_caducar(${s}, current_date)`,
    informe_publico_pedir: (s) =>
      `public.informe_publico_pedir(${s}, ${A_CIEGAS}, '${SLUG}'::text, '${CAT}'::uuid, '18_o_mas', true, '{}'::jsonb, '[]'::jsonb)`,
    informe_publico_entrenador: (s) => `public.informe_publico_entrenador(${s}, '${SLUG}')`,
    informe_publico_formulario: (s) => `public.informe_publico_formulario(${s}, '${SLUG}')`,
    peticion_informe_entrenador: (s) => `public.peticion_informe_entrenador(${s}, ${A_CIEGAS})`,
    peticion_informe_ver: (s) => `public.peticion_informe_ver(${s}, ${A_CIEGAS})`,
    informe_auto_abrir: (s) => `public.informe_auto_abrir(${s}, '${NADIE}'::uuid)`,
    informe_auto_entregar: (s) => `public.informe_auto_entregar(${s}, '${NADIE}'::uuid, 1, '{}'::jsonb, ${A_CIEGAS})`,
    informe_auto_biblioteca: (s) => `public.informe_auto_biblioteca(${s}, '${NADIE}'::uuid)`,
    informe_auto_vencidas: (s) => `public.informe_auto_vencidas(${s}, 5)`,
    informe_aviso_listo_guardar: (s) => `public.informe_aviso_listo_guardar(${s}, ${A_CIEGAS}, 'a@b.es', '${"A".repeat(40)}')`,
    informe_aviso_listo_hecho: (s) => `public.informe_aviso_listo_hecho(${s}, '${NADIE}'::uuid, true)`,
    peticion_aviso_listo_quitar: (s) => `public.peticion_aviso_listo_quitar(${s}, ${A_CIEGAS})`,
  };
  const SECRETOS = ["'mal'", "''", "NULL::text", "'r'"]; // 'r' = el secreto de OTRO nombre (rgpd_purga)

  it("BD-02a · las funciones public de 44–55 que `anon` puede ejecutar son SOLO las previstas (todas con secreto)", async () => {
    const fns = (await catalogoFunciones()).filter((f) => f.schema === "public" && f.anon);
    const nombres = [...new Set(fns.map((f) => f.nombre))].sort();
    expect(nombres).toEqual(Object.keys(LLAMADAS).sort());
    // Y nada de `private` ejecutable por anon/authenticated.
    const priv = (await catalogoFunciones()).filter((f) => f.schema === "private" && (f.anon || f.auth)).map((f) => `${f.nombre}(${f.args})`);
    expect(priv).toEqual([]);
  });

  it("BD-02b · cada función ejecutable por anon, con secreto malo / vacío / NULL / de otro nombre: 42501 y NADA cambia", async () => {
    const antes = await conteos();
    const raros: string[] = [];
    for (const [nombre, llamada] of Object.entries(LLAMADAS)) {
      for (const s of SECRETOS) {
        for (const p of [null, COACH_A, ATLETA_U] as P[]) {
          const f = await fallaRpc(p, llamada(s));
          if (!f || f.code !== "42501") raros.push(`${nombre} secreto=${s} persona=${p ?? "anon"} → ${f ? `${f.code} ${f.msg}` : "NO FALLÓ"}`);
        }
      }
    }
    expect(raros).toEqual([]);
    expect(await conteos()).toEqual(antes);
  });

  it("BD-03 · tablas nuevas de 44–55: RLS activa y CERO privilegios de tabla/columna para anon; authenticated sin truncate/references/trigger", async () => {
    const tablas = [
      "public.formularios_publicos",
      "public.informes_carrera_animadores",
      "public.informes_carrera_previsiones",
      "public.alimentos_de_referencia",
      "public.bibliotecas_de_hidratos",
      "private.informes_automaticas",
      "private.informes_avisos_listo",
    ];
    const problemas: string[] = [];
    for (const t of tablas) {
      const [r] = await admin<{ rls: boolean; anon_t: boolean; anon_c: boolean; a_peligro: boolean; a_cols_escritura: boolean }>(
        `select c.relrowsecurity as rls,
                (has_table_privilege('anon', $1, 'SELECT') or has_table_privilege('anon', $1, 'INSERT') or has_table_privilege('anon', $1, 'UPDATE')
                 or has_table_privilege('anon', $1, 'DELETE') or has_table_privilege('anon', $1, 'TRUNCATE') or has_table_privilege('anon', $1, 'REFERENCES') or has_table_privilege('anon', $1, 'TRIGGER')) as anon_t,
                (has_any_column_privilege('anon', $1, 'SELECT') or has_any_column_privilege('anon', $1, 'INSERT') or has_any_column_privilege('anon', $1, 'UPDATE') or has_any_column_privilege('anon', $1, 'REFERENCES')) as anon_c,
                (has_table_privilege('authenticated', $1, 'TRUNCATE') or has_table_privilege('authenticated', $1, 'REFERENCES') or has_table_privilege('authenticated', $1, 'TRIGGER')) as a_peligro,
                false as a_cols_escritura
           from pg_class c where c.oid = $1::regclass`,
        [t],
      );
      if (!r!.rls) problemas.push(`${t}: SIN RLS`);
      if (r!.anon_t) problemas.push(`${t}: anon con privilegio de TABLA`);
      if (r!.anon_c) problemas.push(`${t}: anon con privilegio de COLUMNA`);
      if (r!.a_peligro) problemas.push(`${t}: authenticated con truncate/references/trigger`);
    }
    // Las tablas private: authenticated sin ningún privilegio.
    for (const t of ["private.informes_automaticas", "private.informes_avisos_listo", "private.informes_peticiones", "private.informes_parametros", "private.preparar_envios", "private.exclusiones_comerciales"]) {
      const [r] = await admin<{ x: boolean }>(
        `select (has_table_privilege('authenticated', $1, 'SELECT') or has_table_privilege('authenticated', $1, 'INSERT') or has_table_privilege('authenticated', $1, 'UPDATE')
                 or has_table_privilege('authenticated', $1, 'DELETE') or has_any_column_privilege('authenticated', $1, 'SELECT')) as x`,
        [t],
      );
      if (r!.x) problemas.push(`${t}: authenticated con privilegios`);
    }
    expect(problemas).toEqual([]);
  });

  it("BD-04 · privilegios por COLUMNA de authenticated en las tablas nuevas: lo que lee y lo que escribe es justo lo previsto", async () => {
    const cols = async (t: string, priv: "SELECT" | "INSERT" | "UPDATE") =>
      (
        await admin<{ c: string }>(
          `select a.attname as c from pg_attribute a where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
              and has_column_privilege('authenticated', $1, a.attname, $2) order by 1`,
          [t, priv],
        )
      ).map((r) => r.c);
    // 45: la huella NO se lee; nadie escribe por la tabla.
    expect(await cols("public.informes_carrera_animadores", "SELECT")).toEqual(["athlete_id", "caduca_at", "creado_at", "id", "informe_id", "quitado_at"]);
    expect(await cols("public.informes_carrera_animadores", "INSERT")).toEqual([]);
    expect(await cols("public.informes_carrera_animadores", "UPDATE")).toEqual([]);
    // 47: solo select; nadie escribe.
    expect(await cols("public.informes_carrera_previsiones", "INSERT")).toEqual([]);
    expect(await cols("public.informes_carrera_previsiones", "UPDATE")).toEqual([]);
    // 49/52: formularios_publicos, nada para authenticated (ni lee su interruptor por tabla).
    expect(await cols("public.formularios_publicos", "SELECT")).toEqual([]);
    expect(await cols("public.formularios_publicos", "INSERT")).toEqual([]);
    expect(await cols("public.formularios_publicos", "UPDATE")).toEqual([]);
    // 53: solo lectura.
    expect(await cols("public.alimentos_de_referencia", "INSERT")).toEqual([]);
    expect(await cols("public.alimentos_de_referencia", "UPDATE")).toEqual([]);
    // 54: insertar nombre y contenido; actualizar nombre/estado/contenido/firma; NUNCA id, coach_id, version, por_defecto, created_at, updated_at.
    expect(await cols("public.bibliotecas_de_hidratos", "INSERT")).toEqual(["contenido", "nombre"]);
    expect(await cols("public.bibliotecas_de_hidratos", "UPDATE")).toEqual(["contenido", "estado", "firma_dn_colegio", "firma_dn_fecha", "firma_dn_nombre", "firma_dn_numero", "nombre"]);
    // 54: la columna nueva de informes_carrera no se escribe por tabla (solo por informe_biblioteca_asignar).
    expect(await cols("public.informes_carrera", "INSERT")).not.toContain("biblioteca_id");
    expect(await cols("public.informes_carrera", "UPDATE")).not.toContain("biblioteca_id");
    // 52/55: las columnas automatica / entregar_a / programada_* no se escriben por tabla.
    for (const c of ["automatica", "entregar_a", "programada_final", "programada_hash"]) {
      expect(await cols("public.informes_carrera_versiones", "UPDATE"), c).not.toContain(c);
      expect(await cols("public.informes_carrera_versiones", "INSERT"), c).not.toContain(c);
    }
    expect(await cols("public.informes_carrera_entregas", "INSERT")).not.toContain("motivo");
    expect(await cols("public.informes_carrera_entregas", "UPDATE")).not.toContain("motivo");
  });
});

/* ═══════════════════ 2 · TABLAS NUEVAS, PERSONA A PERSONA ═══════════════════ */

const CARRERA_J = {
  clave: "maraton-valencia",
  edicion: 2026,
  nombre: "Maratón Valencia",
  fecha: "2026-12-06",
  ciudad: "Valencia",
  distancia_oficial: "Maratón",
  web_oficial: "https://www.valenciaciudaddelrunning.com",
  hora_salida: "08:15",
  recorrido: { carrera: { distancia_m: 42195, perfil: "secreto-no" } },
  logistica: {
    salida: { lugar: "Plaça de la Marató", lat: 39.45, lon: -0.35 },
    meta: { lugar: "Ciutat de les Arts", lat: 39.455, lon: -0.352 },
    encuentro: { puntos: [{ nombre: "A", lugar: "Jardines", lat: 39.456, lon: -0.345 }], url: "https://x.es" },
    llegada: { hechos: [{ tema: "transporte", texto: "Metro L10" }, { tema: "aparcamiento", texto: "Parking 8 EUR" }] },
    tras_la_meta: { hechos: [{ tema: "encuentro", texto: "Quedad en A" }, { tema: "duchas", texto: "Duchas" }] },
  },
};
const PLAN_J = {
  triatlon: false,
  salida: { hora: "09:25", oficial: "08:15", oleada: { n: 8, hora: "09:25", marca_desde: "3:56:00" }, por: "marca", tiempo_s: 14400 },
  pasos: [{ km: 5, tipo: "km", tiempo_s: { rapido: 1680 }, hora: { desde: "09:53" } }],
  hidratos: { g_h: 60 },
  cafeina: { mg: 200 },
  tomas: { lista: ["gel"] },
  sanitario: { bandera: "x" },
};
let catN = 0;
/** Una carrera de catálogo nueva (el expediente es único por atleta y carrera). */
async function catalogoNuevo(): Promise<string> {
  const id = u(5000 + ++catN);
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, $2, 2026, 'Carrera ' || $2, 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [id, `carrera-${catN}`],
  );
  return id;
}
/** Un expediente de ATLETA ya entregado (`listo`, con plan y catálogo). */
async function informeAtleta(o: { athlete?: string; estado?: string; fecha?: string | null; plan?: boolean; version?: number } = {}): Promise<string> {
  const [r] = await admin<{ id: string }>(
    `insert into public.informes_carrera (athlete_id, estado, fecha_carrera, catalogo_id, version, entradas, cifras)
     values ($1, $2, ${o.fecha === null ? "null" : (o.fecha ?? "current_date + 10")}, $3, $6, $4::jsonb, $5::jsonb) returning id`,
    [
      o.athlete ?? ATL_A,
      o.estado ?? "listo",
      await catalogoNuevo(),
      JSON.stringify({ respuestas: {}, carrera: CARRERA_J, atleta: { peso_kg: 70 } }),
      JSON.stringify(o.plan === false ? { avisos: [] } : { avisos: [], plan: PLAN_J, hidratos_g_h: { min: 60, max: 90 } }),
      o.version ?? 1,
    ],
  );
  return r!.id;
}
const crearAnimadores = (p: P, id: string) => rpc<Record<string, unknown>>(p, `public.informe_carrera_animadores_crear($1)`, [id]);
const verAnimadores = (ficha: string, secreto: string | null = "x") => rpc<Record<string, unknown> | null>(null, `public.informe_carrera_animadores_ver($1, $2)`, [secreto, ficha]);

const PERSONAS_AJENAS: [string, P][] = [
  ["ATLETA de OTRO entrenador", ATLETA_B_U],
  ["COACH_B", COACH_B],
  ["ATLETA_SUELTO", SUELTO],
  ["PRUEBA", PRUEBA],
  ["anon", null],
];

describe("2 · tablas nuevas por persona", () => {
  it("BD-05 · informes_carrera_animadores: la huella NO se lee con sesión; cada uno ve solo lo suyo; nadie escribe por tabla", async () => {
    const id = await informeAtleta();
    const r = await crearAnimadores(ATLETA_U, id);
    expect(r.resultado).toBe("ok");
    expect(ver42501(await intenta(ATLETA_U, `select huella from public.informes_carrera_animadores`))).toBe("42501");
    expect(ver42501(await intenta(ATLETA_U, `select * from public.informes_carrera_animadores`))).toBe("42501");
    expect((await q(ATLETA_U, `select id from public.informes_carrera_animadores`)).length).toBe(1);
    for (const [n, p] of [["ATLETA de OTRO", ATLETA_B_U], ["COACH_A (gestiona al atleta)", COACH_A], ["COACH_B", COACH_B], ["SUELTO", SUELTO], ["PRUEBA", PRUEBA]] as [string, P][]) {
      expect((await q(p, `select id from public.informes_carrera_animadores`)).length, n).toBe(0);
    }
    expect(ver42501(await intenta(null, `select id from public.informes_carrera_animadores`))).toBe("42501");
    for (const p of [ATLETA_U, COACH_A, COACH_B, SUELTO, PRUEBA, null] as P[]) {
      const n = p ?? "anon";
      expect(ver42501(await intenta(p, `insert into public.informes_carrera_animadores (informe_id, athlete_id, huella, caduca_at) values ($1, $2, repeat('a',64), now() + interval '1 day')`, [id, ATL_A])), `insert ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `update public.informes_carrera_animadores set quitado_at = null`)), `update ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `delete from public.informes_carrera_animadores`)), `delete ${n}`).toBe("42501");
    }
    // La ficha en claro no está en NINGUNA columna de la fila.
    const f = await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_animadores a where a::text like '%' || $1 || '%'`, [String(r.ficha)]);
    expect(Number(f[0]!.n)).toBe(0);
  });

  const contenidoPrevision = (extra: Record<string, unknown> = {}) => ({
    fecha_carrera: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10),
    dias_antes: 2,
    clima: { temp_max: 21 },
    estructura: { entradas: { respuestas: {} }, cifras: { plan: {} }, secciones: [{ clave: "resumen", texto: "x" }] },
    cambios: {},
    conflictos: [],
    resumen: { antes: 18, ahora: 21 },
    tipo: "solo_tiempo",
    ...extra,
  });
  const guardarPrevision = (id: string, base = 1, c: unknown = contenidoPrevision(), secreto: string | null = "x") =>
    rpc<string>(null, `public.informe_prevision_guardar($1, $2, $3, $4::jsonb)`, [secreto, id, base, JSON.stringify(c)]);

  it("BD-06 · informes_carrera_previsiones: solo el entrenador dueño lee; ni COACH_B, ni atletas, ni SUELTO-coach, ni prueba; nadie escribe por tabla", async () => {
    const id = await informeAtleta();
    await guardarPrevision(id);
    const idS = await informeAtleta({ athlete: ATL_S }); // «atleta» que es su propio coach_id
    await guardarPrevision(idS);
    expect((await q(COACH_A, `select id from public.informes_carrera_previsiones where informe_id = $1`, [id])).length).toBe(1);
    for (const [n, p] of [["COACH_B", COACH_B], ["ATLETA_U", ATLETA_U], ["ATLETA_B", ATLETA_B_U], ["SUELTO", SUELTO], ["PRUEBA", PRUEBA]] as [string, P][]) {
      expect((await q(p, `select id from public.informes_carrera_previsiones where informe_id = $1`, [id])).length, `${n} ve la previsión de A`).toBe(0);
    }
    // El atleta cuya fila dice coach_id = él mismo, con rol athlete: no es entrenador, no ve la suya.
    expect((await q(SUELTO, `select id from public.informes_carrera_previsiones where informe_id = $1`, [idS])).length, "SUELTO ve la suya (athlete-as-coach)").toBe(0);
    expect(ver42501(await intenta(null, `select id from public.informes_carrera_previsiones`))).toBe("42501");
    for (const p of [COACH_A, COACH_B, ATLETA_U, SUELTO, PRUEBA, null] as P[]) {
      const n = p ?? "anon";
      expect(ver42501(await intenta(p, `insert into public.informes_carrera_previsiones (informe_id, base_version, fecha_carrera, dias_antes, clima, estructura, resumen, tipo) values ($1, 1, current_date, 1, '{}', '{}', '{}', 'solo_tiempo')`, [id])), `insert ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `update public.informes_carrera_previsiones set estado = 'aprobada'`)), `update ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `delete from public.informes_carrera_previsiones`)), `delete ${n}`).toBe("42501");
    }
  });

  it("BD-07 · alimentos_de_referencia: lo lee solo coach/admin; atleta, SUELTO, prueba y anon, nada; nadie escribe con sesión", async () => {
    await admin(
      `insert into public.alimentos_de_referencia (fdc_id, conjunto, nombre_es, nombre_en, categoria, hidratos_100, consultado)
       values (900001, 'SR Legacy 2018-04', 'Arroz', 'Rice', 'cereal', 78.65, current_date) on conflict do nothing`,
    );
    expect((await q(COACH_A, `select fdc_id from public.alimentos_de_referencia`)).length).toBeGreaterThan(0);
    for (const [n, p] of [["ATLETA_U", ATLETA_U], ["SUELTO", SUELTO], ["ATL_FORM (athlete con form)", ATL_FORM], ["PRUEBA", PRUEBA]] as [string, P][]) {
      expect((await q(p, `select fdc_id from public.alimentos_de_referencia`)).length, n).toBe(0);
    }
    expect(ver42501(await intenta(null, `select fdc_id from public.alimentos_de_referencia`))).toBe("42501");
    for (const p of [COACH_A, ATLETA_U, SUELTO, PRUEBA, null] as P[]) {
      const n = p ?? "anon";
      expect(ver42501(await intenta(p, `insert into public.alimentos_de_referencia (fdc_id, conjunto, nombre_es, nombre_en, categoria, hidratos_100, consultado) values (900002, 'SR Legacy 2018-04', 'a', 'a', 'cereal', 10, current_date)`)), `insert ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `update public.alimentos_de_referencia set hidratos_100 = 0`)), `update ${n}`).toBe("42501");
      expect(ver42501(await intenta(p, `delete from public.alimentos_de_referencia`)), `delete ${n}`).toBe("42501");
    }
    // Control: service_role escribe.
    expect(await intenta(SERVICE, `update public.alimentos_de_referencia set hidratos_100 = 78.65 where fdc_id = 900001`)).toBeNull();
  });
});

/* ═══════════════════ BIBLIOTECAS DE HIDRATOS (54) ═══════════════════ */

const CONT_B = {
  alimentos: [{ clave: "arroz", hidratos_100: 78.65, unidad: "g", fija: 80, paso: 10, tope: 200, texto: "{x} g de arroz", usda: { fdc_id: 169756 } }],
  plantillas: { comida: [["arroz"]], cena: [["arroz"]] },
};
const FIRMA = { nombre: "Laura Gómez", colegio: "CODINMA", numero: "AND-00123", fecha: "2026-11-30" };
async function crearBiblio(p: P, nombre = "Carga clásica", contenido: unknown = CONT_B): Promise<string> {
  const [f] = await q<{ id: string }>(p, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ($1, $2::jsonb) returning id`, [nombre, JSON.stringify(contenido)]);
  return f!.id;
}
const aprobarBiblio = (p: P, id: string) => q(p, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1 returning id`, [id]);
async function biblioAprobada(p: P, nombre = "Aprobada"): Promise<string> {
  const id = await crearBiblio(p, nombre);
  await aprobarBiblio(p, id);
  return id;
}
const filaBiblio = async (id: string) =>
  (await admin<Record<string, unknown>>(`select id, coach_id, version, estado, por_defecto, contenido, firma_dn_nombre, firma_dn_numero, nombre from public.bibliotecas_de_hidratos where id = $1`, [id]))[0]!;

describe("2b · bibliotecas de hidratos (54)", () => {
  it("BD-08 · ATLETA, ATLETA_SUELTO, ATL_FORM y anon NO pueden crear ni leer bibliotecas", async () => {
    const mia = await crearBiblio(COACH_A);
    for (const [n, p] of [["ATLETA_U", ATLETA_U], ["SUELTO", SUELTO], ["ATL_FORM", ATL_FORM], ["ATLETA_B", ATLETA_B_U]] as [string, P][]) {
      const f = await intenta(p, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('intruso', $1::jsonb)`, [JSON.stringify(CONT_B)]);
      expect(f ? f.code : "NO FALLÓ", `insert ${n}: ${f?.msg}`).toBe("42501");
      expect((await q(p, `select id from public.bibliotecas_de_hidratos`)).length, `select ${n}`).toBe(0);
      expect((await q(p, `update public.bibliotecas_de_hidratos set nombre = 'x' where id = $1 returning id`, [mia])).length, `update ${n}`).toBe(0);
    }
    expect(ver42501(await intenta(null, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('x', $1::jsonb)`, [JSON.stringify(CONT_B)]))).toBe("42501");
    expect(ver42501(await intenta(null, `select id from public.bibliotecas_de_hidratos`))).toBe("42501");
    expect((await filaBiblio(mia)).nombre).toBe("Carga clásica");
  });

  it("BD-09 · COACH_B no lee, no actualiza ni borra las bibliotecas de A; tampoco las pone por defecto", async () => {
    const a = await biblioAprobada(COACH_A);
    expect((await q(COACH_B, `select id from public.bibliotecas_de_hidratos where id = $1`, [a])).length).toBe(0);
    expect((await q(COACH_B, `update public.bibliotecas_de_hidratos set nombre = 'robada', estado = 'retirada' where id = $1 returning id`, [a])).length).toBe(0);
    expect(ver42501(await intenta(COACH_B, `delete from public.bibliotecas_de_hidratos where id = $1`, [a]))).toBe("42501");
    expect(ver42501(await fallaRpc(COACH_B, `public.biblioteca_hidratos_por_defecto($1)`, [a]))).toBe("42501");
    const f = await filaBiblio(a);
    expect(f.nombre).toBe("Aprobada");
    expect(f.estado).toBe("aprobada");
    expect(f.coach_id).toBe(COACH_A);
  });

  it("BD-10 · la firma de un DN: con el interruptor en 0 nadie la anota (insert, update, mismo UPDATE que edita contenido); con 1 sí, y editar contenido la borra", async () => {
    const id = await crearBiblio(COACH_A);
    const poner = (extra = "") =>
      intenta(COACH_A, `update public.bibliotecas_de_hidratos set firma_dn_nombre = $2, firma_dn_colegio = $3, firma_dn_numero = $4, firma_dn_fecha = $5::date ${extra} where id = $1`, [id, FIRMA.nombre, FIRMA.colegio, FIRMA.numero, FIRMA.fecha]);
    // interruptor 0
    const f0 = await poner();
    expect(f0 ? f0.code + " " + f0.msg : "NO FALLÓ").toMatch(/42501.*firma_no_activa/);
    expect((await filaBiblio(id)).firma_dn_nombre).toBeNull();
    // insert con firma: la columna ni siquiera se puede insertar
    const fi = await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (nombre, contenido, firma_dn_nombre, firma_dn_colegio, firma_dn_numero, firma_dn_fecha) values ('conf', $1::jsonb, 'a','b','c', current_date)`, [JSON.stringify(CONT_B)]);
    expect(ver42501(fi)).toBe("42501");
    // mismo UPDATE que cambia el contenido y trae firma, interruptor 0: o falla o la firma NO queda
    await q(COACH_A, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb, firma_dn_nombre = $3, firma_dn_colegio = $4, firma_dn_numero = $5, firma_dn_fecha = $6::date where id = $1`, [id, JSON.stringify({ ...CONT_B, plantillas: { ...CONT_B.plantillas, desayuno: [["arroz"]] } }), FIRMA.nombre, FIRMA.colegio, FIRMA.numero, FIRMA.fecha]).catch(() => null);
    expect((await filaBiblio(id)).firma_dn_nombre).toBeNull();
    // interruptor 1
    await admin(`update private.informes_parametros set valor = 1 where clave = 'nutricion_firma_dn_activa'`);
    expect(await poner()).toBeNull();
    expect((await filaBiblio(id)).firma_dn_nombre).toBe(FIRMA.nombre);
    // fecha futura: no
    const ff = await intenta(COACH_A, `update public.bibliotecas_de_hidratos set firma_dn_fecha = current_date + 5, firma_dn_nombre = 'otra' where id = $1`, [id]);
    expect(ff ? ff.msg : "NO FALLÓ").toMatch(/firma_no_valida/);
    // editar el contenido la borra y sube la versión
    const v0 = Number((await filaBiblio(id)).version);
    await q(COACH_A, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb where id = $1`, [id, JSON.stringify({ ...CONT_B, plantillas: { cena: [["arroz"]] } })]);
    const d = await filaBiblio(id);
    expect(d.firma_dn_nombre).toBeNull();
    expect(d.firma_dn_numero).toBeNull();
    expect(Number(d.version)).toBe(v0 + 1);
    // firma a medias: no
    const fm = await intenta(COACH_A, `update public.bibliotecas_de_hidratos set firma_dn_nombre = 'solo' where id = $1`, [id]);
    expect(fm ? fm.msg : "NO FALLÓ").toMatch(/firma_entera/);
    // Apagar el interruptor otra vez: una firma ya puesta NO se puede cambiar por otra.
    await q(COACH_A, `update public.bibliotecas_de_hidratos set firma_dn_nombre = $2, firma_dn_colegio = $3, firma_dn_numero = $4, firma_dn_fecha = $5::date where id = $1`, [id, FIRMA.nombre, FIRMA.colegio, FIRMA.numero, FIRMA.fecha]);
    await admin(`update private.informes_parametros set valor = 0 where clave = 'nutricion_firma_dn_activa'`);
    const fc = await intenta(COACH_A, `update public.bibliotecas_de_hidratos set firma_dn_nombre = 'Otro DN', firma_dn_colegio = 'X', firma_dn_numero = 'Y', firma_dn_fecha = current_date where id = $1`, [id]);
    expect(fc ? fc.msg : "NO FALLÓ").toMatch(/firma_no_activa/);
  });

  it("BD-11 · columnas intocables (id, coach_id, version, por_defecto, created_at): permiso denegado; aprobar sin contenido no vale; retirar quita el por_defecto; tope por entrenador", async () => {
    const id = await biblioAprobada(COACH_A);
    for (const col of ["id", "coach_id", "version", "por_defecto", "created_at", "updated_at"]) {
      const val = col === "id" || col === "coach_id" ? `'${COACH_B}'::uuid` : col === "version" ? "99" : col === "por_defecto" ? "true" : "now()";
      expect(ver42501(await intenta(COACH_A, `update public.bibliotecas_de_hidratos set ${col} = ${val} where id = $1`, [id])), `update ${col}`).toBe("42501");
    }
    expect(ver42501(await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (coach_id, nombre, contenido) values ($1, 'ajena', $2::jsonb)`, [COACH_B, JSON.stringify(CONT_B)]))).toBe("42501");
    expect(ver42501(await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (nombre, contenido, estado) values ('x', $1::jsonb, 'aprobada')`, [JSON.stringify(CONT_B)]))).toBe("42501");
    // Una nueva sale siempre en borrador, v1, de quien la crea.
    const n = await crearBiblio(COACH_A, "Nueva");
    expect(await filaBiblio(n)).toMatchObject({ estado: "borrador", version: 1, coach_id: COACH_A, por_defecto: false });
    // Aprobar una vacía: CHECK.
    const vacia = await crearBiblio(COACH_A, "Vacía", { alimentos: [], plantillas: {} });
    const fa = await intenta(COACH_A, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [vacia]);
    expect(fa ? fa.msg : "NO FALLÓ").toMatch(/aprobada_con_contenido/);
    // Retirar la por defecto la deja de ser.
    await rpc(COACH_A, `public.biblioteca_hidratos_por_defecto($1)`, [id]);
    expect((await filaBiblio(id)).por_defecto).toBe(true);
    await q(COACH_A, `update public.bibliotecas_de_hidratos set estado = 'retirada' where id = $1`, [id]);
    expect((await filaBiblio(id)).por_defecto).toBe(false);
    // Tope.
    await admin(`update private.informes_parametros set valor = $1 where clave = 'max_bibliotecas_por_entrenador'`, [Number((await admin<{ n: string }>(`select count(*) as n from public.bibliotecas_de_hidratos where coach_id = $1`, [COACH_A]))[0]!.n)]);
    const ft = await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('una más', $1::jsonb)`, [JSON.stringify(CONT_B)]);
    expect(ft ? ft.code : "NO FALLÓ").toBe("54000");
  });

  it("BD-12 · contenido: claves de salud/identidad a cualquier profundidad, >32 KB y plantillas desconocidas se rechazan", async () => {
    const malos: Record<string, unknown> = {
      kcal_en_alimento: { ...CONT_B, alimentos: [{ ...CONT_B.alimentos[0], kcal: 300 }] },
      proteina_anidada: { ...CONT_B, alimentos: [{ ...CONT_B.alimentos[0], x: { y: { proteina_g: 3 } } }] },
      email_en_plantilla: { ...CONT_B, plantillas: { comida: [[{ email: "a@b.es" }]] } },
      athlete_id: { ...CONT_B, athlete_id: ATL_A },
      alergias: { ...CONT_B, alimentos: [{ ...CONT_B.alimentos[0], alergias: ["nueces"] }] },
      peso_kg: { ...CONT_B, meta: { peso_kg: 70 } },
      plantilla_rara: { ...CONT_B, plantillas: { ...CONT_B.plantillas, secreta: [["arroz"]] } },
      demasiado_grande: { ...CONT_B, alimentos: [{ ...CONT_B.alimentos[0], texto: "x".repeat(33000) }] },
      alimentos_no_array: { alimentos: {}, plantillas: {} },
      array_en_la_raiz: [],
    };
    const aceptados: string[] = [];
    for (const [n, c] of Object.entries(malos)) {
      const f = await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('mala', $1::jsonb)`, [JSON.stringify(c)]);
      if (!f) aceptados.push(n);
    }
    expect(aceptados).toEqual([]);
    // El mismo contenido, vía UPDATE.
    const id = await crearBiblio(COACH_A, "para-update");
    const aceptadosU: string[] = [];
    for (const [n, c] of Object.entries(malos)) {
      const f = await intenta(COACH_A, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb where id = $1`, [id, JSON.stringify(c)]);
      if (!f) aceptadosU.push(n);
    }
    expect(aceptadosU).toEqual([]);
    // Nombre: vacío, con espacios a los lados, >80.
    for (const nombre of ["", " x", "x ", "x".repeat(81)]) {
      expect((await intenta(COACH_A, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ($1, $2::jsonb)`, [nombre, JSON.stringify(CONT_B)]))?.code, JSON.stringify(nombre)).toBe("23514");
    }
  });

  it("BD-13 · biblioteca_hidratos_por_defecto: ajena, borrador, ATLETA, SUELTO, anon → error y nada cambia; PRUEBA (entrenador) solo con la suya", async () => {
    const a = await biblioAprobada(COACH_A, "A-aprobada");
    const b = await biblioAprobada(COACH_B, "B-aprobada");
    const borr = await crearBiblio(COACH_A, "A-borrador");
    expect(ver42501(await fallaRpc(COACH_A, `public.biblioteca_hidratos_por_defecto($1)`, [b]))).toBe("42501");
    expect((await fallaRpc(COACH_A, `public.biblioteca_hidratos_por_defecto($1)`, [borr]))?.code).toBe("22023");
    for (const p of [ATLETA_U, SUELTO, ATL_FORM, null] as P[]) {
      expect(ver42501(await fallaRpc(p, `public.biblioteca_hidratos_por_defecto($1)`, [a])), String(p)).toBe("42501");
    }
    expect((await filaBiblio(a)).por_defecto).toBe(false);
    expect((await filaBiblio(b)).por_defecto).toBe(false);
    // La ajena (de PRUEBA) no se puede poner a nombre de otro: PRUEBA con la de A → 42501.
    expect(ver42501(await fallaRpc(PRUEBA, `public.biblioteca_hidratos_por_defecto($1)`, [a]))).toBe("42501");
    // Control: la suya, ok; y quitar (null) lo deja sin ninguna.
    expect(await rpc(COACH_A, `public.biblioteca_hidratos_por_defecto($1)`, [a])).toBe(a);
    expect((await filaBiblio(a)).por_defecto).toBe(true);
    await rpc(COACH_A, `public.biblioteca_hidratos_por_defecto(NULL::uuid)`);
    expect((await filaBiblio(a)).por_defecto).toBe(false);
    // bibliotecas_firma_activa: solo para quien es entrenador.
    expect(await rpc(ATLETA_U, `public.bibliotecas_firma_activa()`)).toBe(false);
    expect(ver42501(await fallaRpc(null, `public.bibliotecas_firma_activa()`))).toBe("42501");
  });

  it("BD-14 · informe_biblioteca_asignar: informe ajeno, biblioteca ajena, borrador, ATLETA, SUELTO, anon → error y nada cambia", async () => {
    const infA = (await pedir()).informe; // expediente público de A
    const infAtlA = await informeAtleta({ athlete: ATL_A });
    const infAtlB = await informeAtleta({ athlete: ATL_B });
    const libA = await biblioAprobada(COACH_A, "libA");
    const libB = await biblioAprobada(COACH_B, "libB");
    const borrA = await crearBiblio(COACH_A, "borrA");
    const sinCambio = async () => {
      const r = await admin<{ id: string; biblioteca_id: string | null }>(`select id, biblioteca_id from public.informes_carrera where id = any($1::uuid[])`, [[infA, infAtlA, infAtlB]]);
      expect(r.filter((x) => x.biblioteca_id !== null)).toEqual([]);
    };
    expect(ver42501(await fallaRpc(COACH_A, `public.informe_biblioteca_asignar($1, $2)`, [infA, libB]))).toBe("42501"); // biblioteca ajena
    expect(ver42501(await fallaRpc(COACH_A, `public.informe_biblioteca_asignar($1, $2)`, [infAtlB, libA]))).toBe("42501"); // informe del atleta de B
    expect(ver42501(await fallaRpc(COACH_B, `public.informe_biblioteca_asignar($1, $2)`, [infA, libB]))).toBe("42501"); // informe de A
    expect(ver42501(await fallaRpc(COACH_B, `public.informe_biblioteca_asignar($1, $2)`, [infAtlA, libA]))).toBe("42501");
    expect((await fallaRpc(COACH_A, `public.informe_biblioteca_asignar($1, $2)`, [infA, borrA]))?.code).toBe("22023"); // borrador: lo para el trigger
    for (const p of [ATLETA_U, SUELTO, ATL_FORM, null] as P[]) {
      expect(ver42501(await fallaRpc(p, `public.informe_biblioteca_asignar($1, $2)`, [infAtlA, libA])), String(p)).toBe("42501");
    }
    await sinCambio();
    // Control: el dueño, con la suya aprobada.
    await q(COACH_A, `select public.informe_biblioteca_asignar($1, $2)`, [infA, libA]);
    expect((await admin<{ b: string }>(`select biblioteca_id as b from public.informes_carrera where id = $1`, [infA]))[0]!.b).toBe(libA);
    await q(COACH_A, `select public.informe_biblioteca_asignar($1, NULL)`, [infA]);
    // Sin sesión de entrenador no se escribe biblioteca_id por tabla.
    expect(ver42501(await intenta(COACH_A, `update public.informes_carrera set biblioteca_id = $2 where id = $1`, [infA, libA]))).toBe("42501");
  });

  it("BD-15 · informe_auto_biblioteca: sin secreto o con otro, error; con secreto solo la por-defecto APROBADA del entrenador de ESE informe", async () => {
    const infA = (await pedir()).informe;
    const libA = await biblioAprobada(COACH_A, "A-def");
    const libB = await biblioAprobada(COACH_B, "B-def");
    await rpc(COACH_A, `public.biblioteca_hidratos_por_defecto($1)`, [libA]);
    await rpc(COACH_B, `public.biblioteca_hidratos_por_defecto($1)`, [libB]);
    for (const s of [MAL, "", null, "r"]) expect(ver42501(await fallaRpc(null, `public.informe_auto_biblioteca($1, $2)`, [s, infA])), String(s)).toBe("42501");
    const r = await rpc<Record<string, unknown> | null>(null, `public.informe_auto_biblioteca('x', $1)`, [infA]);
    expect(r).toEqual(CONT_B);
    expect(await rpc(null, `public.informe_auto_biblioteca('x', $1::uuid)`, [NADIE])).toBeNull();
    // Retirada o en borrador: ya no se devuelve.
    await q(COACH_A, `update public.bibliotecas_de_hidratos set estado = 'retirada' where id = $1`, [libA]);
    expect(await rpc(null, `public.informe_auto_biblioteca('x', $1)`, [infA])).toBeNull();
    // Y para el informe de un atleta de B, la de B (por el entrenador del atleta, no por lo que ponga el informe).
    const infAtlB = await informeAtleta({ athlete: ATL_B });
    expect(await rpc(null, `public.informe_auto_biblioteca('x', $1)`, [infAtlB])).toEqual(CONT_B);
  });

  it("BD-16 · el trigger informe_biblioteca_valida vale también para service_role y para el dueño de la BD: borrador o biblioteca ajena, no", async () => {
    const infA = (await pedir()).informe;
    const infAtlB = await informeAtleta({ athlete: ATL_B });
    const libA = await biblioAprobada(COACH_A, "libA");
    const libB = await biblioAprobada(COACH_B, "libB");
    const borrA = await crearBiblio(COACH_A, "borrA");
    const intentos: [string, P | "admin", string, string][] = [
      ["admin: ajena", "admin", infA, libB],
      ["admin: borrador", "admin", infA, borrA],
      ["service: ajena", SERVICE, infA, libB],
      ["service: borrador", SERVICE, infA, borrA],
      ["service: informe del atleta de B con biblioteca de A", SERVICE, infAtlB, libA],
    ];
    const colados: string[] = [];
    for (const [n, p, inf, lib] of intentos) {
      const f = p === "admin" ? await adminFalla(`update public.informes_carrera set biblioteca_id = $2 where id = $1`, [inf, lib]) : await intenta(p, `update public.informes_carrera set biblioteca_id = $2 where id = $1`, [inf, lib]);
      if (!f) colados.push(n);
      else expect(f.msg, n).toMatch(/no_valida/);
    }
    expect(colados).toEqual([]);
    // INSERT directo de un informe con una biblioteca ajena.
    const fi = await adminFalla(`insert into public.informes_carrera (athlete_id, estado, biblioteca_id, catalogo_id) values ($1, 'pendiente', $2, $3)`, [ATL_A, libB, await catalogoNuevo()]);
    expect(fi ? fi.msg : "NO FALLÓ").toMatch(/no_valida/);
    // Si cambia el entrenador del atleta, la biblioteca vieja asignada sigue ahí (por diseño la copia va en entradas): se informa pero no se exige.
    // Borrar la biblioteca deja el informe sin ella (on delete set null) y no bloquea.
    await q(COACH_A, `select public.informe_biblioteca_asignar($1, $2)`, [infA, libA]);
    await admin(`delete from public.bibliotecas_de_hidratos where id = $1`, [libA]);
    expect((await admin<{ b: string | null }>(`select biblioteca_id as b from public.informes_carrera where id = $1`, [infA]))[0]!.b).toBeNull();
  });
});

/* ═══════════════════ 3 · ANIMADORES (45) ═══════════════════ */

describe("3 · animadores (45)", () => {
  it("BD-17 · crear / quitar sobre un informe que no es tuyo (ATLETA de otro, COACH_A y COACH_B, SUELTO, PRUEBA, anon): 42501 y nada cambia", async () => {
    const id = await informeAtleta();
    const mio = await crearAnimadores(ATLETA_U, id);
    expect(mio.resultado).toBe("ok");
    const antes = await conteos();
    const raros: string[] = [];
    const ajenas: [string, P][] = [...PERSONAS_AJENAS, ["COACH_A (gestiona al atleta, pero no es el atleta)", COACH_A]];
    for (const [n, p] of ajenas) {
      for (const [fn, expr] of [["crear", `public.informe_carrera_animadores_crear($1)`], ["quitar", `public.informe_carrera_animadores_quitar($1)`]] as const) {
        const f = await fallaRpc(p, expr, [id]);
        if (!f || f.code !== "42501") raros.push(`${fn} como ${n}: ${f ? f.code + " " + f.msg : "NO FALLÓ"}`);
      }
    }
    // Un id que no existe da lo MISMO que uno ajeno (no hay oráculo de existencia).
    const fa = await fallaRpc(ATLETA_B_U, `public.informe_carrera_animadores_crear($1)`, [id]);
    const fn = await fallaRpc(ATLETA_B_U, `public.informe_carrera_animadores_crear($1)`, [NADIE]);
    expect(fa && fn && fa.msg === fn.msg && fa.code === fn.code, `${fa?.msg} vs ${fn?.msg}`).toBe(true);
    expect(raros).toEqual([]);
    expect(await conteos()).toEqual(antes);
    // El enlace vivo sigue vivo.
    expect(await verAnimadores(String(mio.ficha))).not.toBeNull();
  });

  it("BD-18 · crear: sin entregar, sin fecha, ya pasada, tope de 10 al día, un enlace vivo por informe (el anterior deja de valer) y solo se guarda la huella", async () => {
    const pendiente = await informeAtleta({ estado: "pendiente" });
    expect((await crearAnimadores(ATLETA_U, pendiente)).resultado).toBe("sin_entregar");
    const sinPlan = await informeAtleta({ plan: false });
    expect((await crearAnimadores(ATLETA_U, sinPlan)).resultado).toBe("sin_entregar");
    const sinFecha = await informeAtleta({ fecha: null });
    expect((await crearAnimadores(ATLETA_U, sinFecha)).resultado).toBe("sin_fecha");
    const pasada = await informeAtleta({ fecha: "current_date - 5" });
    expect((await crearAnimadores(ATLETA_U, pasada)).resultado).toBe("pasada");
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_animadores where informe_id = any($1::uuid[])`, [[pendiente, sinPlan, sinFecha, pasada]]))[0]!.n)).toBe(0);

    const id = await informeAtleta();
    const fichas: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = await crearAnimadores(ATLETA_U, id);
      expect(r.resultado).toBe("ok");
      fichas.push(String(r.ficha));
    }
    expect((await crearAnimadores(ATLETA_U, id)).resultado).toBe("demasiadas");
    // Uno vivo como mucho; solo el último vale.
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_animadores where informe_id = $1 and quitado_at is null`, [id]))[0]!.n)).toBe(1);
    for (const f of fichas.slice(0, -1)) expect(await verAnimadores(f), "ficha anterior").toBeNull();
    expect(await verAnimadores(fichas[fichas.length - 1]!)).not.toBeNull();
    // Solo la huella; jamás una ficha en claro (por ninguna columna).
    for (const f of fichas) {
      expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_animadores a where a::text like '%' || $1 || '%'`, [f]))[0]!.n)).toBe(0);
    }
    // Quitar: el dueño sí (y la segunda vez, false); deja de funcionar al instante.
    expect(await rpc(ATLETA_U, `public.informe_carrera_animadores_quitar($1)`, [id])).toBe(true);
    expect(await rpc(ATLETA_U, `public.informe_carrera_animadores_quitar($1)`, [id])).toBe(false);
    expect(await verAnimadores(fichas[fichas.length - 1]!)).toBeNull();
  });

  it("BD-19 · animadores_ver: secreto malo/vacío/NULL, ficha con mala forma, quitada, caducada, informe no entregado o carrera pasada → error o null; y NO sale salud, peso, tomas, cafeína, hidratos, marca ni ids", async () => {
    const id = await informeAtleta();
    const r = await crearAnimadores(ATLETA_U, id);
    const ficha = String(r.ficha);
    for (const s of [MAL, "", null, "r"]) expect(ver42501(await fallaRpc(null, `public.informe_carrera_animadores_ver($1, $2)`, [s, ficha])), String(s)).toBe("42501");
    for (const f of [ficha.toUpperCase(), ficha.slice(1), ficha + "0", " " + ficha, ficha + "\n", "' or 1=1 --", "", "%", ficha.replace(/.$/, "g")]) {
      expect(await verAnimadores(f), JSON.stringify(f)).toBeNull();
    }
    expect(await rpc(null, `public.informe_carrera_animadores_ver('x', NULL)`)).toBeNull();
    const vista = await verAnimadores(ficha);
    expect(vista).not.toBeNull();
    const txt = JSON.stringify(vista);
    const prohibidos = ["peso", "atleta", ATL_A, ATLETA_U, COACH_A, id, "hidratos", "cafeina", "tomas", "sanitario", "bandera", "marca", "aparcamiento", "Parking", "duchas", "Duchas", "perfil", "respuestas"];
    expect(prohibidos.filter((x) => txt.includes(x))).toEqual([]);
    // Caducada
    await admin(`update public.informes_carrera_animadores set creado_at = now() - interval '3 days', caduca_at = now() - interval '1 hour' where informe_id = $1`, [id]);
    expect(await verAnimadores(ficha)).toBeNull();
    // Informe ya no entregado
    const id2 = await informeAtleta();
    const f2 = String((await crearAnimadores(ATLETA_U, id2)).ficha);
    expect(await verAnimadores(f2)).not.toBeNull();
    await admin(`update public.informes_carrera set estado = 'pendiente' where id = $1`, [id2]);
    expect(await verAnimadores(f2)).toBeNull();
    await admin(`update public.informes_carrera set estado = 'listo' where id = $1`, [id2]);
    expect(await verAnimadores(f2)).not.toBeNull();
    // La carrera pasó hace más de 3 días (aunque el enlace no haya caducado en su fila)
    await admin(`update public.informes_carrera set fecha_carrera = current_date - 4 where id = $1`, [id2]);
    expect(await verAnimadores(f2)).toBeNull();
    // Quitada
    const id3 = await informeAtleta();
    const f3 = String((await crearAnimadores(ATLETA_U, id3)).ficha);
    await rpc(ATLETA_U, `public.informe_carrera_animadores_quitar($1)`, [id3]);
    expect(await verAnimadores(f3)).toBeNull();
    // La huella en la tabla NO sirve de ficha (no se puede «rehashear»).
    const huella = (await admin<{ h: string }>(`select huella as h from public.informes_carrera_animadores where informe_id = $1`, [id]))[0]!.h;
    expect(await verAnimadores(huella)).toBeNull();
  });
});

/* ═══════════════════ 4 · PREVISIÓN (47) ═══════════════════ */

const contenidoPrev = (extra: Record<string, unknown> = {}) => ({
  fecha_carrera: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10),
  dias_antes: 2,
  clima: { temp_max: 21 },
  estructura: { entradas: { respuestas: {} }, cifras: { plan: {} }, secciones: [{ clave: "resumen", texto: "x" }] },
  cambios: {},
  conflictos: [],
  resumen: { antes: 18, ahora: 21 },
  tipo: "solo_tiempo",
  ...extra,
});
const guardarPrev = (id: string, base: number | null = 1, c: unknown = contenidoPrev(), secreto: string | null = "x") =>
  rpc<string>(null, `public.informe_prevision_guardar($1, $2, $3, $4::jsonb)`, [secreto, id, base, JSON.stringify(c)]);
const nPrev = async (id: string) => Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_previsiones where informe_id = $1`, [id]))[0]!.n);
async function versionExtra(informe: string, n: number) {
  await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado) values ($1, $2, 'regenerar', 'borrador')`, [informe, n]);
}

describe("4 · previsión (47)", () => {
  it("BD-20 · para_prevision / guardar / caducar: secreto malo, vacío o NULL no leen ni escriben (con efectos comprobados), con las tres personas", async () => {
    const id = await informeAtleta({ fecha: "current_date + 1" });
    const antes = await conteos();
    for (const s of [MAL, "", null, "r"]) {
      for (const p of [null, COACH_A, COACH_B, ATLETA_U, SUELTO, PRUEBA] as P[]) {
        expect(ver42501(await fallaRpc(p, `public.informes_carrera_para_prevision($1, current_date, current_date + 3, 50)`, [s])), `para ${String(s)} ${p}`).toBe("42501");
        expect(ver42501(await fallaRpc(p, `public.informe_prevision_guardar($1, $2, 1, $3::jsonb)`, [s, id, JSON.stringify(contenidoPrev())])), `guardar ${String(s)} ${p}`).toBe("42501");
        expect(ver42501(await fallaRpc(p, `public.informes_carrera_previsiones_caducar($1, current_date + 9999)`, [s])), `caducar ${String(s)} ${p}`).toBe("42501");
      }
    }
    expect(await conteos()).toEqual(antes);
    // Con el secreto sí (control), y respeta límites de ventana y de filas.
    const ok = await q<{ id: string }>(null, `select * from public.informes_carrera_para_prevision('x', current_date, current_date + 3, 1)`);
    expect(ok.length).toBe(1);
    expect((await fallaRpc(null, `public.informes_carrera_para_prevision('x', current_date, current_date + 8, 5)`))?.code).toBe("22023");
    expect((await fallaRpc(null, `public.informes_carrera_para_prevision('x', current_date, current_date - 1, 5)`))?.code).toBe("22023");
    expect((await fallaRpc(null, `public.informes_carrera_para_prevision('x', NULL, current_date, 5)`))?.code).toBe("22023");
    expect((await q(null, `select * from public.informes_carrera_para_prevision('x', current_date - 1, current_date + 6, -5)`)).length).toBeLessThanOrEqual(1);
  });

  it("BD-21 · informe_prevision_decidir: COACH_B, ATLETA, SUELTO, PRUEBA y anon no deciden; el dueño no puede usar versiones de otro expediente ni anteriores a la base; no se decide dos veces", async () => {
    const id = await informeAtleta();
    const otro = await informeAtleta();
    await versionExtra(id, 2);
    await versionExtra(otro, 2);
    const pid = await guardarPrev(id);
    const estado = async () => (await admin<{ estado: string; version_n: number | null }>(`select estado, version_n from public.informes_carrera_previsiones where id = $1`, [pid]))[0]!;
    for (const [n, p] of [["COACH_B", COACH_B], ["ATLETA_U", ATLETA_U], ["SUELTO", SUELTO], ["PRUEBA", PRUEBA], ["ATLETA_B", ATLETA_B_U], ["anon", null]] as [string, P][]) {
      expect(ver42501(await fallaRpc(p, `public.informe_prevision_decidir($1, 'aprobada', 2)`, [pid])), n).toBe("42501");
    }
    expect((await estado()).estado).toBe("pendiente");
    const d = (est: string, v: number | null) => fallaRpc(COACH_A, `public.informe_prevision_decidir($1, $2, $3)`, [pid, est, v]);
    expect((await d("sustituida", 2))?.code).toBe("22023");
    expect((await d("caducada", 2))?.code).toBe("22023");
    expect((await d("aprobada", null))?.code).toBe("55000");
    expect((await d("aprobada", 1))?.code).toBe("55000"); // ≤ base
    expect((await d("aprobada", 0))?.code).toBe("55000");
    expect((await d("aprobada", 99))?.code).toBe("55000"); // no existe
    expect((await d("en_revision", 2 + 1000))?.code).toBe("55000");
    expect((await fallaRpc(COACH_A, `public.informe_prevision_decidir($1::uuid, 'aprobada', 2)`, [NADIE]))?.code).toBe("42501");
    expect((await estado()).estado).toBe("pendiente");
    // Con la versión de OTRO expediente (la n=2 existe en los dos): ha de usar la suya, y la n=3 de otro no vale.
    await versionExtra(otro, 3);
    expect((await d("aprobada", 3))?.code).toBe("55000");
    // Flujo legítimo: pendiente → en_revision → aprobada; después, ya no.
    expect(await rpc(COACH_A, `public.informe_prevision_decidir($1, 'en_revision', 2)`, [pid])).toBe(true);
    expect((await d("en_revision", 2))?.code).toBe("55000");
    expect(await rpc(COACH_A, `public.informe_prevision_decidir($1, 'aprobada', 2)`, [pid])).toBe(true);
    expect((await d("descartada", null))?.code).toBe("55000");
    expect((await d("aprobada", 2))?.code).toBe("55000");
    const [f] = await admin<{ estructura: unknown }>(`select estructura from public.informes_carrera_previsiones where id = $1`, [pid]);
    expect(f!.estructura).toEqual({});
  });

  it("BD-22 · guardar con jsonb mal formado / desmesurado / incoherente: se rechaza y NO se guarda nada", async () => {
    const id = await informeAtleta();
    const grande = (n: number) => "x".repeat(n);
    const casos: Record<string, unknown> = {
      sin_clima: { ...contenidoPrev(), clima: undefined },
      clima_array: contenidoPrev({ clima: [] }),
      estructura_sin_entradas: contenidoPrev({ estructura: { cifras: {}, secciones: [] } }),
      estructura_secciones_objeto: contenidoPrev({ estructura: { entradas: {}, cifras: {}, secciones: {} } }),
      estructura_gigante: contenidoPrev({ estructura: { entradas: {}, cifras: {}, secciones: [{ t: grande(410_000) }] } }),
      resumen_gigante: contenidoPrev({ resumen: { x: grande(33_000) } }),
      cambios_gigante: contenidoPrev({ cambios: { x: grande(33_000) } }),
      conflictos_objeto: contenidoPrev({ conflictos: {} }),
      tipo_raro: contenidoPrev({ tipo: "otra" }),
      dias_3: contenidoPrev({ dias_antes: 3 }),
      dias_menos1: contenidoPrev({ dias_antes: -1 }),
      dias_cadena: contenidoPrev({ dias_antes: "1" }),
      dias_1e400: contenidoPrev({ dias_antes: 1e400 as unknown as number }),
      fecha_mal: contenidoPrev({ fecha_carrera: "26-12-06" }),
      fecha_imposible: contenidoPrev({ fecha_carrera: "2026-13-45" }),
      consultado_numero: contenidoPrev({ consultado_at: 5 }),
      consultado_mal: contenidoPrev({ consultado_at: "ayer por la tarde" }),
      array_en_la_raiz: [],
    };
    const aceptados: string[] = [];
    for (const [n, c] of Object.entries(casos)) {
      const f = await intenta(null, `select public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [id, typeof c === "string" ? c : JSON.stringify(c)]);
      if (!f) aceptados.push(n);
    }
    // La 1e400 no se puede serializar con JSON.stringify (da null): el caso real lo lanzamos a mano.
    const f400 = await intenta(null, `select public.informe_prevision_guardar('x', $1, 1, jsonb_set($2::jsonb, '{dias_antes}', '1e400'::jsonb))`, [id, JSON.stringify(contenidoPrev())]);
    if (!f400) aceptados.push("dias_1e400(real)");
    expect(aceptados).toEqual([]);
    expect(await nPrev(id)).toBe(0);
    // Control: el bueno entra; con la base equivocada o el informe sin entregar, no.
    expect(await guardarPrev(id)).toMatch(/^[0-9a-f-]{36}$/);
    expect((await fallaRpc(null, `public.informe_prevision_guardar('x', $1, 2, $2::jsonb)`, [id, JSON.stringify(contenidoPrev())]))?.code).toBe("55000");
    const pend = await informeAtleta({ estado: "pendiente" });
    expect((await fallaRpc(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [pend, JSON.stringify(contenidoPrev())]))?.code).toBe("55000");
    expect((await fallaRpc(null, `public.informe_prevision_guardar('x', $1::uuid, 1, $2::jsonb)`, [NADIE, JSON.stringify(contenidoPrev())]))?.code).toBe("55000");
  });

  // ARREGLADO (bajo, 4-dic) en la 57 (20261204110000_bateria_bajas.sql).
  it("BD-22b · guardar: `clima` y `conflictos` también tienen tope de tamaño (estructura, cambios y resumen lo tienen; el CHECK de estas dos columnas solo mira el tipo)", async () => {
    const id = await informeAtleta();
    const aceptados: string[] = [];
    const grande = (n: number) => "x".repeat(n);
    for (const [n, c] of Object.entries({
      clima_gigante_1_5MB: contenidoPrev({ clima: { x: grande(1_500_000) } }),
      conflictos_gigante_1_5MB: contenidoPrev({ conflictos: [grande(1_500_000)] }),
    })) {
      const f = await intenta(null, `select public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [id, JSON.stringify(c)]);
      if (!f) aceptados.push(n);
    }
    expect(aceptados).toEqual([]);
    expect(await nPrev(id)).toBe(0);
  });

  it("BD-23 · una pendiente por expediente: guardar otra sustituye a la anterior y le vacía la estructura; caducar solo toca pendientes de carreras pasadas", async () => {
    const id = await informeAtleta();
    const a = await guardarPrev(id);
    const b = await guardarPrev(id, 1, contenidoPrev({ tipo: "revisar" }));
    const filas = await admin<{ id: string; estado: string; estructura: unknown }>(`select id, estado, estructura from public.informes_carrera_previsiones where informe_id = $1`, [id]);
    expect(filas.find((x) => x.id === a)).toMatchObject({ estado: "sustituida", estructura: {} });
    expect(filas.find((x) => x.id === b)!.estado).toBe("pendiente");
    expect(filas.filter((x) => x.estado === "pendiente").length).toBe(1);
    expect(await rpc(null, `public.informes_carrera_previsiones_caducar('x', current_date)`)).toBe(0); // la carrera es futura
    const n = await rpc<number>(null, `public.informes_carrera_previsiones_caducar('x', current_date + 30)`);
    expect(n).toBeGreaterThanOrEqual(1);
    const [c] = await admin<{ estado: string; estructura: unknown }>(`select estado, estructura from public.informes_carrera_previsiones where id = $1`, [b]);
    expect(c).toMatchObject({ estado: "caducada", estructura: {} });
    expect((await admin<{ estado: string }>(`select estado from public.informes_carrera_previsiones where id = $1`, [a]))[0]!.estado).toBe("sustituida");
    expect((await fallaRpc(null, `public.informes_carrera_previsiones_caducar('x', NULL)`))?.code).toBe("22023");
  });
});

/* ═══════════════════ 5 · FORMULARIO PÚBLICO (49–52, 55) ═══════════════════ */

const TABLAS_DE_PETICION = ["public.peticiones_informe", "public.informes_carrera", "public.consentimientos", "public.destinatarios_comerciales", "private.preparar_envios"];
async function filasPeticion(): Promise<number[]> {
  const out: number[] = [];
  for (const t of TABLAS_DE_PETICION) out.push(Number((await admin<{ n: string }>(`select count(*) as n from ${t}`))[0]!.n));
  return out;
}
const sumaAmbito = async (ambito: string) => Number((await admin<{ n: string }>(`select coalesce(sum(cuenta),0) as n from private.informes_peticiones where ambito = $1`, [ambito]))[0]!.n);

describe("5 · formulario público · el entrenador sale de la dirección", () => {
  it("BD-24 · suplantación de la dirección (mayúsculas, espacios, saltos, comodines, homoglifos, vacía, NULL, gigante): apagado, sin filas y sin contadores", async () => {
    const slugs: (string | null)[] = ["BORJA-A", " borja-a", "borja-a ", "borja-a\n", "borja-a\t", "borja-a%", "%", "_", "borja_a", "borja-a-", "bоrja-a" /* о cirílica */, "ｂｏｒｊａ-ａ", "", "x", "borja-a'--", "a".repeat(10_000), null, SLUG_B + "x"];
    const antes = await filasPeticion();
    const contadores = await conteos();
    const colados: string[] = [];
    for (const s of slugs) {
      const r = await pedirRaw({ slug: s });
      if (r.resultado !== "apagado") colados.push(`${JSON.stringify(s)?.slice(0, 30)} → ${JSON.stringify(r)}`);
      const e = await rpc(null, `public.informe_publico_entrenador('x', $1)`, [s]);
      if (e !== false) colados.push(`informe_publico_entrenador(${JSON.stringify(s)?.slice(0, 20)}) = ${e}`);
      const f = await rpc(null, `public.informe_publico_formulario('x', $1)`, [s]);
      if (f !== null) colados.push(`informe_publico_formulario(${JSON.stringify(s)?.slice(0, 20)}) = ${JSON.stringify(f)}`);
    }
    expect(colados).toEqual([]);
    expect(await filasPeticion()).toEqual(antes);
    expect(await conteos()).toEqual(contadores);
    // Control: la buena funciona.
    expect((await pedirRaw({ slug: SLUG })).resultado).toBe("ok");
    expect(await rpc(null, `public.informe_publico_entrenador('x', $1)`, [SLUG])).toBe(true);
  });

  it("BD-25 · una dirección solo vale si es de un COACH/ADMIN con formulario encendido y el encargo vigente: activo=false, sin encargo, rol atleta, rol prueba, encargo retirado, rol cambiado → apagado antes de contar nada", async () => {
    const contadores = await conteos();
    const antes = await filasPeticion();
    for (const s of ["apagado-d", "sin-encargo", "atleta-form", "prueba-form"]) {
      const r = await pedirRaw({ slug: s });
      expect(r.resultado, s).toBe("apagado");
      expect(await rpc(null, `public.informe_publico_entrenador('x', $1)`, [s]), s).toBe(false);
      expect(await rpc(null, `public.informe_publico_formulario('x', $1)`, [s]), s).toBeNull();
    }
    expect(await filasPeticion()).toEqual(antes);
    expect(await conteos()).toEqual(contadores);
    // B tiene encargo: sirve. Le quitamos el encargo → deja de servir; se lo ponemos → vuelve.
    expect((await pedirRaw({ slug: SLUG_B })).resultado).toBe("ok");
    const [enc] = await admin<{ version: string; texto: string }>(`select version, texto from public.encargos_del_entrenador where coach_id = $1`, [COACH_B]);
    await admin(`delete from public.encargos_del_entrenador where coach_id = $1`, [COACH_B]);
    try {
      expect((await pedirRaw({ slug: SLUG_B })).resultado).toBe("apagado");
    } finally {
      await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [COACH_B, enc!.version, enc!.texto]);
    }
    expect((await pedirRaw({ slug: SLUG_B })).resultado).toBe("ok");
    // Cambia el rol de B a atleta: ya no recibe.
    await admin(`update public.profiles set role = 'athlete' where id = $1`, [COACH_B]);
    try {
      expect((await pedirRaw({ slug: SLUG_B })).resultado).toBe("apagado");
    } finally {
      await admin(`update public.profiles set role = 'coach' where id = $1`, [COACH_B]);
    }
    // El slug solo cambia por el dueño de la BD: una sesión de entrenador no lo toca.
    expect(ver42501(await intenta(COACH_A, `update public.formularios_publicos set slug = 'otro-slug'`))).toBe("42501");
    expect(ver42501(await intenta(COACH_A, `insert into public.formularios_publicos (coach_id, slug, activo) values ($1, 'nuevo-slug', true)`, [COACH_A]))).toBe("42501");
  });

  it("BD-26 · formularios_publicos: el slug y el nombre tienen forma fija (mayúsculas, rutas reservadas, guiones, longitud, saltos de línea) incluso para service_role", async () => {
    const malos = ["BORJA", "ab", "-abc", "abc-", "a".repeat(41), "mis-datos", "informe", "baja", "borrado", "condiciones", "guia", "con espacio", "con_guion_bajo", "ñandú", "x/../y", "a%20b"];
    const colados: string[] = [];
    for (const s of malos) {
      const f = await adminFalla(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, $2, false)`, [u(700 + Math.floor(Math.random() * 1e6)), s]);
      if (!f) colados.push(s);
      else if (!/foreign key|formularios_publicos_slug_(forma|libre)|violates/.test(f.msg)) colados.push(`${s}: ${f.msg}`);
    }
    // el coach_id debe existir: las filas de arriba chocan primero con la FK; repetimos con un perfil real.
    const colados2: string[] = [];
    let i = 0;
    for (const s of malos) {
      const id = u(800 + i++);
      await admin(`insert into public.profiles values ($1, 'coach', 'Tmp') on conflict do nothing`, [id]);
      const f = await adminFalla(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, $2, false)`, [id, s]);
      if (!f) colados2.push(s);
    }
    expect(colados).toEqual([]);
    expect(colados2).toEqual([]);
    for (const nom of ["a", "x".repeat(81), "con\nsalto", "con\ttab", "   "]) {
      const f = await adminFalla(`update public.formularios_publicos set nombre = $2 where coach_id = $1`, [COACH_D, nom]);
      expect(f ? f.code : "NO FALLÓ", JSON.stringify(nom)).toBe("23514");
    }
  });

  it("BD-27 · la sobrecarga RETIRADA (uuid del entrenador) responde `retirada`, no escribe nada ni siquiera con el uuid de un entrenador válido, y pide secreto", async () => {
    const antes = await filasPeticion();
    const contadores = await conteos();
    for (const coach of [COACH_A, COACH_B, NADIE]) {
      const r = await rpc<Record<string, unknown>>(
        null,
        `public.informe_publico_pedir('x', $1, $2::uuid, $3::uuid, '18_o_mas', true, $4::jsonb, $5::jsonb, NULL, false)`,
        [ip(), coach, CAT, JSON.stringify(RESP_OK), JSON.stringify([CASILLA_AUTO, NEXO_NO])],
      );
      expect(r).toEqual({ resultado: "retirada" });
    }
    for (const s of [MAL, "", null]) {
      expect(ver42501(await fallaRpc(null, `public.informe_publico_pedir($1, $2, $3::uuid, $4::uuid, '18_o_mas', true, '{}'::jsonb, '[]'::jsonb, NULL, false)`, [s, ip(), COACH_A, CAT])), String(s)).toBe("42501");
    }
    expect(await filasPeticion()).toEqual(antes);
    expect(await conteos()).toEqual(contadores);
  });

  it("BD-28 · huella de IP: solo 64 hex en minúscula; mayúsculas, 63/65, vacía, NULL, con salto → datos_no_validos y SIN contadores", async () => {
    const buena = ip();
    const malas = [buena.toUpperCase().replace(/C/g, "C"), buena.slice(1), buena + "0", "", null, buena + "\n", " " + buena, "g".repeat(64), "0".repeat(64) + "0".repeat(64)];
    // La mayúscula solo existe si el hex lleva letras: forzamos una con letras.
    malas[0] = "ABCDEF".repeat(10) + "ABCD";
    const contadores = await conteos();
    for (const h of malas) {
      const r = await pedirRaw({ huella: h });
      expect(r.resultado, JSON.stringify(h)).toBe("datos_no_validos");
    }
    expect(await conteos()).toEqual(contadores);
    expect((await pedirRaw({ huella: "abcdef".repeat(10) + "abcd" })).resultado).toBe("ok");
  });

  it("BD-29 · tope por IP (hora): cuenta TAMBIÉN los intentos inválidos; otra IP no se ve afectada; y no hay forma de cambiar de «cuenta» con la misma IP", async () => {
    await admin(`update private.informes_parametros set valor = 3 where clave = 'max_por_ip_hora'`);
    const IP = ip();
    const rs: string[] = [];
    for (let i = 0; i < 3; i++) rs.push(String((await pedirRaw({ huella: IP })).resultado));
    expect(rs).toEqual(["ok", "ok", "ok"]);
    expect((await pedirRaw({ huella: IP })).resultado).toBe("demasiadas");
    // inválida con la misma IP: también bloqueada (no se prueba sin coste)
    expect((await pedirRaw({ huella: IP, respuestas: { peso: 70 } })).resultado).toBe("demasiadas");
    // otra IP, bien
    expect((await pedirRaw({ huella: ip() })).resultado).toBe("ok");
    // Una sesión (anon/atleta/entrenador) no puede tocar ni leer los contadores.
    for (const p of [null, COACH_A, ATLETA_U] as P[]) {
      expect(ver42501(await intenta(p, `delete from private.informes_peticiones`)), String(p)).toBe("42501");
      expect(ver42501(await intenta(p, `update private.informes_parametros set valor = 100000 where clave = 'max_por_ip_hora'`)), String(p)).toBe("42501");
    }
  });

  it("BD-30 · tope por correo (3 al día): mayúsculas y espacios del MISMO buzón cuentan juntos (3 ok, la 4.ª demasiadas)", async () => {
    const base = correo();
    const [local, dom] = base.split("@");
    const variantes = [base, `${local!.toUpperCase()}@${dom}`, ` ${base} `, `${local}@${dom!.toUpperCase()}`];
    const rs: string[] = [];
    for (const v of variantes) rs.push(String((await pedirRaw({ email: v, aviso: true })).resultado));
    expect(rs).toEqual(["ok", "ok", "ok", "demasiadas"]);
  });

  // ARREGLADO (bajo, 4-dic) en la 57 (20261204110000_bateria_bajas.sql).
  it("BD-31 · tope por correo: el sub-direccionamiento (+etiqueta) y los puntos de Gmail del MISMO buzón NO deberían dar 3 cuentas nuevas cada uno (informativo: coste = spam a un tercero)", async () => {
    const n = ++mailN;
    const variantes = [`lola${n}@gmail.com`, `lola${n}+a@gmail.com`, `lola${n}+b@gmail.com`, `lola${n}+c@gmail.com`];
    const rs: string[] = [];
    for (const v of variantes) rs.push(String((await pedirRaw({ email: v, aviso: true })).resultado));
    expect(rs).toEqual(["ok", "ok", "ok", "demasiadas"]);
  });

  it("BD-32 · correos mal formados (tab, salto, NBSP, anchos completos, cirílico, .invalid, sin punto, local >64, >254): email_no_valido, sin filas y sin contar el correo ni el global", async () => {
    const malos = ["a\t@x.es", "a@x.es\n", "a b@x.es", "ａ@x.es", "а@x.es" /* а cirílica */, "a@x.invalid", "a@sin-correo.invalid", "a@localhost", "a@@x.es", "a b@x.es", "a".repeat(65) + "@x.es", "a@" + "b".repeat(250) + ".es", "@x.es", "a@x", "a@-x.es", "a@x-.es", "a@x..es", "<script>@x.es", "a@x.es;b@y.es", "a@x.es,b@y.es", "'--@x.es"];
    const antes = await filasPeticion();
    const em = await sumaAmbito("email_dia");
    const gl = (await sumaAmbito("global_hora")) + (await sumaAmbito("global_dia"));
    const aceptados: string[] = [];
    for (const m of malos) {
      const r = await pedirRaw({ email: m, aviso: true });
      if (r.resultado !== "email_no_valido") aceptados.push(`${JSON.stringify(m).slice(0, 40)} → ${r.resultado}`);
    }
    expect(aceptados).toEqual([]);
    expect(await filasPeticion()).toEqual(antes);
    expect(await sumaAmbito("email_dia")).toBe(em);
    expect((await sumaAmbito("global_hora")) + (await sumaAmbito("global_dia"))).toBe(gl);
  });

  it("BD-33 · S-01: lo inválido no cuenta en el global — 120 intentos inválidos de una IP no bloquean a otra", async () => {
    await admin(`update private.informes_parametros set valor = 5 where clave in ('max_global_hora', 'max_global_dia')`);
    await admin(`update private.informes_parametros set valor = 3 where clave in ('max_por_ip_hora')`);
    const g0 = (await sumaAmbito("global_hora")) + (await sumaAmbito("global_dia"));
    const malaIP = ip();
    for (let i = 0; i < 120; i++) await pedirRaw({ huella: malaIP, respuestas: { peso: 70 } });
    // También con otras IP distintas (cada una dentro de su tope) pero respuestas inválidas.
    for (let i = 0; i < 20; i++) await pedirRaw({ respuestas: { peso: 70 } });
    expect((await sumaAmbito("global_hora")) + (await sumaAmbito("global_dia"))).toBe(g0);
    const r = await pedirRaw({ huella: ip() });
    expect(r.resultado).toBe("ok");
    // Control: lo VÁLIDO sí llena el global (5 en la hora): del 6.º en adelante, demasiadas.
    const rs: string[] = [];
    for (let i = 0; i < 6; i++) rs.push(String((await pedirRaw({ huella: ip() })).resultado));
    expect(rs.filter((x) => x === "demasiadas").length).toBeGreaterThanOrEqual(1);
  });
});

describe("5b · formulario público · validación de entradas", () => {
  it("BD-34 · respuestas: tamaño, claves desconocidas, anidados, números como cadena, notación, fraccionarios, negativos, NaN/Infinity, hotel y productos mal formados → datos_no_validos y 0 filas", async () => {
    const hotel = (h: unknown) => ({ ...RESP_OK, hotel: h });
    const libre = (extra: Record<string, unknown>) => ({ libre: { tipo: "gel", hidratos_g: 25, ...extra } });
    const malos: Record<string, unknown> = {
      clave_desconocida_peso: { ...RESP_OK, peso_kg: 70 },
      clave_desconocida_email: { ...RESP_OK, email: "a@b.es" },
      clave_texto_libre: { ...RESP_OK, notas: "me duele la rodilla" },
      objetivo_anidado: { objetivo: { x: 1 } },
      objetivo_numero: { objetivo: 5 },
      objetivo_array: { objetivo: ["terminar"] },
      objetivo_mayusculas: { objetivo: "TERMINAR" },
      objetivo_fuera_de_lista: { objetivo: "ganar" },
      objetivo_booleano: { objetivo: true },
      tiempo_cadena: { tiempo_objetivo_min: "90" },
      tiempo_fraccion: { tiempo_objetivo_min: 90.5 },
      tiempo_negativo: { tiempo_objetivo_min: -90 },
      tiempo_bajo: { tiempo_objetivo_min: 5 },
      tiempo_alto: { tiempo_objetivo_min: 3001 },
      tiempo_nan: { tiempo_objetivo_min: "NaN" },
      tiempo_infinity: { tiempo_objetivo_min: "Infinity" },
      tiempo_booleano: { tiempo_objetivo_min: true },
      marca_cadena: { marca_s: "3600" },
      marca_baja: { marca_s: 599 },
      marca_alta: { marca_s: 36001 },
      hotel_4_decimales: hotel({ lat: 39.4691, lon: -0.376 }),
      hotel_extra: hotel({ lat: 39.469, lon: -0.376, nombre: "Hotel Rex" }),
      hotel_cadenas: hotel({ lat: "39.469", lon: "-0.376" }),
      hotel_fuera_rango: hotel({ lat: 91, lon: 0 }),
      hotel_sin_lon: hotel({ lat: 39.469 }),
      hotel_array: hotel([39.469, -0.376]),
      hotel_cadena: hotel("Valencia"),
      hotel_vacio: hotel({}),
      productos_no_array: { productos: {} },
      productos_7: { productos: Array.from({ length: 7 }, (_, i) => libre({ nombre: `p${i}` })) },
      productos_dos_claves: { productos: [{ ref: u(1), libre: {} }] },
      productos_ref_repetida: { productos: [{ ref: u(1) }, { ref: u(1).toUpperCase() }] },
      productos_ref_mal: { productos: [{ ref: "no-es-uuid" }] },
      productos_tipo_malo: { productos: [libre({ tipo: "inyeccion" })] },
      productos_hidratos_negativos: { productos: [libre({ hidratos_g: -5 })] },
      productos_hidratos_151: { productos: [libre({ hidratos_g: 151 })] },
      productos_hidratos_2_decimales: { productos: [libre({ hidratos_g: 25.55 })] },
      productos_cafeina_alta: { productos: [libre({ cafeina_mg: 401 })] },
      productos_clave_extra: { productos: [libre({ kcal: 100 })] },
      productos_nombres_enormes: { productos: Array.from({ length: 6 }, () => libre({ nombre: "x".repeat(500) })) },
      enorme_2049_bytes: { ...RESP_OK, productos: Array.from({ length: 6 }, (_, i) => libre({ nombre: "n".repeat(60) + i })), relleno: "z".repeat(2100) },
      array_en_la_raiz: [],
      cadena_en_la_raiz: "terminar",
    };
    const antes = await filasPeticion();
    const aceptados: string[] = [];
    for (const [n, r] of Object.entries(malos)) {
      const x = await pedirRaw({ respuestas: r });
      if (x.resultado !== "datos_no_validos") aceptados.push(`${n} → ${x.resultado}`);
    }
    expect(aceptados).toEqual([]);
    // (las cadenas en la raíz y los arrays las rechaza la comprobación de tipo; ningún caso ha escrito nada)
    expect(await filasPeticion()).toEqual(antes);
    // Controles: lo bueno entra.
    const buenos: Record<string, unknown> = {
      vacio: {},
      todo_valido: { ...RESP_OK, tiempo_objetivo_min: 1e3, marca_s: 3600, marca_distancia: "10k", cafeina_quiere: "no", hotel: { lat: 39.469, lon: -0.376 }, productos: [libre({ nombre: "Gel X" })] },
      nulos: { objetivo: null, hotel: null },
    };
    for (const [n, r] of Object.entries(buenos)) expect((await pedirRaw({ respuestas: r })).resultado, n).toBe("ok");
  });

  it("BD-35 · casillas: 0/3 elementos, tipos repetidos o desconocidos, versión de 41 caracteres o con mayúsculas, texto de 0/2001 o en blanco, otorgado no booleano, informe en «no» → sin filas", async () => {
    const A = CASILLA_AUTO;
    const N = NEXO_NO;
    const malos: Record<string, [unknown, string]> = {
      cero: [[], "sin_consentimiento"],
      tres: [[A, N, { ...A, tipo: "comunicaciones_entrenador" }], "sin_consentimiento"],
      nulo: [null, "sin_consentimiento"],
      objeto_no_array: [{ tipo: "informe_carrera" }, "sin_consentimiento"],
      informe_en_no: [[{ ...A, otorgado: false }, N], "sin_consentimiento"],
      solo_la_de_nexo: [[N], "sin_consentimiento"],
      tipo_repetido: [[A, { ...A, version: "pc-condiciones-borrador-2026-12-01.1" }], "datos_no_validos"],
      tipo_desconocido: [[A, { ...N, tipo: "salud_ia" }], "datos_no_validos"],
      version_41: [[{ ...A, version: "a".repeat(41) }, N], "datos_no_validos"],
      version_mayusculas: [[{ ...A, version: "PC-COND-AUTO-X" }, N], "datos_no_validos"],
      version_guion_bajo: [[{ ...A, version: "pc_cond_auto_x" }, N], "datos_no_validos"],
      version_espacio: [[{ ...A, version: "pc cond auto" }, N], "datos_no_validos"],
      version_vacia: [[{ ...A, version: "" }, N], "datos_no_validos"],
      texto_2001: [[{ ...A, texto: "x".repeat(2001) }, N], "datos_no_validos"],
      texto_vacio: [[{ ...A, texto: "" }, N], "datos_no_validos"],
      texto_numero: [[{ ...A, texto: 5 }, N], "datos_no_validos"],
      otorgado_cadena: [[{ ...A, otorgado: "true" }, N], "datos_no_validos"],
      otorgado_nulo: [[{ ...A, otorgado: null }, N], "datos_no_validos"],
      elemento_no_objeto: [["texto", N], "datos_no_validos"],
      sin_la_de_nexo_con_18: [[A], "datos_no_validos"],
    };
    const antes = await filasPeticion();
    const mal: string[] = [];
    for (const [n, [c, esperado]] of Object.entries(malos)) {
      const r = await pedirRaw({ consentimientos: c });
      if (r.resultado !== esperado) mal.push(`${n}: esperaba ${esperado}, dio ${r.resultado}`);
    }
    expect(mal).toEqual([]);
    expect(await filasPeticion()).toEqual(antes);
    // Controles: 40 caracteres de versión y 2000 de texto, bien.
    expect((await pedirRaw({ consentimientos: [{ ...A, version: "a".repeat(40), texto: "x".repeat(2000) }, N] })).resultado).toBe("ok");
  });

  // ARREGLADO (bajo, 4-dic) en la 57 (20261204110000_bateria_bajas.sql).
  it("BD-35b · casillas: la prueba de consentimiento no admite un texto en blanco ni una versión que no sea cadena (informativo: prueba débil, no abre nada)", async () => {
    const casos: Record<string, unknown> = {
      texto_en_blanco: [{ ...CASILLA_AUTO, texto: "   " }, NEXO_NO],
      texto_un_espacio: [{ ...CASILLA_AUTO, texto: " " }, NEXO_NO],
      version_numero: [{ ...CASILLA_AUTO, version: 5 }, NEXO_NO],
      version_booleana: [{ ...CASILLA_AUTO, version: true }, NEXO_NO],
    };
    const aceptados: string[] = [];
    for (const [n, c] of Object.entries(casos)) {
      const r = await pedirRaw({ consentimientos: c });
      if (r.resultado === "ok") aceptados.push(n);
    }
    expect(aceptados).toEqual([]);
  });

  it("BD-36 · una versión de casilla FALSIFICADA `pc-cond-auto-x` con el interruptor del entrenador apagado nunca abre la entrega automática; con la casilla normal tampoco aunque esté encendido", async () => {
    // interruptor apagado (beforeEach): petición válida con casilla falsificada
    const falsa = { tipo: "informe_carrera", version: "pc-cond-auto-x", otorgado: true, texto: "x" };
    const p = await pedir({ consentimientos: [falsa, NEXO_NO] });
    const antes = await conteos();
    expect(await abrir(p.informe)).toEqual({ resultado: "apagado" });
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_versiones where informe_id = $1`, [p.informe]))[0]!.n)).toBe(0);
    expect(await conteos()).toEqual(antes);
    expect(await hoy()).toBe(0);
    // Encendido pero con la casilla normal: sin_aviso.
    await encenderA();
    const n = await pedir({ casilla: undefined, consentimientos: [CASILLA_NORMAL, NEXO_NO] } as OpcPedir);
    expect(await abrir(n.informe)).toEqual({ resultado: "sin_aviso" });
    // Casilla auto otorgada = false (informe_carrera): la petición ni se acepta.
    expect((await pedirRaw({ consentimientos: [{ ...CASILLA_AUTO, otorgado: false }, NEXO_NO] })).resultado).toBe("sin_consentimiento");
    // Casilla auto de OTRA petición no sirve a esta (se mira por peticion_id).
    const otra = await pedir();
    const sin = await pedir({ consentimientos: [CASILLA_NORMAL, NEXO_NO] });
    expect(await abrir(sin.informe)).toEqual({ resultado: "sin_aviso" });
    expect((await abrir(otra.informe)).resultado).toBe("ok");
  });

  it("BD-37 · menores: 14-17 con la casilla de avisos otorgada se rechaza; 14-17 con la casilla auto → abrir devuelve `menor` y entregar `no_toca`/`menor` y nada se entrega; menos de 14 → NINGUNA fila ni contador en ninguna tabla", async () => {
    // (a) 14-17 + comunicaciones_entrenador otorgado → rechazada
    const antes = await filasPeticion();
    expect((await pedirRaw({ tramo: "14_a_17", consentimientos: [CASILLA_AUTO, NEXO_SI] })).resultado).toBe("datos_no_validos");
    expect((await pedirRaw({ tramo: "14_a_17", consentimientos: [CASILLA_AUTO, NEXO_SI], email: correo(), aviso: true })).resultado).toBe("datos_no_validos");
    expect(await filasPeticion()).toEqual(antes);
    // (b) 14-17 con casilla auto, interruptor encendido
    await encenderA();
    const m = await pedir({ tramo: "14_a_17" });
    expect(await abrir(m.informe)).toEqual({ resultado: "menor" });
    expect(await entregar(m.informe)).toEqual({ resultado: "no_toca" });
    expect(await estadoDe(m.informe)).toMatchObject({ estado: "pendiente", vestado: null });
    expect(await entregasAuto(m.informe)).toBe(0);
    // (b2) aunque un servidor con el secreto abra una versión «automática» a mano, entregar vuelve a mirar la edad
    await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, automatica) values ($1, 1, 'solicitud', 'generando', true)`, [m.informe]);
    await admin(`update public.informes_carrera set version_borrador = 1 where id = $1`, [m.informe]);
    await guardar(m.informe);
    expect((await entregar(m.informe)).resultado).toBe("menor");
    expect((await verFicha(m.ficha))!.informe).toMatchObject({ estado: "pendiente" });
    // (c) menos de 14: nada, en ninguna tabla, ni contadores
    const c0 = await conteos();
    const f0 = await filasPeticion();
    for (const huella of [ip(), "mala", null]) {
      const r = await pedirRaw({ tramo: "menos_de_14", huella, email: correo(), aviso: true, consentimientos: [CASILLA_AUTO, NEXO_NO] });
      expect(r).toEqual({ resultado: "menor_de_14" });
    }
    expect(await conteos()).toEqual(c0);
    expect(await filasPeticion()).toEqual(f0);
  });

  // DESCARTADO (bajo, 4-dic): `confirmado_en` es NOT NULL y ordena la vista del entrenador; su significado («marcó») ya está
  // en el comentario de la columna (30-nov) y el enviador futuro filtrará por `correo_verificado_at`. Queda como `it.fails`.
  it.fails("BD-38a · lista comercial: un correo SIN verificar (casilla de avisos sin confirmar) no queda como «confirmado» en destinatarios_comerciales", async () => {
    const e = correo();
    await pedir({ email: e, aviso: false, consentimientos: [CASILLA_AUTO, NEXO_SI] });
    const [c] = await admin<{ confirmado_en: string | null }>(
      `select c.confirmado_en from public.consentimientos c join public.peticiones_informe p on p.id = c.peticion_id where p.coach_id = $1 and c.tipo = 'comunicaciones_entrenador' order by c.en desc limit 1`,
      [COACH_A],
    );
    expect(c!.confirmado_en, "la casilla de avisos debe quedar sin confirmar").toBeNull();
    const d = await admin<{ confirmado_en: string | null }>(`select confirmado_en from public.destinatarios_comerciales where coach_id = $1 and email = $2`, [COACH_A, e]);
    expect(d.filter((x) => x.confirmado_en !== null), "destinatario marcado confirmado con el correo sin verificar").toEqual([]);
  });

  it("BD-39 · las RPC públicas de lectura no filtran el uuid del entrenador ni datos de otros", async () => {
    const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const p = await pedir();
    const salidas = [
      await rpc(null, `public.informe_publico_formulario('x', $1)`, [SLUG]),
      await rpc(null, `public.informe_publico_entrenador('x', $1)`, [SLUG]),
      await rpc(null, `public.peticion_informe_entrenador('x', $1)`, [p.ficha]),
    ];
    for (const s of salidas) expect(JSON.stringify(s)).not.toMatch(UUID);
    // Ficha desconocida / mal formada: null, sin error.
    for (const f of ["a".repeat(64), "A".repeat(64), "", "x"]) {
      expect(await rpc(null, `public.peticion_informe_entrenador('x', $1)`, [f])).toBeNull();
      expect(await rpc(null, `public.peticion_informe_ver('x', $1)`, [f])).toBeNull();
    }
  });
});

/* ═══════════════════ 6 · ENTREGA AUTOMÁTICA (52) Y CON RETRASO (55) ═══════════════════ */

const cifradoOk = (n = 60) => "A".repeat(n);
const nAvisos = async (peticion?: string) =>
  Number((await admin<{ n: string }>(`select count(*) as n from private.informes_avisos_listo ${peticion ? "where peticion_id = $1" : ""}`, peticion ? [peticion] : []))[0]!.n);
const guardarAviso = (ficha: string, email: string | null, cifrado: string | null = cifradoOk(), secreto: string | null = "x") =>
  rpc<string>(null, `public.informe_aviso_listo_guardar($1, $2, $3, $4)`, [secreto, ficha, email, cifrado]);

describe("6 · entrega automática y con retraso", () => {
  it("BD-40 · RPC de secreto de 52/55 con secreto malo/vacío/NULL/de otro nombre, con cualquier sesión: error y NINGÚN efecto (no entrega lo vencido, no abre, no borra avisos)", async () => {
    const p = await programada();
    await vencer(p.informe);
    const q2 = await pedir();
    await encenderA();
    const av = await pedir({ email: correo() });
    expect(await guardarAviso(av.ficha, correo())).toBe("ok");
    const antes = await conteos();
    const antesEstado = await estadoDe(p.informe);
    for (const s of [MAL, "", null, "r"]) {
      for (const pers of [null, COACH_A, COACH_B, ATLETA_U, SUELTO, PRUEBA] as P[]) {
        const tag = `${String(s)}/${pers ?? "anon"}`;
        const llamadas = [
          `public.informe_auto_vencidas($1, 50)`,
          `public.informe_auto_abrir($1, '${q2.informe}'::uuid)`,
          `public.informe_auto_entregar($1, '${p.informe}'::uuid, 1, '{}'::jsonb, '${HASH}')`,
          `public.informe_aviso_listo_guardar($1, '${av.ficha}', 'otro@ejemplo.es', '${cifradoOk(50)}')`,
          `public.informe_aviso_listo_hecho($1, '${av.peticion}'::uuid, true)`,
          `public.peticion_aviso_listo_quitar($1, '${av.ficha}')`,
          `public.peticion_informe_ver($1, '${p.ficha}')`,
        ];
        for (const l of llamadas) expect(ver42501(await fallaRpc(pers, l, [s])), `${tag} ${l.slice(0, 40)}`).toBe("42501");
      }
    }
    expect(await conteos()).toEqual(antes);
    expect(await estadoDe(p.informe)).toEqual(antesEstado);
    expect(await nAvisos(av.peticion)).toBe(1);
  });

  it("BD-41 · informe_auto_detener: COACH_B, ATLETA, SUELTO, PRUEBA y anon no detienen la entrega de A (sigue programada); A sí", async () => {
    const p = await programada();
    for (const [n, pers] of [["COACH_B", COACH_B], ["ATLETA_U", ATLETA_U], ["ATLETA_B", ATLETA_B_U], ["SUELTO", SUELTO], ["PRUEBA", PRUEBA], ["anon", null]] as [string, P][]) {
      expect(ver42501(await fallaRpc(pers, `public.informe_auto_detener($1)`, [p.informe])), n).toBe("42501");
    }
    expect((await estadoDe(p.informe)).entregar_a).not.toBeNull();
    // Como los demás permisos de 55, un id inexistente = error de «no es tuyo», no un «nada».
    expect(ver42501(await fallaRpc(COACH_A, `public.informe_auto_detener($1::uuid)`, [NADIE]))).toBe("42501");
    expect(await rpc(COACH_A, `public.informe_auto_detener($1)`, [p.informe])).toBe("detenida");
    expect((await estadoDe(p.informe)).entregar_a).toBeNull();
    expect((await estadoDe(p.informe)).vestado).toBe("borrador");
    // Ya detenida: ni se entrega sola (aunque pase la hora), ni se puede «detener» otra vez con efecto.
    expect(await rpc(COACH_A, `public.informe_auto_detener($1)`, [p.informe])).toBe("nada");
  });

  it("BD-42 · informe_auto_al_dia: ATLETA, SUELTO y anon, error; COACH_B no entrega lo de A (solo procesa lo suyo)", async () => {
    const p = await programada();
    await vencer(p.informe);
    for (const pers of [ATLETA_U, ATLETA_B_U, SUELTO, null] as P[]) {
      expect(ver42501(await fallaRpc(pers, `public.informe_auto_al_dia()`)), String(pers)).toBe("42501");
    }
    const b = await rpc<unknown[]>(COACH_B, `public.informe_auto_al_dia()`);
    expect(b).toEqual([]);
    expect((await estadoDe(p.informe)).estado).not.toBe("listo");
    expect(await entregasAuto(p.informe)).toBe(0);
    // A sí la entrega, y una sola vez aunque llame dos veces.
    await rpc(COACH_A, `public.informe_auto_al_dia()`);
    await rpc(COACH_A, `public.informe_auto_al_dia()`);
    expect((await estadoDe(p.informe)).estado).toBe("listo");
    expect(await entregasAuto(p.informe)).toBe(1);
  });

  it("BD-43 · tope diario: al alcanzarlo, espera; borrar la petición no lo baja; abrir dos veces no cuenta dos; no se resetea con sesión", async () => {
    await encenderA();
    const base = await hoy();
    await admin(`update private.informes_parametros set valor = $1 where clave = 'max_entregas_automaticas_dia'`, [base + 2]);
    const a = await pedir();
    const b = await pedir();
    const c = await pedir();
    expect((await abrir(a.informe)).resultado).toBe("ok");
    expect(await abrir(a.informe)).toEqual({ resultado: "ya_empezado" });
    expect(await hoy()).toBe(base + 1);
    expect((await abrir(b.informe)).resultado).toBe("ok");
    expect(await abrir(c.informe)).toEqual({ resultado: "tope" });
    expect(await hoy()).toBe(base + 2);
    // Borrar la petición con éxito no devuelve el cupo.
    expect(await rpc(null, `public.peticion_informe_borrar('x', $1)`, [a.ficha])).toBe(true);
    expect(await hoy()).toBe(base + 2);
    expect(await abrir(c.informe)).toEqual({ resultado: "tope" });
    // Una petición nueva tampoco.
    const d = await pedir();
    expect(await abrir(d.informe)).toEqual({ resultado: "tope" });
    // Con sesión no se toca el contador ni su parámetro.
    for (const pers of [null, COACH_A, ATLETA_U] as P[]) {
      expect(ver42501(await intenta(pers, `update private.informes_automaticas set cuenta = 0`)), String(pers)).toBe("42501");
      expect(ver42501(await intenta(pers, `delete from private.informes_automaticas`)), String(pers)).toBe("42501");
      expect(ver42501(await intenta(pers, `update private.informes_parametros set valor = 100000 where clave = 'max_entregas_automaticas_dia'`)), String(pers)).toBe("42501");
    }
    // Un tope a 0 no deja pasar a nadie.
    await admin(`update private.informes_parametros set valor = 0 where clave = 'max_entregas_automaticas_dia'`);
    expect(await abrir(d.informe)).toEqual({ resultado: "tope" });
  });

  it("BD-44 · interruptor general (55): sin tocar → sigue al general; si lo apaga A, manda su apagado; formulario apagado o sin encargo → nada aunque el general esté en 1; ATLETA/PRUEBA no lo cambian", async () => {
    const ver = (coach: string) => rpc<{ entregar_al_recibir: boolean; general: boolean }>(coach, `public.formulario_publico_entregar_al_recibir(NULL)`);
    // general = 0, A sin tocar: apagado
    let p = await pedir();
    expect(await abrir(p.informe)).toEqual({ resultado: "apagado" });
    // general = 1: A (sin tocar) → encendido por el general
    await admin(`update private.informes_parametros set valor = 1 where clave = 'entregar_al_recibir_general'`);
    expect(await ver(COACH_A)).toMatchObject({ entregar_al_recibir: true, general: true });
    p = await pedir();
    expect((await abrir(p.informe)).resultado).toBe("ok");
    // Leer no cuenta como tocar.
    expect((await admin<{ at: string | null }>(`select entregar_al_recibir_at as at from public.formularios_publicos where coach_id = $1`, [COACH_A]))[0]!.at).toBeNull();
    // A lo APAGA (con general = 1): su apagado manda
    expect(await interruptor(COACH_A, false)).toMatchObject({ entregar_al_recibir: false, general: false });
    p = await pedir();
    expect(await abrir(p.informe)).toEqual({ resultado: "apagado" });
    // B nunca lo tocó: sigue al general y NO se ve afectado por lo de A
    const pb = await pedir({ slug: SLUG_B });
    expect((await abrir(pb.informe)).resultado).toBe("ok");
    // El general a 0: B (sin tocar) apagado; A (que lo apagó) apagado; A lo enciende → encendido aunque el general sea 0
    await admin(`update private.informes_parametros set valor = 0 where clave = 'entregar_al_recibir_general'`);
    const pb2 = await pedir({ slug: SLUG_B });
    expect(await abrir(pb2.informe)).toEqual({ resultado: "apagado" });
    expect(await interruptor(COACH_A, true)).toMatchObject({ entregar_al_recibir: true });
    p = await pedir();
    expect((await abrir(p.informe)).resultado).toBe("ok");
    // formulario apagado (activo=false) con el general a 1 y A sin tocar: nada
    await admin(`update public.formularios_publicos set entregar_al_recibir = false, entregar_al_recibir_at = null where coach_id = $1`, [COACH_A]);
    await admin(`update private.informes_parametros set valor = 1 where clave = 'entregar_al_recibir_general'`);
    const pc = await pedir();
    await admin(`update public.formularios_publicos set activo = false where coach_id = $1`, [COACH_A]);
    expect(await abrir(pc.informe)).toEqual({ resultado: "apagado" });
    // ATLETA, SUELTO, PRUEBA, anon: no cambian ningún interruptor
    for (const pers of [ATLETA_U, SUELTO, PRUEBA, ATL_FORM, null] as P[]) {
      expect(ver42501(await fallaRpc(pers, `public.formulario_publico_entregar_al_recibir(true)`)), String(pers)).toBe("42501");
    }
    // El del entrenador sin formulario: null y no inventa ninguno.
    await admin(`insert into public.profiles values ($1, 'coach', 'Sin form') on conflict do nothing`, [u(901)]);
    expect(await interruptor(u(901), true)).toBeNull();
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.formularios_publicos where coach_id = $1`, [u(901)]))[0]!.n)).toBe(0);
  });

  it("BD-44b · coach SIN encargo vigente con el general a 1: ninguna petición de su formulario se abre sola", async () => {
    await admin(`update private.informes_parametros set valor = 1 where clave = 'entregar_al_recibir_general'`);
    // C tiene formulario 'sin-encargo' (activo) pero sin encargo: pedir responde apagado y no hay expediente que abrir.
    expect((await pedirRaw({ slug: "sin-encargo" })).resultado).toBe("apagado");
    // Un expediente de C creado cuando SÍ tenía encargo y revisado después de retirárselo:
    await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [COACH_C, VERSION_ENCARGO, textoDelEncargo()]);
    const p = await pedirRaw({ slug: "sin-encargo" });
    expect(p.resultado).toBe("ok");
    await admin(`delete from public.encargos_del_entrenador where coach_id = $1`, [COACH_C]);
    expect(await abrir(String(p.informe_id))).toEqual({ resultado: "apagado" });
  });
});

describe("6b · versión programada (55): quién la puede frenar y cuándo NO se entrega", () => {
  const hechoNoEntregada = async (informe: string, ficha: string) => {
    await vencer(informe);
    const v = await verFicha(ficha);
    const e = await estadoDe(informe);
    expect(e.estado, JSON.stringify(v?.informe?.estado)).not.toBe("listo");
    expect(await entregasAuto(informe)).toBe(0);
    expect(e.entregar_a, "tras pasar la hora ya no queda programada").toBeNull();
  };

  it("BD-45 · control y no-vencida: antes de la hora no se entrega (ni por enlace, ni por barrido, ni por bandeja); a la hora, la entrega el primero que mira y UNA sola vez (previa, sin quién, D-7 revisar)", async () => {
    const p = await programada();
    const e0 = await estadoDe(p.informe);
    expect(e0.entregar_a).not.toBeNull();
    // entregar_a = solicitado_at + retraso (120 min)
    const [cal] = await admin<{ ok: boolean }>(`select x.entregar_a = i.solicitado_at + interval '120 minutes' as ok from public.informes_carrera i join public.informes_carrera_versiones x on x.informe_id = i.id where i.id = $1`, [p.informe]);
    expect(cal!.ok).toBe(true);
    const v = await verFicha(p.ficha);
    expect(v!.informe).toMatchObject({ estado: "pendiente" });
    expect((v!.informe as { listo_hacia: string | null }).listo_hacia, "el enlace dice a qué hora estará").not.toBeNull();
    expect(await rpc(null, `public.informe_auto_vencidas('x', 50)`)).toMatchObject({ entregadas: 0 });
    await rpc(COACH_A, `public.informe_auto_al_dia()`);
    expect((await estadoDe(p.informe)).estado).toBe("pendiente");
    expect(await entregasAuto(p.informe)).toBe(0);
    // Ya es la hora
    await vencer(p.informe);
    const r1 = await verFicha(p.ficha);
    expect(r1!.informe).toMatchObject({ estado: "listo", sin_revisar: true });
    await verFicha(p.ficha);
    expect(await rpc(null, `public.informe_auto_vencidas('x', 50)`)).toMatchObject({ entregadas: 0 });
    await rpc(COACH_A, `public.informe_auto_al_dia()`);
    expect(await entregasAuto(p.informe)).toBe(1);
    expect(await admin(`select estado, aprobacion, aprobada_por, automatica, entregar_a, programada_final, programada_hash from public.informes_carrera_versiones where informe_id = $1`, [p.informe])).toEqual([
      { estado: "entregada", aprobacion: "previa", aprobada_por: null, automatica: true, entregar_a: null, programada_final: null, programada_hash: null },
    ]);
    expect((await admin<{ d7_modo: string; aprobado_por: string | null }>(`select d7_modo, aprobado_por from public.informes_carrera where id = $1`, [p.informe]))[0]).toEqual({ d7_modo: "revisar", aprobado_por: null });
  });

  it("BD-46 · si el entrenador la TOMÓ, la EDITÓ (enmienda), la APROBÓ él o abrió otra versión: al llegar la hora NO se entrega sola", async () => {
    // (a) tomada
    const a = await programada();
    const ft = await fallaRpc(COACH_A, `public.informe_version_tomar($1, 1)`, [a.informe]);
    expect(ft, `tomar: ${ft?.code} ${ft?.msg}`).toBeNull();
    await hechoNoEntregada(a.informe, a.ficha);
    // (b) editada con una enmienda
    const b = await programada();
    const f = await fallaRpc(COACH_A, `public.informe_enmendar($1, 1, 'texto.resumen', '"Texto del entrenador"'::jsonb, null)`, [b.informe]);
    expect(f, f ? `${f.code} ${f.msg}` : "").toBeNull();
    await hechoNoEntregada(b.informe, b.ficha);
    // (c) aprobada (otra persona/ruta la deja en `aprobada`; la ruta manual del entrenador: BD-46b, ya en migracion-entrega-con-retraso.test.ts)
    const c = await programada();
    await admin(`update public.informes_carrera_versiones set estado = 'aprobada', aprobada_at = now(), aprobacion = 'previa', final = $2::jsonb, final_hash = $3 where informe_id = $1`, [c.informe, JSON.stringify(FINAL), HASH]);
    await vencer(c.informe);
    await verFicha(c.ficha);
    expect(await entregasAuto(c.informe)).toBe(0);
    expect((await estadoDe(c.informe)).estado).not.toBe("listo");
    // …y cuando él la entrega, no hay una segunda entrega automática después
    await rpc(COACH_A, `public.informe_entregar(null, $1, 1, 'nexo', 'sin_proveedor')`, [c.informe]);
    await verFicha(c.ficha);
    await rpc(null, `public.informe_auto_vencidas('x', 50)`);
    expect(await entregasAuto(c.informe)).toBe(0);
    expect((await estadoDe(c.informe)).estado).toBe("listo");
  });

  it("BD-47 · rechazada, interruptor apagado, formulario apagado, encargo retirado, rol cambiado, menor, detenida por el dueño: al llegar la hora NO se entrega", async () => {
    // rechazada (a mano en la BD: la RPC lo impide con borrador)
    const r = await programada();
    expect((await fallaRpc(COACH_A, `public.informe_carrera_rechazar($1, 'No')`, [r.informe]))?.code).toBe("55000");
    await admin(`update public.informes_carrera set rechazado_at = now(), rechazo_motivo = 'no' where id = $1`, [r.informe]);
    await hechoNoEntregada(r.informe, r.ficha);
    // interruptor apagado a mitad
    const o = await programada();
    await interruptor(COACH_A, false);
    await hechoNoEntregada(o.informe, o.ficha);
    expect((await estadoDe(o.informe)).vestado).toBe("borrador");
    // formulario apagado
    const f = await programada();
    await admin(`update public.formularios_publicos set activo = false where coach_id = $1`, [COACH_A]);
    await hechoNoEntregada(f.informe, f.ficha);
    await admin(`update public.formularios_publicos set activo = true where coach_id = $1`, [COACH_A]);
    // encargo retirado
    const e = await programada();
    const [enc] = await admin<{ version: string; texto: string }>(`select version, texto from public.encargos_del_entrenador where coach_id = $1`, [COACH_A]);
    await admin(`delete from public.encargos_del_entrenador where coach_id = $1`, [COACH_A]);
    try {
      await hechoNoEntregada(e.informe, e.ficha);
    } finally {
      await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [COACH_A, enc!.version, enc!.texto]);
    }
    // menor (la edad cambia después de programarse)
    const m = await programada();
    await admin(`update public.peticiones_informe set tramo_edad = '14_a_17' where id = $1`, [m.peticion]).catch(() => null);
    await admin(`update public.informes_carrera set adulto = false where id = $1`, [m.informe]).catch(() => null);
    await hechoNoEntregada(m.informe, m.ficha);
    // detenida por el dueño
    const d = await programada();
    expect(await rpc(COACH_A, `public.informe_auto_detener($1)`, [d.informe])).toBe("detenida");
    await hechoNoEntregada(d.informe, d.ficha);
    // y el barrido tampoco las entrega
    expect(await rpc(null, `public.informe_auto_vencidas('x', 200)`)).toMatchObject({ entregadas: 0 });
  });

  it("BD-48 · el enlace de UNA petición solo entrega SU informe (otra programada y vencida no se toca); el barrido sí las entrega todas, una vez", async () => {
    const p1 = await programada();
    const p2 = await programada();
    await vencer(p1.informe);
    await vencer(p2.informe);
    await verFicha(p1.ficha);
    expect((await estadoDe(p1.informe)).estado).toBe("listo");
    expect((await estadoDe(p2.informe)).estado).not.toBe("listo");
    // Una ficha ajena/falsa no entrega nada
    await verFicha("a".repeat(64));
    expect((await estadoDe(p2.informe)).estado).not.toBe("listo");
    const r = await rpc<{ entregadas: number }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(r.entregadas).toBe(1);
    expect(await entregasAuto(p1.informe)).toBe(1);
    expect(await entregasAuto(p2.informe)).toBe(1);
    expect((await rpc<{ entregadas: number }>(null, `public.informe_auto_vencidas('x', 50)`)).entregadas).toBe(0);
  });

  it("BD-49 · programar exige un `final` conforme y un hash válido; programar dos veces no vale; el retraso se acota a 0–1440 min", async () => {
    await admin(`update private.informes_parametros set valor = 120 where clave = 'retraso_entrega_automatica_min'`);
    await encenderA();
    const p = await abierta();
    const otro = { ...FINAL, secciones: [{ ...SECCIONES[0], texto: "Otra cosa." }] };
    expect((await fallaRpc(null, `public.informe_auto_entregar('x', $1, 1, $2::jsonb, $3)`, [p.informe, JSON.stringify(otro), HASH]))?.msg).toMatch(/final_no_valido/);
    expect((await fallaRpc(null, `public.informe_auto_entregar('x', $1, 1, $2::jsonb, 'zz')`, [p.informe, JSON.stringify(FINAL)]))?.msg).toMatch(/hash_no_valido/);
    expect((await fallaRpc(null, `public.informe_auto_entregar('x', $1, 1, $2::jsonb, NULL)`, [p.informe, JSON.stringify(FINAL)]))?.msg).toMatch(/hash_no_valido/);
    expect((await fallaRpc(null, `public.informe_auto_entregar('x', $1, 1, NULL::jsonb, $2)`, [p.informe, HASH]))?.msg).toMatch(/final_no_valido/);
    expect((await estadoDe(p.informe)).entregar_a).toBeNull();
    expect((await entregar(p.informe)).resultado).toBe("programada");
    expect((await entregar(p.informe)).resultado).toBe("no_toca");
    // El retraso: lo que diga el parámetro, acotado.
    const retraso = async (v: number) => {
      await admin(`update private.informes_parametros set valor = $1 where clave = 'retraso_entrega_automatica_min'`, [v]);
      return (await rpc<{ retraso_min: number }>(COACH_A, `public.formulario_publico_del_entrenador(NULL)`)).retraso_min;
    };
    expect(await retraso(-50)).toBe(0);
    expect(await retraso(99999)).toBe(1440);
    expect(await retraso(30)).toBe(30);
  });

  it("BD-50 · CHECK de coherencia de lo programado y de lo automático: no se saltan ni con el dueño de la BD", async () => {
    const p = await pedir();
    await abrir(p.informe).catch(() => null);
    await encenderA();
    const q1 = await pedir();
    expect((await abrir(q1.informe)).resultado).toBe("ok");
    const Z = "a".repeat(64);
    const casos: [string, string, unknown[]][] = [
      ["entregar_a sin programada_final", `update public.informes_carrera_versiones set entregar_a = now() where informe_id = $1`, [q1.informe]],
      ["programada_final sin entregar_a", `update public.informes_carrera_versiones set programada_final = '{}'::jsonb, programada_hash = '${Z}' where informe_id = $1`, [q1.informe]],
      ["hash no hexadecimal", `update public.informes_carrera_versiones set entregar_a = now(), programada_final = '{}'::jsonb, programada_hash = 'xyz' where informe_id = $1`, [q1.informe]],
      ["hash en mayúsculas", `update public.informes_carrera_versiones set entregar_a = now(), programada_final = '{}'::jsonb, programada_hash = '${Z.toUpperCase()}' where informe_id = $1`, [q1.informe]],
      ["final no objeto", `update public.informes_carrera_versiones set entregar_a = now(), programada_final = '[]'::jsonb, programada_hash = '${Z}' where informe_id = $1`, [q1.informe]],
      ["final > 256 KB", `update public.informes_carrera_versiones set entregar_a = now(), programada_final = jsonb_build_object('x', repeat('x', 270000)), programada_hash = '${Z}' where informe_id = $1`, [q1.informe]],
      ["automática con autor", `update public.informes_carrera_versiones set creada_por = '${COACH_A}' where informe_id = $1`, [q1.informe]],
      ["automática con otro motivo", `update public.informes_carrera_versiones set motivo = 'regenerar' where informe_id = $1`, [q1.informe]],
      ["entrega con motivo inventado", `insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado, motivo) values ($1, 1, 'nexo', null, 'sin_proveedor', 'otro_motivo')`, [q1.informe]],
    ];
    const colados: string[] = [];
    for (const [n, sql, par] of casos) {
      const f = await adminFalla(sql, par);
      if (!f) colados.push(n);
    }
    expect(colados).toEqual([]);
    // entregar_a en una versión NO automática
    const manual = await pedir();
    await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, automatica) values ($1, 1, 'solicitud', 'borrador', false)`, [manual.informe]);
    const f = await adminFalla(`update public.informes_carrera_versiones set entregar_a = now(), programada_final = '{}'::jsonb, programada_hash = '${Z}' where informe_id = $1`, [manual.informe]);
    expect(f ? f.code : "NO FALLÓ", "entregar_a en una versión no automática").toBe("23514");
    void p;
  });

  it("BD-51 · nada de lo programado ni de lo automático se escribe con sesión: columnas ocultas y sin UPDATE/INSERT para entrenador, atleta y anon", async () => {
    const p = await programada();
    for (const pers of [COACH_A, COACH_B, ATLETA_U, SUELTO, PRUEBA, null] as P[]) {
      const n = String(pers ?? "anon");
      expect(ver42501(await intenta(pers, `update public.informes_carrera_versiones set entregar_a = null where informe_id = $1`, [p.informe])), `entregar_a ${n}`).toBe("42501");
      expect(ver42501(await intenta(pers, `update public.informes_carrera_versiones set automatica = false where informe_id = $1`, [p.informe])), `automatica ${n}`).toBe("42501");
      if (pers !== COACH_A) {
        const l = await intenta(pers, `select programada_final from public.informes_carrera_versiones where informe_id = $1`, [p.informe]);
        const filas = l ? [] : await q(pers, `select programada_final from public.informes_carrera_versiones where informe_id = $1`, [p.informe]);
        expect(l ? "denegado" : filas.length, `leer programada_final ${n}`).toSatisfy((x: unknown) => x === "denegado" || x === 0);
      }
      expect(ver42501(await intenta(pers, `delete from public.informes_carrera_versiones where informe_id = $1`, [p.informe])), `delete ${n}`).toBe("42501");
    }
    expect((await estadoDe(p.informe)).entregar_a).not.toBeNull();
  });
});

describe("6c · aviso «ya está listo» por correo (55)", () => {
  it("BD-52 · informe_aviso_listo_guardar: ficha inválida/desconocida, menor, correo malo, cifrado fuera de forma, el 4.º del día, y solo la ficha dueña", async () => {
    const adulto = await pedir();
    expect(await guardarAviso("A".repeat(64), "a@x.es")).toBe("no_valida");
    expect(await guardarAviso("a".repeat(63), "a@x.es")).toBe("no_valida");
    expect(await guardarAviso("b".repeat(64), "a@x.es")).toBe("no_valida");
    expect(await guardarAviso(adulto.ficha, "malo")).toBe("email_no_valido");
    expect(await guardarAviso(adulto.ficha, "a@x.invalid")).toBe("email_no_valido");
    expect(await guardarAviso(adulto.ficha, null)).toBe("email_no_valido");
    const malos = ["", "a".repeat(39), "a".repeat(2001), "a".repeat(40) + "=", "a".repeat(40) + "+", "a".repeat(40) + "/", "a".repeat(40) + " ", "a".repeat(40) + "\n", "ñ".repeat(50), "a".repeat(40) + ";drop", null];
    for (const c of malos) expect(await guardarAviso(adulto.ficha, correo(), c), JSON.stringify(c)?.slice(0, 20)).toBe("datos_no_validos");
    expect(await nAvisos(adulto.peticion)).toBe(0);
    // el bueno, y sin tocar otras peticiones
    const otra = await pedir();
    expect(await guardarAviso(adulto.ficha, correo(), "A".repeat(40))).toBe("ok");
    expect(await guardarAviso(adulto.ficha, correo(), "B".repeat(2000))).toBe("ok");
    expect(await nAvisos(adulto.peticion)).toBe(1);
    expect(await nAvisos(otra.peticion)).toBe(0);
    // menor
    const menor = await pedir({ tramo: "14_a_17" });
    expect(await guardarAviso(menor.ficha, correo())).toBe("menor");
    expect(await nAvisos(menor.peticion)).toBe(0);
    // el 4.º del día con el mismo correo (mayúsculas y espacios incluidos)
    const e = correo();
    const rs: string[] = [];
    for (const v of [e, e.toUpperCase(), ` ${e} `, e]) rs.push(await guardarAviso(otra.ficha, v));
    expect(rs).toEqual(["ok", "ok", "ok", "demasiadas"]);
    // y el aviso de OTRA petición no se pisa con la ficha de esta
    expect(await nAvisos()).toBeGreaterThanOrEqual(2);
  });

  it("BD-53 · quitar con la ficha de otra petición no toca los avisos de las demás; ficha mal formada → false; hecho: enviado o tres fallos lo borran, inexistente → nada", async () => {
    const a = await pedir();
    const b = await pedir();
    await guardarAviso(a.ficha, correo());
    await guardarAviso(b.ficha, correo());
    expect(await rpc(null, `public.peticion_aviso_listo_quitar('x', $1)`, [a.ficha])).toBe(true);
    expect(await nAvisos(a.peticion)).toBe(0);
    expect(await nAvisos(b.peticion)).toBe(1);
    expect(await rpc(null, `public.peticion_aviso_listo_quitar('x', $1)`, [a.ficha])).toBe(false);
    for (const f of ["", "x", "A".repeat(64), "c".repeat(64)]) expect(await rpc(null, `public.peticion_aviso_listo_quitar('x', $1)`, [f]), f).toBe(false);
    expect(await rpc(null, `public.peticion_aviso_listo_quitar('x', NULL)`)).toBe(false);
    expect(await nAvisos(b.peticion)).toBe(1);
    // hecho
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1::uuid, true)`, [NADIE])).toBe("nada");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, false)`, [b.peticion])).toBe("otra_vez");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, NULL)`, [b.peticion])).toBe("otra_vez");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, false)`, [b.peticion])).toBe("borrado");
    expect(await nAvisos(b.peticion)).toBe(0);
    await guardarAviso(b.ficha, correo());
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, true)`, [b.peticion])).toBe("borrado");
    expect(await nAvisos(b.peticion)).toBe(0);
  });

  it("BD-54 · el barrido solo devuelve avisos de planes YA entregados, los toma 10 min (no se mandan dos veces), borra los de rechazados, y ver el plan listo borra el aviso", async () => {
    const p = await programada({ email: correo() });
    expect(await guardarAviso(p.ficha, correo(), cifradoOk(80))).toBe("ok");
    const sinPlan = await rpc<{ avisos: unknown[] }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(sinPlan.avisos).toEqual([]);
    await vencer(p.informe);
    // El barrido entrega el plan y devuelve el aviso, UNA vez (tomado 10 minutos)
    const r1 = await rpc<{ entregadas: number; avisos: { peticion_id: string; cifrado: string; carrera: string; entrenador: string }[] }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(r1.entregadas).toBe(1);
    expect(r1.avisos.map((a) => a.peticion_id)).toEqual([p.peticion]);
    expect(JSON.stringify(r1.avisos)).not.toMatch(/@/); // ni correo en claro
    const r2 = await rpc<{ avisos: unknown[] }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(r2.avisos).toEqual([]);
    // Pasados 10 minutos sin «hecho», vuelve a salir
    await admin(`update private.informes_avisos_listo set tomado_at = now() - interval '11 minutes' where peticion_id = $1`, [p.peticion]);
    expect((await rpc<{ avisos: unknown[] }>(null, `public.informe_auto_vencidas('x', 50)`)).avisos.length).toBe(1);
    // Ver el plan ya listo borra el aviso
    await verFicha(p.ficha);
    expect(await nAvisos(p.peticion)).toBe(0);
    // Rechazada: el aviso sobra
    const q2 = await pedir();
    await guardarAviso(q2.ficha, correo());
    await admin(`update public.informes_carrera set rechazado_at = now(), rechazo_motivo = 'no' where id = $1`, [q2.informe]);
    await rpc(null, `public.informe_auto_vencidas('x', 50)`);
    expect(await nAvisos(q2.peticion)).toBe(0);
    // Sin sesión de nadie se lee la tabla de avisos
    for (const pers of [null, COACH_A, ATLETA_U] as P[]) expect(ver42501(await intenta(pers, `select cifrado from private.informes_avisos_listo`)), String(pers)).toBe("42501");
  });
});

/* ═══════════════════ 7 · (44) informe_entregar · «enviado por el entrenador» ═══════════════════ */

/** Expediente de un atleta de A con una versión APROBADA (sin entregar). */
async function atletaAprobado(athlete = ATL_A, coach = COACH_A): Promise<{ id: string; n: number }> {
  const id = await informeAtleta({ athlete, estado: "pendiente" });
  const n = await rpc<number>(coach, `public.informe_version_abrir($1, 'regenerar')`, [id]);
  await rpc(coach, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [id, n, JSON.stringify(CONTENIDO)]);
  await rpc(coach, `public.informe_aprobar($1, $2, $3::jsonb, $4, 'revisar')`, [id, n, JSON.stringify(FINAL), HASH]);
  return { id, n };
}
/** Expediente de una petición pública aprobado por A (sin entregar). */
async function peticionAprobada(): Promise<{ id: string; n: number; ficha: string }> {
  const p = await pedir();
  const n = await rpc<number>(COACH_A, `public.informe_version_abrir($1, 'solicitud')`, [p.informe]);
  await rpc(COACH_A, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [p.informe, n, JSON.stringify(CONTENIDO)]);
  await rpc(COACH_A, `public.informe_aprobar($1, $2, $3::jsonb, $4, 'revisar')`, [p.informe, n, JSON.stringify(FINAL), HASH]);
  return { id: p.informe, n, ficha: p.ficha };
}
const entregarX = (p: P, id: string, n: number, canal: string, resultado: string, secreto: string | null = null) =>
  fallaRpc(p, `public.informe_entregar($1, $2, $3, $4, $5)`, [secreto, id, n, canal, resultado]);

describe("7 · informe_entregar con `enviado_por_entrenador` (44)", () => {
  it("BD-55 · solo la sesión del entrenador dueño y solo por correo: otro canal, el cron (secreto), COACH_B, ATLETA, SUELTO, PRUEBA, anon → error y no se apunta nada", async () => {
    const a = await atletaAprobado();
    const antes = await conteos();
    const E = "enviado_por_entrenador";
    // canal distinto de correo
    for (const canal of ["nexo", "pdf"]) expect((await entregarX(COACH_A, a.id, a.n, canal, E))?.msg, canal).toMatch(/resultado_no_valido/);
    expect((await entregarX(COACH_A, a.id, a.n, "sms", E))?.msg).toMatch(/canal_no_valido/);
    expect((await entregarX(COACH_A, a.id, a.n, "correo", "inventado"))?.msg).toMatch(/resultado_no_valido/);
    // el cron (con secreto) NO puede declararlo
    for (const pers of [null, COACH_A, COACH_B, ATLETA_U] as P[]) {
      expect((await entregarX(pers, a.id, a.n, "correo", E, "x"))?.msg, `secreto ${pers}`).toMatch(/resultado_no_valido/);
    }
    // otras personas
    for (const [n, pers] of [["COACH_B", COACH_B], ["ATLETA_U", ATLETA_U], ["ATLETA_B", ATLETA_B_U], ["SUELTO", SUELTO], ["PRUEBA", PRUEBA], ["anon", null]] as [string, P][]) {
      expect(ver42501(await entregarX(pers, a.id, a.n, "correo", E)), n).toBe("42501");
    }
    expect(await conteos()).toEqual(antes);
    // informe inexistente
    expect(ver42501(await entregarX(COACH_A, NADIE, 1, "correo", E))).toBe("42501");
  });

  it("BD-56 · el dueño sí: apunta la entrega (por = él), pasa a la fila, NO pone notificado_at ni prueba de envío; la petición pública NO admite este resultado; un «ok» por correo sin prueba sigue rechazado", async () => {
    const a = await atletaAprobado();
    const env0 = Number((await admin<{ n: string }>(`select count(*) as n from private.preparar_envios`))[0]!.n);
    // «ok» por correo sin prueba: rechazado (para un atleta, además, el canal correo no está)
    expect(await entregarX(COACH_A, a.id, a.n, "correo", "ok")).not.toBeNull();
    const r = await rpc<string>(COACH_A, `public.informe_entregar(NULL, $1, $2, 'correo', 'enviado_por_entrenador')`, [a.id, a.n]);
    expect(r).toMatch(/^[0-9a-f-]{36}$/);
    expect(await admin(`select canal, por, resultado, motivo from public.informes_carrera_entregas where informe_id = $1`, [a.id])).toEqual([{ canal: "correo", por: COACH_A, resultado: "enviado_por_entrenador", motivo: null }]);
    expect((await admin<{ estado: string; notificado_at: string | null }>(`select estado, notificado_at from public.informes_carrera where id = $1`, [a.id]))[0]).toEqual({ estado: "listo", notificado_at: null });
    expect(Number((await admin<{ n: string }>(`select count(*) as n from private.preparar_envios`))[0]!.n)).toBe(env0);
    // la petición pública: no
    const p = await peticionAprobada();
    expect((await entregarX(COACH_A, p.id, p.n, "correo", "enviado_por_entrenador"))?.msg).toMatch(/canal_no_disponible/);
    expect((await entregarX(COACH_A, p.id, p.n, "nexo", "enviado_por_entrenador"))?.msg).toMatch(/resultado_no_valido|canal_no_disponible/);
    expect(await entregasAuto(p.id)).toBe(0);
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera_entregas where informe_id = $1`, [p.id]))[0]!.n)).toBe(0);
    // no se escribe la tabla de entregas con sesión
    for (const pers of [COACH_A, ATLETA_U, null] as P[]) {
      expect(ver42501(await intenta(pers, `insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado) values ($1, $2, 'correo', null, 'enviado_por_entrenador')`, [a.id, a.n])), String(pers)).toBe("42501");
    }
  });
});

/* ═══════════════════ 8 · RGPD: BORRADOS EN CASCADA Y PURGA ═══════════════════ */

type Col = { esquema: string; tabla: string; columna: string };
async function columnas(...nombres: string[]): Promise<Col[]> {
  return admin<Col>(
    `select c.table_schema as esquema, c.table_name as tabla, c.column_name as columna
       from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema in ('public', 'private') and c.column_name = any($1::text[]) order by 1, 2, 3`,
    [nombres],
  );
}
/** Cuántas filas siguen apuntando a estos valores, tabla por tabla. */
async function restos(cols: Col[], ids: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const c of cols) {
    const n = Number((await admin<{ n: string }>(`select count(*) as n from ${c.esquema}.${c.tabla} where ${c.columna}::text = any($1::text[])`, [ids]))[0]!.n);
    if (n > 0) out[`${c.esquema}.${c.tabla}.${c.columna}`] = n;
  }
  return out;
}
/** Tablas donde aparece una cadena (p. ej. un correo) en cualquier columna. */
async function dondeAparece(texto: string): Promise<string[]> {
  const tablas = await admin<{ esquema: string; tabla: string }>(
    `select table_schema as esquema, table_name as tabla from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'private')`,
  );
  const out: string[] = [];
  for (const t of tablas) {
    const n = Number((await admin<{ n: string }>(`select count(*) as n from ${t.esquema}.${t.tabla} x where x::text ilike '%' || $1 || '%'`, [texto]))[0]!.n);
    if (n > 0) out.push(`${t.esquema}.${t.tabla}`);
  }
  return out;
}

describe("8 · RGPD", () => {
  it("BD-57 · peticion_informe_borrar: no queda NINGUNA fila que apunte a la petición ni a su expediente (versiones, entregas, enmiendas, previsiones, avisos, chat…) ni su correo en ninguna tabla", async () => {
    // P1: entregada, con previsión, aviso, comercial; P2: programada con enmienda y aviso
    const e1 = correo();
    const e2 = correo();
    await admin(`update private.informes_parametros set valor = 120 where clave = 'retraso_entrega_automatica_min'`);
    await encenderA();
    const p1 = await abierta({ email: e1, aviso: true, consentimientos: [CASILLA_AUTO, NEXO_SI] });
    expect((await entregar(p1.informe)).resultado).toBe("programada");
    expect(await guardarAviso(p1.ficha, e1, cifradoOk(70))).toBe("ok");
    await vencer(p1.informe);
    expect((await verFicha(p1.ficha))!.informe).toMatchObject({ estado: "listo" });
    await rpc<string>(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [p1.informe, JSON.stringify(contenidoPrev())]);
    await rpc(null, `public.informe_aviso_listo_guardar('x', $1, $2, $3)`, [p1.ficha, e1, cifradoOk(70)]);
    const p2 = await programada({ email: e2, aviso: true });
    await rpc(COACH_A, `public.informe_enmendar($1, 1, 'texto.resumen', '"Texto"'::jsonb, null)`, [p2.informe]);
    await guardarAviso(p2.ficha, e2);
    const ids = [p1.peticion, p1.informe, p2.peticion, p2.informe];
    const verIds = (await admin<{ id: string }>(`select id from public.informes_carrera_versiones where informe_id = any($1::uuid[])`, [[p1.informe, p2.informe]])).map((x) => x.id);
    const antes = await restos(await columnas("peticion_id", "informe_id"), ids);
    expect(Object.keys(antes).length, "el montaje debe haber dejado filas en varias tablas: " + JSON.stringify(antes)).toBeGreaterThanOrEqual(6);
    // Borrar
    expect(await rpc(null, `public.peticion_informe_borrar('x', $1)`, [p1.ficha])).toBe(true);
    expect(await rpc(null, `public.peticion_informe_borrar('x', $1)`, [p2.ficha])).toBe(true);
    const despues = await restos(await columnas("peticion_id", "informe_id", "version_id"), [...ids, ...verIds]);
    // Lo ÚNICO que puede quedar es la prueba bloqueada de las casillas (consentimientos).
    const noPrueba = Object.entries(despues).filter(([k]) => !k.startsWith("public.consentimientos."));
    expect(Object.fromEntries(noPrueba), "filas que sobreviven al borrado de la petición").toEqual({});
    const cons = await admin<{ bloqueada_en: string | null; texto: string | null }>(`select bloqueada_en, texto from public.consentimientos where peticion_id = any($1::uuid[])`, [ids]);
    expect(cons.filter((c) => c.bloqueada_en === null), "casillas de la petición borrada sin bloquear").toEqual([]);
    // El correo en claro no queda en ninguna tabla.
    for (const e of [e1, e2]) expect(await dondeAparece(e), `el correo ${e} sigue en`).toEqual([]);
    // La lista comercial: fuera; la exclusión guarda solo la huella
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.destinatarios_comerciales where email = $1`, [e1]))[0]!.n)).toBe(0);
    // Los contadores (por huella) y el de automáticas se quedan por diseño: se informan, no se exigen.
    expect(await hoy()).toBeGreaterThanOrEqual(0);
  });

  it("BD-58 · borrar una ATLETA (fila de athletes): su expediente, sus animadores y sus previsiones se van; no quedan huérfanos con athlete_id (salvo la prueba de consentimientos, sin FK a propósito)", async () => {
    const uAt = u(30001);
    const atl = u(30002);
    await admin(`insert into public.profiles values ($1, 'athlete', null)`, [uAt]);
    await admin(`insert into public.athletes (id, coach_id, user_id) values ($1, $2, $3)`, [atl, COACH_A, uAt]);
    const inf = await informeAtleta({ athlete: atl });
    expect((await crearAnimadores(uAt, inf)).resultado).toBe("ok");
    await rpc(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [inf, JSON.stringify(contenidoPrev())]);
    await admin(`insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen) values ($1, 'terminos', 'v1', true, 't', 'nexo')`, [atl]);
    const f = await adminFalla(`delete from public.athletes where id = $1`, [atl]);
    expect(f, f?.msg).toBeNull();
    const r = await restos(await columnas("athlete_id"), [atl]);
    expect(Object.keys(r).filter((k) => !k.startsWith("public.consentimientos."))).toEqual([]);
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera where id = $1`, [inf]))[0]!.n)).toBe(0);
    // (el bloqueo de la prueba lo hace un disparador de la migración 20261110100000, que el esquema mínimo de este arnés NO carga: no se prueba aquí)
  });

  it("BD-59 · borrar el perfil de un ENTRENADOR: no se bloquea y no quedan filas con su coach_id (formulario, encargo, bibliotecas, peticiones, expedientes, lista comercial…), salvo la prueba de consentimientos", async () => {
    const E = u(31001);
    const eSlug = "coach-e-borrable";
    await admin(`insert into public.profiles values ($1, 'coach', 'Coach E')`, [E]);
    await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [E, VERSION_ENCARGO, textoDelEncargo()]);
    await admin(`insert into public.formularios_publicos (coach_id, slug, activo, entregar_al_recibir) values ($1, $2, true, true)`, [E, eSlug]);
    const pet = await pedir({ slug: eSlug, email: correo(), aviso: true, consentimientos: [CASILLA_AUTO, NEXO_SI] });
    await guardarAviso(pet.ficha, correo());
    const bib = await biblioAprobada(E, "de E");
    await rpc(E, `public.biblioteca_hidratos_por_defecto($1)`, [bib]);
    await q(E, `select public.informe_biblioteca_asignar($1, $2)`, [pet.informe, bib]);
    const atl = u(31002);
    await admin(`insert into public.athletes (id, coach_id, user_id) values ($1, $2, null)`, [atl, E]);
    const inf = await informeAtleta({ athlete: atl });
    await rpc(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [inf, JSON.stringify(contenidoPrev())]);
    const f = await adminFalla(`delete from public.profiles where id = $1`, [E]);
    expect(f, `borrar el perfil: ${f?.code} ${f?.msg}`).toBeNull();
    const r = await restos(await columnas("coach_id"), [E]);
    expect(Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("public.consentimientos.") && !k.startsWith("public.athletes.") && !k.startsWith("public.encargos_del_entrenador.")))).toEqual({});
    // (por diseño quedan: el encargo firmado —sin FK, prueba art. 28.9— y la prueba de consentimientos)
    expect(Number((await admin<{ n: string }>(`select count(*) as n from public.informes_carrera where id = any($1::uuid[])`, [[pet.informe]]))[0]!.n)).toBe(0);
    // Orfandad de las tablas nuevas
    for (const [t, c] of [["public.informes_carrera_animadores", "informe_id"], ["public.informes_carrera_previsiones", "informe_id"], ["private.informes_avisos_listo", "peticion_id"]] as const) {
      const tabla = t.split(".")[1]!;
      const ref = c === "informe_id" ? "public.informes_carrera" : "public.peticiones_informe";
      const [o] = await admin<{ n: string }>(`select count(*) as n from ${t} x where not exists (select 1 from ${ref} r where r.id = x.${c})`);
      expect(Number(o!.n), `huérfanos en ${tabla}`).toBe(0);
    }
  });

  it("BD-60 · preparar_carrera_purgar (secreto rgpd_purga): sin secreto o con el de preparar_carrera no purga; con él borra también animadores, previsiones, avisos y versiones programadas de carreras antiguas, y respeta lo reciente", async () => {
    await admin(`update private.informes_parametros set valor = 120 where clave = 'retraso_entrega_automatica_min'`);
    await encenderA();
    // Antigua: petición programada con aviso; expediente de atleta con animadores y previsión
    const vieja = await abierta({ email: correo(), aviso: true });
    expect((await entregar(vieja.informe)).resultado).toBe("programada");
    await guardarAviso(vieja.ficha, correo());
    const infVieja = await informeAtleta();
    expect((await crearAnimadores(ATLETA_U, infVieja)).resultado).toBe("ok");
    await rpc(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [infVieja, JSON.stringify(contenidoPrev())]);
    // Reciente: lo mismo, que NO debe tocarse
    const nueva = await abierta();
    await entregar(nueva.informe);
    await guardarAviso(nueva.ficha, correo());
    const infNueva = await informeAtleta();
    await crearAnimadores(ATLETA_U, infNueva);
    await rpc(null, `public.informe_prevision_guardar('x', $1, 1, $2::jsonb)`, [infNueva, JSON.stringify(contenidoPrev())]);
    // Envejecer
    await admin(`update public.peticiones_informe set fecha_carrera = current_date - 40 where id = $1`, [vieja.peticion]);
    await admin(`update public.informes_carrera set fecha_carrera = current_date - 40 where id = any($1::uuid[])`, [[vieja.informe, infVieja]]);
    // Para que las animadas y previsiones «viejas» no choquen con su caducidad: se mueve su fecha.
    await admin(`update public.informes_carrera_animadores set creado_at = now() - interval '50 days', caduca_at = now() - interval '40 days' where informe_id = $1`, [infVieja]);
    const args = (s: string | null) => [s, new Date(Date.now() - 2 * 864e5).toISOString(), new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), new Date(Date.now() - 400 * 864e5).toISOString(), new Date(Date.now() - 400 * 864e5).toISOString(), new Date(Date.now() - 2 * 864e5).toISOString(), new Date(Date.now() - 400 * 864e5).toISOString()];
    const llamada = `public.preparar_carrera_purgar($1, $2::timestamptz, $3::date, $4::timestamptz, $5::timestamptz, $6::timestamptz, $7::timestamptz)`;
    const antes = await conteos();
    for (const s of [MAL, "", null, "x"]) expect(ver42501(await fallaRpc(null, llamada, args(s))), String(s)).toBe("42501");
    for (const pers of [COACH_A, ATLETA_U] as P[]) expect(ver42501(await fallaRpc(pers, llamada, args("r"))), String(pers)).toBe("42501");
    expect(await conteos()).toEqual(antes);
    // Cortes fuera de rango: no borra
    const fuera = args("r");
    fuera[2] = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    expect((await fallaRpc(null, llamada, fuera))?.code).toBe("22023");
    expect(await conteos()).toEqual(antes);
    // Con el secreto bueno
    const r = await rpc<Record<string, number>>(null, llamada, args("r"));
    expect(r.peticiones).toBeGreaterThanOrEqual(1);
    const cuenta = async (t: string, col: string, ids: string[]) => Number((await admin<{ n: string }>(`select count(*) as n from ${t} where ${col}::text = any($1::text[])`, [ids]))[0]!.n);
    expect(await cuenta("public.peticiones_informe", "id", [vieja.peticion])).toBe(0);
    for (const [t, c] of [
      ["public.informes_carrera", "id"],
      ["public.informes_carrera_versiones", "informe_id"],
      ["public.informes_carrera_animadores", "informe_id"],
      ["public.informes_carrera_previsiones", "informe_id"],
    ] as const) expect(await cuenta(t, c, [vieja.informe, infVieja]), `${t} de lo viejo`).toBe(0);
    expect(await nAvisos(vieja.peticion), "aviso de la petición vieja").toBe(0);
    // Lo reciente, intacto
    expect(await cuenta("public.peticiones_informe", "id", [nueva.peticion])).toBe(1);
    expect(await cuenta("public.informes_carrera_animadores", "informe_id", [infNueva])).toBe(1);
    expect(await cuenta("public.informes_carrera_previsiones", "informe_id", [infNueva])).toBe(1);
    expect(await nAvisos(nueva.peticion)).toBe(1);
  });
});

/* ═══════════════════ 9 · OTROS ═══════════════════ */

describe("9 · otros", () => {
  it("BD-61 · formulario_publico_del_entrenador(p_coach): con sesión, solo la suya (otro uuid → 42501); anon sin permiso; service_role lee cualquiera; ATLETA/SUELTO no sacan nada de A", async () => {
    for (const pers of [COACH_B, ATLETA_U, SUELTO, PRUEBA, ATLETA_B_U] as P[]) {
      expect(ver42501(await fallaRpc(pers, `public.formulario_publico_del_entrenador($1)`, [COACH_A])), String(pers)).toBe("42501");
    }
    expect(ver42501(await fallaRpc(null, `public.formulario_publico_del_entrenador($1)`, [COACH_A]))).toBe("42501");
    expect(await rpc(ATLETA_U, `public.formulario_publico_del_entrenador(NULL)`)).toBeNull();
    expect(await rpc(COACH_A, `public.formulario_publico_del_entrenador(NULL)`)).toMatchObject({ slug: SLUG });
    expect(await rpc(SERVICE, `public.formulario_publico_del_entrenador($1)`, [COACH_A])).toMatchObject({ slug: SLUG });
    // El interruptor lo lee solo su dueño: el de B no lo ve A por ninguna RPC
    expect(ver42501(await fallaRpc(COACH_A, `public.formulario_publico_del_entrenador($1)`, [COACH_B]))).toBe("42501");
  });

  it("BD-62 · lo `private` no se llama desde fuera aunque se conozca el nombre (schema sin USAGE): reglas, contadores y vencer", async () => {
    const p = await programada();
    await vencer(p.informe);
    const llamadas = [
      `private.informe_auto_vencer('${p.informe}'::uuid)`,
      `private.informe_auto_motivo('${p.informe}'::uuid)`,
      `private.entrega_al_recibir_activa('${COACH_A}'::uuid)`,
      `private.formulario_publico_coach('${SLUG}')`,
      `private.informe_automaticas_hoy('${COACH_A}'::uuid)`,
      `private.informes_contar('ip_hora', 'x', interval '1 hour')`,
      `private.animadores_caduca(current_date)`,
      `private.preparar_firma_vencidas('x', 1)`,
      `private.hotel_valido('{}'::jsonb)`,
    ];
    for (const pers of [null, COACH_A, ATLETA_U, SUELTO] as P[]) {
      for (const l of llamadas) expect(ver42501(await fallaRpc(pers, l)), `${pers} ${l.slice(0, 50)}`).toBe("42501");
    }
    expect((await estadoDe(p.informe)).estado).not.toBe("listo");
  });

  it("BD-63 · fn_informe_es_del_entrenador no es un oráculo: un atleta o un entrenador ajeno recibe false igual con un id existente que inexistente", async () => {
    const inf = await informeAtleta();
    const pub = (await pedir()).informe;
    for (const pers of [ATLETA_U, SUELTO, COACH_B, ATLETA_B_U, PRUEBA] as P[]) {
      expect(await rpc(pers, `public.fn_informe_es_del_entrenador($1)`, [inf]), String(pers)).toBe(false);
      expect(await rpc(pers, `public.fn_informe_es_del_entrenador($1)`, [pub]), String(pers)).toBe(false);
      expect(await rpc(pers, `public.fn_informe_es_del_entrenador($1::uuid)`, [NADIE]), String(pers)).toBe(false);
    }
    expect(await rpc(COACH_A, `public.fn_informe_es_del_entrenador($1)`, [inf])).toBe(true);
    expect(await rpc(COACH_A, `public.fn_informe_es_del_entrenador($1)`, [pub])).toBe(true);
    expect(ver42501(await fallaRpc(null, `public.fn_informe_es_del_entrenador($1)`, [inf]))).toBe("42501");
  });

  it("BD-64 · un ATLETA con sesión no actúa de entrenador en ningún objeto nuevo (ni siquiera con su fila de athletes apuntando a sí mismo ni con una fila de formularios_publicos metida por service_role)", async () => {
    const infS = await informeAtleta({ athlete: ATL_S }); // el «atleta» cuyo coach_id es él mismo
    const raros: string[] = [];
    const prueba = async (n: string, expr: string, par: unknown[] = []) => {
      const f = await fallaRpc(SUELTO, expr, par);
      if (!f) raros.push(`${n}: NO FALLÓ`);
      else if (f.code !== "42501") raros.push(`${n}: ${f.code} ${f.msg}`);
    };
    await prueba("auto_detener", `public.informe_auto_detener($1)`, [infS]);
    await prueba("auto_al_dia", `public.informe_auto_al_dia()`);
    await prueba("entregar_al_recibir", `public.formulario_publico_entregar_al_recibir(true)`);
    await prueba("biblioteca_por_defecto", `public.biblioteca_hidratos_por_defecto(NULL::uuid)`);
    await prueba("biblioteca_asignar", `public.informe_biblioteca_asignar($1, NULL)`, [infS]);
    await prueba("prevision_decidir", `public.informe_prevision_decidir($1::uuid, 'descartada', NULL)`, [NADIE]);
    await prueba("entregar_correo", `public.informe_entregar(NULL, $1, 1, 'correo', 'enviado_por_entrenador')`, [infS]);
    expect(raros).toEqual([]);
    expect((await q(SUELTO, `select id from public.bibliotecas_de_hidratos`)).length).toBe(0);
    expect(ver42501(await intenta(SUELTO, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('x', $1::jsonb)`, [JSON.stringify(CONT_B)]))).toBe("42501");
    // Una fila de formularios_publicos de un atleta (metida por service_role) NO enciende el formulario público
    expect((await pedirRaw({ slug: "atleta-form" })).resultado).toBe("apagado");
    expect((await pedirRaw({ slug: "prueba-form" })).resultado).toBe("apagado");
  });
});
