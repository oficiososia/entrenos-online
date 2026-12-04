// @vitest-environment node
/**
 * LA 55 (20261203120000_entrega_con_retraso.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena hasta la 52:
 *   1. el interruptor GENERAL: enciende a quien nunca tocó el suyo; el apagado
 *      del entrenador manda (también apagar lo que venía del general);
 *   2. la entrega CON RETRASO: se valida y se PROGRAMA; el enlace dice «hacia
 *      las…»; a su hora, mirar el enlace la ENTREGA (perezosa, la base decide);
 *   3. lo que la para: «Detener», tomarla, apagar el interruptor; los menores
 *      siempre esperan; otro entrenador no la toca;
 *   4. la bandeja (`informe_auto_al_dia`) y el barrido (`informe_auto_vencidas`);
 *   5. el aviso «ya está listo»: solo 18+, el tope por correo, solo cuando ya
 *      está en su enlace, se borra al mandarlo, al quitarlo, al verlo o con la
 *      petición;
 *   6. la firma del barrido en SQL = la de la app; pegarla dos veces; la copia.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

import { firmarVencidas } from "./firma-al-recibir";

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
  "20261202120000_generar_al_recibir.sql",
];
const LA_55 = "20261203120000_entrega_con_retraso.sql";
const ENTREGABLE = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/55-entrega-con-retraso.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const OTRO = u(3);
const CAT = u(1001);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private; create schema extensions;
create extension pgcrypto with schema extensions;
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
grant usage on schema public to anon, authenticated, service_role;
insert into public.profiles values ('${BORJA}', 'coach', 'Borja'), ('${OTRO}', 'coach', 'Ana del Club');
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
const ip = () => (++ipN).toString(16).padStart(64, "e");
const CASILLA_AUTO = { tipo: "informe_carrera", version: "pc-cond-auto-borrador-2026-12-03.2", otorgado: true, texto: "He leído…" };
const NEXO_NO = { tipo: "comunicaciones_entrenador", version: "pc-nexo-borrador-2026-11-30.1", otorgado: false, texto: "Sí, quiero que…" };

async function pedir(o: { slug?: string; tramo?: "18_o_mas" | "14_a_17" } = {}): Promise<{ informe: string; ficha: string; peticion: string }> {
  const tramo = o.tramo ?? "18_o_mas";
  const r = await rpc<Record<string, unknown>>(
    null,
    `public.informe_publico_pedir(p_secreto => $1, p_ip_huella => $2, p_entrenador_slug => $3, p_catalogo_id => $4,
       p_tramo_edad => $5, p_actualizar_d7 => $6, p_respuestas => $7::jsonb, p_consentimientos => $8::jsonb)`,
    ["x", ip(), o.slug ?? "borja", CAT, tramo, true, JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }), JSON.stringify(tramo === "18_o_mas" ? [CASILLA_AUTO, NEXO_NO] : [CASILLA_AUTO])],
  );
  expect(r.resultado).toBe("ok");
  return { informe: String(r.informe_id), ficha: String(r.ficha), peticion: String(r.peticion_id) };
}

const SECCIONES = [{ clave: "resumen", titulo: "Resumen", texto: "Para unas 4 h de prueba.", origen: "ia", visible: true, fuentes: [] }];
const CONTENIDO = { estado: "borrador", entradas: { respuestas: { objetivo: "terminar" } }, cifras: { plan: {} }, secciones: SECCIONES, clima_origen: "tipico", reglas_version: "r-1", motor_version: "pc-motor-1.0" };
const FINAL = { entradas: CONTENIDO.entradas, entradas_ia: null, cifras: CONTENIDO.cifras, secciones: SECCIONES };
const HASH = "c".repeat(64);

const interruptor = (uid: string, activar: boolean | null) => rpc<Record<string, unknown> | null>(uid, `public.formulario_publico_entregar_al_recibir($1)`, [activar]);
const general = (v: 0 | 1) => admin(`update private.informes_parametros set valor = $1 where clave = 'entregar_al_recibir_general'`, [v]);
const retraso = (min: number) => admin(`update private.informes_parametros set valor = $1 where clave = 'retraso_entrega_automatica_min'`, [min]);
const abrir = (id: string) => rpc<Record<string, unknown>>(null, `public.informe_auto_abrir('x', $1)`, [id]);
const guardar = (id: string) => rpc(null, `public.informe_version_guardar('x', $1, 1, $2::jsonb)`, [id, JSON.stringify(CONTENIDO)]);
const entregar = (id: string) => rpc<Record<string, unknown>>(null, `public.informe_auto_entregar('x', $1, 1, $2::jsonb, $3)`, [id, JSON.stringify(FINAL), HASH]);
const ver = (ficha: string) => rpc<{ peticion: Record<string, unknown>; informe: Record<string, unknown> }>(null, `public.peticion_informe_ver('x', $1)`, [ficha]);
const vencer = (informe: string) => admin(`update public.informes_carrera_versiones set entregar_a = now() - interval '1 minute' where informe_id = $1 and entregar_a is not null`, [informe]);
const version1 = async (informe: string) => (await admin<Record<string, unknown>>(`select estado, aprobacion, aprobada_por, entregar_a, programada_hash from public.informes_carrera_versiones where informe_id = $1 and n = 1`, [informe]))[0]!;

/** Una petición de adulto ya generada y validada por el sistema: { resultado: programada | ok }. */
async function generada(): Promise<{ informe: string; ficha: string; peticion: string; r: Record<string, unknown> }> {
  const p = await pedir();
  expect((await abrir(p.informe)).resultado).toBe("ok");
  await guardar(p.informe);
  return { ...p, r: await entregar(p.informe) };
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await db.exec(leer(LA_55));
  await db.exec(leer(LA_55));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  for (const c of [BORJA, OTRO]) await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [c, VERSION_ENCARGO, textoDelEncargo()]);
  await admin(`update public.formularios_publicos set activo = true where slug = 'borja'`);
  await admin(`insert into public.formularios_publicos (coach_id, slug, activo) values ($1, 'club-otro-2', true)`, [OTRO]);
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia', 'max_por_ip_hora', 'max_por_ip_dia', 'max_entregas_automaticas_dia')`);
}, 120_000);

