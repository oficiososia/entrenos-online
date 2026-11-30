// @vitest-environment node
/**
 * LA 42 (20261130110000_generacion_colgada.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 36 y la 39 (30-nov, la v4 de Carla):
 *   1. `informe_version_dar_por_fallida`: solo el entrenador del informe, solo
 *      una `generando` de más de N minutos (N ≥ 5), la pasa a `error`
 *      («abandonada») y suelta `version_borrador`; después se abre otra;
 *   2. `informe_respuestas_nuevas` («Nueva versión»): las respuestas pasan a
 *      ser la petición, sin tocar lo entregado; con un borrador abierto, no;
 *      la guía sin respuestas; de otro entrenador, no;
 *   3. `private.informes_versiones_colgadas`: en seco solo lista; marcando,
 *      las pasa a `error`; nadie con sesión la ejecuta;
 *   4. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 *
 * El esquema mínimo y `Base`, los de migracion-d7-revisar.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

import { MINUTOS_PARA_DAR_POR_PERDIDA } from "./motor/ciclo";
import { bytesComoLaBase, RPC_MOTOR } from "./motor/servidor";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));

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
  "20261129150000_d7_revisar.sql",
];
const LA_42 = "20261130110000_generacion_colgada.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(3);
const U_ANA = u(11);
const A_ANA = u(21);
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
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false);
`;

class Base {
  constructor(readonly db: PGlite) {}
  async sql<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
    return (await this.db.query<T>(sql, params)).rows;
  }
  async falla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
    try {
      await this.sql(uid, sql, params);
    } catch (e) {
      return (e as Error).message;
    }
    return "NO FALLÓ";
  }
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<T>(sql, params)).rows;
  }
  async uno<T>(uid: string, sql: string, params: unknown[] = []): Promise<T> {
    const [f] = await this.sql<{ r: T }>(uid, sql, params);
    return f!.r;
  }
  version = async (id: string, n: number) =>
    (await this.admin<{ estado: string; error_mensaje: string | null }>(`select estado, error_mensaje from public.informes_carrera_versiones where informe_id = $1 and n = $2`, [id, n]))[0]!;
  expediente = async (id: string) =>
    (await this.admin<{ version_borrador: number | null; solicitud: unknown; estado: string; origen: string }>(`select version_borrador, solicitud, estado, origen from public.informes_carrera where id = $1`, [id]))[0]!;
  /** Hace que la versión lleve `minutos` generando (el disparador deja tocar una que aún genera). */
  atrasar = (id: string, n: number, minutos: number) =>
    this.admin(`update public.informes_carrera_versiones set creada_at = now() - make_interval(mins => $3) where informe_id = $1 and n = $2`, [id, n, minutos]);
}

const LANZAR = `select public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, $3) as r`;
const ABRIR = `select public.${RPC_MOTOR.abrir}($1, $2, null) as r`;
const FALLIDA = `select public.${RPC_MOTOR.darPorFallida}($1, $2, $3) as r`;
const NUEVAS = `select public.${RPC_MOTOR.respuestasNuevas}($1, $2::jsonb) as r`;

let b: Base;
let ANA: string;
let GUIA: string;

beforeAll(async () => {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_42));
  await db.exec(leer(LA_42));
  b = new Base(db);
  await b.admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  await b.sql(COACH, `select public.encargo_aceptar($1, $2)`, [VERSION_ENCARGO, textoDelEncargo()]);
  ANA = await b.uno<string>(COACH, LANZAR, [JSON.stringify({ tipo: "atleta", athlete_id: A_ANA }), CAT, true]);
  GUIA = await b.uno<string>(COACH, LANZAR, [JSON.stringify({ tipo: "guia" }), CAT, null]);
}, 60_000);

describe("1 · dar por fallida una versión colgada", () => {
  it("la app y la base usan el mismo umbral (10 ≥ el mínimo de la base, 5)", () => {
    expect(MINUTOS_PARA_DAR_POR_PERDIDA).toBeGreaterThanOrEqual(5);
  });

  it("recién abierta, no (aún puede acabar); con menos de 5 minutos de umbral, tampoco", async () => {
    const n = await b.uno<number>(COACH, ABRIR, [ANA, "solicitud"]);
    expect(n).toBe(1);
    expect(await b.uno<boolean>(COACH, FALLIDA, [ANA, 1, 10])).toBe(false);
    expect(await b.falla(COACH, FALLIDA, [ANA, 1, 4])).toMatch(/informe_version_dar_por_fallida: valor_no_valido/);
    expect((await b.version(ANA, 1)).estado).toBe("generando");
    // Y `abrir` no deja otra mientras tanto (antes de los 15 minutos).
    expect(await b.falla(COACH, ABRIR, [ANA, "regenerar"])).toMatch(/ya_generando/);
  });

  it("de otro entrenador o sin sesión, no", async () => {
    await b.atrasar(ANA, 1, 12);
    expect(await b.falla(OTRO, FALLIDA, [ANA, 1, 10])).toMatch(/informe_version_dar_por_fallida: no_es_tuyo/);
    expect(await b.falla(null, FALLIDA, [ANA, 1, 10])).toMatch(/permission denied/);
  });

  it("con 12 minutos generando: pasa a error («abandonada»), suelta el borrador y deja reintentar", async () => {
    expect(await b.uno<boolean>(COACH, FALLIDA, [ANA, 1, 10])).toBe(true);
    expect(await b.version(ANA, 1)).toEqual({ estado: "error", error_mensaje: "abandonada" });
    expect((await b.expediente(ANA)).version_borrador).toBeNull();
    // Otra vez: ya no está generando.
    expect(await b.uno<boolean>(COACH, FALLIDA, [ANA, 1, 10])).toBe(false);
    // Reintentar = abrir la siguiente: la fallida queda sustituida.
    expect(await b.uno<number>(COACH, ABRIR, [ANA, "solicitud"])).toBe(2);
    expect((await b.version(ANA, 1)).estado).toBe("sustituida");
  });
});

