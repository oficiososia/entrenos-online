// @vitest-environment node
/**
 * LA 52 (20261202120000_generar_al_recibir.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 44 y la 49 → 51:
 *   1. el interruptor: apagado por defecto; el entrenador lee y cambia SOLO el
 *      suyo; la app lo ve en `formulario_publico_del_entrenador` y Nexo en
 *      `informe_publico_formulario`;
 *   2. la regla (`informe_auto_abrir`): apagado, menor, sin el aviso, ya
 *      empezado y el tope → espera; si pasa, la versión 1 automática y una
 *      cuenta más (que no baja al borrar);
 *   3. entregar (`informe_auto_entregar`): sin secreto, nada; un `final` que no
 *      es la versión, nada; apagado a mitad, se queda en borrador; si vale, a
 *      la fila con `previa` sin quién, D-7 en `revisar` y la entrega del
 *      sistema con su motivo;
 *   4. el enlace personal: `preparando` y `sin_revisar`; una versión nueva del
 *      entrenador lo quita;
 *   5. pegarla dos veces y la copia del entregable.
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
  "20261130110000_generacion_colgada.sql",
  "20261130120000_cifras_64kb.sql",
  "20261201100000_correo_lo_envia_el_entrenador.sql",
  "20261201190000_formulario_por_entrenador.sql",
  "20261201230000_nombre_del_formulario.sql",
  "20261202090000_nombre_en_la_guia.sql",
];
const LA_52 = "20261202120000_generar_al_recibir.sql";
const ENTREGABLE = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/52-generar-al-recibir.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const OTRO = u(3);
const ATLETA = u(5);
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

insert into public.profiles values ('${BORJA}', 'coach', 'Borja'), ('${OTRO}', 'coach', 'Ana del Club'), ('${ATLETA}', 'athlete', null);
`;

let db: PGlite;
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function rpc<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  return (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r;
}
async function falla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await rpc(uid, sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

let ipN = 0;
const ip = () => (++ipN).toString(16).padStart(64, "c");
const CASILLA_NORMAL = { tipo: "informe_carrera", version: "pc-condiciones-borrador-2026-12-01.1", otorgado: true, texto: "He leído…" };
const CASILLA_AUTO = { tipo: "informe_carrera", version: "pc-cond-auto-borrador-2026-12-02.1", otorgado: true, texto: "He leído…" };
const NEXO_NO = { tipo: "comunicaciones_entrenador", version: "pc-nexo-borrador-2026-11-30.1", otorgado: false, texto: "Sí, quiero que…" };

/** Una petición pública; devuelve { informe, ficha }. */
async function pedir(o: { slug?: string; tramo?: "18_o_mas" | "14_a_17"; casilla?: typeof CASILLA_AUTO } = {}): Promise<{ informe: string; ficha: string }> {
  const tramo = o.tramo ?? "18_o_mas";
  const casillas = tramo === "18_o_mas" ? [o.casilla ?? CASILLA_AUTO, NEXO_NO] : [o.casilla ?? CASILLA_AUTO];
  const r = await rpc<Record<string, unknown>>(
    null,
    `public.informe_publico_pedir(p_secreto => $1, p_ip_huella => $2, p_entrenador_slug => $3, p_catalogo_id => $4,
       p_tramo_edad => $5, p_actualizar_d7 => $6, p_respuestas => $7::jsonb, p_consentimientos => $8::jsonb)`,
    ["x", ip(), o.slug ?? "borja", CAT, tramo, true, JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }), JSON.stringify(casillas)],
  );
  expect(r.resultado).toBe("ok");
  return { informe: String(r.informe_id), ficha: String(r.ficha) };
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
const ver = async (ficha: string) => (await rpc<{ informe: Record<string, unknown> }>(null, `public.peticion_informe_ver($1, $2)`, ["x", ficha])).informe;
const hoy = async (coach = BORJA) => (await admin<{ n: number }>(`select private.informe_automaticas_hoy($1) as n`, [coach]))[0]!.n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await db.exec(leer(LA_52));
  await db.exec(leer(LA_52));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  for (const c of [BORJA, OTRO]) await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [c, VERSION_ENCARGO, textoDelEncargo()]);
  await admin(`update public.formularios_publicos set activo = true where slug = 'borja'`);
  await admin(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, 'club-otro-2', true)`, [OTRO]);
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia', 'max_por_ip_hora', 'max_por_ip_dia')`);
}, 120_000);