describe("1 · el interruptor general", () => {
  it("apagado por defecto (0) y el retraso de partida, 120 min", async () => {
    expect(await admin(`select clave, valor::int as v from private.informes_parametros where clave in ('entregar_al_recibir_general', 'retraso_entrega_automatica_min') order by clave`)).toEqual([
      { clave: "entregar_al_recibir_general", v: 0 },
      { clave: "retraso_entrega_automatica_min", v: 120 },
    ]);
    expect(await interruptor(BORJA, null)).toMatchObject({ entregar_al_recibir: false, general: false, retraso_min: 120 });
  });

  it("ENCENDIDO: vale para quien nunca tocó el suyo (la app y Nexo lo ven)", async () => {
    await general(1);
    expect(await interruptor(BORJA, null)).toMatchObject({ entregar_al_recibir: true, general: true });
    expect(await rpc(BORJA, `public.formulario_publico_del_entrenador($1::uuid)`, [BORJA])).toMatchObject({ entregar_al_recibir: true, entrega_general: true, retraso_min: 120 });
    expect(await rpc(null, `public.informe_publico_formulario('x', 'borja')`)).toEqual({ nombre: "Borja Langarica Gines", entrega_automatica: true, retraso_min: 120 });
  });

  it("el apagado del entrenador MANDA (también apagar lo que venía del general); encenderlo, también", async () => {
    expect(await interruptor(OTRO, false)).toMatchObject({ entregar_al_recibir: false, general: false });
    expect(await rpc(null, `public.informe_publico_formulario('x', 'club-otro-2')`)).toMatchObject({ entrega_automatica: false });
    const p = await pedir({ slug: "club-otro-2" });
    expect(await abrir(p.informe)).toEqual({ resultado: "apagado" });
    await general(0);
    expect(await interruptor(OTRO, true)).toMatchObject({ entregar_al_recibir: true, general: false });
    await interruptor(OTRO, false);
    await general(1);
  });

  it("los menores SIEMPRE esperan, con el general encendido", async () => {
    const m = await pedir({ tramo: "14_a_17" });
    expect(await abrir(m.informe)).toEqual({ resultado: "menor" });
    expect((await ver(m.ficha)).informe).toMatchObject({ preparando: false, listo_hacia: null });
  });
});

