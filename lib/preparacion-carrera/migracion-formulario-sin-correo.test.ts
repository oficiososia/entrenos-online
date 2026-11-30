// @vitest-environment node
/**
 * LA 41 (20261130100000_formulario_sin_correo.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 40 en su orden (VALIDACION-DATOS.md §12):
 *   1. pedir = queda pedida: la petición en firme, sus casillas, el expediente
 *      del entrenador («Solicitado»: lo ve SU entrenador, no otro) y la ficha
 *      del enlace personal; sin correo, el relleno `.invalid`, que no se enseña;
 *   2. el correo solo se queda si hace falta: «Avisos de Nexo» va APARTE y sin
 *      verificar; con 14-17 no hay; sin correo no hay; un `.invalid` no vale;
 *      el aviso con un correo que ya pidió esa carrera se queda sin correo;
 *   3. la baja desde el enlace y el borrado se llevan lo sin verificar;
 *   4. los límites más duros (IP 3/hora) y menos de 14 sin rastro;
 *   5. las dos de antes, retiradas;
 *   6. entregar una petición en su enlace (`nexo`); por correo, no sin correo;
 *   7. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 * El esquema mínimo y `Base`, los de migracion-d7-revisar.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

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
];
const LA_41 = "20261130100000_formulario_sin_correo.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(3);
const CAT = u(1001);
const CAT_2 = u(1002);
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

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO}', 'coach');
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

let ipN = 0;
const ip = () => (++ipN).toString(16).padStart(64, "a");
const INFORME = { tipo: "informe_carrera", version: "pc-condiciones-borrador-2026-11-27.1", otorgado: true, texto: "He leído…" };
const nexo = (otorgado: boolean) => ({ tipo: "comunicaciones_entrenador", version: "pc-nexo-borrador-2026-11-30.1", otorgado, texto: "Sí, quiero que…" });

interface Pedido {
  email?: string | null;
  aviso?: boolean;
  catalogo?: string;
  tramo?: string;
  casillas?: unknown[];
  ipHuella?: string;
}
async function pedir(p: Pedido = {}): Promise<Record<string, unknown>> {
  const [r] = await sql<{ r: Record<string, unknown> }>(
    null,
    `select public.informe_publico_pedir($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10) as r`,
    [
      "x",
      p.ipHuella ?? ip(),
      COACH,
      p.catalogo ?? CAT,
      p.tramo ?? "18_o_mas",
      true,
      JSON.stringify({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" }),
      JSON.stringify(p.casillas ?? [INFORME, nexo(false)]),
      p.email ?? null,
      p.aviso ?? false,
    ],
  );
  return r!.r;
}
const ver = async (ficha: string) => (await sql<{ r: Record<string, unknown> | null }>(null, `select public.peticion_informe_ver('x', $1) as r`, [ficha]))[0]!.r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_41));
  await db.exec(leer(LA_41));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}'),
            ($2, 'media-valencia', 2026, 'Media Valencia', 'run', 'half_marathon', current_date + 30, 'confirmada_oficial', true, '{}')`,
    [CAT, CAT_2],
  );
  await admin(`update private.informes_parametros set valor = 1 where clave = 'formulario_publico_activo'`);
  // Muchas peticiones en estas pruebas: el global, alto (el de la IP es lo que se prueba).
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia')`);
}, 90_000);

/* ── 1. Pedir = queda pedida ───────────────────────────────────────────────── */

