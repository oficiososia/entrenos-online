// @vitest-environment node
/**
 * La migración 20261129130000_chat_lo_ve_el_entrenador.sql (la 37) ejecutada
 * DE VERDAD sobre PGlite, encima de la de «Preparar carrera» (20261127100000)
 * y la del chat (20261128120000), con el esquema mínimo que tocan y la RLS
 * real de `consentimientos` para el entrenador. Fija (VALIDACION-DATOS.md §7
 * y §9, decisión P-2 del dueño):
 *   · el entrenador lee el hilo de SU atleta, pero SOLO lo posterior a que
 *     ESE atleta aceptara `terminos-2026-11-29.1` (o una posterior); una
 *     aceptación bloqueada, un «no» o una versión anterior no cuentan;
 *   · otro entrenador (aunque sea la misma persona en otra ficha) no ve nada;
 *     el atleta sigue leyendo todo lo suyo; nadie escribe con sesión;
 *   · `generado_por_ia` (RIA art. 50.2): true solo en lo que redactó la IA y
 *     pasó el validador; no se puede escribir a mano;
 *   · pegarla dos veces no rompe nada y la copia de entregables es idéntica.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { VERSIONES } from "@/lib/consentimientos/textos";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const PREPARAR = readFileSync(path.join(DIR, "20261127100000_preparar_carrera.sql"), "utf8");
const CHAT = readFileSync(path.join(DIR, "20261128120000_chat_carrera.sql"), "utf8");
const LO_VE = readFileSync(path.join(DIR, "20261129130000_chat_lo_ve_el_entrenador.sql"), "utf8");
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH_2 = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const A_ANA_2 = u(23);
const CAT = u(31);
const INF_ANA = u(51);
const INF_BEA = u(53);
const INF_ANA_2 = u(54);
const S_PREP = "s3creto-preparar";
const NUEVA = "terminos-2026-11-29.1";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if not (p_name = 'preparar_carrera' and p_secret = '${S_PREP}') then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles (id uuid primary key, role text not null);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.carreras (id uuid primary key default gen_random_uuid(), coach_id uuid not null, nombre text, fecha date not null);
create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid, alta_id uuid, coach_id uuid,
  tipo text not null, version text not null, otorgado boolean not null, texto text,
  origen text not null, user_id uuid, en timestamptz not null default clock_timestamp(), bloqueada_en timestamptz
);

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
create function public.fn_mis_carreras() returns setof uuid language sql stable security definer set search_path = public as $$
  select null::uuid where false;
$$;
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;

-- La RLS de consentimientos, como en 20261110100000: el atleta y su entrenador leen; nada más.
alter table public.consentimientos enable row level security;
revoke all on public.consentimientos from public, anon, authenticated;
grant select on public.consentimientos to authenticated;
create policy consentimientos_atleta_select on public.consentimientos for select to authenticated
  using (bloqueada_en is null and athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));
create policy consentimientos_coach_select on public.consentimientos for select to authenticated
  using (bloqueada_en is null and athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

grant usage on schema public to anon, authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${COACH_2}', 'coach'), ('${U_ANA}', 'atleta'), ('${U_BEA}', 'atleta');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}'), ('${A_ANA_2}', '${COACH_2}', '${U_ANA}');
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

/** Una pregunta y su respuesta, escritas como admin con su fecha (hace `dias` días). */
async function par(informe: string, atleta: string, dias: number, pregunta: string, respuesta: { texto: string; modelo: string | null; rechazo: string | null }) {
  await admin();
  const [p] = await q<{ id: string }>(
    `insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, created_at) values ($1, $2, 'atleta', $3, now() - make_interval(days => $4)) returning id`,
    [informe, atleta, pregunta, dias],
  );
  await q(
    `insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, responde_a, modelo, rechazo, created_at)
     values ($1, $2, 'asistente', $3, $4, $5, $6, now() - make_interval(days => $7) + interval '2 seconds')`,
    [informe, atleta, respuesta.texto, p!.id, respuesta.modelo, respuesta.rechazo, dias],
  );
}

