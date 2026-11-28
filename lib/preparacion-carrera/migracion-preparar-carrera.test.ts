// @vitest-environment node
/**
 * Las dos migraciones de «Preparar carrera» (20261127100000_preparar_carrera.sql,
 * la que entra por el MCP, y 20261127110000_preparar_carrera_a_mano.sql, la que
 * pega el dueño) ejecutadas DE VERDAD sobre PGlite, con el esquema mínimo que
 * tocan (y `consentimientos` con sus CHECK de producción, para probar que se
 * amplían). Fija:
 *   · el catálogo lo lee `anon` (solo lo visible), lo escribe el entrenador y
 *     nadie lo borra con sesión;
 *   · `anon` no lee ni escribe peticiones, informes ni la lista comercial;
 *   · el formulario: apagado por defecto, menos de 14 no guarda nada, 14-17
 *     sin casilla comercial, respuestas solo en tramos (nada de peso), solo
 *     carreras con fecha de los próximos 11 meses, límite de peticiones en la
 *     base;
 *   · la doble confirmación: sin confirmar no hay informe; la ficha es de un
 *     solo uso y caduca; al confirmar se crea el informe y, si toca, la entrada
 *     en la lista comercial con su propia prueba;
 *   · el enlace personal (ver, nueva ficha, sin D-7, borrar) y las bajas, con
 *     la lista de exclusión;
 *   · el atleta pide y lee los suyos; su entrenador, los de sus atletas;
 *   · el generador escribe por versión; lo de la IA no admite identidad;
 *   · la purga con sus cortes y la prueba bloqueada;
 *   · las listas de la base y las de modelo.ts coinciden;
 *   · pegarlas dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { CLAVES_PROHIBIDAS_PARA_LA_IA, correoValido, LIMITES_NUMERICOS_DE_RESPUESTA, VALORES_DE_RESPUESTA } from "./modelo";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const PRIMERA = readFileSync(path.join(DIR, "20261127100000_preparar_carrera.sql"), "utf8");
const A_MANO = readFileSync(path.join(DIR, "20261127110000_preparar_carrera_a_mano.sql"), "utf8");
// Los arreglos de docs/specs/preparar-carrera/SEGURIDAD-FORMULARIO.md (S-01, S-03, S-13, S-16), encima.
const SEGURIDAD = readFileSync(path.join(DIR, "20261128140000_seguridad_formulario.sql"), "utf8");
const ENTREGABLE_SEGURIDAD = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/28-seguridad-formulario.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO_COACH = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const CAT_OK = u(31);
const CAT_LEJOS = u(32);
const CAT_OCULTA = u(33);
const CAT_SIN_FECHA = u(34);
const CAT_OTRA = u(35);
const CAT_TERCERA = u(36);
const CARRERA_ANA = u(41);
const S_PREP = "s3creto-preparar";
const S_RGPD = "s3creto-rgpd";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if not ((p_name = 'preparar_carrera' and p_secret = '${S_PREP}') or (p_name = 'rgpd_purga' and p_secret = '${S_RGPD}')) then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles (id uuid primary key, role text not null);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.carreras (id uuid primary key default gen_random_uuid(), coach_id uuid not null, nombre text, fecha date not null);
create table public.athlete_goal_events (id uuid primary key default gen_random_uuid(), athlete_id uuid, carrera_id uuid);

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
create function public.fn_mis_carreras() returns setof uuid language sql stable security definer set search_path = public as $$
  select e.carrera_id from athlete_goal_events e join athletes a on a.id = e.athlete_id where a.user_id = auth.uid();
$$;
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;

-- consentimientos con los CHECK de producción (comprobados el 27-nov por el MCP).
create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid, alta_id uuid, coach_id uuid,
  tipo text not null, version text not null, otorgado boolean not null, texto text,
  origen text not null, tutor_nombre text, user_id uuid,
  en timestamptz not null default clock_timestamp(), bloqueada_en timestamptz,
  constraint consentimientos_tipo check (tipo in ('terminos', 'salud', 'ia_salud')),
  constraint consentimientos_version_forma check (version ~ '^[a-z0-9.-]{1,40}$'),
  constraint consentimientos_texto_largo check (texto is null or char_length(texto) between 1 and 2000),
  constraint consentimientos_origen check (origen in ('alta', 'nexo', 'ajustes', 'migracion')),
  constraint consentimientos_tutor_largo check (tutor_nombre is null or char_length(tutor_nombre) <= 120),
  constraint consentimientos_de_alguien check (athlete_id is not null or alta_id is not null)
);
create function public.fn_consentimientos_antes_de_insertar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.coach_id is null and new.athlete_id is not null then
    select a.coach_id into new.coach_id from public.athletes a where a.id = new.athlete_id;
  end if;
  new.user_id := coalesce(new.user_id, (select auth.uid()));
  return new;
end $$;
create trigger trg_consentimientos_antes_de_insertar before insert on public.consentimientos
  for each row execute function public.fn_consentimientos_antes_de_insertar();

grant usage on schema public to anon, authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO_COACH}', 'coach'), ('${U_ANA}', 'atleta'), ('${U_BEA}', 'atleta');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}');
`;

let db: PGlite;

async function como(uid: string | null, rol: "authenticated" | "anon" = "authenticated") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
}
async function admin() {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}

let ipN = 0;
const ip = () => (++ipN).toString(16).padStart(64, "a");
const HEX64 = /^[0-9a-f]{64}$/;

const CASILLA_INFORME = { tipo: "informe_carrera", version: "informe-carrera-borrador-2026-11-27.1", otorgado: true, texto: "He leído…" };
const comercial = (otorgado: boolean) => ({
  tipo: "comunicaciones_entrenador",
  version: "comunicaciones-borrador-2026-11-27.1",
  otorgado,
  texto: "Sí, quiero que…",
});

interface Pedido {
  email?: string;
  catalogo?: string;
  tramo?: string;
  d7?: boolean;
  respuestas?: unknown;
  casillas?: unknown[];
  ipHuella?: string;
  secreto?: string;
}
async function pedir(p: Pedido = {}): Promise<Record<string, unknown>> {
  await como(null, "anon");
  const r = await q<{ r: Record<string, unknown> }>(
    `select public.informe_publico_solicitar($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb) as r`,
    [
      p.secreto ?? S_PREP,
      p.ipHuella ?? ip(),
      COACH,
      p.email ?? "ana@ejemplo.es",
      p.catalogo ?? CAT_OK,
      p.tramo ?? "18_o_mas",
      p.d7 ?? true,
      JSON.stringify(p.respuestas ?? { objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }),
      JSON.stringify(p.casillas ?? [CASILLA_INFORME, comercial(true)]),
    ],
  );
  return r[0]!.r;
}
async function confirmar(ficha: string, soloInforme: string | null = null): Promise<Record<string, unknown>> {
  await como(null, "anon");
  return (await q<{ r: Record<string, unknown> }>(`select public.informe_publico_confirmar($1, $2, $3) as r`, [S_PREP, ficha, soloInforme]))[0]!.r;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(PRIMERA);
  await db.exec(A_MANO);
  await db.exec(PRIMERA);
  await db.exec(A_MANO);
  await db.exec(SEGURIDAD);
  await db.exec(SEGURIDAD);
  await db.exec(`
    insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible) values
      ('${CAT_OK}', 'maraton-sevilla', 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true),
      ('${CAT_LEJOS}', 'im-lejos', 2027, 'IRONMAN Lejos', 'triathlon', 'ironman', current_date + 400, 'confirmada_oficial', true),
      ('${CAT_OCULTA}', 'oculta', 2027, 'Oculta', 'run', 'half_marathon', current_date + 30, 'confirmada_oficial', false),
      ('${CAT_SIN_FECHA}', 'sin-fecha', 2027, 'Sin fecha', 'run', 'half_marathon', null, 'pendiente_anuncio', true),
      ('${CAT_OTRA}', 'media-valencia', 2027, 'Media de Valencia', 'run', 'half_marathon', current_date + 90, 'confirmada_oficial', true),
      ('${CAT_TERCERA}', 'media-bilbao', 2027, 'Media de Bilbao', 'run', 'half_marathon', current_date + 120, 'confirmada_oficial', true);
  `);
});

describe("carreras_catalogo — el catálogo común", () => {
  it("anon lee solo lo visible y no escribe; el entrenador escribe y ve lo oculto; nadie lo borra", async () => {
    await como(null, "anon");
    const visibles = await q<{ clave: string }>(`select clave from public.carreras_catalogo order by clave`);
    expect(visibles.map((r) => r.clave)).not.toContain("oculta");
    expect(visibles).toHaveLength(5);
    expect(await falla(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('x', 2027, 'X', 'run')`)).toMatch(/permission denied/);

    await como(COACH);
    expect(await q(`select 1 from public.carreras_catalogo`)).toHaveLength(6);
    await q(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('nueva', 2027, 'Nueva', 'run')`);
    await q(`update public.carreras_catalogo set descripcion = 'Llana' where clave = 'nueva'`);
    expect(await falla(`delete from public.carreras_catalogo where clave = 'nueva'`)).toMatch(/permission denied/);

    await como(U_ANA);
    expect(await falla(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('y', 2027, 'Y', 'run')`)).toMatch(/row-level security/);
  });

  it("una clave por edición; el vocabulario de deporte y distancia es el de `carreras`", async () => {
    await admin();
    expect(await falla(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('maraton-sevilla', 2027, 'Otra', 'run')`)).toMatch(/carreras_catalogo_clave_edicion/);
    await q(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('maraton-sevilla', 2028, 'Sevilla 2028', 'run')`);
    expect(await falla(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('z', 2027, 'Z', 'running')`)).toMatch(/check/);
    expect(await falla(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('Z Mal', 2027, 'Z', 'run')`)).toMatch(/check/);
  });

  it("la carrera del entrenador apunta al catálogo, y si la ficha se va se queda sin enlace", async () => {
    await admin();
    await q(`insert into public.carreras (id, coach_id, nombre, fecha) values ('${CARRERA_ANA}', '${COACH}', 'Sevilla', current_date + 60)`);
    await q(`update public.carreras set catalogo_id = '${CAT_OK}' where id = '${CARRERA_ANA}'`);
    const tmp = (await q<{ id: string }>(`insert into public.carreras_catalogo (clave, edicion, nombre, deporte) values ('tmp', 2027, 'Tmp', 'run') returning id`))[0]!.id;
    const c2 = (await q<{ id: string }>(`insert into public.carreras (coach_id, nombre, fecha, catalogo_id) values ('${COACH}', 'Tmp', current_date, '${tmp}') returning id`))[0]!.id;
    await q(`delete from public.carreras_catalogo where id = '${tmp}'`);
    expect(await q(`select catalogo_id from public.carreras where id = '${c2}'`)).toEqual([{ catalogo_id: null }]);
  });
});

describe("el formulario público — antes de confirmar", () => {
  it("está APAGADO hasta que se enciende el parámetro", async () => {
    expect((await pedir()).resultado).toBe("apagado");
    await admin();
    await q(`update private.informes_parametros set valor = 1 where clave = 'formulario_publico_activo'`);
  });

  it("con otro secreto, error; anon no toca las tablas", async () => {
    await expect(pedir({ secreto: "malo" })).rejects.toThrow(/secreto/);
    await como(null, "anon");
    for (const t of ["peticiones_informe", "informes_carrera", "destinatarios_comerciales"]) {
      expect(await falla(`select 1 from public.${t}`)).toMatch(/permission denied/);
    }
    expect(await falla(`insert into public.peticiones_informe (coach_id, email, catalogo_id, fecha_carrera, tramo_edad) values ('${COACH}', 'x@y.es', '${CAT_OK}', current_date, '18_o_mas')`)).toMatch(/permission denied/);
    expect(await falla(`select 1 from private.informes_peticiones`)).toMatch(/permission denied/);
  });

  it("menos de 14: no se guarda NADA (ni el correo ni un contador)", async () => {
    await admin();
    const antes = (await q<{ n: number }>(`select count(*)::int n from private.informes_peticiones`))[0]!.n;
    expect((await pedir({ tramo: "menos_de_14", email: "nino@ejemplo.es" })).resultado).toBe("menor_de_14");
    await admin();
    expect(await q(`select 1 from public.peticiones_informe where email = 'nino@ejemplo.es'`)).toEqual([]);
    expect((await q<{ n: number }>(`select count(*)::int n from private.informes_peticiones`))[0]!.n).toBe(antes);
  });

  it("18 o más: queda SIN CONFIRMAR, con sus dos casillas y sin informe", async () => {
    const r = await pedir();
    expect(r.resultado).toBe("ok");
    expect(String(r.ficha_confirmacion)).toMatch(HEX64);
    await admin();
    const [p] = await q<Record<string, unknown>>(`select * from public.peticiones_informe where email = 'ana@ejemplo.es'`);
    expect(p).toMatchObject({ confirmado_at: null, tramo_edad: "18_o_mas", actualizar_d7: true });
    expect(p!.confirmacion_hash).not.toBe(r.ficha_confirmacion);
    expect(await q(`select 1 from public.informes_carrera where peticion_id = $1`, [p!.id])).toEqual([]);
    const casillas = await q(`select tipo, otorgado, origen, confirmado_en, athlete_id from public.consentimientos where peticion_id = $1 order by tipo`, [p!.id]);
    expect(casillas).toEqual([
      { tipo: "comunicaciones_entrenador", otorgado: true, origen: "formulario_publico", confirmado_en: null, athlete_id: null },
      { tipo: "informe_carrera", otorgado: true, origen: "formulario_publico", confirmado_en: null, athlete_id: null },
    ]);
  });

  it("las casillas: la del informe obligatoria; la comercial, obligatoria de responder con 18+ e imposible con 14-17", async () => {
    expect((await pedir({ email: "b1@ejemplo.es", casillas: [comercial(true)] })).resultado).toBe("sin_consentimiento");
    expect((await pedir({ email: "b2@ejemplo.es", casillas: [{ ...CASILLA_INFORME, otorgado: false }, comercial(false)] })).resultado).toBe("sin_consentimiento");
    expect((await pedir({ email: "b3@ejemplo.es", casillas: [CASILLA_INFORME] })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "b4@ejemplo.es", tramo: "14_a_17" })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "b5@ejemplo.es", tramo: "14_a_17", casillas: [CASILLA_INFORME] })).resultado).toBe("ok");
    expect((await pedir({ email: "b6@ejemplo.es", casillas: [CASILLA_INFORME, { ...comercial(true), texto: "" }] })).resultado).toBe("datos_no_validos");
  });

  it("las respuestas solo en tramos: nada de peso, ni texto libre, ni valores inventados", async () => {
    expect((await pedir({ email: "c1@ejemplo.es", respuestas: { peso_kg: 70 } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c2@ejemplo.es", respuestas: { objetivo: "ganar" } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c3@ejemplo.es", respuestas: { comentario: "me duele" } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c4@ejemplo.es", respuestas: { tiempo_objetivo_min: 12.5 } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c5@ejemplo.es", respuestas: { tiempo_objetivo_min: 210, volumen_semanal_h: "6_a_10", sesion_larga_min: null } })).resultado).toBe("ok");
    expect((await pedir({ email: "c6@ejemplo.es", respuestas: { marca_s: 599 } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c7@ejemplo.es", respuestas: { marca_distancia: "15k" } })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "c8@ejemplo.es", respuestas: { marca_s: 2700, marca_distancia: "10k" } })).resultado).toBe("ok");
  });

  it("solo carreras visibles con fecha de los próximos 11 meses; el correo, con forma de correo", async () => {
    for (const catalogo of [CAT_LEJOS, CAT_OCULTA, CAT_SIN_FECHA, u(99)]) {
      expect((await pedir({ email: `d-${catalogo.slice(-2)}@ejemplo.es`, catalogo })).resultado).toBe("carrera_no_disponible");
    }
    expect((await pedir({ email: "no-es-un-correo" })).resultado).toBe("email_no_valido");
  });

  it("el límite de peticiones vive en la base: la sexta de la misma IP en una hora se para", async () => {
    const mismaIp = "f".repeat(64);
    for (let i = 0; i < 5; i++) expect((await pedir({ email: `lim${i}@ejemplo.es`, ipHuella: mismaIp })).resultado).toBe("ok");
    expect((await pedir({ email: "lim5@ejemplo.es", ipHuella: mismaIp })).resultado).toBe("demasiadas");
    await admin();
    const [c] = await q<{ cuenta: number }>(`select cuenta from private.informes_peticiones where ambito = 'ip_hora' and clave = $1`, [mismaIp]);
    expect(c!.cuenta).toBe(6);
    expect(await q(`select 1 from public.peticiones_informe where email = 'lim5@ejemplo.es'`)).toEqual([]);
  });

  it("y por correo: el cuarto intento del mismo correo en un día se para", async () => {
    for (let i = 0; i < 3; i++) await pedir({ email: "insistente@ejemplo.es", catalogo: [CAT_OK, CAT_OTRA, CAT_TERCERA][i] });
    expect((await pedir({ email: "insistente@ejemplo.es" })).resultado).toBe("demasiadas");
  });
});

let fichaDerechos = "";
let fichaBaja = "";
let peticionAna = "";
let informeAna = "";

describe("la doble confirmación", () => {
  it("una ficha que no es, no vale; la buena confirma, crea el informe y apunta en la lista comercial", async () => {
    expect((await confirmar("0".repeat(64))).resultado).toBe("no_valida");
    expect((await confirmar("x")).resultado).toBe("no_valida");

    const r = await pedir({ email: "eva@ejemplo.es" });
    const c = await confirmar(String(r.ficha_confirmacion));
    expect(c.resultado).toBe("ok");
    expect(String(c.ficha_derechos)).toMatch(HEX64);
    expect(String(c.ficha_baja)).toMatch(HEX64);
    fichaDerechos = String(c.ficha_derechos);
    fichaBaja = String(c.ficha_baja);
    peticionAna = String(c.peticion_id);
    informeAna = String(c.informe_id);

    await admin();
    expect(await q(`select estado, version from public.informes_carrera where id = $1`, [informeAna])).toEqual([{ estado: "pendiente", version: 1 }]);
    expect((await q<{ n: number }>(`select count(*)::int n from public.consentimientos where peticion_id = $1 and confirmado_en is null`, [peticionAna]))[0]!.n).toBe(0);
    const [d] = await q<{ id: string; carrera_nombre: string }>(`select id, carrera_nombre from public.destinatarios_comerciales where email = 'eva@ejemplo.es'`);
    expect(d!.carrera_nombre).toBe("Maratón de Sevilla");
    expect(await q(`select tipo, otorgado, peticion_id from public.consentimientos where destinatario_id = $1`, [d!.id])).toEqual([
      { tipo: "comunicaciones_entrenador", otorgado: true, peticion_id: null },
    ]);
  });

  it("la ficha es de UN solo uso; pedirla otra vez ya confirmada dice «ya_pedida»", async () => {
    await admin();
    const [p] = await q<{ confirmacion_hash: string | null }>(`select confirmacion_hash from public.peticiones_informe where id = $1`, [peticionAna]);
    expect(p!.confirmacion_hash).toBeNull();
    expect((await pedir({ email: "eva@ejemplo.es" })).resultado).toBe("ya_pedida");
  });

  it("caduca a las 72 h", async () => {
    const r = await pedir({ email: "lenta@ejemplo.es" });
    await admin();
    await q(`update public.peticiones_informe set confirmacion_caduca_at = now() - interval '1 minute' where email = 'lenta@ejemplo.es'`);
    expect((await confirmar(String(r.ficha_confirmacion))).resultado).toBe("caducada");
  });

  it("«confirmar solo el informe»: confirma sin entrar en la lista y deja la retirada como prueba", async () => {
    const r = await pedir({ email: "solo@ejemplo.es" });
    const c = await confirmar(String(r.ficha_confirmacion), "Confirmar solo el informe");
    expect(c.resultado).toBe("ok");
    expect(c.ficha_baja).toBeNull();
    await admin();
    expect(await q(`select 1 from public.destinatarios_comerciales where email = 'solo@ejemplo.es'`)).toEqual([]);
    const ultimas = await q<{ otorgado: boolean; texto: string }>(
      `select otorgado, texto from public.consentimientos where peticion_id = $1 and tipo = 'comunicaciones_entrenador' order by en`,
      [c.peticion_id],
    );
    expect(ultimas.map((f) => f.otorgado)).toEqual([true, false]);
  });

  it("14-17 confirma y nunca entra en la lista", async () => {
    const r = await pedir({ email: "joven@ejemplo.es", tramo: "14_a_17", casillas: [CASILLA_INFORME] });
    const c = await confirmar(String(r.ficha_confirmacion));
    expect(c).toMatchObject({ resultado: "ok", ficha_baja: null });
  });
});

describe("lo que ve el entrenador", () => {
  it("sus peticiones CONFIRMADAS y su lista, sin fichas ni respuestas; otro entrenador, nada", async () => {
    await como(COACH);
    const peticiones = await q<{ email: string }>(`select email from public.peticiones_informe order by email`);
    expect(peticiones.map((p) => p.email)).toEqual(["eva@ejemplo.es", "joven@ejemplo.es", "solo@ejemplo.es"]);
    expect(await falla(`select derechos_hash from public.peticiones_informe`)).toMatch(/permission denied/);
    expect(await falla(`select respuestas from public.peticiones_informe`)).toMatch(/permission denied/);
    expect(await falla(`select baja_hash from public.destinatarios_comerciales`)).toMatch(/permission denied/);
    expect((await q(`select email from public.destinatarios_comerciales`)).length).toBe(1);
    // Los informes de una petición no los lee nadie con sesión.
    expect(await q(`select 1 from public.informes_carrera where peticion_id is not null`)).toEqual([]);

    await como(OTRO_COACH);
    expect(await q(`select 1 from public.peticiones_informe`)).toEqual([]);
    expect(await q(`select 1 from public.destinatarios_comerciales`)).toEqual([]);
    await como(U_ANA);
    expect(await q(`select 1 from public.peticiones_informe`)).toEqual([]);
  });
});

describe("el enlace personal", () => {
  it("ver y descargar: lo que hay, con sus casillas y su informe", async () => {
    await como(null, "anon");
    const [v] = await q<{ r: Record<string, unknown> }>(`select public.peticion_informe_ver($1, $2) as r`, [S_PREP, fichaDerechos]);
    expect(v!.r).toMatchObject({
      peticion: { email: "eva@ejemplo.es", tramo_edad: "18_o_mas", actualizar_d7: true },
      carrera: { nombre: "Maratón de Sevilla" },
      lista_comercial: true,
      informe: { estado: "pendiente", version: 1 },
    });
    expect((v!.r.casillas as unknown[]).length).toBe(2);
    expect((await q<{ r: unknown }>(`select public.peticion_informe_ver($1, $2) as r`, [S_PREP, "1".repeat(64)]))[0]!.r).toBeNull();
  });

  it("cada correo lleva una ficha nueva y la anterior deja de valer", async () => {
    await como(null, "anon");
    const [n] = await q<{ f: string }>(`select public.peticion_informe_nueva_ficha($1, $2) as f`, [S_PREP, peticionAna]);
    expect(n!.f).toMatch(HEX64);
    expect((await q<{ r: unknown }>(`select public.peticion_informe_ver($1, $2) as r`, [S_PREP, fichaDerechos]))[0]!.r).toBeNull();
    fichaDerechos = n!.f;
  });

  it("registra cada envío con la huella del correo, sin el contenido", async () => {
    await como(null, "anon");
    expect((await q<{ ok: boolean }>(`select public.preparar_carrera_registrar_envio($1, 'informe', $2, null) as ok`, [S_PREP, peticionAna]))[0]!.ok).toBe(true);
    await admin();
    const [e] = await q<{ email_huella: string; tipo: string }>(`select email_huella, tipo from private.preparar_envios`);
    expect(e).toMatchObject({ tipo: "informe" });
    expect(e!.email_huella).toMatch(HEX64);
  });
});

describe("Nexo: el atleta pide y lee los suyos", () => {
  it("pide el de una carrera del catálogo; otra vez = el mismo, versión 2; nunca a nombre de otro", async () => {
    await como(U_ANA);
    const [a] = await q<{ id: string }>(`select public.informe_carrera_pedir($1, $2, null, '{"objetivo":"mejorar"}'::jsonb) as id`, [A_ANA, CAT_OTRA]);
    const [b] = await q<{ id: string }>(`select public.informe_carrera_pedir($1, $2, null, '{}'::jsonb) as id`, [A_ANA, CAT_OTRA]);
    expect(b!.id).toBe(a!.id);
    expect(await q(`select version, estado from public.informes_carrera where id = $1`, [a!.id])).toEqual([{ version: 2, estado: "pendiente" }]);
    expect(await falla(`select public.informe_carrera_pedir($1, $2, null, '{}'::jsonb)`, [A_BEA, CAT_OTRA])).toMatch(/no es tu ficha/);
    expect(await falla(`select public.informe_carrera_pedir($1, $2, null, '{"peso_kg":60}'::jsonb)`, [A_ANA, CAT_OTRA])).toMatch(/respuestas/);
  });

  it("el de una carrera de su calendario toma la ficha del catálogo de esa carrera; la de otro, no", async () => {
    await admin();
    await q(`insert into public.athlete_goal_events (athlete_id, carrera_id) values ('${A_ANA}', '${CARRERA_ANA}')`);
    await como(U_BEA);
    expect(await falla(`select public.informe_carrera_pedir($1, null, $2, '{}'::jsonb)`, [A_BEA, CARRERA_ANA])).toMatch(/no es una carrera tuya/);
    await como(U_ANA);
    const [r] = await q<{ id: string }>(`select public.informe_carrera_pedir($1, null, $2, '{}'::jsonb) as id`, [A_ANA, CARRERA_ANA]);
    expect(await q(`select catalogo_id, carrera_id from public.informes_carrera where id = $1`, [r!.id])).toEqual([
      { catalogo_id: CAT_OK, carrera_id: CARRERA_ANA },
    ]);
  });

  it("Ana lee los suyos; Bea no; su entrenador sí; anon no puede pedir", async () => {
    await como(U_ANA);
    expect((await q(`select 1 from public.informes_carrera`)).length).toBe(2);
    await como(U_BEA);
    expect(await q(`select 1 from public.informes_carrera`)).toEqual([]);
    await como(COACH);
    expect((await q(`select 1 from public.informes_carrera`)).length).toBe(2);
    await como(OTRO_COACH);
    expect(await q(`select 1 from public.informes_carrera`)).toEqual([]);
    await como(null, "anon");
    expect(await falla(`select public.informe_carrera_pedir($1, $2, null, '{}'::jsonb)`, [A_ANA, CAT_OK])).toMatch(/permission denied/);
  });
});

describe("el generador y la D-7", () => {
  const guardar = async (id: string, version: number, regeneracion: boolean, contenido: unknown) => {
    await como(null, "anon");
    return (await q<{ v: number | null }>(`select public.informe_carrera_guardar($1, $2, $3, $4, $5::jsonb) as v`, [
      S_PREP, id, version, regeneracion, JSON.stringify(contenido),
    ]))[0]!.v;
  };
  const listo = {
    estado: "listo",
    cifras: { hidratos_g_h: { min: 60, max: 90 }, hidratacion: { banda: "moderada", motivo: null } },
    secciones: [{ clave: "resumen", titulo: "Resumen", texto: "…", fuentes: [] }],
    entradas_ia: { carrera: { nombre: "Maratón de Sevilla" }, respuestas: { objetivo: "terminar" } },
    clima_origen: "tipico",
    regenerar_at: new Date(Date.now() - 60_000).toISOString(),
    reglas_version: "reglas-2026-11-27.1",
  };

  it("escribe la versión que leyó; si cambió entretanto, no escribe nada", async () => {
    expect(await guardar(informeAna, 1, false, listo)).toBe(1);
    expect(await guardar(informeAna, 7, false, listo)).toBeNull();
    await admin();
    expect(await q(`select estado, clima_origen from public.informes_carrera where id = $1`, [informeAna])).toEqual([{ estado: "listo", clima_origen: "tipico" }]);
  });

  it("lo que va a la IA no admite identidad: ni correo ni peso, a ninguna profundidad", async () => {
    await expect(guardar(informeAna, 1, false, { ...listo, entradas_ia: { carrera: { nombre: "x" }, persona: { email: "eva@ejemplo.es" } } })).rejects.toThrow(/entradas_ia/);
    await expect(guardar(informeAna, 1, false, { ...listo, entradas_ia: { peso_kg: 70 } })).rejects.toThrow(/entradas_ia/);
    await expect(guardar(informeAna, 1, false, { ...listo, entradas_ia: { lista: [{ id: "x" }] } })).rejects.toThrow(/entradas_ia/);
  });

  it("la D-7 lo lista, lo rehace con versión nueva y lo marca avisado; sin D-7 ya no lo lista", async () => {
    await como(null, "anon");
    const lista = await q<{ id: string; version: number }>(`select id, version from public.informes_carrera_para_regenerar($1, now(), 50)`, [S_PREP]);
    expect(lista).toEqual([{ id: informeAna, version: 1 }]);
    expect(await guardar(informeAna, 1, true, { ...listo, clima_origen: "prevision", regenerar_at: null, cambios: { hidratacion: ["moderada", "alta"] } })).toBe(2);
    expect((await q<{ ok: boolean }>(`select public.informe_carrera_marcar_notificado($1, $2, 2) as ok`, [S_PREP, informeAna]))[0]!.ok).toBe(true);
    await admin();
    const [i] = await q<{ version: number; notificado_at: string | null; cambios: unknown }>(`select version, notificado_at, cambios from public.informes_carrera where id = $1`, [informeAna]);
    expect(i!.version).toBe(2);
    expect(i!.notificado_at).not.toBeNull();

    // Vuelve a tocar con el típico, pero la persona quita la D-7 desde su enlace.
    expect(await guardar(informeAna, 2, false, listo)).toBe(2);
    await como(null, "anon");
    expect((await q<{ ok: boolean }>(`select public.peticion_informe_sin_d7($1, $2) as ok`, [S_PREP, fichaDerechos]))[0]!.ok).toBe(true);
    expect(await q(`select id from public.informes_carrera_para_regenerar($1, now(), 50)`, [S_PREP])).toEqual([]);
  });
});

describe("las bajas y el borrado (la parte a mano)", () => {
  it("la baja en un toque saca de la lista, deja la huella en la exclusión y bloquea su prueba", async () => {
    await admin();
    const [d] = await q<{ id: string }>(`select id from public.destinatarios_comerciales where email = 'eva@ejemplo.es'`);
    await como(null, "anon");
    expect((await q<{ ok: boolean }>(`select public.destinatario_comercial_baja($1, $2) as ok`, [S_PREP, fichaBaja]))[0]!.ok).toBe(true);
    expect((await q<{ ok: boolean }>(`select public.destinatario_comercial_baja($1, $2) as ok`, [S_PREP, fichaBaja]))[0]!.ok).toBe(false);
    await admin();
    expect(await q(`select 1 from public.destinatarios_comerciales where email = 'eva@ejemplo.es'`)).toEqual([]);
    expect((await q(`select 1 from private.exclusiones_comerciales where coach_id = $1`, [COACH])).length).toBe(1);
    expect(await q(`select bloqueada_en is not null as b from public.consentimientos where destinatario_id = $1`, [d!.id])).toEqual([{ b: true }]);
  });

  it("una casilla marcada ANTES de la baja no la vuelve a apuntar; una marcada y confirmada DESPUÉS, sí", async () => {
    await admin();
    // Marcada hace una hora, sin confirmar; la baja fue ahora: no entra.
    const r1 = await pedir({ email: "eva@ejemplo.es", catalogo: CAT_OTRA });
    await admin();
    await q(`update public.consentimientos set en = now() - interval '1 hour' where peticion_id = $1`, [r1.peticion_id]);
    await confirmar(String(r1.ficha_confirmacion));
    await admin();
    expect(await q(`select 1 from public.destinatarios_comerciales where email = 'eva@ejemplo.es'`)).toEqual([]);
    // Marcada después de la baja y confirmada: vuelve (CHECKLIST.md C-04).
    await q(`update private.exclusiones_comerciales set desde = now() - interval '1 day'`);
    await q(`update private.informes_peticiones set cuenta = 0`);
    const r2 = await pedir({ email: "eva@ejemplo.es", catalogo: CAT_TERCERA });
    const c2 = await confirmar(String(r2.ficha_confirmacion));
    expect(String(c2.ficha_baja)).toMatch(HEX64);
  });

  it("«Borrar todo ahora»: la petición, su informe y su entrada en la lista; queda la prueba bloqueada", async () => {
    await como(null, "anon");
    expect((await q<{ ok: boolean }>(`select public.peticion_informe_borrar($1, $2) as ok`, [S_PREP, fichaDerechos]))[0]!.ok).toBe(true);
    await admin();
    expect(await q(`select 1 from public.peticiones_informe where id = $1`, [peticionAna])).toEqual([]);
    expect(await q(`select 1 from public.informes_carrera where id = $1`, [informeAna])).toEqual([]);
    expect(await q(`select 1 from public.destinatarios_comerciales where email = 'eva@ejemplo.es'`)).toEqual([]);
    const prueba = await q<{ b: boolean }>(`select bloqueada_en is not null as b from public.consentimientos where peticion_id = $1`, [peticionAna]);
    expect(prueba.length).toBe(2);
    expect(prueba.every((p) => p.b)).toBe(true);
  });

  it("los CHECK ampliados: una casilla pública nunca es de salud, ni una de atleta es pública", async () => {
    await admin();
    expect(await falla(`insert into public.consentimientos (peticion_id, tipo, version, otorgado, texto, origen) values ($1, 'salud', 'v1', true, 't', 'formulario_publico')`, [u(77)])).toMatch(/consentimientos_de_publico/);
    expect(await falla(`insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen) values ($1, 'informe_carrera', 'v1', true, 't', 'nexo')`, [A_ANA])).toMatch(/consentimientos_de_publico/);
    expect(await falla(`insert into public.consentimientos (destinatario_id, tipo, version, otorgado, texto, origen) values ($1, 'informe_carrera', 'v1', true, 't', 'formulario_publico')`, [u(78)])).toMatch(/consentimientos_de_publico/);
    await q(`insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen) values ($1, 'salud', 'v1', true, 't', 'nexo')`, [A_ANA]);
  });
});

describe("la purga del cron RGPD", () => {
  const purgar = async (cortes: Partial<Record<string, string>> = {}) => {
    await como(null, "anon");
    const c = {
      sin: new Date(Date.now() - 72 * 3600_000).toISOString(),
      carrera: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
      pedida: new Date(Date.now() - 365 * 86_400_000).toISOString(),
      comercial: new Date(Date.now() - 365 * 86_400_000).toISOString(),
      contadores: new Date(Date.now() - 25 * 3600_000).toISOString(),
      envios: new Date(Date.now() - 3 * 365 * 86_400_000).toISOString(),
      ...cortes,
    };
    return (await q<{ r: Record<string, number> }>(
      `select public.preparar_carrera_purgar($1, $2, $3::date, $4, $5, $6, $7) as r`,
      [S_RGPD, c.sin, c.carrera, c.pedida, c.comercial, c.contadores, c.envios],
    ))[0]!.r;
  };

  it("un corte fuera de rango no borra nada; otro secreto, tampoco", async () => {
    await expect(purgar({ sin: new Date().toISOString() })).rejects.toThrow(/fuera de rango/);
    await expect(purgar({ pedida: new Date(Date.now() - 10 * 86_400_000).toISOString() })).rejects.toThrow(/fuera de rango/);
    await como(null, "anon");
    await expect(q(`select public.preparar_carrera_purgar('x', now() - interval '3 days', current_date - 30, now() - interval '1 year', now() - interval '1 year', now() - interval '2 days', now() - interval '4 years')`)).rejects.toThrow(/secreto/);
    await como(U_ANA);
    expect(await falla(`select public.preparar_carrera_purgar($1, now() - interval '3 days', current_date - 30, now() - interval '1 year', now() - interval '1 year', now() - interval '2 days', now() - interval '4 years')`, [S_RGPD])).toMatch(/permission denied/);
  });

  it("borra lo que cumplió su plazo y nada más; la prueba queda bloqueada", async () => {
    await admin();
    // Sin confirmar desde hace 4 días: fuera. Sin confirmar desde hace 1 h: se queda.
    await q(`update public.peticiones_informe set created_at = now() - interval '4 days' where email = 'lenta@ejemplo.es'`);
    // Confirmada, carrera pasada hace 31 días: fuera (con su informe).
    await q(`update public.peticiones_informe set fecha_carrera = current_date - 31 where email = 'solo@ejemplo.es'`);
    // Informe de Ana cuya carrera pasó hace 31 días: fuera. El otro, se queda.
    await q(`update public.informes_carrera set fecha_carrera = current_date - 31 where athlete_id = $1 and carrera_id is null`, [A_ANA]);
    // Lista comercial: la de hace 13 meses, fuera; la de hace un mes, se queda.
    await q(`insert into public.destinatarios_comerciales (coach_id, email, consentido_en, confirmado_en, baja_hash) values
      ('${COACH}', 'vieja@ejemplo.es', now() - interval '13 months', now() - interval '13 months', '${"b".repeat(64)}'),
      ('${COACH}', 'reciente@ejemplo.es', now() - interval '1 month', now() - interval '1 month', '${"c".repeat(64)}')`);
    await q(`update private.informes_peticiones set ventana = now() - interval '2 days' where ambito = 'ip_hora'`);
    await q(`update private.preparar_envios set enviado_at = now() - interval '4 years'`);

    const r = await purgar();
    expect(r).toMatchObject({ sin_confirmar: 1, peticiones: 1, informes_atletas: 1, comerciales: 1, envios: 1 });
    expect(r.contadores).toBeGreaterThan(0);
    await admin();
    expect(await q(`select 1 from public.peticiones_informe where email in ('lenta@ejemplo.es', 'solo@ejemplo.es')`)).toEqual([]);
    expect((await q(`select 1 from public.peticiones_informe where email = 'b5@ejemplo.es'`)).length).toBe(1);
    expect((await q(`select 1 from public.informes_carrera where athlete_id = $1`, [A_ANA])).length).toBe(1);
    expect(await q(`select email from public.destinatarios_comerciales`)).toEqual([{ email: "reciente@ejemplo.es" }]);
    expect((await q(`select 1 from public.consentimientos where origen = 'formulario_publico' and bloqueada_en is null and peticion_id not in (select id from public.peticiones_informe)`)).length).toBe(0);
  });
});

describe("las listas de la base y las del código coinciden", () => {
  it("los valores de las respuestas (private.informes_respuestas_validas = VALORES_DE_RESPUESTA)", () => {
    const m = /v_valores constant jsonb := '(\{[^']*\})';/.exec(PRIMERA);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1]!)).toEqual(VALORES_DE_RESPUESTA);
  });

  it("los límites de los números (v_limites = LIMITES_NUMERICOS_DE_RESPUESTA)", () => {
    const m = /v_limites constant jsonb := '(\{[^']*\})';/.exec(PRIMERA);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1]!)).toEqual(LIMITES_NUMERICOS_DE_RESPUESTA);
  });

  it("las claves prohibidas para la IA (CHECK de entradas_ia = CLAVES_PROHIBIDAS_PARA_LA_IA)", () => {
    const linea = PRIMERA.split("\n").find((l) => l.includes("strict $.**"))!;
    const enSql = [...linea.matchAll(/exists\(@\.([a-z_]+)\)/g)].map((x) => x[1]);
    expect(enSql.sort()).toEqual([...CLAVES_PROHIBIDAS_PARA_LA_IA].sort());
  });
});

describe("los arreglos de SEGURIDAD-FORMULARIO.md (20261128140000_seguridad_formulario)", () => {
  const limpiarContadores = async () => {
    await admin();
    await q(`delete from private.informes_peticiones`);
  };
  const parametro = async (clave: string, valor: number) => {
    await admin();
    await q(`update private.informes_parametros set valor = $2 where clave = $1`, [clave, valor]);
  };

  it("S-01: una sola IP que insiste NO cierra el formulario a los demás; el global solo cuenta lo válido", async () => {
    await parametro("formulario_publico_activo", 1);
    await limpiarContadores();
    const unaIp = "e".repeat(64);
    for (let i = 0; i < 120; i++) await pedir({ ipHuella: unaIp, email: "basura" });
    expect((await pedir({ ipHuella: unaIp, email: "s01-atacante@ejemplo.es" })).resultado).toBe("demasiadas");
    expect((await pedir({ email: "s01-persona@ejemplo.es" })).resultado).toBe("ok");
    await admin();
    expect(await q(`select ambito, cuenta from private.informes_peticiones where ambito like 'global%' order by ambito`)).toEqual([
      { ambito: "global_dia", cuenta: 1 },
      { ambito: "global_hora", cuenta: 1 },
    ]);
  });

  it("S-01: tampoco lo cierra una avalancha de peticiones inválidas desde muchas IP", async () => {
    await limpiarContadores();
    for (let i = 0; i < 120; i++) await pedir({ email: "no-es-un-correo" });
    for (let i = 0; i < 40; i++) await pedir({ email: `s01-raras${i}@ejemplo.es`, respuestas: { peso_kg: 70 } });
    expect((await pedir({ email: "s01-otra@ejemplo.es" })).resultado).toBe("ok");
  });

  it("S-01: el global sigue frenando las VÁLIDAS (freno de emergencia)", async () => {
    await limpiarContadores();
    await parametro("max_global_hora", 2);
    expect((await pedir({ email: "s01-g1@ejemplo.es" })).resultado).toBe("ok");
    expect((await pedir({ email: "s01-g2@ejemplo.es" })).resultado).toBe("ok");
    expect((await pedir({ email: "s01-g3@ejemplo.es" })).resultado).toBe("demasiadas");
    await parametro("max_global_hora", 100);
    await admin();
    expect(await q(`select 1 from public.peticiones_informe where email = 's01-g3@ejemplo.es'`)).toEqual([]);
  });

  it("S-03: «ya_pedida» devuelve la petición (el servidor le manda su enlace por correo) y cuenta en el tope del correo", async () => {
    await limpiarContadores();
    const r = await pedir({ email: "s03@ejemplo.es" });
    expect((await confirmar(String(r.ficha_confirmacion))).resultado).toBe("ok");
    expect(await pedir({ email: "s03@ejemplo.es" })).toEqual({ resultado: "ya_pedida", peticion_id: r.peticion_id });
    expect((await pedir({ email: "s03@ejemplo.es" })).resultado).toBe("ya_pedida");
    expect((await pedir({ email: "s03@ejemplo.es" })).resultado).toBe("demasiadas");
  });

  it("S-16: quien repite la petición de otra persona sin confirmar NO anula su enlace, ni pisa sus respuestas, ni la apunta a la lista comercial", async () => {
    await limpiarContadores();
    const victima = await pedir({ email: "s16@ejemplo.es", respuestas: { objetivo: "terminar" }, casillas: [CASILLA_INFORME, comercial(false)] });
    const tercero = await pedir({ email: "s16@ejemplo.es", respuestas: { objetivo: "competir" }, casillas: [CASILLA_INFORME, comercial(true)] });
    expect(tercero.resultado).toBe("ok");
    expect(tercero.peticion_id).toBe(victima.peticion_id);

    const c = await confirmar(String(victima.ficha_confirmacion));
    expect(c.resultado).toBe("ok");
    expect(c.ficha_baja).toBeNull();
    await admin();
    const [p] = await q<{ respuestas: unknown; pendientes: unknown }>(`select respuestas, pendientes from public.peticiones_informe where email = 's16@ejemplo.es'`);
    expect(p).toEqual({ respuestas: { objetivo: "terminar" }, pendientes: null });
    expect(await q(`select 1 from public.destinatarios_comerciales where email = 's16@ejemplo.es'`)).toEqual([]);
    // Solo se confirman SUS casillas; las del tercero quedan como prueba sin confirmar.
    expect(
      await q(
        `select tipo, otorgado, (confirmado_en is not null) as confirmada from public.consentimientos where peticion_id = $1 order by confirmada, tipo, otorgado desc`,
        [c.peticion_id],
      ),
    ).toEqual([
      { tipo: "comunicaciones_entrenador", otorgado: true, confirmada: false },
      { tipo: "informe_carrera", otorgado: true, confirmada: false },
      { tipo: "comunicaciones_entrenador", otorgado: false, confirmada: true },
      { tipo: "informe_carrera", otorgado: true, confirmada: true },
    ]);
    // Ya confirmada: la otra ficha deja de valer.
    expect((await confirmar(String(tercero.ficha_confirmacion))).resultado).toBe("no_valida");
  });

  it("S-16: confirmar la ficha MÁS NUEVA guarda lo de esa petición; la vieja deja de valer", async () => {
    await limpiarContadores();
    const primera = await pedir({ email: "s16b@ejemplo.es", respuestas: { objetivo: "terminar" }, casillas: [CASILLA_INFORME, comercial(false)] });
    const segunda = await pedir({ email: "s16b@ejemplo.es", respuestas: { objetivo: "mejorar" }, casillas: [CASILLA_INFORME, comercial(true)] });
    const c = await confirmar(String(segunda.ficha_confirmacion));
    expect(c.resultado).toBe("ok");
    expect(String(c.ficha_baja)).toMatch(HEX64);
    await admin();
    expect((await q(`select respuestas from public.peticiones_informe where email = 's16b@ejemplo.es'`))[0]).toEqual({ respuestas: { objetivo: "mejorar" } });
    expect((await confirmar(String(primera.ficha_confirmacion))).resultado).toBe("no_valida");
  });

  it("S-16: una ficha anterior caducada no vale", async () => {
    await limpiarContadores();
    const primera = await pedir({ email: "s16c@ejemplo.es" });
    await pedir({ email: "s16c@ejemplo.es" });
    await admin();
    await q(`update public.peticiones_informe set pendientes = jsonb_set(pendientes, '{0,caduca}', to_jsonb(now() - interval '1 hour')) where email = 's16c@ejemplo.es'`);
    expect((await confirmar(String(primera.ficha_confirmacion))).resultado).toBe("caducada");
  });

  it("S-13: el correo, con la MISMA regla en la base y en el código (nada de < > \" ; , ni espacios)", async () => {
    await limpiarContadores();
    const bateria = [
      "ana@ejemplo.es",
      "  Ana.Perez+carrera@Ejemplo.ES ",
      "a@b.co",
      "x_y-z%1@sub.dominio.es",
      "a@xn--bcher-kva.ch",
      "a<b@c.es",
      'a"b@c.es',
      "a;b@c.es",
      "a,b@c.es",
      "a b@c.es",
      "o'neil@ejemplo.es",
      "a@b",
      "a@-b.es",
      "a@b-.es",
      "@b.es",
      "a@b..es",
      "a@@b.es",
      `${"x".repeat(65)}@b.es`,
    ];
    await admin();
    for (const e of bateria) {
      const [r] = await q<{ ok: boolean }>(`select private.preparar_correo_valido(lower(btrim($1))) as ok`, [e]);
      expect([e, r!.ok]).toEqual([e, correoValido(e)]);
    }
    expect(bateria.filter((e) => correoValido(e))).toEqual(bateria.slice(0, 5));
    expect((await pedir({ email: "a<b@c.es" })).resultado).toBe("email_no_valido");
  });

  it("la copia de docs/entregables (28) es idéntica", () => {
    expect(readFileSync(ENTREGABLE_SEGURIDAD, "utf8")).toBe(SEGURIDAD);
  });
});