describe("1 · el interruptor", () => {
  it("apagado por defecto; el entrenador lee y cambia el suyo, con la cuenta de hoy y el tope", async () => {
    expect(await interruptor(BORJA, null)).toEqual({ entregar_al_recibir: false, hoy: 0, tope: 10 });
    expect(await interruptor(BORJA, true)).toEqual({ entregar_al_recibir: true, hoy: 0, tope: 10 });
    expect((await admin<{ at: string | null }>(`select entregar_al_recibir_at as at from public.formularios_publicos where coach_id = $1`, [BORJA]))[0]!.at).not.toBeNull();
    expect(await rpc(BORJA, `public.formulario_publico_del_entrenador($1::uuid)`, [BORJA])).toMatchObject({ slug: "borja", encendido: true, entregar_al_recibir: true, automaticas_hoy: 0, tope_automaticas: 10 });
    expect(await rpc(null, `public.informe_publico_formulario('x', 'borja')`)).toMatchObject({ entrega_automatica: true });
    expect(await rpc(null, `public.informe_publico_formulario('x', 'club-otro-2')`)).toMatchObject({ entrega_automatica: false });
  });

  it("sin sesión o sin rol de entrenador, no; sin formulario, null; nadie escribe la tabla directamente", async () => {
    expect(await falla(null, `public.formulario_publico_entregar_al_recibir(true)`)).toMatch(/permission denied/);
    expect(await falla(ATLETA, `public.formulario_publico_entregar_al_recibir(true)`)).toMatch(/no_es_tuyo/);
    await admin(`insert into public.profiles values ($1, 'coach', 'Sin formulario')`, [u(9)]);
    expect(await interruptor(u(9), true)).toBeNull();
    expect(await falla(OTRO, `(select 1 from public.formularios_publicos limit 1)`)).toMatch(/permission denied/);
  });
});