async function aceptacion(atleta: string, version: string, dias: number, extra: { otorgado?: boolean; bloqueada?: boolean } = {}) {
  await admin();
  await q(
    `insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen, en, bloqueada_en)
     values ($1, 'terminos', $2, $3, 'He leído y acepto…', 'nexo', now() - make_interval(days => $4), $5)`,
    [atleta, version, extra.otorgado ?? true, dias, extra.bloqueada ? new Date().toISOString() : null],
  );
}

const IA = { texto: "La consigna cierra a las 07:45.", modelo: "anthropic/claude-opus-5-5", rechazo: null };
const REGLAS = { texto: "Respuesta automática, sin IA: esto es lo que dice tu informe.", modelo: null, rechazo: "sin_ia" };
const NO_LO_TENGO = { texto: "Eso no lo tengo; pregúntaselo a tu entrenador o a la organización.", modelo: "anthropic/claude-opus-5-5", rechazo: "cifra_sin_fuente" };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(PREPARAR);
  await db.exec(CHAT);
  await db.exec(LO_VE);
  // Dos veces: no rompe nada.
  await db.exec(LO_VE);
  await db.exec(`
    insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible) values
      ('${CAT}', 'maraton-sevilla', 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true);
    insert into public.informes_carrera (id, athlete_id, catalogo_id, fecha_carrera, estado) values
      ('${INF_ANA}', '${A_ANA}', '${CAT}', current_date + 60, 'listo'),
      ('${INF_BEA}', '${A_BEA}', '${CAT}', current_date + 60, 'listo'),
      ('${INF_ANA_2}', '${A_ANA_2}', '${CAT}', current_date + 60, 'listo');
  `);
  // Ana: aceptó la política vieja hace 20 días y la NUEVA hace 5. Habló antes (10) y después (1 y 0).
  await aceptacion(A_ANA, "terminos-2026-11-10.1", 20);
  await aceptacion(A_ANA, NUEVA, 5);
  await par(INF_ANA, A_ANA, 10, "¿Antes de saberlo?", IA);
  await par(INF_ANA, A_ANA, 1, "¿A qué hora cierra la consigna?", IA);
  await par(INF_ANA, A_ANA, 0, "[pregunta de salud]", { texto: "Respuesta automática, sin IA: eso es de salud…", modelo: null, rechazo: "salud" });
  // Bea: solo la vieja, una NUEVA retirada («no») y otra bloqueada (cuenta borrada): nada cuenta.
  await aceptacion(A_BEA, "terminos-2026-11-10.1", 20);
  await aceptacion(A_BEA, NUEVA, 6, { otorgado: false });
  await aceptacion(A_BEA, NUEVA, 6, { bloqueada: true });
  await par(INF_BEA, A_BEA, 1, "¿Y el dorsal?", REGLAS);
  // La otra ficha de Ana (otro entrenador), sin la nueva.
  await par(INF_ANA_2, A_ANA_2, 1, "¿Aparcamiento?", NO_LO_TENGO);
});

