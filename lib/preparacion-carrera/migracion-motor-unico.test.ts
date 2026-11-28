// @vitest-environment node
/**
 * Las dos migraciones del MOTOR ÚNICO de «Preparar carrera»
 * (20261128160000_motor_unico.sql, la que entra por el MCP, y
 * 20261128170000_motor_unico_a_mano.sql, la que pega el dueño) ejecutadas DE
 * VERDAD sobre PGlite, encima de la 24-29 (las de antes, en su orden). Fija
 * (docs/specs/preparar-carrera/MOTOR-UNICO.md §3, §4.7 y D1, D6, D11, D12):
 *   · el atleta pide sin generar y no ve ninguna versión; un entrenador no ve
 *     las de otro; `anon`, nada; nadie escribe con sesión;
 *   · `informe_version_guardar` escribe la versión, nunca la fila;
 *   · APROBAR NO ENSEÑA NADA: la fila (lo que ve la persona) solo cambia al
 *     ENTREGAR; `entregas_n` cuenta las versiones distintas entregadas;
 *   · aprobar con un `n` viejo no escribe; una enmienda en conflicto bloquea;
 *   · una ruta de enmienda mala da error; el contenido de una versión no cambia;
 *   · la D-7: la lista del cron, la versión de D-7 y el visto bueno previo
 *     (que falla con d7_modo = revisar);
 *   · rechazar con un motivo corto validado;
 *   · la guía y el externo: sin la 30b, «falta_a_mano»; con ella, salen;
 *   · la cascada lo borra todo y la purga cubre la guía;
 *   · las dos RPC viejas lanzan «retirada»;
 *   · pegarlas dos veces no rompe nada y las copias de docs/entregables son idénticas.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const leer = (f: string) => readFileSync(path.join(DIR, f), "utf8");
const ANTERIORES = [
  "20261127100000_preparar_carrera.sql",
  "20261127110000_preparar_carrera_a_mano.sql",
  "20261128100000_entorno_y_logistica.sql",
  "20261128120000_chat_carrera.sql",
  "20261128130000_chat_carrera_a_mano.sql",
  "20261128140000_seguridad_formulario.sql",
  "20261128150000_chat_por_ficha.sql",
].map(leer);
const MOTOR = leer("20261128160000_motor_unico.sql");
const A_MANO = leer("20261128170000_motor_unico_a_mano.sql");
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH_2 = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const CAT = u(31);
const CAT_2 = u(32);
const S_PREP = "s3creto-preparar";
const S_RGPD = "s3creto-rgpd";
const HASH = "ab".repeat(32);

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
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH_2}', '${U_BEA}');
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
/** Una RPC con la sesión de `uid` (null = anon); devuelve el valor. */
async function rpc<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await como(uid, uid ? "authenticated" : "anon");
  return (await q<{ r: T }>(`select ${sql} as r`, params))[0]!.r;
}
async function rpcFalla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
  await como(uid, uid ? "authenticated" : "anon");
  return falla(`select ${sql}`, params);
}

const SECCIONES = (texto: string) => [{ clave: "resumen", titulo: "Resumen", texto, fuentes: [], origen: "ia" }];
const contenido = (texto: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    estado: "borrador",
    entradas: { respuestas: { objetivo: "terminar" } },
    entradas_ia: { respuestas: { objetivo: "terminar" } },
    cifras: { hidratos_g_h: [60, 90] },
    secciones: SECCIONES(texto),
    reglas_version: "r1",
    motor_version: "m1",
    clima_origen: "tipico",
    ...extra,
  });
const final = (texto: string, clima = "tipico") =>
  JSON.stringify({
    entradas: { respuestas: { objetivo: "terminar" } },
    entradas_ia: { respuestas: { objetivo: "terminar" } },
    cifras: { hidratos_g_h: [60, 90] },
    secciones: SECCIONES(texto),
    cambios: null,
    reglas_version: "r1",
    clima_origen: clima,
    modelo: null,
    coste_usd: null,
  });

const abrir = (uid: string | null, id: string, motivo: string, secreto: string | null = null) =>
  rpc<number>(uid, `public.informe_version_abrir($1, $2, $3)`, [id, motivo, secreto]);