describe("2 · la regla al abrir", () => {
  it("apagado: espera (y no cuenta)", async () => {
    await interruptor(OTRO, false);
    const p = await pedir({ slug: "club-otro-2" });
    expect(await abrir(p.informe)).toEqual({ resultado: "apagado" });
    expect(await hoy(OTRO)).toBe(0);
  });

  it("sin secreto, error", async () => {
    const p = await pedir();
    expect(await falla(null, `public.informe_auto_abrir(null, $1)`, [p.informe])).toMatch(/secreto no válido/);
    expect(await falla(null, `public.informe_auto_abrir('mal', $1)`, [p.informe])).toMatch(/secreto no válido/);
  });

  it("14-17: espera (la IA, solo con adultos)", async () => {
    const p = await pedir({ tramo: "14_a_17" });
    expect(await abrir(p.informe)).toEqual({ resultado: "menor" });
  });

  it("sin haber visto el aviso (la casilla normal): espera", async () => {
    const p = await pedir({ casilla: CASILLA_NORMAL });
    expect(await abrir(p.informe)).toEqual({ resultado: "sin_aviso" });
  });

  it("encendido y adulto: la versión 1 automática, sin autor, y una cuenta; la segunda vez, ya empezado", async () => {
    const antes = await hoy();
    const p = await pedir();
    const r = await abrir(p.informe);
    expect(r).toMatchObject({ resultado: "ok", n: 1, catalogo_id: CAT, adulto: true, respuestas: { objetivo: "terminar" } });
    expect(await admin(`select n, motivo, estado, creada_por, automatica from public.informes_carrera_versiones where informe_id = $1`, [p.informe])).toEqual([
      { n: 1, motivo: "solicitud", estado: "generando", creada_por: null, automatica: true },
    ]);
    expect(await hoy()).toBe(antes + 1);
    expect(await abrir(p.informe)).toEqual({ resultado: "ya_empezado" });
    expect(await hoy()).toBe(antes + 1);
  });

  it("el tope del día: pasado, espera; borrar la petición no lo baja", async () => {
    await admin(`update private.informes_parametros set valor = $1 where clave = 'max_entregas_automaticas_dia'`, [(await hoy()) + 1]);
    const a = await pedir();
    expect((await abrir(a.informe)).resultado).toBe("ok");
    const b = await pedir();
    expect(await abrir(b.informe)).toEqual({ resultado: "tope" });
    const n = await hoy();
    expect(await rpc(null, `public.peticion_informe_borrar('x', $1)`, [a.ficha])).toBe(true);
    expect(await hoy()).toBe(n);
    expect(await abrir(b.informe)).toEqual({ resultado: "tope" });
    await admin(`update private.informes_parametros set valor = 10000 where clave = 'max_entregas_automaticas_dia'`);
  });

  it("una versión automática no puede tener autor ni otro motivo (CHECK)", async () => {
    const p = await pedir({ casilla: CASILLA_NORMAL });
    await expect(admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, creada_por, automatica) values ($1, 1, 'solicitud', 'generando', $2, true)`, [p.informe, BORJA])).rejects.toThrow(
      /informes_carrera_versiones_automatica/,
    );
  });
});

describe("3 · aprobar y entregar", () => {
  it("sin secreto o con un `final` que no es la versión: nada", async () => {
    const p = await pedir();
    await abrir(p.informe);
    await guardar(p.informe);
    expect(await falla(null, `public.informe_auto_entregar(null, $1, 1, '{}'::jsonb, $2)`, [p.informe, HASH])).toMatch(/secreto no válido/);
    const otro = { ...FINAL, secciones: [{ ...SECCIONES[0], texto: "Otra cosa." }] };
    expect(await falla(null, `public.informe_auto_entregar('x', $1, 1, $2::jsonb, $3)`, [p.informe, JSON.stringify(otro), HASH])).toMatch(/final_no_valido/);
    expect((await admin<{ estado: string }>(`select estado from public.informes_carrera_versiones where informe_id = $1`, [p.informe]))[0]!.estado).toBe("borrador");
  });

  it("apagado mientras se generaba: se queda en borrador para el entrenador", async () => {
    const p = await pedir();
    await abrir(p.informe);
    await guardar(p.informe);
    await interruptor(BORJA, false);
    expect(await entregar(p.informe)).toEqual({ resultado: "apagado" });
    await interruptor(BORJA, true);
    expect((await admin<{ estado: string }>(`select estado from public.informes_carrera_versiones where informe_id = $1`, [p.informe]))[0]!.estado).toBe("borrador");
  });

  it("si el entrenador la tomó (en revisión), no la entrega el sistema", async () => {
    const p = await pedir();
    await abrir(p.informe);
    await guardar(p.informe);
    await rpc(BORJA, `public.informe_version_tomar($1, 1)`, [p.informe]);
    expect(await entregar(p.informe)).toEqual({ resultado: "no_toca" });
  });

  it("vale: a la fila, `previa` sin quién, D-7 en revisar, la entrega del sistema con su motivo; el enlace lo dice", async () => {
    const p = await pedir();
    expect((await ver(p.ficha)).preparando).toBe(true);
    await abrir(p.informe);
    expect((await ver(p.ficha)).preparando).toBe(true);
    await guardar(p.informe);
    expect(await entregar(p.informe)).toEqual({ resultado: "ok" });
    expect(await admin(`select estado, aprobacion, aprobada_por, automatica from public.informes_carrera_versiones where informe_id = $1`, [p.informe])).toEqual([
      { estado: "entregada", aprobacion: "previa", aprobada_por: null, automatica: true },
    ]);
    expect(await admin(`select canal, por, resultado, motivo from public.informes_carrera_entregas where informe_id = $1`, [p.informe])).toEqual([
      { canal: "nexo", por: null, resultado: "sin_proveedor", motivo: "entrega_automatica" },
    ]);
    expect((await admin(`select estado, version, d7_modo, aprobado_por from public.informes_carrera where id = $1`, [p.informe]))[0]).toEqual({ estado: "listo", version: 1, d7_modo: "revisar", aprobado_por: null });
    const i = await ver(p.ficha);
    expect(i).toMatchObject({ estado: "listo", sin_revisar: true, preparando: false });
    // Entregarla otra vez: ya no toca.
    expect(await entregar(p.informe)).toEqual({ resultado: "no_toca" });
  });

  it("el entrenador la revisa y entrega otra versión: ya no sale «sin revisar»", async () => {
    const p = await pedir();
    await abrir(p.informe);
    await guardar(p.informe);
    await entregar(p.informe);
    const n = await rpc<number>(BORJA, `public.informe_version_abrir($1, 'regenerar')`, [p.informe]);
    expect(n).toBe(2);
    await rpc(BORJA, `public.informe_version_guardar(null, $1, 2, $2::jsonb)`, [p.informe, JSON.stringify(CONTENIDO)]);
    await rpc(BORJA, `public.informe_aprobar($1, 2, $2::jsonb, $3, 'revisar')`, [p.informe, JSON.stringify(FINAL), HASH]);
    await rpc(BORJA, `public.informe_entregar(null, $1, 2, 'nexo', 'sin_proveedor')`, [p.informe]);
    expect(await ver(p.ficha)).toMatchObject({ version: 2, sin_revisar: false });
    expect(await admin(`select n, automatica, creada_por from public.informes_carrera_versiones where informe_id = $1 order by n`, [p.informe])).toEqual([
      { n: 1, automatica: true, creada_por: null },
      { n: 2, automatica: false, creada_por: BORJA },
    ]);
  });
});

describe("4 · el enlace personal sin entrega automática", () => {
  it("apagado o menor: ni `preparando` ni `sin_revisar`", async () => {
    const m = await pedir({ tramo: "14_a_17" });
    expect(await ver(m.ficha)).toMatchObject({ preparando: false, sin_revisar: false });
    const o = await pedir({ slug: "club-otro-2" });
    expect(await ver(o.ficha)).toMatchObject({ preparando: false, sin_revisar: false });
  });
});

describe("5 · la copia y la forma", () => {
  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop` ni `delete`", () => {
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(leer(LA_52));
    const sinComentarios = leer(LA_52).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
  });
});