describe("el entrenador lee el hilo (P-2)", () => {
  it("solo lo posterior a que SU atleta aceptara la política nueva", async () => {
    await como(COACH);
    const filas = await q<{ texto: string; athlete_id: string }>(`select texto, athlete_id from public.chat_carrera_mensajes order by created_at`);
    expect(filas.map((f) => f.texto)).toEqual([
      "¿A qué hora cierra la consigna?",
      "La consigna cierra a las 07:45.",
      "[pregunta de salud]",
      "Respuesta automática, sin IA: eso es de salud…",
    ]);
    expect(new Set(filas.map((f) => f.athlete_id))).toEqual(new Set([A_ANA]));
  });

  it("una versión anterior, un «no» o una aceptación bloqueada no cuentan; otro entrenador, nada", async () => {
    await como(COACH);
    expect(await q(`select 1 from public.chat_carrera_mensajes where athlete_id = $1`, [A_BEA])).toEqual([]);
    await como(COACH_2);
    expect(await q(`select 1 from public.chat_carrera_mensajes`)).toEqual([]);
    // Cuando la otra ficha de Ana la acepta, su entrenador ve lo de DESPUÉS (el de ayer, no).
    await aceptacion(A_ANA_2, "terminos-2026-12-01.1", 0);
    await como(COACH_2);
    expect(await q(`select 1 from public.chat_carrera_mensajes`)).toEqual([]);
  });

  it("el atleta sigue leyendo todo lo suyo, también lo de antes", async () => {
    await como(U_ANA);
    const n = await q<{ n: number }>(`select count(*)::int as n from public.chat_carrera_mensajes where informe_id = $1`, [INF_ANA]);
    expect(n[0]!.n).toBe(6);
  });

  it("el entrenador no escribe: ni insertar, ni cambiar, ni borrar", async () => {
    await como(COACH);
    expect(await falla(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto) values ($1, $2, 'atleta', 'x')`, [INF_ANA, A_ANA])).toMatch(
      /permission denied/,
    );
    expect(await falla(`update public.chat_carrera_mensajes set texto = 'x'`)).toMatch(/permission denied/);
    expect(await falla(`delete from public.chat_carrera_mensajes`)).toMatch(/permission denied/);
    await como(null, "anon");
    expect(await falla(`select 1 from public.chat_carrera_mensajes`)).toMatch(/permission denied/);
  });
});

describe("la marca de la IA (RIA art. 50.2)", () => {
  it("true solo en lo que redactó la IA y pasó el validador", async () => {
    await admin();
    const filas = await q<{ texto: string; rol: string; generado_por_ia: boolean }>(`select texto, rol, generado_por_ia from public.chat_carrera_mensajes order by created_at`);
    const marca = (t: string) => filas.filter((f) => f.texto === t).map((f) => f.generado_por_ia);
    expect(marca(IA.texto)).toEqual([true, true]);
    expect(marca(REGLAS.texto)).toEqual([false]);
    expect(marca(NO_LO_TENGO.texto)).toEqual([false]);
    expect(marca("Respuesta automática, sin IA: eso es de salud…")).toEqual([false]);
    expect(filas.filter((f) => f.rol === "atleta").every((f) => !f.generado_por_ia)).toBe(true);
  });

  it("la respuesta de la RPC del servidor también va marcada", async () => {
    await admin();
    const [p] = await q<{ id: string }>(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto) values ($1, $2, 'atleta', '¿Feria?') returning id`, [
      INF_ANA,
      A_ANA,
    ]);
    await como(null, "anon");
    const [r] = await q<{ r: string }>(`select public.chat_carrera_responder($1, $2, $3, '[]'::jsonb, '[]'::jsonb, null, $4, 0.001) as r`, [S_PREP, p!.id, "La feria abre el viernes.", IA.modelo]);
    await admin();
    expect((await q<{ g: boolean }>(`select generado_por_ia as g from public.chat_carrera_mensajes where id = $1`, [r!.r]))[0]!.g).toBe(true);
  });

  it("no se puede escribir a mano", async () => {
    await admin();
    expect(
      await falla(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, generado_por_ia) values ($1, $2, 'atleta', 'x', true)`, [INF_ANA, A_ANA]),
    ).toMatch(/generad|generated/i);
  });
});

describe("la copia de docs/entregables es idéntica", () => {
  it("37-chat-lo-ve-el-entrenador.sql", () => {
    expect(readFileSync(path.join(ENTREGABLES, "37-chat-lo-ve-el-entrenador.sql"), "utf8")).toBe(LO_VE);
  });

  it("la versión que se pide al entrar (VERSIONES.terminos) es la del umbral o una posterior", () => {
    const umbral = /c\.version >= '([^']+)'/.exec(LO_VE)?.[1];
    expect(umbral).toBe(NUEVA);
    expect(VERSIONES.terminos >= umbral!).toBe(true);
    expect(VERSIONES.terminos).toMatch(/^terminos-\d{4}-\d{2}-\d{2}\.\d+$/);
  });

  it("solo crea y reemplaza: ni drop ni delete", () => {
    const sinComentarios = LO_VE.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\b/i);
  });
});