const guardar = (uid: string | null, id: string, n: number, c: string, secreto: string | null = null) =>
  rpc<number>(uid, `public.informe_version_guardar($1, $2, $3, $4::jsonb)`, [secreto, id, n, c]);
const aprobar = (uid: string, id: string, n: number, f: string, modo: string | null = null) =>
  rpc<number>(uid, `public.informe_aprobar($1, $2, $3::jsonb, $4, $5)`, [id, n, f, HASH, modo]);
const entregar = (uid: string | null, id: string, n: number, canal: string, resultado = "ok", secreto: string | null = null) =>
  rpc<string>(uid, `public.informe_entregar($1, $2, $3, $4, $5)`, [secreto, id, n, canal, resultado]);
const fila = async (id: string) => {
  await admin();
  return (
    await q<Record<string, unknown>>(
      `select estado, version, entregas_n, secciones, cifras, d7_modo, d7_autorizado_por, version_borrador, rechazo_motivo,
              regenerar_at = ((fecha_carrera - 7)::timestamp at time zone 'UTC') + interval '5 hours' as d7_a_su_hora,
              regenerar_at is null as sin_d7, notificado_at is not null as notificado, tipo, etiqueta, adulto, origen, coach_id
         from public.informes_carrera where id = $1`,
      [id],
    )
  )[0]!;
};
const version = async (id: string, n: number) => {
  await admin();
  return (await q<Record<string, unknown>>(`select * from public.informes_carrera_versiones where informe_id = $1 and n = $2`, [id, n]))[0]!;
};

let INF_ANA = "";
let INF_BEA = "";
let ENMIENDA = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of ANTERIORES) await db.exec(m);
  // Pegarla dos veces.
  await db.exec(MOTOR);
  await db.exec(MOTOR);
  await db.exec(`
    insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible) values
      ('${CAT}', 'maraton-sevilla', 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true),
      ('${CAT_2}', 'media-valencia', 2027, 'Media de Valencia', 'run', 'half_marathon', current_date + 90, 'confirmada_oficial', true);
  `);
});