describe("2 · la entrega con retraso (perezosa)", () => {
  it("se valida y se PROGRAMA a la hora de la petición + 120 min; el enlace dice cuándo y no enseña nada", async () => {
    const g = await generada();
    expect(g.r.resultado).toBe("programada");
    const [{ min }] = await admin<{ min: number }>(
      `select round(extract(epoch from (x.entregar_a - i.solicitado_at)) / 60)::int as min
         from public.informes_carrera_versiones x join public.informes_carrera i on i.id = x.informe_id where x.informe_id = $1`,
      [g.informe],
    );
    expect(min).toBe(120);
    expect(await version1(g.informe)).toMatchObject({ estado: "borrador", aprobacion: null, programada_hash: HASH });
    const i = (await ver(g.ficha)).informe;
    expect(i).toMatchObject({ estado: "pendiente", sin_revisar: false, preparando: false, secciones: null });
    expect(new Date(String(i.listo_hacia)).getTime()).toBe(new Date(String(g.r.entregar_a)).getTime());
    // Otra vez: ya está programada, no toca.
    expect(await entregar(g.informe)).toEqual({ resultado: "no_toca" });
  });

  it("mientras se genera, el enlace ya dice «hacia las…» (la petición + el retraso)", async () => {
    const p = await pedir();
    const i = (await ver(p.ficha)).informe;
    expect(i.preparando).toBe(true);
    const [{ min }] = await admin<{ min: number }>(`select round(extract(epoch from ($1::timestamptz - solicitado_at)) / 60)::int as min from public.informes_carrera where id = $2`, [i.listo_hacia, p.informe]);
    expect(min).toBe(120);
  });

  it("A SU HORA, mirar el enlace la entrega: a la fila, «sin revisar», `previa` sin quién y la entrega del sistema", async () => {
    const g = await generada();
    await vencer(g.informe);
    const i = (await ver(g.ficha)).informe;
    expect(i).toMatchObject({ estado: "listo", sin_revisar: true, listo_hacia: null });
    expect(await version1(g.informe)).toMatchObject({ estado: "entregada", aprobacion: "previa", aprobada_por: null, entregar_a: null, programada_hash: null });
    expect(await admin(`select canal, por, resultado, motivo from public.informes_carrera_entregas where informe_id = $1`, [g.informe])).toEqual([
      { canal: "nexo", por: null, resultado: "sin_proveedor", motivo: "entrega_automatica" },
    ]);
    expect((await admin(`select d7_modo from public.informes_carrera where id = $1`, [g.informe]))[0]).toEqual({ d7_modo: "revisar" });
  });

  it("retraso 0: la 52 tal cual (al momento)", async () => {
    await retraso(0);
    const g = await generada();
    expect(g.r).toEqual({ resultado: "ok" });
    expect((await ver(g.ficha)).informe).toMatchObject({ estado: "listo", sin_revisar: true });
    await retraso(120);
  });

  it("el retraso se ata entre 0 y 1440", async () => {
    await retraso(99999);
    expect((await admin<{ m: number }>(`select private.informe_retraso_min() as m`))[0]!.m).toBe(1440);
    await retraso(-5);
    expect((await admin<{ m: number }>(`select private.informe_retraso_min() as m`))[0]!.m).toBe(0);
    await retraso(120);
  });
});

describe("3 · lo que la para: espera al entrenador", () => {
  it("«Detener»: se queda en borrador y, pasada la hora, NO se entrega; otro entrenador no puede", async () => {
    const g = await generada();
    expect(await falla(OTRO, `public.informe_auto_detener($1)`, [g.informe])).toMatch(/no_es_tuyo/);
    expect(await rpc(BORJA, `public.informe_auto_detener($1)`, [g.informe])).toBe("detenida");
    expect(await version1(g.informe)).toMatchObject({ estado: "borrador", entregar_a: null });
    await vencer(g.informe);
    expect((await ver(g.ficha)).informe).toMatchObject({ estado: "pendiente", listo_hacia: null, sin_revisar: false });
    expect(await rpc(BORJA, `public.informe_auto_detener($1)`, [g.informe])).toBe("nada");
  });

  it("detener cuando ya era la hora: la entrega (la base es el reloj)", async () => {
    const g = await generada();
    await vencer(g.informe);
    expect(await rpc(BORJA, `public.informe_auto_detener($1)`, [g.informe])).toBe("ya_entregada");
  });

  it("si el entrenador la TOMA (la edita), ya no sale sola", async () => {
    const g = await generada();
    await rpc(BORJA, `public.informe_version_tomar($1, 1)`, [g.informe]);
    await vencer(g.informe);
    expect((await ver(g.ficha)).informe.estado).toBe("pendiente");
    expect(await version1(g.informe)).toMatchObject({ estado: "en_revision", entregar_a: null });
  });

  it("si apaga su interruptor durante la espera, a su hora espera a que la apruebe él", async () => {
    const g = await generada();
    await interruptor(BORJA, false);
    await vencer(g.informe);
    expect((await ver(g.ficha)).informe.estado).toBe("pendiente");
    expect(await version1(g.informe)).toMatchObject({ estado: "borrador", entregar_a: null });
    await interruptor(BORJA, true);
  });
});