describe("2 · «Nueva versión»: las respuestas de la siguiente", () => {
  it("con una versión abierta, no", async () => {
    expect((await b.expediente(ANA)).version_borrador).toBe(2);
    expect(await b.falla(COACH, NUEVAS, [ANA, JSON.stringify({ objetivo: "terminar" })])).toMatch(/informe_respuestas_nuevas: hay_borrador/);
    await b.atrasar(ANA, 2, 30);
    expect(await b.uno<boolean>(COACH, FALLIDA, [ANA, 2, 10])).toBe(true);
  });

  it("sin nada abierto: la petición pasa a ser esas respuestas; ni el origen ni el estado cambian", async () => {
    const antes = await b.expediente(ANA);
    await b.sql(COACH, NUEVAS, [ANA, JSON.stringify({ objetivo: "mejorar", tiempo_objetivo_min: 210 })]);
    const despues = await b.expediente(ANA);
    expect(despues.solicitud).toEqual({ objetivo: "mejorar", tiempo_objetivo_min: 210 });
    expect(despues.origen).toBe(antes.origen);
    expect(despues.estado).toBe(antes.estado);
  });

  it("respuestas que no valen, de otro entrenador o una guía con respuestas: no", async () => {
    expect(await b.falla(COACH, NUEVAS, [ANA, JSON.stringify({ peso: 70 })])).toMatch(/respuestas_no_validas/);
    expect(await b.falla(OTRO, NUEVAS, [ANA, JSON.stringify({ objetivo: "terminar" })])).toMatch(/informe_respuestas_nuevas: no_es_tuyo/);
    expect(await b.falla(COACH, NUEVAS, [GUIA, JSON.stringify({ objetivo: "terminar" })])).toMatch(/respuestas_no_validas/);
    await b.sql(COACH, NUEVAS, [GUIA, "{}"]);
  });
});

describe("3 · las colgadas, para el dueño", () => {
  it("en seco solo lista; marcando, las pasa a error; con un informe, solo las suyas", async () => {
    const n = await b.uno<number>(COACH, ABRIR, [ANA, "solicitud"]);
    await b.atrasar(ANA, n, 25);
    const seco = await b.admin<{ informe_id: string; n: number; minutos: number; marcada: boolean }>(`select * from private.informes_versiones_colgadas(10, true, $1)`, [ANA]);
    expect(seco).toEqual([expect.objectContaining({ informe_id: ANA, n, marcada: false })]);
    expect(seco[0]!.minutos).toBeGreaterThanOrEqual(24);
    expect((await b.version(ANA, n)).estado).toBe("generando");
    expect(await b.admin(`select * from private.informes_versiones_colgadas(10, true, $1)`, [GUIA])).toEqual([]);
    const hecho = await b.admin<{ marcada: boolean }>(`select * from private.informes_versiones_colgadas(10, false, $1)`, [ANA]);
    expect(hecho.map((x) => x.marcada)).toEqual([true]);
    expect(await b.version(ANA, n)).toEqual({ estado: "error", error_mensaje: "abandonada" });
    expect((await b.expediente(ANA)).version_borrador).toBeNull();
  });

  it("nadie con sesión la ejecuta; menos de 5 minutos, no", async () => {
    expect(await b.falla(COACH, `select * from private.informes_versiones_colgadas(10, true, null)`)).toMatch(/permission denied/);
    expect(await b.falla(null, `select * from private.informes_versiones_colgadas(10, true, null)`)).toMatch(/permission denied/);
    await expect(b.admin(`select * from private.informes_versiones_colgadas(1, true, null)`)).rejects.toThrow(/valor_no_valido/);
  });
});

describe("4 · la copia del entregable", () => {
  it("42-generacion-colgada.sql es idéntica a la migración y no borra ni altera tablas", () => {
    const sql = leer(LA_42);
    expect(readFileSync(path.join(ENTREGABLES, "42-generacion-colgada.sql"), "utf8")).toBe(sql);
    const sinComentarios = sql.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b|\bdelete\s+from\b|\balter\s+table\b|\btruncate\b/i);
  });
});

describe("5 · lo que mide el servidor antes de la IA = lo que mide el CHECK", () => {
  const MUESTRAS: unknown[] = [
    { a: 1, b: [1, 2, { c: null }], d: "ñandú «comillas» \"dobles\" \\ y \n salto \t", e: true, f: [], g: {} },
    { plan: { tomas: [{ km: 12.5, producto: "Maurten · Gel 100", g: 25 }, { km: 21.1, producto: "Crown · cola", g: 40 }] }, avisos: ["calor_previsto"], n: -0.25 },
    [{ "clave con espacios": "😀 emoji", x: 1e-7 }],
  ];
  it.each(MUESTRAS.map((m, i) => [i, m]))("muestra %i", async (_i, m) => {
    const [r] = await b.admin<{ b: number }>(`select octet_length($1::jsonb::text) as b`, [JSON.stringify(m)]);
    expect(bytesComoLaBase(m)).toBe(r!.b);
  });
});