describe("el atleta pide (Nexo): sin generar", () => {
  it("crea el expediente solicitado, sin nada aprobado, de su entrenador", async () => {
    INF_ANA = await rpc<string>(U_ANA, `public.informe_carrera_solicitar($1, $2, null, $3::jsonb)`, [
      A_ANA,
      CAT,
      JSON.stringify({ objetivo: "terminar" }),
    ]);
    expect(await fila(INF_ANA)).toMatchObject({ estado: "pendiente", origen: "nexo", coach_id: COACH, entregas_n: 0, cifras: null, secciones: null });
    // Pedir otra vez la misma carrera: el mismo expediente.
    expect(await rpc(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{}'::jsonb)`, [A_ANA, CAT])).toBe(INF_ANA);
  });

  it("no la ficha de otro, ni respuestas fuera de los tramos", async () => {
    expect(await rpcFalla(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{}'::jsonb)`, [A_BEA, CAT])).toMatch(/no_es_tu_ficha/);
    expect(await rpcFalla(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{"peso_kg": 70}'::jsonb)`, [A_ANA, CAT])).toMatch(
      /respuestas_no_validas/,
    );
  });

  it("las dos RPC viejas lanzan «retirada»", async () => {
    expect(await rpcFalla(U_ANA, `public.informe_carrera_pedir($1, $2, null, '{}'::jsonb)`, [A_ANA, CAT])).toMatch(/retirada/);
    expect(await rpcFalla(null, `public.informe_carrera_guardar($1, $2, 1, false, '{"estado":"listo"}'::jsonb)`, [S_PREP, INF_ANA])).toMatch(/retirada/);
  });
});

describe("el ciclo: generar → revisar → aprobar → ENTREGAR", () => {
  it("abrir y guardar escriben la VERSIÓN, nunca la fila", async () => {
    expect(await abrir(COACH, INF_ANA, "solicitud")).toBe(1);
    expect(await guardar(COACH, INF_ANA, 1, contenido("Hola"))).toBe(1);
    expect(await fila(INF_ANA)).toMatchObject({ estado: "pendiente", cifras: null, secciones: null, version_borrador: 1 });
    expect(await version(INF_ANA, 1)).toMatchObject({ estado: "borrador", motivo: "solicitud", creada_por: COACH });
  });

  it("el atleta no ve ninguna versión; otro entrenador tampoco, ni puede tocarla; anon, nada", async () => {
    await como(U_ANA);
    expect(await q(`select 1 from public.informes_carrera_versiones`)).toEqual([]);
    await como(COACH_2);
    expect(await q(`select 1 from public.informes_carrera_versiones`)).toEqual([]);
    expect(await q(`select 1 from public.informes_carrera where id = $1`, [INF_ANA])).toEqual([]);
    expect(await rpcFalla(COACH_2, `public.informe_version_tomar($1, 1)`, [INF_ANA])).toMatch(/no_es_tuyo/);
    expect(await rpcFalla(COACH_2, `public.informe_version_abrir($1, 'regenerar')`, [INF_ANA])).toMatch(/no_es_tuyo/);
    expect(await rpcFalla(U_ANA, `public.informe_version_guardar(null, $1, 1, '{"estado":"borrador"}'::jsonb)`, [INF_ANA])).toMatch(/no_es_tuyo/);
    await como(COACH);
    expect(await q(`select n from public.informes_carrera_versiones`)).toEqual([{ n: 1 }]);
    await como(null, "anon");
    expect(await falla(`select 1 from public.informes_carrera_versiones`)).toMatch(/permission denied/);
    expect(await falla(`select 1 from public.informes_carrera_enmiendas`)).toMatch(/permission denied/);
    expect(await falla(`select 1 from public.informes_carrera_entregas`)).toMatch(/permission denied/);
  });

  it("nadie escribe con sesión en las tablas nuevas", async () => {
    await como(COACH);
    expect(await falla(`update public.informes_carrera_versiones set estado = 'aprobada'`)).toMatch(/permission denied/);
    expect(await falla(`insert into public.informes_carrera_entregas (informe_id, version_n, canal, resultado) values ($1, 1, 'pdf', 'ok')`, [INF_ANA])).toMatch(
      /permission denied/,
    );
    expect(await falla(`update public.informes_carrera set estado = 'listo' where id = $1`, [INF_ANA])).toMatch(/permission denied/);
  });

  it("tomar: en revisión con su cerrojo", async () => {
    expect(await rpc(COACH, `public.informe_version_tomar($1, 1)`, [INF_ANA])).toMatchObject({ n: 1, estado: "en_revision", mia: true, tomada_por: COACH });
  });

  it("una ruta de enmienda mala da error; una buena guarda «antes» y deja una vigente por ruta", async () => {
    const enm = (ruta: string, despues: unknown) =>
      rpc<string>(COACH, `public.informe_enmendar($1, 1, $2, $3::jsonb, null)`, [INF_ANA, ruta, JSON.stringify(despues)]);
    for (const ruta of ["texto", "otra.cosa", "texto.Resumen", "texto.; drop", "parametro.R1.techo"]) {
      expect(await rpcFalla(COACH, `public.informe_enmendar($1, 1, $2, '"x"'::jsonb, null)`, [INF_ANA, ruta])).toMatch(/ruta_no_valida/);
    }
    await admin();
    expect(
      await falla(`insert into public.informes_carrera_enmiendas (informe_id, version_n, ruta, despues, autor) values ($1, 1, 'nada.x', '1', $2)`, [INF_ANA, COACH]),
    ).toMatch(/check/);
    expect(await rpcFalla(COACH, `public.informe_enmendar($1, 1, 'ocultar.recorrido', '"si"'::jsonb, null)`, [INF_ANA])).toMatch(/valor_no_valido/);
    expect(await rpcFalla(COACH, `public.informe_enmendar($1, 1, 'respuesta.peso_kg', '70'::jsonb, null)`, [INF_ANA])).toMatch(/valor_no_valido/);
    expect(await rpcFalla(COACH, `public.informe_enmendar($1, 1, 'texto.resumen', $2::jsonb, null)`, [INF_ANA, JSON.stringify("x".repeat(1201))])).toMatch(
      /valor_no_valido/,
    );

    await enm("texto.resumen", "Primer intento");
    ENMIENDA = await enm("texto.resumen", "Hola, Ana");
    await enm("respuesta.objetivo", "mejorar");
    await admin();
    const filas = await q<{ ruta: string; antes: unknown; despues: unknown; vigente: boolean }>(
      `select ruta, antes, despues, retirada_at is null as vigente from public.informes_carrera_enmiendas where informe_id = $1 order by creada_at, id`,
      [INF_ANA],
    );
    expect(filas).toEqual([
      { ruta: "texto.resumen", antes: "Hola", despues: "Primer intento", vigente: false },
      { ruta: "texto.resumen", antes: "Primer intento", despues: "Hola, Ana", vigente: true },
      { ruta: "respuesta.objetivo", antes: "terminar", despues: "mejorar", vigente: true },
    ]);
    // Solo se añade.
    expect(await falla(`update public.informes_carrera_enmiendas set despues = '"otro"' where id = $1`, [ENMIENDA])).toMatch(/solo_se_anade/);
  });

  it("el contenido de una versión no cambia fuera de «generando»", async () => {
    await admin();
    expect(await falla(`update public.informes_carrera_versiones set secciones = '[]' where informe_id = $1 and n = 1`, [INF_ANA])).toMatch(/contenido_inmutable/);
    expect(await falla(`update public.informes_carrera_versiones set estado = 'generando' where informe_id = $1 and n = 1`, [INF_ANA])).toMatch(/transicion_no_valida/);
  });

  it("aprobar con un n viejo (o que no existe) no escribe", async () => {
    expect(await rpcFalla(COACH, `public.informe_aprobar($1, 7, $2::jsonb, $3, null)`, [INF_ANA, final("x"), HASH])).toMatch(/version_vieja/);
    expect(await rpcFalla(COACH, `public.informe_aprobar($1, 1, $2::jsonb, 'nohash', null)`, [INF_ANA, final("x")])).toMatch(/hash_no_valido/);
    expect(await rpcFalla(COACH_2, `public.informe_aprobar($1, 1, $2::jsonb, $3, null)`, [INF_ANA, final("x"), HASH])).toMatch(/no_es_tuyo/);
    expect(await version(INF_ANA, 1)).toMatchObject({ estado: "en_revision", aprobada_at: null, final: null });
  });

  it("APROBAR NO ENSEÑA NADA: la fila sigue igual hasta entregar", async () => {
    expect(await aprobar(COACH, INF_ANA, 1, final("Hola, Ana"))).toBe(1);
    // D1: sin elegir modo, la D-7 sale sola si no cambia nada.
    expect(await fila(INF_ANA)).toMatchObject({
      estado: "pendiente",
      secciones: null,
      entregas_n: 0,
      version_borrador: null,
      d7_modo: "sola_si_no_cambia",
      d7_autorizado_por: COACH,
    });
    expect(await version(INF_ANA, 1)).toMatchObject({ estado: "aprobada", aprobacion: "manual", aprobada_por: COACH, final_hash: HASH });
    await como(U_ANA);
    expect(await q(`select estado, secciones from public.informes_carrera where id = $1`, [INF_ANA])).toEqual([{ estado: "pendiente", secciones: null }]);
    // Aprobar dos veces la misma: ya no está abierta.
    expect(await rpcFalla(COACH, `public.informe_aprobar($1, 1, $2::jsonb, $3, null)`, [INF_ANA, final("x"), HASH])).toMatch(/version_vieja/);
  });

  it("entregar por Nexo la pasa a la fila; por correo no se puede a un atleta", async () => {
    expect(await rpcFalla(COACH, `public.informe_entregar(null, $1, 1, 'correo', 'ok')`, [INF_ANA])).toMatch(/canal_no_disponible/);
    expect(await entregar(COACH, INF_ANA, 1, "nexo")).toMatch(/^[0-9a-f-]{36}$/);
    expect(await fila(INF_ANA)).toMatchObject({
      estado: "listo",
      version: 1,
      entregas_n: 1,
      secciones: SECCIONES("Hola, Ana"),
      d7_a_su_hora: true,
      notificado: true,
    });
    expect(await version(INF_ANA, 1)).toMatchObject({ estado: "entregada" });
    await como(U_ANA);
    expect(await q(`select estado, version from public.informes_carrera where id = $1`, [INF_ANA])).toEqual([{ estado: "listo", version: 1 }]);
    // Otro canal de la misma versión: otra entrega, no otra versión entregada.
    await entregar(COACH, INF_ANA, 1, "pdf");
    expect((await fila(INF_ANA)).entregas_n).toBe(1);
    await como(COACH);
    expect(await q(`select canal, resultado, por from public.informes_carrera_entregas where informe_id = $1 order by at, id`, [INF_ANA])).toEqual([
      { canal: "nexo", resultado: "ok", por: COACH },
      { canal: "pdf", resultado: "ok", por: COACH },
    ]);
  });

  it("D6: la versión nueva aprobada no se ve hasta entregarla; entonces sube entregas_n", async () => {
    // El atleta vuelve a pedir: lo entregado sigue a la vista.
    await rpc(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{"objetivo":"mejorar"}'::jsonb)`, [A_ANA, CAT]);
    expect(await fila(INF_ANA)).toMatchObject({ estado: "listo", version: 1 });
    expect(await abrir(COACH, INF_ANA, "regenerar")).toBe(2);
    expect(await version(INF_ANA, 2)).toMatchObject({ basada_en: 1, estado: "generando" });
    await guardar(COACH, INF_ANA, 2, contenido("Versión dos"));
    await aprobar(COACH, INF_ANA, 2, final("Versión dos"), "revisar");
    await como(U_ANA);
    expect(await q(`select version, secciones from public.informes_carrera where id = $1`, [INF_ANA])).toEqual([{ version: 1, secciones: SECCIONES("Hola, Ana") }]);
    expect((await version(INF_ANA, 1)).estado).toBe("entregada");

    // El push no llegó (sin suscripción): por Nexo pasa igual a la fila, sin marcar el aviso.
    await entregar(COACH, INF_ANA, 2, "nexo", "sin_suscripcion");
    expect(await fila(INF_ANA)).toMatchObject({ version: 2, entregas_n: 2, secciones: SECCIONES("Versión dos"), d7_modo: "revisar", d7_autorizado_por: null, notificado: false });
    expect((await version(INF_ANA, 1)).estado).toBe("sustituida");
    expect((await version(INF_ANA, 2)).estado).toBe("entregada");
  });

  it("una enmienda en conflicto bloquea aprobar; «Mantener» = enmendar otra vez", async () => {
    const n = await abrir(COACH, INF_ANA, "regenerar");
    await guardar(COACH, INF_ANA, n, contenido("Tres"), null);
    // El servidor marca conflictos al guardar (arrastre).
    await abrir(COACH, INF_ANA, "regenerar"); // sustituye a la n
    expect((await version(INF_ANA, n)).estado).toBe("sustituida");
    const m = n + 1;
    await guardar(COACH, INF_ANA, m, contenido("Cuatro", { conflictos: [ENMIENDA] }));
    await admin();
    expect((await q<{ c: number }>(`select conflicto_en as c from public.informes_carrera_enmiendas where id = $1`, [ENMIENDA]))[0]!.c).toBe(m);
    expect(await rpcFalla(COACH, `public.informe_aprobar($1, $2, $3::jsonb, $4, null)`, [INF_ANA, m, final("Cuatro"), HASH])).toMatch(/hay_conflictos/);
    await rpc(COACH, `public.informe_enmendar($1, $2, 'texto.resumen', '"Hola, Ana (de nuevo)"'::jsonb, 'mantener')`, [INF_ANA, m]);
    expect(await aprobar(COACH, INF_ANA, m, final("Cuatro"), "sola_si_no_cambia")).toBe(m);
    await entregar(COACH, INF_ANA, m, "nexo");
    expect(await fila(INF_ANA)).toMatchObject({ version: m, entregas_n: 3, d7_modo: "sola_si_no_cambia", d7_autorizado_por: COACH });
  });

  it("lo que ve la IA no admite identidad, tampoco en la versión", async () => {
    const n = await abrir(COACH, INF_ANA, "regenerar");
    expect(await rpcFalla(COACH, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [INF_ANA, n, contenido("x", { entradas_ia: { a: { athlete_id: A_ANA } } })])).toMatch(
      /check/,
    );
    expect(await rpc(COACH, `public.informe_version_descartar($1, $2)`, [INF_ANA, n])).toBe(true);
    expect(await version(INF_ANA, n)).toMatchObject({ estado: "descartada", descartada_por: COACH });
    expect((await fila(INF_ANA)).version_borrador).toBeNull();
  });
});

describe("la D-7", () => {
  it("la lista del cron, la versión de D-7 y el visto bueno previo (aprueba y entrega)", async () => {
    await admin();
    const lista = await rpc<Array<{ id: string; version: number }>>(null, `(select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.informes_carrera_para_regenerar($1, now() + interval '400 days', 50) r)`, [S_PREP]);
    const antes = (await fila(INF_ANA)).version as number;
    expect(lista.map((r) => [r.id, r.version])).toEqual([[INF_ANA, antes]]);

    // El entrenador no abre una D-7; el cron, sí (y deja de estar en la lista).
    expect(await rpcFalla(COACH, `public.informe_version_abrir($1, 'd7')`, [INF_ANA])).toMatch(/contenido_no_valido/);
    const n = await abrir(null, INF_ANA, "d7", S_PREP);
    expect(await version(INF_ANA, n)).toMatchObject({ motivo: "d7", creada_por: null });
    expect((await fila(INF_ANA)).sin_d7).toBe(true);
    await guardar(null, INF_ANA, n, contenido("Con la previsión", { clima_origen: "prevision" }), S_PREP);

    expect(await rpcFalla(null, `public.informe_aprobar_previa('malo', $1, $2, $3::jsonb, $4)`, [INF_ANA, n, final("x"), HASH])).toMatch(/secreto/);
    expect(await rpc(null, `public.informe_aprobar_previa($1, $2, $3, $4::jsonb, $5)`, [S_PREP, INF_ANA, n, final("Con la previsión", "prevision"), HASH])).toBe(n);
    expect(await version(INF_ANA, n)).toMatchObject({ estado: "entregada", aprobacion: "previa", aprobada_por: COACH });
    expect(await fila(INF_ANA)).toMatchObject({ estado: "listo", version: n, entregas_n: 4, sin_d7: true, secciones: SECCIONES("Con la previsión") });
    // El cron apunta el aviso de esa misma versión.
    await entregar(null, INF_ANA, n, "nexo", "ok", S_PREP);
    await como(COACH);
    expect((await q(`select por, resultado from public.informes_carrera_entregas where informe_id = $1 order by at desc, id limit 1`, [INF_ANA]))[0]).toEqual({
      por: null,
      resultado: "ok",
    });
    expect((await fila(INF_ANA)).entregas_n).toBe(4);
  });

  it("informe_aprobar_previa falla con d7_modo = revisar (y con una versión que no es de D-7)", async () => {
    INF_BEA = await rpc<string>(COACH_2, `public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, true)`, [JSON.stringify({ tipo: "atleta", athlete_id: A_BEA }), CAT]);
    expect(await fila(INF_BEA)).toMatchObject({ origen: "entrenador", coach_id: COACH_2, adulto: true });
    const n1 = await abrir(COACH_2, INF_BEA, "solicitud");
    await guardar(COACH_2, INF_BEA, n1, contenido("Bea"));
    await aprobar(COACH_2, INF_BEA, n1, final("Bea"), "revisar");
    await entregar(COACH_2, INF_BEA, n1, "nexo");
    const n2 = await abrir(null, INF_BEA, "d7", S_PREP);
    await guardar(null, INF_BEA, n2, contenido("Bea D-7", { clima_origen: "prevision" }), S_PREP);
    expect(await rpcFalla(null, `public.informe_aprobar_previa($1, $2, $3, $4::jsonb, $5)`, [S_PREP, INF_BEA, n2, final("x"), HASH])).toMatch(/modo_no_permite/);
    expect(await fila(INF_BEA)).toMatchObject({ version: n1, entregas_n: 1 });
    // Sin previsión: no hay versión y deja la lista.
    expect(await rpc(null, `public.informe_d7_sin_prevision($1, $2, 'sin_prevision')`, [S_PREP, INF_BEA])).toBe(false);
  });
});

describe("rechazar (D12)", () => {
  let INF = "";
  it("con un motivo corto validado, que ve el atleta; pedir otra vez lo borra", async () => {
    INF = await rpc<string>(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{}'::jsonb)`, [A_ANA, CAT_2]);
    for (const malo of ["", "mira http://x.es", "escríbeme a a@b.es", "llámame al 600 123 456", "dos\nlíneas", "x".repeat(201)]) {
      expect(await rpcFalla(COACH, `public.informe_carrera_rechazar($1, $2)`, [INF, malo])).toMatch(/motivo_no_valido/);
    }
    expect(await rpcFalla(COACH_2, `public.informe_carrera_rechazar($1, 'No')`, [INF])).toMatch(/no_es_tuyo/);
    expect(await rpc(COACH, `public.informe_carrera_rechazar($1, $2)`, [INF, "  No llego a prepararla a tiempo  "])).toBe(true);
    await como(U_ANA);
    expect(await q(`select estado, rechazo_motivo, rechazado_at is not null as r from public.informes_carrera where id = $1`, [INF])).toEqual([
      { estado: "pendiente", rechazo_motivo: "No llego a prepararla a tiempo", r: true },
    ]);
    expect(await rpcFalla(COACH, `public.informe_version_abrir($1, 'solicitud')`, [INF])).toMatch(/rechazado/);
    await rpc(U_ANA, `public.informe_carrera_solicitar($1, $2, null, '{}'::jsonb)`, [A_ANA, CAT_2]);
    expect((await fila(INF)).rechazo_motivo).toBeNull();
  });
});

describe("la guía y el externo", () => {
  it("SIN la 30b: «falta_a_mano»", async () => {
    expect(await rpcFalla(COACH, `public.informe_carrera_lanzar('{"tipo":"guia"}'::jsonb, $1, null, null)`, [CAT])).toMatch(/falta_a_mano/);
    expect(await rpcFalla(COACH, `public.informe_carrera_lanzar('{"tipo":"externo","etiqueta":"Pedro"}'::jsonb, $1, null, false)`, [CAT])).toMatch(/falta_a_mano/);
  });

  describe("CON la 30b (pegada dos veces, y la 30 otra vez encima)", () => {
    let GUIA = "";
    beforeAll(async () => {
      await admin();
      await db.exec(A_MANO);
      await db.exec(A_MANO);
      await db.exec(MOTOR);
    });

    it("lanzar una guía: una por entrenador y carrera, de nadie más; sin D-7 y solo en PDF", async () => {
      GUIA = await rpc<string>(COACH, `public.informe_carrera_lanzar('{"tipo":"guia"}'::jsonb, $1, '{"objetivo":"mejorar"}'::jsonb, true)`, [CAT]);
      expect(await rpc(COACH, `public.informe_carrera_lanzar('{"tipo":"guia"}'::jsonb, $1, null, null)`, [CAT])).toBe(GUIA);
      expect(await fila(GUIA)).toMatchObject({ tipo: "guia", etiqueta: null, adulto: null, coach_id: COACH });
      await como(COACH_2);
      expect(await q(`select 1 from public.informes_carrera where id = $1`, [GUIA])).toEqual([]);
      await como(U_ANA);
      expect(await q(`select 1 from public.informes_carrera where id = $1`, [GUIA])).toEqual([]);

      const n = await abrir(COACH, GUIA, "solicitud");
      await guardar(COACH, GUIA, n, contenido("Guía"));
      await aprobar(COACH, GUIA, n, final("Guía"));
      expect(await rpcFalla(COACH, `public.informe_entregar(null, $1, $2, 'nexo', 'ok')`, [GUIA, n])).toMatch(/canal_no_disponible/);
      await entregar(COACH, GUIA, n, "pdf");
      expect(await fila(GUIA)).toMatchObject({ estado: "listo", d7_modo: "sin_d7", sin_d7: true, entregas_n: 1 });
    });

    it("lanzar un externo con etiqueta (sin correo ni teléfono)", async () => {
      for (const mala of ["pedro@ejemplo.es", "Pedro 600123456", "", "x".repeat(61)]) {
        expect(await rpcFalla(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, null, true)`, [JSON.stringify({ tipo: "externo", etiqueta: mala }), CAT])).toMatch(
          /etiqueta_no_valida/,
        );
      }
      const ext = await rpc<string>(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, '{"objetivo":"terminar"}'::jsonb, true)`, [
        JSON.stringify({ tipo: "externo", etiqueta: "Pedro (WA)" }),
        CAT,
      ]);
      expect(await fila(ext)).toMatchObject({ tipo: "personal", etiqueta: "Pedro (WA)", adulto: true, coach_id: COACH });
      expect(await rpc(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, null, false)`, [JSON.stringify({ tipo: "externo", etiqueta: "Pedro (WA)" }), CAT])).toBe(ext);
      expect(await rpcFalla(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, null, null)`, [JSON.stringify({ tipo: "atleta", athlete_id: A_BEA }), CAT])).toMatch(
        /no_es_tu_atleta/,
      );
      await como(COACH);
      expect(await q(`select etiqueta from public.informes_carrera where id = $1`, [ext])).toEqual([{ etiqueta: "Pedro (WA)" }]);
    });

    it("el CHECK nuevo del destino manda", async () => {
      await admin();
      expect(await falla(`insert into public.informes_carrera (athlete_id, tipo, coach_id) values ($1, 'guia', $2)`, [A_ANA, COACH])).toMatch(/informes_carrera_destino/);
      expect(await falla(`insert into public.informes_carrera (athlete_id, etiqueta, coach_id) values ($1, 'x', $2)`, [A_ANA, COACH])).toMatch(/informes_carrera_destino/);
      expect(await falla(`insert into public.informes_carrera (coach_id) values ($1)`, [COACH])).toMatch(/informes_carrera_destino/);
      expect(await q(`select 1 from pg_constraint where conname = 'informes_carrera_un_dueno'`)).toEqual([]);
    });

    it("la purga cubre la guía (con sus versiones, por cascada)", async () => {
      await admin();
      await q(`update public.informes_carrera set fecha_carrera = current_date - 40 where id = $1`, [GUIA]);
      const r = await rpc<Record<string, number>>(
        null,
        `public.preparar_carrera_purgar($1, now() - interval '3 days', current_date - 30, now() - interval '365 days', now() - interval '365 days', now() - interval '2 days', now() - interval '1100 days')`,
        [S_RGPD],
      );
      expect(r).toMatchObject({ informes_guias: 1, informes_externos: 0, informes_atletas: 0 });
      await admin();
      expect(await q(`select 1 from public.informes_carrera_versiones where informe_id = $1`, [GUIA])).toEqual([]);
    });
  });
});

describe("borrar", () => {
  it("la cascada se lleva versiones, enmiendas y entregas", async () => {
    await admin();
    await q(`delete from public.informes_carrera where id = $1`, [INF_ANA]);
    for (const t of ["informes_carrera_versiones", "informes_carrera_enmiendas", "informes_carrera_entregas"]) {
      expect(await q(`select 1 from public.${t} where informe_id = $1`, [INF_ANA])).toEqual([]);
    }
  });
});

describe("las copias de docs/entregables son idénticas", () => {
  it("30 y 30b", () => {
    expect(readFileSync(path.join(ENTREGABLES, "30-motor-unico.sql"), "utf8")).toBe(MOTOR);
    expect(readFileSync(path.join(ENTREGABLES, "30b-motor-unico-a-mano.sql"), "utf8")).toBe(A_MANO);
  });
});
