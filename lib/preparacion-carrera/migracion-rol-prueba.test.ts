// @vitest-environment node
/**
 * LA 35 (20261129100000_motor_rol_prueba.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 34 en su orden (QA de Competiciones, B1):
 *   1. sin ella, la cuenta de PRUEBA no lanza nada (`no_es_tuyo`): el fallo se ve;
 *   2. con ella, lanza (atleta suyo, externo y guía), abre, guarda, enmienda,
 *      aprueba, entrega y rechaza, y lee sus versiones, enmiendas, entregas y
 *      sus expedientes sin atleta;
 *   3. y NADA del entrenador real: ni lanzar para su atleta, ni abrir su
 *      expediente, ni leer sus filas (ni él las de la de prueba);
 *   4. el atleta (sin perfil) sigue sin poder lanzar; el entrenador real, igual.
 *
 * Esquema mínimo como el de migracion-ciclo-arreglos.test.ts, más
 * `fn_es_entrenador()` tal cual (20261031120000_seguridad_altos.sql).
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
];
const LA_35 = "20261129100000_motor_rol_prueba.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const PRUEBA = u(2);
const U_ANA = u(11);
const A_ANA = u(21); // atleta REAL del entrenador real
const A_CARLA = u(22); // atleta is_test de la cuenta de prueba
const CAT = u(1001);
const HASH = "ab".repeat(32);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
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

grant usage on schema public to anon, authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${PRUEBA}', 'prueba');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false), ('${A_CARLA}', '${PRUEBA}', null, true);
`;

type Seccion = { clave: string; titulo: string; texto: string; fuentes: string[]; origen?: string; visible?: boolean; marcadores?: string[] };
const VERSION = {
  estado: "borrador",
  entradas: { respuestas: { objetivo: "terminar" }, parametros: {} },
  entradas_ia: { respuestas: { objetivo: "terminar" } },
  cifras: { hidratos_g_h: [60, 90] },
  secciones: [{ clave: "resumen", titulo: "Resumen", texto: "Borrador", fuentes: [], origen: "ia", marcadores: [] }] as Seccion[],
  cambios: null,
  reglas_version: "r1",
  motor_version: "m1",
  clima_origen: "tipico",
  modelo: "haiku",
  coste_usd: 0.01,
};
/** Como motor/servidor.ts `aprobar`, con la nota de cabecera delante. */
const FINAL = (nota: string) => ({
  entradas: VERSION.entradas,
  entradas_ia: VERSION.entradas_ia,
  cifras: VERSION.cifras,
  secciones: [
    { clave: "nota", titulo: "Nota de tu entrenador", texto: nota, fuentes: [], visible: true, origen: "entrenador", marcadores: [] },
    ...VERSION.secciones.map((s) => ({ ...s, visible: true })),
  ],
  cambios: null,
  reglas_version: "r1",
  clima_origen: "tipico",
  modelo: "haiku",
  coste_usd: 0.01,
});