describe("1 · pedir sin correo: en firme, en la bandeja y con su enlace", () => {
  it("guarda la petición en firme con el relleno, sus casillas y el expediente «Solicitado»", async () => {
    const r = await pedir();
    expect(r.resultado).toBe("ok");
    expect(String(r.ficha)).toMatch(HEX64);
    const [p] = await admin<{ email: string; confirmado_at: string | null; confirmacion_hash: string | null; comercial_id: string | null }>(
      `select email, confirmado_at, confirmacion_hash, comercial_id from public.peticiones_informe where id = $1`,
      [r.peticion_id],
    );
    expect(p!.email).toMatch(/^p[0-9a-f]{32}@sin-correo\.invalid$/);
    expect(p!.confirmado_at).not.toBeNull();
    expect(p!.confirmacion_hash).toBeNull();
    expect(p!.comercial_id).toBeNull();
    const casillas = await admin<{ tipo: string; otorgado: boolean; confirmado_en: string | null }>(
      `select tipo, otorgado, confirmado_en from public.consentimientos where peticion_id = $1 order by tipo`,
      [r.peticion_id],
    );
    expect(casillas.map((c) => [c.tipo, c.otorgado, c.confirmado_en !== null])).toEqual([
      ["comunicaciones_entrenador", false, false],
      ["informe_carrera", true, true],
    ]);
    const [i] = await admin<Record<string, unknown>>(`select * from public.informes_carrera where id = $1`, [r.informe_id]);
    expect(i).toMatchObject({ peticion_id: r.peticion_id, coach_id: COACH, origen: "publica", tipo: "personal", estado: "pendiente", adulto: true, solicitado_por: null });
    expect(i!.solicitado_at).not.toBeNull();
    expect(i!.solicitud).toEqual({ objetivo: "terminar", hidratos_entreno_g_h: "30_a_60" });
  });

  it("su entrenador la ve en la bandeja; otro entrenador y anon, no", async () => {
    const r = await pedir();
    expect(await sql(COACH, `select id from public.informes_carrera where id = $1`, [r.informe_id])).toHaveLength(1);
    expect(await sql(OTRO, `select id from public.informes_carrera where id = $1`, [r.informe_id])).toHaveLength(0);
    expect(await falla(null, `select id from public.informes_carrera`)).toMatch(/permission denied/);
    // Ni el relleno ni `comercial_id` son para el entrenador: la columna nueva no tiene permiso.
    expect(await falla(COACH, `select comercial_id from public.peticiones_informe`)).toMatch(/permission denied/);
  });

  it("el enlace personal: sin el relleno, sin aviso y con el estado del expediente", async () => {
    const r = await pedir();
    const v = (await ver(String(r.ficha)))!;
    const p = v.peticion as Record<string, unknown>;
    expect(p.email).toBeNull();
    expect(p.aviso_por_correo).toBe(false);
    expect(v.lista_comercial).toBe(false);
    const i = v.informe as Record<string, unknown>;
    expect(i.estado).toBe("pendiente");
    expect(i.solicitado_at).not.toBeNull();
    expect(i.rechazado_at).toBeNull();
    expect(JSON.stringify(v)).not.toContain("sin-correo.invalid");
    expect(await ver("f".repeat(64))).toBeNull();
  });
});

/* ── 2. El correo, solo si hace falta ──────────────────────────────────────── */

describe("2 · el correo solo se queda si hace falta", () => {
  it("«Avisos de Nexo» va APARTE, sin verificar; la petición solo guarda su id", async () => {
    const r = await pedir({ email: "Lola@Ejemplo.es", casillas: [INFORME, nexo(true)] });
    expect(r.resultado).toBe("ok");
    const [p] = await admin<{ email: string; comercial_id: string }>(`select email, comercial_id from public.peticiones_informe where id = $1`, [r.peticion_id]);
    expect(p!.email).toMatch(/@sin-correo\.invalid$/);
    const [d] = await admin<{ email: string; correo_verificado_at: string | null; carrera_nombre: string }>(
      `select email, correo_verificado_at, carrera_nombre from public.destinatarios_comerciales where id = $1`,
      [p!.comercial_id],
    );
    expect(d).toMatchObject({ email: "lola@ejemplo.es", correo_verificado_at: null, carrera_nombre: "Maratón Valencia" });
    const prueba = await admin(`select 1 from public.consentimientos where destinatario_id = $1 and otorgado and confirmado_en is null`, [p!.comercial_id]);
    expect(prueba).toHaveLength(1);
    const v = (await ver(String(r.ficha)))!;
    expect(v.lista_comercial).toBe(true);
    expect((v.peticion as Record<string, unknown>).email).toBeNull();
  });

  it("sin correo no hay avisos; con 14-17, ni hablar; un `.invalid` no vale", async () => {
    expect((await pedir({ casillas: [INFORME, nexo(true)] })).resultado).toBe("email_no_valido");
    expect((await pedir({ email: "a@b.es", tramo: "14_a_17", casillas: [INFORME, nexo(true)] })).resultado).toBe("datos_no_validos");
    expect((await pedir({ email: "yo@sin-correo.invalid", aviso: true })).resultado).toBe("email_no_valido");
    expect((await pedir({ aviso: true })).resultado).toBe("email_no_valido");
    expect((await pedir({ casillas: [{ ...INFORME, otorgado: false }, nexo(false)] })).resultado).toBe("sin_consentimiento");
  });

  it("un correo escrito sin casilla que lo pida no se guarda", async () => {
    const r = await pedir({ email: "nadie@ejemplo.es" });
    expect(r.resultado).toBe("ok");
    expect(await admin(`select 1 from public.peticiones_informe where email = 'nadie@ejemplo.es'`)).toHaveLength(0);
    expect(await admin(`select 1 from public.destinatarios_comerciales where email = 'nadie@ejemplo.es'`)).toHaveLength(0);
  });

  it("con el aviso el correo va a la petición; si ese correo ya pidió esa carrera, la nueva se queda sin correo", async () => {
    const a = await pedir({ email: "eva@ejemplo.es", aviso: true, catalogo: CAT_2 });
    const b = await pedir({ email: "eva@ejemplo.es", aviso: true, catalogo: CAT_2 });
    expect([a.resultado, b.resultado]).toEqual(["ok", "ok"]);
    const [pa] = await admin<{ email: string }>(`select email from public.peticiones_informe where id = $1`, [a.peticion_id]);
    const [pb] = await admin<{ email: string }>(`select email from public.peticiones_informe where id = $1`, [b.peticion_id]);
    expect(pa!.email).toBe("eva@ejemplo.es");
    expect(pb!.email).toMatch(/@sin-correo\.invalid$/);
    expect(((await ver(String(a.ficha)))!.peticion as Record<string, unknown>).aviso_por_correo).toBe(true);
  });
});