describe("4 · la bandeja y el barrido", () => {
  it("`informe_auto_al_dia`: entrega lo suyo vencido y da lo que sigue programado (solo lo suyo)", async () => {
    const a = await generada();
    const b = await generada();
    await vencer(a.informe);
    const lista = await rpc<Array<Record<string, unknown>>>(BORJA, `public.informe_auto_al_dia()`);
    expect(lista.map((x) => x.informe_id)).toContain(b.informe);
    expect(lista.map((x) => x.informe_id)).not.toContain(a.informe);
    expect((await admin(`select estado from public.informes_carrera where id = $1`, [a.informe]))[0]).toEqual({ estado: "listo" });
    expect(await rpc(OTRO, `public.informe_auto_al_dia()`)).toEqual([]);
    expect(await falla(null, `public.informe_auto_al_dia()`)).toMatch(/permission denied/);
  });

  it("`informe_auto_vencidas`: sin secreto nada; con él, entrega lo vencido", async () => {
    const g = await generada();
    await vencer(g.informe);
    expect(await falla(null, `public.informe_auto_vencidas('mal', 10)`)).toMatch(/secreto no válido/);
    const r = await rpc<Record<string, unknown>>(null, `public.informe_auto_vencidas('x', 10)`);
    expect(r.entregadas).toBeGreaterThanOrEqual(1);
    expect((await admin(`select estado from public.informes_carrera where id = $1`, [g.informe]))[0]).toEqual({ estado: "listo" });
  });
});

