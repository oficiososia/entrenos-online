// @vitest-environment node
/**
 * LA 49 (20261201190000_formulario_por_entrenador.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 41 en su orden:
 *   1. la dirección: minúsculas, cifras y guiones, única y sin las rutas fijas;
 *      la de Borja nace con `borja` y el interruptor como estaba el global;
 *   2. ¿encendida? solo con la dirección encendida, rol de entrenador y el
 *      encargo vigente; con secreto; sin decir el uuid;
 *   3. pedir resuelve el entrenador EN LA BASE desde la dirección: apagada o
 *      desconocida → `apagado` sin contar nada; encendida → la petición y el
 *      expediente van a ESE entrenador; la de uuid, retirada;
 *   4. la app del entrenador ve SOLO la suya; nadie con sesión escribe la tabla;
 *   5. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 * El esquema mínimo, el de migracion-formulario-sin-correo.test.ts.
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
const contadores = async () => Number((await admin<{ n: number }>(`select count(*)::int as n from private.informes_peticiones`))[0]!.n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // El global ENCENDIDO antes de la 49: la de Borja nace encendida.
  await admin(`update private.informes_parametros set valor = 1 where clave = 'formulario_publico_activo'`);
  // Pegarla dos veces.
  await db.exec(leer(LA_49));
  await db.exec(leer(LA_49));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  for (const c of [BORJA, OTRO]) {
    await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [c, VERSION_ENCARGO, textoDelEncargo()]);
  }
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia')`);
}, 90_000);

/* ── 1. La dirección ───────────────────────────────────────────────────────── */