/* ── 3. La baja y el borrado ───────────────────────────────────────────────── */

describe("3 · la baja desde el enlace y el borrado se llevan lo sin verificar", () => {
  it("la baja por `comercial_id`: fuera de la lista, a la exclusión y con su retirada", async () => {
    const r = await pedir({ email: "baja@ejemplo.es", casillas: [INFORME, nexo(true)] });
    const [ok] = await sql<{ r: boolean }>(null, `select public.peticion_informe_baja_comercial('x', $1, 'Darme de baja de los avisos de Nexo') as r`, [r.ficha]);
    expect(ok!.r).toBe(true);
    expect(await admin(`select 1 from public.destinatarios_comerciales where email = 'baja@ejemplo.es'`)).toHaveLength(0);
    expect(await admin(`select 1 from private.exclusiones_comerciales where email_huella = private.preparar_huella('baja@ejemplo.es')`)).toHaveLength(1);
    expect(await admin(`select 1 from public.consentimientos where peticion_id = $1 and not otorgado and texto = 'Darme de baja de los avisos de Nexo'`, [r.peticion_id])).toHaveLength(1);
    expect((await ver(String(r.ficha)))!.lista_comercial).toBe(false);
  });

  it("borrar la petición borra su alta SIN verificar; la verificada se queda", async () => {
    const a = await pedir({ email: "sinver@ejemplo.es", casillas: [INFORME, nexo(true)] });
    const [ok] = await sql<{ r: boolean }>(null, `select public.peticion_informe_borrar('x', $1) as r`, [a.ficha]);
    expect(ok!.r).toBe(true);
    expect(await admin(`select 1 from public.destinatarios_comerciales where email = 'sinver@ejemplo.es'`)).toHaveLength(0);
    // La prueba de la casilla queda, bloqueada (CHECKLIST A-06).
    expect(await admin(`select 1 from public.consentimientos where peticion_id = $1 and bloqueada_en is not null`, [a.peticion_id])).not.toHaveLength(0);

    const b = await pedir({ email: "ver@ejemplo.es", casillas: [INFORME, nexo(true)] });
    await admin(`update public.destinatarios_comerciales set correo_verificado_at = now() where email = 'ver@ejemplo.es'`);
    await sql(null, `select public.peticion_informe_borrar('x', $1)`, [b.ficha]);
    expect(await admin(`select 1 from public.destinatarios_comerciales where email = 'ver@ejemplo.es'`)).toHaveLength(1);
  });
});

/* ── 4. Los límites ────────────────────────────────────────────────────────── */