class Base {
  constructor(readonly db: PGlite) {}
  async como(uid: string | null) {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  }
  async rpc<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
    await this.como(uid);
    return (await this.db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r;
  }
  async falla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
    try {
      await this.rpc(uid, sql, params);
    } catch (e) {
      return (e as Error).message;
    }
    return "NO FALLÓ";
  }
  /** Cuántas filas ve `uid` de una tabla (por la RLS). */
  async ve(uid: string, tabla: string, donde = "true", params: unknown[] = []): Promise<number> {
    await this.como(uid);
    return Number((await this.db.query<{ n: number }>(`select count(*)::int as n from public.${tabla} where ${donde}`, params)).rows[0]!.n);
  }
  async admin(sql: string, params: unknown[] = []) {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<Record<string, unknown>>(sql, params)).rows;
  }

  lanzarSql = `public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, null)`;
  lanzar = (uid: string, destino: object) => this.rpc<string>(uid, this.lanzarSql, [JSON.stringify(destino), CAT]);
  lanzarFalla = (uid: string | null, destino: object) => this.falla(uid, this.lanzarSql, [JSON.stringify(destino), CAT]);
  abrir = (uid: string, id: string) => this.rpc<number>(uid, `public.informe_version_abrir($1, 'solicitud', null)`, [id]);
  abrirFalla = (uid: string, id: string) => this.falla(uid, `public.informe_version_abrir($1, 'solicitud', null)`, [id]);
  guardar = (uid: string, id: string, n: number) =>
    this.rpc<number>(uid, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [id, n, JSON.stringify(VERSION)]);
  enmendar = (uid: string, id: string, n: number, nota: string) =>
    this.rpc<string>(uid, `public.informe_enmendar($1, $2, 'nota.cabecera', $3::jsonb, null)`, [id, n, JSON.stringify(nota)]);
  aprobar = (uid: string, id: string, n: number, nota: string) =>
    this.rpc<number>(uid, `public.informe_aprobar($1, $2, $3::jsonb, $4, 'sin_d7')`, [id, n, JSON.stringify(FINAL(nota)), HASH]);
  entregar = (uid: string, id: string, n: number) => this.rpc(uid, `public.informe_entregar(null, $1, $2, 'pdf', 'ok')`, [id, n]);
  rechazarFalla = (uid: string, id: string) => this.falla(uid, `public.informe_carrera_rechazar($1, 'Fuera de plazo')`, [id]);

  /** De principio a fin: versión 1 abierta, guardada, con nota, aprobada y entregada. */
  async ciclo(uid: string, id: string) {
    const n = await this.abrir(uid, id);
    await this.guardar(uid, id, n);
    await this.enmendar(uid, id, n, "Sal tranquilo.");
    await this.aprobar(uid, id, n, "Sal tranquilo.");
    await this.entregar(uid, id, n);
    return n;
  }
}

async function montar(conLa35: boolean): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  if (conLa35) {
    // Pegarla dos veces.
    await db.exec(leer(LA_35));
    await db.exec(leer(LA_35));
  }
  const b = new Base(db);
  await b.admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-sevilla', 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  return b;
}

let con: Base;
let sin: Base;

beforeAll(async () => {
  [con, sin] = await Promise.all([montar(true), montar(false)]);
}, 60_000);

describe("1 · sin la 35, la cuenta de prueba no lanza nada", () => {
  it("atleta, externo y guía: no_es_tuyo", async () => {
    for (const d of [{ tipo: "atleta", athlete_id: A_CARLA }, { tipo: "externo", etiqueta: "Pedro" }, { tipo: "guia" }]) {
      expect(await sin.lanzarFalla(PRUEBA, d)).toMatch(/informe_carrera_lanzar: no_es_tuyo/);
    }
  });
});

describe("2 · con la 35, la cuenta de prueba trabaja sobre lo SUYO", () => {
  let carla: string;
  let guia: string;
  let externo: string;

  beforeAll(async () => {
    carla = await con.lanzar(PRUEBA, { tipo: "atleta", athlete_id: A_CARLA });
    guia = await con.lanzar(PRUEBA, { tipo: "guia" });
    externo = await con.lanzar(PRUEBA, { tipo: "externo", etiqueta: "Pedro" });
  });

  it("lanza para su atleta is_test, un externo y la guía (el coach_id es el suyo)", async () => {
    const filas = await con.admin(`select id, coach_id from public.informes_carrera where id = any($1::uuid[])`, [[carla, guia, externo]]);
    expect(filas).toHaveLength(3);
    for (const f of filas) expect(f.coach_id).toBe(PRUEBA);
  });

  it("abre, guarda, enmienda, aprueba y entrega su informe", async () => {
    const n = await con.ciclo(PRUEBA, carla);
    const [v] = await con.admin(`select estado from public.informes_carrera_versiones where informe_id = $1 and n = $2`, [carla, n]);
    expect(v!.estado).toBe("entregada");
    const [f] = await con.admin(`select estado, version from public.informes_carrera where id = $1`, [carla]);
    expect(f).toMatchObject({ estado: "listo", version: n });
  });

  it("y la guía, de principio a fin", async () => {
    const n = await con.ciclo(PRUEBA, guia);
    expect(n).toBe(1);
  });

  it("lee sus versiones, enmiendas, entregas y sus expedientes sin atleta", async () => {
    expect(await con.ve(PRUEBA, "informes_carrera_versiones", "informe_id = $1", [carla])).toBe(1);
    expect(await con.ve(PRUEBA, "informes_carrera_enmiendas", "informe_id = $1", [carla])).toBe(1);
    expect(await con.ve(PRUEBA, "informes_carrera_entregas", "informe_id = $1", [carla])).toBe(1);
    expect(await con.ve(PRUEBA, "informes_carrera", "id = any($1::uuid[])", [[carla, guia, externo]])).toBe(3);
  });

  it("rechaza una petición suya", async () => {
    expect(await con.rechazarFalla(PRUEBA, externo)).toBe("NO FALLÓ");
  });
});