describe("5 · el aviso «ya está listo» por correo", () => {
  const CIFRADO = "v1." + "A".repeat(80);
  const guardarAviso = (ficha: string, email = "ana@example.com", cifrado = CIFRADO) =>
    rpc<string>(null, `public.informe_aviso_listo_guardar('x', $1, $2, $3)`, [ficha, email, cifrado]);
  const avisos = (peticion: string) => admin(`select cifrado, intentos from private.informes_avisos_listo where peticion_id = $1`, [peticion]);

  it("solo 18+, con un correo de verdad y el cifrado con forma; nadie lee la tabla", async () => {
    const m = await pedir({ tramo: "14_a_17" });
    expect(await guardarAviso(m.ficha)).toBe("menor");
    const p = await pedir();
    expect(await guardarAviso("f".repeat(64))).toBe("no_valida");
    expect(await guardarAviso(p.ficha, "no-es-correo")).toBe("email_no_valido");
    expect(await guardarAviso(p.ficha, "p1@sin-correo.invalid")).toBe("email_no_valido");
    expect(await guardarAviso(p.ficha, "ana@example.com", "texto en claro <con espacios>")).toBe("datos_no_validos");
    expect(await falla(null, `public.informe_aviso_listo_guardar('mal', $1, 'ana@example.com', $2)`, [p.ficha, CIFRADO])).toMatch(/secreto no válido/);
    expect(await guardarAviso(p.ficha)).toBe("ok");
    expect(await avisos(p.peticion)).toEqual([{ cifrado: CIFRADO, intentos: 0 }]);
    // La base no guarda el correo en claro en ningún sitio.
    expect(JSON.stringify(await admin(`select * from private.informes_avisos_listo`))).not.toContain("ana@example.com");
    expect(await falla(BORJA, `(select count(*) from private.informes_avisos_listo)`)).toMatch(/permission denied/);
    // El enlace lo devuelve cifrado (Nexo lo descifra para enseñarle a qué correo va).
    expect((await ver(p.ficha)).peticion.aviso_listo).toBe(CIFRADO);
  });

  it("el tope por correo (3 al día): nadie manda avisos a terceros a montones", async () => {
    const r: string[] = [];
    for (let k = 0; k < 4; k++) r.push(await guardarAviso((await pedir()).ficha, "tercero@example.com"));
    expect(r).toEqual(["ok", "ok", "ok", "demasiadas"]);
  });

  it("solo se toma cuando el plan YA está en su enlace; se borra al mandarlo", async () => {
    const g = await generada();
    expect(await guardarAviso(g.ficha, "b1@example.com")).toBe("ok");
    const antes = await rpc<{ avisos: Array<Record<string, unknown>> }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(antes.avisos.map((a) => a.peticion_id)).not.toContain(g.peticion);
    await vencer(g.informe);
    const r = await rpc<{ avisos: Array<Record<string, unknown>> }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(r.avisos.find((a) => a.peticion_id === g.peticion)).toEqual({ peticion_id: g.peticion, cifrado: CIFRADO, carrera: "Maratón Valencia", entrenador: "Borja Langarica Gines" });
    // Tomado: el siguiente barrido (antes de 10 min) no lo repite.
    const otra = await rpc<{ avisos: Array<Record<string, unknown>> }>(null, `public.informe_auto_vencidas('x', 50)`);
    expect(otra.avisos.map((a) => a.peticion_id)).not.toContain(g.peticion);
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, true)`, [g.peticion])).toBe("borrado");
    expect(await avisos(g.peticion)).toEqual([]);
  });

  it("si falla, otra vez; al tercer fallo se borra", async () => {
    const p = await pedir();
    await guardarAviso(p.ficha, "c1@example.com");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, false)`, [p.peticion])).toBe("otra_vez");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, false)`, [p.peticion])).toBe("otra_vez");
    expect(await rpc(null, `public.informe_aviso_listo_hecho('x', $1, false)`, [p.peticion])).toBe("borrado");
  });

  it("se borra al quitarlo, al VERLO ya listo en su enlace y con la petición", async () => {
    const a = await pedir();
    await guardarAviso(a.ficha, "d1@example.com");
    expect(await rpc(null, `public.peticion_aviso_listo_quitar('x', $1)`, [a.ficha])).toBe(true);
    expect(await avisos(a.peticion)).toEqual([]);

    const b = await generada();
    await guardarAviso(b.ficha, "d2@example.com");
    await vencer(b.informe);
    expect((await ver(b.ficha)).informe.estado).toBe("listo");
    expect(await avisos(b.peticion)).toEqual([]);

    const c = await pedir();
    await guardarAviso(c.ficha, "d3@example.com");
    expect(await rpc(null, `public.peticion_informe_borrar('x', $1)`, [c.ficha])).toBe(true);
    expect(await avisos(c.peticion)).toEqual([]);
  });
});

describe("6 · la firma, la forma y la copia", () => {
  it("la firma del barrido en SQL es la de la app (`firmarVencidas`)", async () => {
    const secreto = "s".repeat(40);
    const ms = 1_764_800_000_000;
    const [{ f }] = await admin<{ f: string }>(`select private.preparar_firma_vencidas($1, $2) as f`, [secreto, ms]);
    expect(f).toBe(firmarVencidas(secreto, ms));
  });

  it("una versión programada tiene que ser automática y con todo (CHECK)", async () => {
    const p = await pedir();
    await admin(`insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, creada_por, automatica) values ($1, 1, 'solicitud', 'generando', $2, false)`, [p.informe, BORJA]);
    await expect(admin(`update public.informes_carrera_versiones set entregar_a = now(), programada_final = '{}'::jsonb, programada_hash = $2 where informe_id = $1`, [p.informe, HASH])).rejects.toThrow(
      /informes_carrera_versiones_programada/,
    );
  });

  it("la copia de aplicar-en-supabase es idéntica y su único `drop` es el del CHECK de las automáticas (BD-46b)", () => {
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(leer(LA_55));
    const drops = [...leer(LA_55).replace(/--.*$/gm, "").matchAll(/\bdrop\b[^;]*/gi)].map((m) => m[0]);
    expect(drops).toEqual(["drop constraint if exists informes_carrera_versiones_automatica"]);
  });
});

// Batería de seguridad del 3-dic (docs/qa/BATERIA-SEGURIDAD-2026-12.md; eran de tests/seguridad/).
describe("7 · BD-46b: el entrenador aprueba él la automática que no salió sola", () => {
  const aprobar = (informe: string) => falla(BORJA, `public.informe_aprobar($1, 1, $2::jsonb, $3, 'revisar')`, [informe, JSON.stringify(FINAL), HASH]);

  it("detenida o tomada, la aprueba ÉL (manual, con quién) y, entregada por él, su enlace no dice «sin revisar»", async () => {
    const d = await generada();
    expect(await rpc(BORJA, `public.informe_auto_detener($1)`, [d.informe])).toBe("detenida");
    expect(await aprobar(d.informe)).toBe("NO FALLÓ");
    expect(await version1(d.informe)).toMatchObject({ estado: "aprobada", aprobacion: "manual", aprobada_por: BORJA });

    const t = await generada();
    await rpc(BORJA, `public.informe_version_tomar($1, 1)`, [t.informe]);
    expect(await aprobar(t.informe)).toBe("NO FALLÓ");
    await rpc(BORJA, `public.informe_entregar(null, $1, 1, 'nexo', 'sin_proveedor')`, [t.informe]);
    expect((await ver(t.ficha)).informe).toMatchObject({ estado: "listo", sin_revisar: false });
  });

  it("el CHECK sigue atando la automática: `previa` sin quién o `manual` CON quién; nada más (y pegarla dos veces no lo duplica)", async () => {
    const def = await admin<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'informes_carrera_versiones_automatica'`);
    expect(def).toHaveLength(1);
    expect(def[0]!.def).toMatch(/aprobacion = 'previa'::text\) AND \(aprobada_por IS NULL\)/);
    expect(def[0]!.def).toMatch(/aprobacion = 'manual'::text\) AND \(aprobada_por IS NOT NULL\)/);
  });
});