describe("4 · los límites, más duros", () => {
  it("los valores de partida pasan a IP 3/hora y 6/día (el global, 30 y 120)", async () => {
    const fresca = new PGlite();
    await fresca.exec(ESQUEMA);
    for (const m of CADENA) await fresca.exec(leer(m));
    await fresca.exec(leer(LA_41));
    const filas = (await fresca.query<{ clave: string; valor: string }>(`select clave, valor::text from private.informes_parametros where clave like 'max_%' order by clave`)).rows;
    const valor = Object.fromEntries(filas.map((f) => [f.clave, Number(f.valor)]));
    expect(valor).toMatchObject({ max_por_ip_hora: 3, max_por_ip_dia: 6, max_global_hora: 30, max_global_dia: 120, max_por_email_dia: 3 });
    // Una calibración del dueño no se pisa.
    await fresca.exec(`update private.informes_parametros set valor = 4 where clave = 'max_por_ip_hora'`);
    await fresca.exec(leer(LA_41));
    expect((await fresca.query<{ v: string }>(`select valor::text as v from private.informes_parametros where clave = 'max_por_ip_hora'`)).rows[0]!.v).toBe("4");
    await fresca.close();
  }, 90_000);

  it("la misma IP: la cuarta en una hora, «demasiadas»", async () => {
    const h = ip();
    const r = [];
    for (let i = 0; i < 4; i++) r.push((await pedir({ ipHuella: h })).resultado);
    expect(r).toEqual(["ok", "ok", "ok", "demasiadas"]);
  });

  it("menos de 14: nada, ni un contador", async () => {
    const h = ip();
    expect((await pedir({ ipHuella: h, tramo: "menos_de_14" })).resultado).toBe("menor_de_14");
    expect(await admin(`select 1 from private.informes_peticiones where clave = $1`, [h])).toHaveLength(0);
  });

  it("sin el secreto, nada", async () => {
    expect(await falla(null, `select public.informe_publico_pedir('mal', $1, $2, $3, '18_o_mas', true, '{}'::jsonb, '[]'::jsonb)`, [ip(), COACH, CAT])).toMatch(/secreto/);
  });
});

/* ── 5. Las de antes, retiradas ───────────────────────────────────────────── */

describe("5 · solicitar y confirmar, retiradas", () => {
  it("responden «retirada» y no guardan nada", async () => {
    const antes = (await admin<{ n: number }>(`select count(*)::int as n from public.peticiones_informe`))[0]!.n;
    const [s] = await sql<{ r: Record<string, unknown> }>(
      null,
      `select public.informe_publico_solicitar('x', $1, $2, 'z@ejemplo.es', $3, '18_o_mas', true, '{}'::jsonb, $4::jsonb) as r`,
      [ip(), COACH, CAT, JSON.stringify([INFORME, nexo(false)])],
    );
    expect(s!.r).toEqual({ resultado: "retirada" });
    const [c] = await sql<{ r: Record<string, unknown> }>(null, `select public.informe_publico_confirmar('x', $1, null) as r`, ["a".repeat(64)]);
    expect(c!.r).toEqual({ resultado: "retirada" });
    expect((await admin<{ n: number }>(`select count(*)::int as n from public.peticiones_informe`))[0]!.n).toBe(antes);
  });
});

/* ── 6. Entregar en su enlace ──────────────────────────────────────────────── */

describe("6 · entregar una petición pública en su enlace personal", () => {
  async function aprobada(): Promise<Record<string, unknown>> {
    const r = await pedir();
    await admin(
      `insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, final, final_hash, aprobada_at, aprobacion, aprobada_por)
       values ($1, 1, 'solicitud', 'aprobada', $2::jsonb, repeat('a', 64), now(), 'manual', '${COACH}')`,
      [r.informe_id, JSON.stringify({ entradas: { respuestas: {} }, cifras: { plan: {} }, secciones: [], clima_origen: "tipico" })],
    );
    return r;
  }

  it("por `nexo` pasa a la fila y la persona la ve «listo» en su enlace", async () => {
    const r = await aprobada();
    await sql(COACH, `select public.informe_entregar(null, $1, 1, 'nexo', 'sin_proveedor')`, [r.informe_id]);
    const i = (await ver(String(r.ficha)))!.informe as Record<string, unknown>;
    expect(i.estado).toBe("listo");
    expect(i.entregado_at).not.toBeNull();
  });

  it("por correo, no: la petición no tiene correo de verdad", async () => {
    const r = await aprobada();
    expect(await falla(COACH, `select public.informe_entregar(null, $1, 1, 'correo', 'sin_proveedor')`, [r.informe_id])).toMatch(/canal_no_disponible/);
  });
});

/* ── 7. La copia ───────────────────────────────────────────────────────────── */

describe("7 · el entregable", () => {
  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop`", () => {
    expect(readFileSync(path.join(ENTREGABLES, "41-formulario-sin-correo.sql"), "utf8")).toBe(leer(LA_41));
    const sinComentarios = leer(LA_41).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
  });
});