describe("1 · la dirección de cada entrenador", () => {
  it("la de Borja nace con `borja` y el interruptor como estaba el global (una sola fila aunque se pegue dos veces)", async () => {
    expect(await admin(`select coach_id, slug, activo from public.formularios_publicos`)).toEqual([{ coach_id: BORJA, slug: "borja", activo: true }]);
  });

  it("solo minúsculas, cifras y guiones (3–40, sin guion en los bordes), única y sin las rutas fijas", async () => {
    for (const mala of ["Borja", "bo", "-borja", "borja-", "bor ja", "borja_l", "a".repeat(41), "mis-datos", "condiciones", "baja", "informe", "borrado", "guia"]) {
      expect(await fallaComoAdmin(`insert into public.formularios_publicos (coach_id, slug) values ('${OTRO}', '${mala}')`), mala).toMatch(/violates check constraint/);
    }
    expect(await fallaComoAdmin(`insert into public.formularios_publicos (coach_id, slug) values ('${OTRO}', 'borja')`)).toMatch(/formularios_publicos_slug_unico/);
    await admin(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, 'club-otro-2', true), ($2, 'sin-encargo', true)`, [OTRO, SIN_ENCARGO]);
  });

  it("nadie con sesión (ni sin ella) la lee ni la escribe", async () => {
    expect(await falla(BORJA, `select * from public.formularios_publicos`)).toMatch(/permission denied/);
    expect(await falla(BORJA, `update public.formularios_publicos set activo = true`)).toMatch(/permission denied/);
    expect(await falla(null, `select * from public.formularios_publicos`)).toMatch(/permission denied/);
  });

  it("el global de la 24 queda descrito como retirado", async () => {
    const [p] = await admin<{ que: string }>(`select que from private.informes_parametros where clave = 'formulario_publico_activo'`);
    expect(p!.que).toMatch(/^RETIRADO \(49/);
  });
});

/* ── 2. ¿Encendida? ────────────────────────────────────────────────────────── */

describe("2 · informe_publico_entrenador: la regla del interruptor", () => {
  it("encendida solo con la dirección encendida, entrenador y el encargo vigente", async () => {
    expect(await encendida("borja")).toBe(true);
    expect(await encendida("club-otro-2")).toBe(true);
    expect(await encendida("sin-encargo")).toBe(false);
    expect(await encendida("no-existe")).toBe(false);
    expect(await encendida("BORJA")).toBe(false);
    await admin(`update public.formularios_publicos set activo = false where slug = 'club-otro-2'`);
    expect(await encendida("club-otro-2")).toBe(false);
    await admin(`update public.profiles set role = 'athlete' where id = $1`, [OTRO]);
    await admin(`update public.formularios_publicos set activo = true where slug = 'club-otro-2'`);
    expect(await encendida("club-otro-2")).toBe(false);
    await admin(`update public.profiles set role = 'coach' where id = $1`, [OTRO]);
    expect(await encendida("club-otro-2")).toBe(true);
  });

  it("sin el secreto, falla; la regla de dentro no la llama nadie", async () => {
    expect(await falla(null, `select public.informe_publico_entrenador('mal', 'borja')`)).toMatch(/secreto no válido/);
    expect(await falla(null, `select private.formulario_publico_coach('borja')`)).toMatch(/permission denied/);
    expect(await falla(BORJA, `select private.formulario_publico_coach('borja')`)).toMatch(/permission denied/);
  });
});

/* ── 3. Pedir ──────────────────────────────────────────────────────────────── */

describe("3 · pedir: el entrenador lo resuelve la base desde la dirección", () => {
  it("encendida: la petición, sus casillas y el expediente van a ESE entrenador", async () => {
    const r = await pedir("borja");
    expect(r.resultado).toBe("ok");
    expect(String(r.ficha)).toMatch(HEX64);
    const [p] = await admin<{ coach_id: string }>(`select coach_id from public.peticiones_informe where id = $1`, [r.peticion_id]);
    expect(p!.coach_id).toBe(BORJA);
    const [i] = await admin<{ coach_id: string; origen: string }>(`select coach_id, origen from public.informes_carrera where id = $1`, [r.informe_id]);
    expect(i).toEqual({ coach_id: BORJA, origen: "publica" });
    const casillas = await admin<{ coach_id: string }>(`select distinct coach_id from public.consentimientos where peticion_id = $1`, [r.peticion_id]);
    expect(casillas).toEqual([{ coach_id: BORJA }]);

    const o = await pedir("club-otro-2");
    expect(o.resultado).toBe("ok");
    expect((await admin<{ coach_id: string }>(`select coach_id from public.peticiones_informe where id = $1`, [o.peticion_id]))[0]!.coach_id).toBe(OTRO);
  });

  it("apagada, desconocida, sin encargo o vacía: `apagado` ANTES de contar nada", async () => {
    await admin(`update public.formularios_publicos set activo = false where slug = 'club-otro-2'`);
    const antes = await contadores();
    for (const slug of ["club-otro-2", "no-existe", "sin-encargo", "", null]) {
      expect(await pedir(slug), String(slug)).toEqual({ resultado: "apagado" });
    }
    expect(await contadores()).toBe(antes);
    await admin(`update public.formularios_publicos set activo = true where slug = 'club-otro-2'`);
  });

  it("los topes de siempre siguen: la misma IP, a la cuarta en la hora, demasiadas", async () => {
    const misma = ip();
    for (let n = 0; n < 3; n++) expect((await pedir("borja", misma)).resultado).toBe("ok");
    expect(await pedir("borja", misma)).toEqual({ resultado: "demasiadas" });
  });

  it("sin el secreto, falla", async () => {
    expect(
      await falla(null, `select public.informe_publico_pedir(p_secreto => 'mal', p_ip_huella => $1, p_entrenador_slug => 'borja', p_catalogo_id => $2,
         p_tramo_edad => '18_o_mas', p_actualizar_d7 => true, p_respuestas => '{}'::jsonb, p_consentimientos => '[]'::jsonb)`, [ip(), CAT]),
    ).toMatch(/secreto no válido/);
  });

  it("la de la 41 (entrenador por uuid) está RETIRADA: no guarda nada", async () => {
    const antes = (await admin<{ n: number }>(`select count(*)::int as n from public.peticiones_informe`))[0]!.n;
    const [r] = await sql<{ r: Record<string, unknown> }>(
      null,
      `select public.informe_publico_pedir(p_secreto => 'x', p_ip_huella => $1, p_entrenador => $2::uuid, p_catalogo_id => $3,
         p_tramo_edad => '18_o_mas', p_actualizar_d7 => true, p_respuestas => $4::jsonb, p_consentimientos => $5::jsonb) as r`,
      [ip(), BORJA, CAT, JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }), JSON.stringify([INFORME, NEXO_NO])],
    );
    expect(r!.r).toEqual({ resultado: "retirada" });
    expect((await admin<{ n: number }>(`select count(*)::int as n from public.peticiones_informe`))[0]!.n).toBe(antes);
  });
});

/* ── 4. La app del entrenador ──────────────────────────────────────────────── */

describe("4 · formulario_publico_del_entrenador: la suya y si está encendida", () => {
  it("con sesión, la suya (sin argumento o con su id); la de otro, no", async () => {
    const [r] = await sql<{ r: unknown }>(BORJA, `select public.formulario_publico_del_entrenador() as r`);
    expect(r!.r).toEqual({ slug: "borja", encendido: true });
    expect((await sql<{ r: unknown }>(BORJA, `select public.formulario_publico_del_entrenador($1::uuid) as r`, [BORJA]))[0]!.r).toEqual({ slug: "borja", encendido: true });
    expect(await falla(BORJA, `select public.formulario_publico_del_entrenador($1::uuid)`, [OTRO])).toMatch(/no_es_tuyo/);
    expect((await sql<{ r: unknown }>(SIN_ENCARGO, `select public.formulario_publico_del_entrenador() as r`))[0]!.r).toEqual({ slug: "sin-encargo", encendido: false });
    expect((await sql<{ r: unknown }>(ATLETA, `select public.formulario_publico_del_entrenador() as r`))[0]!.r).toBeNull();
  });

  it("sin sesión, nada; la clave de servicio, la de cualquiera", async () => {
    expect(await falla(null, `select public.formulario_publico_del_entrenador()`)).toMatch(/permission denied/);
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role service_role;`);
    const [r] = (await db.query<{ r: unknown }>(`select public.formulario_publico_del_entrenador($1::uuid) as r`, [OTRO])).rows;
    expect(r!.r).toEqual({ slug: "club-otro-2", encendido: true });
  });
});

/* ── 5. El entregable ──────────────────────────────────────────────────────── */

describe("5 · la copia y la forma", () => {
  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop` ni `delete`", () => {
    expect(readFileSync(path.join(ENTREGABLES, "49-formulario-por-entrenador.sql"), "utf8")).toBe(leer(LA_49));
    const sinComentarios = leer(LA_49).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
  });
});
