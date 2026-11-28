// @vitest-environment node
/**
 * Las dos migraciones del chat «Pregúntale a tu carrera»
 * (20261128120000_chat_carrera.sql, la que entra por el MCP, y
 * 20261128130000_chat_carrera_a_mano.sql, la purga que pega el dueño)
 * ejecutadas DE VERDAD sobre PGlite, encima de la de «Preparar carrera»
 * (20261127100000), con el esquema mínimo que tocan. Fija:
 *   · el atleta lee SOLO sus mensajes; su entrenador, ninguno (P5); `anon`, nada;
 *   · nadie escribe con sesión: ni la tabla ni la RPC del servidor sin secreto;
 *   · `chat_carrera_preguntar`: informe suyo y listo, texto de 1 a 500, el
 *     historial corto y el TOPE de 20 en 24 h (ventana móvil, con «vuelve a»);
 *   · `chat_carrera_responder`: con secreto, una respuesta por pregunta, el
 *     informe y el atleta salen de la pregunta;
 *   · la cascada con el informe y la purga a los 30 días con su corte en rango;
 *   · el tope de la base y el de `lib/rgpd/plazos.ts` cuadran;
 *   · pegarlas dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { DIAS_CHAT_CARRERA } from "@/lib/rgpd/plazos";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const PREPARAR = readFileSync(path.join(DIR, "20261127100000_preparar_carrera.sql"), "utf8");
const CHAT = readFileSync(path.join(DIR, "20261128120000_chat_carrera.sql"), "utf8");
const A_MANO = readFileSync(path.join(DIR, "20261128130000_chat_carrera_a_mano.sql"), "utf8");
// El chat por FICHA (sin app), preparado y apagado: SEGURIDAD-FORMULARIO.md S-19, decisión D6.
const FICHA_MIG = readFileSync(path.join(DIR, "20261128150000_chat_por_ficha.sql"), "utf8");
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH_2 = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
// La SEGUNDA ficha de Ana: otro entrenador, la misma persona (el mismo `user_id`).
const A_ANA_2 = u(23);
const CAT = u(31);
const INF_ANA = u(51);
const INF_ANA_PENDIENTE = u(52);
const INF_BEA = u(53);
const INF_ANA_2 = u(54);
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

async function preguntar(uid: string, informe: string, texto: string): Promise<Record<string, unknown>> {
  await como(uid);
  return (await q<{ r: Record<string, unknown> }>(`select public.chat_carrera_preguntar($1, $2) as r`, [informe, texto]))[0]!.r;
}
async function responder(pregunta: string, texto = "La consigna cierra a las 07:45.", secreto = S_PREP): Promise<string | null> {
  await como(null, "anon");
  return (
    await q<{ r: string | null }>(`select public.chat_carrera_responder($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8) as r`, [
      secreto,
      pregunta,
      texto,
      JSON.stringify([{ tipo: "ficha", texto: "Web oficial", url: "https://ejemplo.es" }]),
      JSON.stringify([{ nombre: "logistica", entrada: { clave: "consigna" } }]),
      null,
      "openai/gpt-6-luna",
      0.000123,
    ])
  )[0]!.r;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(PREPARAR);
  await db.exec(CHAT);
  await db.exec(A_MANO);
  await db.exec(CHAT);
  await db.exec(A_MANO);
  await db.exec(FICHA_MIG);
  await db.exec(FICHA_MIG);
  await db.exec(`
    insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible) values
      ('${CAT}', 'maraton-sevilla', 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true);
    insert into public.informes_carrera (id, athlete_id, catalogo_id, fecha_carrera, estado) values
      ('${INF_ANA}', '${A_ANA}', '${CAT}', current_date + 60, 'listo'),
      ('${INF_BEA}', '${A_BEA}', '${CAT}', current_date + 60, 'listo'),
      ('${INF_ANA_2}', '${A_ANA_2}', '${CAT}', current_date + 60, 'listo');
    insert into public.informes_carrera (id, athlete_id, carrera_id, catalogo_id, fecha_carrera, estado) values
      ('${INF_ANA_PENDIENTE}', '${A_ANA}', null, null, current_date + 90, 'pendiente');
  `);
});

describe("preguntar (el atleta, con su sesión)", () => {
  it("guarda la pregunta, devuelve el historial corto y las que le quedan", async () => {
    const r1 = await preguntar(U_ANA, INF_ANA, "  ¿A qué hora cierra la consigna?  ");
    expect(r1).toMatchObject({ resultado: "ok", restantes: 19, historial: [] });
    const p1 = r1.pregunta_id as string;
    expect(await responder(p1)).toMatch(/^[0-9a-f-]{36}$/);

    const r2 = await preguntar(U_ANA, INF_ANA, "¿Y el dorsal?");
    expect(r2).toMatchObject({ resultado: "ok", restantes: 18 });
    expect(r2.historial).toEqual([
      { rol: "atleta", texto: "¿A qué hora cierra la consigna?" },
      { rol: "asistente", texto: "La consigna cierra a las 07:45." },
    ]);
  });

  it("un informe ajeno, inexistente o sin hacer, no", async () => {
    expect(await preguntar(U_ANA, INF_BEA, "hola")).toEqual({ resultado: "no_es_tuyo" });
    expect(await preguntar(U_ANA, u(999), "hola")).toEqual({ resultado: "no_es_tuyo" });
    expect(await preguntar(U_ANA, INF_ANA_PENDIENTE, "hola")).toEqual({ resultado: "informe_no_listo" });
    await como(null, "anon");
    expect(await falla(`select public.chat_carrera_preguntar($1, 'hola')`, [INF_ANA])).toMatch(/permission denied/);
  });

  it("texto vacío o de más de 500, no (y no cuenta)", async () => {
    expect(await preguntar(U_BEA, INF_BEA, "   ")).toEqual({ resultado: "texto_no_valido" });
    expect(await preguntar(U_BEA, INF_BEA, "x".repeat(501))).toEqual({ resultado: "texto_no_valido" });
    await admin();
    expect(await q(`select 1 from public.chat_carrera_mensajes where athlete_id = $1`, [A_BEA])).toEqual([]);
  });

  it("EL TOPE: 20 preguntas en 24 h (ventana móvil) y dice cuándo vuelve a poder", async () => {
    await admin();
    // 18 de hace 23 h + las 2 de arriba = 20. La más antigua de las que cuentan es de hace 23 h.
    await q(
      `insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, created_at)
       select $1, $2, 'atleta', 'vieja ' || g, now() - interval '23 hours' - (g || ' seconds')::interval from generate_series(1, 18) g`,
      [INF_ANA, A_ANA],
    );
    // Y una de hace 25 h: ya no cuenta.
    await q(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, created_at) values ($1, $2, 'atleta', 'de ayer', now() - interval '25 hours')`, [
      INF_ANA,
      A_ANA,
    ]);
    const r = await preguntar(U_ANA, INF_ANA, "¿una más?");
    expect(r.resultado).toBe("tope");
    const vuelve = new Date(r.vuelve_a as string).getTime();
    expect(vuelve).toBeGreaterThan(Date.now() + 50 * 60_000);
    expect(vuelve).toBeLessThan(Date.now() + 61 * 60_000);
    // El tope es de la PERSONA, no de la ficha: con su otra ficha (otro entrenador), Ana tampoco.
    expect((await preguntar(U_ANA, INF_ANA_2, "¿y desde mi otra ficha?")).resultado).toBe("tope");
    // El tope es de cada persona: Bea sigue pudiendo.
    expect((await preguntar(U_BEA, INF_BEA, "¿dorsal?")).resultado).toBe("ok");
    // Y lo rechazado no se guarda.
    await admin();
    expect(await q(`select 1 from public.chat_carrera_mensajes where texto in ('¿una más?', '¿y desde mi otra ficha?')`)).toEqual([]);
  });

  it("las preguntas de sus dos fichas suman en el mismo tope (y «restantes» las cuenta todas)", async () => {
    await admin();
    const antes = (await q<{ n: number }>(`select count(*)::int as n from public.chat_carrera_mensajes where athlete_id = $1 and rol = 'atleta' and created_at > now() - interval '24 hours'`, [A_BEA]))[0]!.n;
    // Bea no tiene segunda ficha: le quedan 20 - las suyas - esta.
    expect((await preguntar(U_BEA, INF_BEA, "¿una de Bea?")).restantes).toBe(20 - antes - 1);
  });

  it("el tope es un parámetro de la base (20 por defecto, como decidió el dueño)", async () => {
    await admin();
    expect(await q(`select valor::int as v from private.informes_parametros where clave = 'max_chat_por_atleta_dia'`)).toEqual([{ v: 20 }]);
  });
});

describe("responder (el servidor de Nexo, con secreto)", () => {
  it("sin secreto, o con sesión pero sin secreto, no escribe", async () => {
    const p = (await preguntar(U_BEA, INF_BEA, "¿hoteles cerca?")).pregunta_id as string;
    await expect(responder(p, "x", "malo")).rejects.toThrow(/secreto/);
    await como(U_BEA);
    expect(await falla(`select public.chat_carrera_responder('malo', $1, 'x', '[]', '[]', null, null, null)`, [p])).toMatch(/secreto/);
  });

  it("una respuesta por pregunta; a una que no existe o que es una respuesta, nada", async () => {
    const p = (await preguntar(U_BEA, INF_BEA, "¿supermercados?")).pregunta_id as string;
    const r = await responder(p);
    expect(r).not.toBeNull();
    expect(await responder(p, "otra")).toBeNull();
    expect(await responder(r!)).toBeNull();
    expect(await responder(u(998))).toBeNull();
    await admin();
    const filas = await q<{ informe_id: string; athlete_id: string; modelo: string; coste: string }>(
      `select informe_id, athlete_id, modelo, coste_usd::text as coste from public.chat_carrera_mensajes where responde_a = $1`,
      [p],
    );
    expect(filas).toEqual([{ informe_id: INF_BEA, athlete_id: A_BEA, modelo: "openai/gpt-6-luna", coste: "0.000123" }]);
  });

  it("la forma: una pregunta no lleva citas ni coste; una respuesta sí contesta a algo", async () => {
    await admin();
    expect(
      await falla(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto, coste_usd) values ($1, $2, 'atleta', 'x', 0.1)`, [INF_ANA, A_ANA]),
    ).toMatch(/chat_carrera_mensajes_forma/);
    expect(await falla(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto) values ($1, $2, 'asistente', 'x')`, [INF_ANA, A_ANA])).toMatch(
      /chat_carrera_mensajes_forma/,
    );
  });
});

describe("quién lee y quién escribe", () => {
  it("el atleta lee solo los suyos; su entrenador, ninguno; anon, nada", async () => {
    await como(U_ANA);
    const deAna = await q<{ athlete_id: string }>(`select distinct athlete_id from public.chat_carrera_mensajes`);
    expect(deAna).toEqual([{ athlete_id: A_ANA }]);
    await como(COACH);
    expect(await q(`select 1 from public.chat_carrera_mensajes`)).toEqual([]);
    await como(null, "anon");
    expect(await falla(`select 1 from public.chat_carrera_mensajes`)).toMatch(/permission denied/);
  });

  it("nadie escribe con sesión: ni insertar, ni cambiar, ni borrar", async () => {
    await como(U_ANA);
    expect(await falla(`insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto) values ($1, $2, 'atleta', 'x')`, [INF_ANA, A_ANA])).toMatch(
      /permission denied/,
    );
    expect(await falla(`update public.chat_carrera_mensajes set texto = 'x'`)).toMatch(/permission denied/);
    expect(await falla(`delete from public.chat_carrera_mensajes`)).toMatch(/permission denied/);
  });
});

describe("borrar", () => {
  it("se van con su informe (cascada)", async () => {
    await admin();
    await q(`delete from public.informes_carrera where id = $1`, [INF_BEA]);
    expect(await q(`select 1 from public.chat_carrera_mensajes where informe_id = $1`, [INF_BEA])).toEqual([]);
  });

  it("la purga: con secreto, corte en rango, solo lo de antes del corte", async () => {
    const purgar = async (antes: string, secreto = S_RGPD) => {
      await como(null, "anon");
      return (await q<{ r: Record<string, number> }>(`select public.chat_carrera_purgar($1, $2) as r`, [secreto, antes]))[0]!.r;
    };
    const corte = new Date(Date.now() - DIAS_CHAT_CARRERA * 86_400_000).toISOString();
    await expect(purgar(corte, "x")).rejects.toThrow(/secreto/);
    await expect(purgar(new Date(Date.now() - 2 * 86_400_000).toISOString())).rejects.toThrow(/fuera de rango/);
    await como(U_ANA);
    expect(await falla(`select public.chat_carrera_purgar($1, now() - interval '30 days')`, [S_RGPD])).toMatch(/permission denied/);

    await admin();
    const antes = (await q<{ n: number }>(`select count(*)::int as n from public.chat_carrera_mensajes`))[0]!.n;
    await q(`update public.chat_carrera_mensajes set created_at = now() - interval '31 days' where texto = 'de ayer'`);
    expect(await purgar(corte)).toEqual({ mensajes: 1 });
    await admin();
    expect((await q<{ n: number }>(`select count(*)::int as n from public.chat_carrera_mensajes`))[0]!.n).toBe(antes - 1);
  });
});

describe("las copias de docs/entregables son idénticas", () => {
  it("27 y 27b", () => {
    expect(readFileSync(path.join(ENTREGABLES, "27-chat-carrera.sql"), "utf8")).toBe(CHAT);
    expect(readFileSync(path.join(ENTREGABLES, "27b-chat-carrera-a-mano.sql"), "utf8")).toBe(A_MANO);
  });
});

describe("el chat por FICHA, sin app (20261128150000_chat_por_ficha): preparado y APAGADO", () => {
  const FICHA_EVA = "a1".repeat(32);
  const FICHA_LUIS = "b2".repeat(32);
  const FICHA_PENDIENTE = "c3".repeat(32);
  const FICHA_SIN_CONFIRMAR = "d4".repeat(32);
  const PET_EVA = u(61);
  const PET_LUIS = u(62);
  const PET_PENDIENTE = u(63);
  const PET_SIN_CONFIRMAR = u(64);
  const INF_EVA = u(71);
  const INF_LUIS = u(72);
  const INF_PENDIENTE = u(73);

  beforeAll(async () => {
    await admin();
    await q(
      `insert into public.peticiones_informe (id, coach_id, email, catalogo_id, fecha_carrera, tramo_edad, confirmado_at, derechos_hash) values
        ($1, $4, 'eva@ejemplo.es', $5, current_date + 60, '18_o_mas', now(), private.preparar_huella($6)),
        ($2, $4, 'luis@ejemplo.es', $5, current_date + 60, '18_o_mas', now(), private.preparar_huella($7)),
        ($3, $4, 'pendiente@ejemplo.es', $5, current_date + 60, '18_o_mas', now(), private.preparar_huella($8))`,
      [PET_EVA, PET_LUIS, PET_PENDIENTE, COACH, CAT, FICHA_EVA, FICHA_LUIS, FICHA_PENDIENTE],
    );
    await q(
      `insert into public.peticiones_informe (id, coach_id, email, catalogo_id, fecha_carrera, tramo_edad, confirmacion_hash, confirmacion_caduca_at, derechos_hash)
       values ($1, $2, 'sin@ejemplo.es', $3, current_date + 60, '18_o_mas', private.preparar_huella('x'), now() + interval '1 day', private.preparar_huella($4))`,
      [PET_SIN_CONFIRMAR, COACH, CAT, FICHA_SIN_CONFIRMAR],
    );
    await q(
      `insert into public.informes_carrera (id, peticion_id, catalogo_id, fecha_carrera, estado) values
        ($1, $4, $7, current_date + 60, 'listo'), ($2, $5, $7, current_date + 60, 'listo'), ($3, $6, $7, current_date + 60, 'pendiente')`,
      [INF_EVA, INF_LUIS, INF_PENDIENTE, PET_EVA, PET_LUIS, PET_PENDIENTE, CAT],
    );
  });

  async function preguntarPorFicha(ficha: string, texto: string, secreto = S_PREP): Promise<Record<string, unknown>> {
    await como(null, "anon");
    return (await q<{ r: Record<string, unknown> }>(`select public.chat_ficha_preguntar($1, $2, $3) as r`, [secreto, ficha, texto]))[0]!.r;
  }
  async function responderPorFicha(pregunta: string, coste = 0.0002, secreto = S_PREP): Promise<string | null> {
    await como(null, "anon");
    return (
      await q<{ r: string | null }>(`select public.chat_ficha_responder($1, $2, $3, '[]'::jsonb, '[]'::jsonb, null, 'openai/gpt-6-luna', $4) as r`, [
        secreto,
        pregunta,
        "La salida está en la plaza.",
        coste,
      ])
    )[0]!.r;
  }
  const parametro = async (clave: string, valor: number) => {
    await admin();
    await q(`update private.informes_parametros set valor = $2 where clave = $1`, [clave, valor]);
  };

  it("arranca APAGADO (chat_ficha_activo = 0) y con los topes del dueño: 10 por petición, 200 al día, 2 $ al día", async () => {
    await admin();
    const p = await q<{ clave: string; valor: string }>(
      `select clave, valor::text from private.informes_parametros where clave like 'chat_ficha%' or clave like 'max_chat_ficha%' order by clave`,
    );
    expect(p).toEqual([
      { clave: "chat_ficha_activo", valor: "0" },
      { clave: "max_chat_ficha_gasto_usd_dia", valor: "2" },
      { clave: "max_chat_ficha_global_dia", valor: "200" },
      { clave: "max_chat_ficha_por_peticion_dia", valor: "10" },
    ]);
    expect(await preguntarPorFicha(FICHA_EVA, "¿dónde está la salida?")).toEqual({ resultado: "apagado" });
    await admin();
    expect(await q(`select 1 from public.chat_ficha_mensajes`)).toEqual([]);
    await parametro("chat_ficha_activo", 1);
  });

  it("con otro secreto, error; nadie con sesión ni anon lee o escribe la tabla", async () => {
    await expect(preguntarPorFicha(FICHA_EVA, "hola", "malo")).rejects.toThrow(/secreto/);
    for (const quien of [U_ANA, COACH, null]) {
      await como(quien, quien ? "authenticated" : "anon");
      expect(await falla(`select 1 from public.chat_ficha_mensajes`)).toMatch(/permission denied/);
      expect(await falla(`insert into public.chat_ficha_mensajes (peticion_id, informe_id, rol, texto) values ($1, $2, 'persona', 'x')`, [PET_EVA, INF_EVA])).toMatch(
        /permission denied/,
      );
    }
  });

  it("una ficha que no vale, de una petición sin confirmar o con el informe sin hacer, no (y no cuenta)", async () => {
    expect(await preguntarPorFicha("0".repeat(64), "hola")).toEqual({ resultado: "no_vale" });
    expect(await preguntarPorFicha("x", "hola")).toEqual({ resultado: "no_vale" });
    expect(await preguntarPorFicha(FICHA_SIN_CONFIRMAR, "hola")).toEqual({ resultado: "no_vale" });
    expect(await preguntarPorFicha(FICHA_PENDIENTE, "hola")).toEqual({ resultado: "informe_no_listo" });
    expect(await preguntarPorFicha(FICHA_EVA, "x".repeat(501))).toEqual({ resultado: "texto_no_valido" });
    await admin();
    expect(await q(`select 1 from public.chat_ficha_mensajes`)).toEqual([]);
  });

  it("guarda la pregunta, da el historial corto (solo de SU ficha) y las que le quedan de 10", async () => {
    const r1 = await preguntarPorFicha(FICHA_EVA, "  ¿Dónde está la salida?  ");
    expect(r1).toMatchObject({ resultado: "ok", restantes: 9, historial: [], informe_id: INF_EVA });
    expect(await responderPorFicha(r1.pregunta_id as string)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await responderPorFicha(r1.pregunta_id as string)).toBeNull();
    const r2 = await preguntarPorFicha(FICHA_EVA, "¿Y la consigna?");
    expect(r2).toMatchObject({ resultado: "ok", restantes: 8 });
    expect(r2.historial).toEqual([
      { rol: "persona", texto: "¿Dónde está la salida?" },
      { rol: "asistente", texto: "La salida está en la plaza." },
    ]);
    expect((await preguntarPorFicha(FICHA_LUIS, "¿hoteles?")).historial).toEqual([]);

    await como(null, "anon");
    const [h] = await q<{ r: Array<{ rol: string; texto: string }> }>(`select public.chat_ficha_historial($1, $2) as r`, [S_PREP, FICHA_EVA]);
    expect(h!.r.map((m) => m.rol)).toEqual(["persona", "asistente", "persona"]);
    expect((await q<{ r: unknown }>(`select public.chat_ficha_historial($1, $2) as r`, [S_PREP, "0".repeat(64)]))[0]!.r).toBeNull();
  });

  it("EL TOPE por petición: 10 en 24 h (ventana móvil), con «vuelve a»", async () => {
    await admin();
    await q(
      `insert into public.chat_ficha_mensajes (peticion_id, informe_id, rol, texto, created_at)
       select $1, $2, 'persona', 'vieja ' || g, now() - interval '23 hours' - (g || ' seconds')::interval from generate_series(1, 8) g`,
      [PET_EVA, INF_EVA],
    );
    const r = await preguntarPorFicha(FICHA_EVA, "¿una más?");
    expect(r.resultado).toBe("tope");
    const vuelve = new Date(r.vuelve_a as string).getTime();
    expect(vuelve).toBeGreaterThan(Date.now() + 50 * 60_000);
    expect(vuelve).toBeLessThan(Date.now() + 61 * 60_000);
    // La de Luis sigue: el tope es de cada petición.
    expect((await preguntarPorFicha(FICHA_LUIS, "¿farmacias?")).resultado).toBe("ok");
  });

  it("EL TOPE GLOBAL del día, para todas las fichas a la vez", async () => {
    await admin();
    const hechas = (await q<{ n: number }>(`select count(*)::int as n from public.chat_ficha_mensajes where rol = 'persona' and created_at > now() - interval '24 hours'`))[0]!.n;
    await parametro("max_chat_ficha_global_dia", hechas);
    expect(await preguntarPorFicha(FICHA_LUIS, "¿parking?")).toEqual({ resultado: "tope_global" });
    await parametro("max_chat_ficha_global_dia", 200);
  });

  it("EL TOPE DE GASTO del día (la suma de coste_usd de las respuestas)", async () => {
    const r = await preguntarPorFicha(FICHA_LUIS, "¿supermercados?");
    expect(await responderPorFicha(r.pregunta_id as string, 2.5)).not.toBeNull();
    expect(await preguntarPorFicha(FICHA_LUIS, "¿y fuentes?")).toEqual({ resultado: "tope_global" });
  });

  it("la forma: una pregunta no lleva coste ni más de 500; una respuesta contesta a algo", async () => {
    await admin();
    expect(
      await falla(`insert into public.chat_ficha_mensajes (peticion_id, informe_id, rol, texto, coste_usd) values ($1, $2, 'persona', 'x', 0.1)`, [PET_EVA, INF_EVA]),
    ).toMatch(/chat_ficha_mensajes_forma/);
    expect(await falla(`insert into public.chat_ficha_mensajes (peticion_id, informe_id, rol, texto) values ($1, $2, 'asistente', 'x')`, [PET_EVA, INF_EVA])).toMatch(
      /chat_ficha_mensajes_forma/,
    );
  });

  it("se va con su petición (cascada: la purga de la petición se lleva la conversación)", async () => {
    await admin();
    await q(`delete from public.peticiones_informe where id = $1`, [PET_LUIS]);
    expect(await q(`select 1 from public.chat_ficha_mensajes where peticion_id = $1`, [PET_LUIS])).toEqual([]);
  });

  it("la copia de docs/entregables (29) es idéntica", () => {
    expect(readFileSync(path.join(ENTREGABLES, "29-chat-por-ficha.sql"), "utf8")).toBe(FICHA_MIG);
  });
});