describe("3 · y NADA del entrenador real", () => {
  let ana: string;
  let guiaReal: string;

  beforeAll(async () => {
    ana = await con.lanzar(COACH, { tipo: "atleta", athlete_id: A_ANA });
    guiaReal = await con.lanzar(COACH, { tipo: "guia" });
    await con.ciclo(COACH, ana);
  });

  it("no lanza para un atleta que no es suyo", async () => {
    expect(await con.lanzarFalla(PRUEBA, { tipo: "atleta", athlete_id: A_ANA })).toMatch(/no_es_tu_atleta/);
  });

  it("no abre, no enmienda, no rechaza los expedientes del real", async () => {
    expect(await con.abrirFalla(PRUEBA, ana)).toMatch(/no_es_tuyo/);
    expect(await con.abrirFalla(PRUEBA, guiaReal)).toMatch(/no_es_tuyo/);
    expect(await con.falla(PRUEBA, `public.informe_enmendar($1, 1, 'nota.cabecera', '"x"'::jsonb, null)`, [ana])).toMatch(/no_es_tuyo/);
    expect(await con.rechazarFalla(PRUEBA, guiaReal)).toMatch(/no_es_tuyo/);
  });

  it("no lee nada suyo", async () => {
    expect(await con.ve(PRUEBA, "informes_carrera", "coach_id = $1 or athlete_id = $2", [COACH, A_ANA])).toBe(0);
    for (const t of ["informes_carrera_versiones", "informes_carrera_enmiendas", "informes_carrera_entregas"]) {
      expect(await con.ve(PRUEBA, t, "informe_id = any($1::uuid[])", [[ana, guiaReal]])).toBe(0);
    }
  });

  it("ni el real lee lo de la de prueba", async () => {
    expect(await con.ve(COACH, "informes_carrera", "coach_id = $1 or athlete_id = $2", [PRUEBA, A_CARLA])).toBe(0);
    expect(await con.ve(COACH, "informes_carrera_versiones", "informe_id not in (select id from public.informes_carrera)")).toBe(0);
  });
});

describe("4 · lo demás no cambia", () => {
  it("el atleta (sin perfil) no lanza; sin sesión, tampoco", async () => {
    expect(await con.lanzarFalla(U_ANA, { tipo: "guia" })).toMatch(/no_es_tuyo/);
    expect(await con.lanzarFalla(null, { tipo: "guia" })).toMatch(/permission denied|no_es_tuyo/);
  });

  it("el entrenador real lanza y revisa igual que antes", async () => {
    const id = await sin.lanzar(COACH, { tipo: "atleta", athlete_id: A_ANA });
    expect(await sin.ciclo(COACH, id)).toBe(1);
  });

  it("la 35 no lleva drop ni delete", () => {
    const sql = leer(LA_35).replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b/i);
  });

  it("la copia de docs/entregables es idéntica", () => {
    expect(readFileSync(path.join(ENTREGABLES, "35-motor-rol-prueba.sql"), "utf8")).toBe(leer(LA_35));
  });
});