describe("8 · BD-38b: quien se dio de baja de «Avisos de Nexo» no vuelve a la lista por el formulario", () => {
  const NEXO_SI = { ...NEXO_NO, otorgado: true };
  const pedirConAvisos = (email: string) =>
    rpc<Record<string, unknown>>(
      null,
      `public.informe_publico_pedir(p_secreto => 'x', p_ip_huella => $1, p_entrenador_slug => 'borja', p_catalogo_id => $2,
         p_tramo_edad => '18_o_mas', p_actualizar_d7 => true, p_respuestas => $3::jsonb, p_consentimientos => $4::jsonb, p_email => $5)`,
      [ip(), CAT, JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }), JSON.stringify([CASILLA_AUTO, NEXO_SI]), email],
    );
  const enLaLista = async (email: string) => (await admin(`select 1 from public.destinatarios_comerciales where coach_id = $1 and email = $2`, [BORJA, email])).length;
  const exclusiones = async () => Number((await admin<{ n: string }>(`select count(*) as n from private.exclusiones_comerciales where coach_id = $1`, [BORJA]))[0]!.n);

  it("se guarda la prueba de su casilla, pero el contacto no se vuelve a crear ni se borra la exclusión", async () => {
    const e = "baja-38b@example.com";
    expect((await pedirConAvisos(e)).resultado).toBe("ok");
    expect(await enLaLista(e)).toBe(1);
    await admin(`select private.preparar_baja_comercial($1, $2)`, [BORJA, e]);
    expect(await enLaLista(e)).toBe(0);
    const antes = await exclusiones();
    const r = await pedirConAvisos(e);
    expect(r.resultado).toBe("ok");
    expect(await enLaLista(e)).toBe(0);
    expect(await exclusiones()).toBe(antes);
    expect(await admin(`select c.otorgado, c.confirmado_en from public.consentimientos c where c.peticion_id = $1 and c.tipo = 'comunicaciones_entrenador'`, [r.peticion_id])).toEqual([
      { otorgado: true, confirmado_en: null },
    ]);
    expect((await admin<{ comercial_id: string | null }>(`select comercial_id from public.peticiones_informe where id = $1`, [r.peticion_id]))[0]!.comercial_id).toBeNull();
    // Otro correo, sin baja, sí entra.
    expect((await pedirConAvisos("nuevo-38b@example.com")).resultado).toBe("ok");
    expect(await enLaLista("nuevo-38b@example.com")).toBe(1);
  });
});
