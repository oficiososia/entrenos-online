// @vitest-environment node
/**
 * LA 44 (20261201100000_correo_lo_envia_el_entrenador.sql) ejecutada DE VERDAD
 * sobre PGlite, encima de la cadena 24 → 43 en su orden. «Marcar como enviado
 * por correo» («Para enviar tú», `para-enviar-tu.tsx`) apunta la entrega con
 * canal `correo` y el resultado que dice la verdad: `enviado_por_entrenador`.
 *   1. SIN la 44, el fallo: la guía, el externo y el atleta, todos rechazados
 *      (lo que mandaba la app, `correo` + `ok`, y el resultado nuevo);
 *   2. CON la 44, los tres: la entrega se apunta (canal `correo`, el entrenador,
 *      `enviado_por_entrenador`), la versión pasa a la fila (sale de «por
 *      enviar»), sin `notificado_at` ni prueba de envío inventada;
 *   3. lo que sigue cerrado: la petición pública (su correo no lo ve el
 *      entrenador), el cron con secreto, otro canal, otro entrenador y el «ok»
 *      por correo sin prueba;
 *   4. el CHECK y la lista del código son la misma; la copia del entregable es
 *      idéntica y su único `drop` es el del CHECK.
 * El esquema mínimo, el de migracion-formulario-sin-correo.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

import { RESULTADOS_DE_ENTREGA } from "./motor/queries";

vi.mock("server-only", () => ({}));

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
];
const LA_44 = "20261201100000_correo_lo_envia_el_entrenador.sql";
const ENTREGABLE = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/44-correo-lo-envia-el-entrenador.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(3);
const U_ANA = u(11);
const A_ANA = u(21);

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

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO}', 'coach'), ('${U_ANA}', 'atleta');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false);
`;

type Destino = "guia" | "externo" | "atleta";
const DESTINOS: readonly Destino[] = ["guia", "externo", "atleta"];

class Base {
  private carreras = 0;
  constructor(readonly db: PGlite) {}
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<T>(sql, params)).rows;
  }
  async rpc<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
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
  entregar = (id: string, canal: string, resultado: string, uid: string | null = COACH, secreto: string | null = null) =>
    this.falla(uid, `public.informe_entregar($1, $2, 1, $3, $4)`, [secreto, id, canal, resultado]);

  /** Una carrera del catálogo nueva (una guía por entrenador y carrera). */
  private async carrera(): Promise<string> {
    const cat = u(1000 + ++this.carreras);
    await this.admin(
      `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
       values ($1, $2, 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
      [cat, `maraton-${this.carreras}`],
    );
    return cat;
  }

  /** El expediente lanzado por el entrenador (como «Lanzar» de Competiciones) con la versión 1 aprobada. */
  async aprobado(destino: Destino): Promise<string> {
    const cat = await this.carrera();
    const aviso = (await this.admin<{ v: string }>(`select private.externo_aviso_version() as v`))[0]!.v;
    const d =
      destino === "guia"
        ? { tipo: "guia" }
        : destino === "externo"
          ? { tipo: "externo", etiqueta: `Pedro ${this.carreras}`, edad: "18_o_mas", aviso }
          : { tipo: "atleta", athlete_id: A_ANA };
    const id = await this.rpc<string>(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, $3)`, [JSON.stringify(d), cat, destino === "guia" ? null : true]);
    await this.aprobar(id);
    return id;
  }

  /** La petición pública con un correo DE VERDAD, aprobada. */
  async peticionAprobada(): Promise<string> {
    const cat = await this.carrera();
    const [p] = await this.admin<{ id: string }>(
      `insert into public.peticiones_informe (coach_id, email, catalogo_id, fecha_carrera, tramo_edad, confirmado_at)
       values ($1, 'pedro@correo.es', $2, current_date + 60, '18_o_mas', now()) returning id`,
      [COACH, cat],
    );
    const [i] = await this.admin<{ id: string }>(
      `insert into public.informes_carrera (peticion_id, catalogo_id, fecha_carrera, coach_id, tipo, origen, solicitado_at)
       values ($1, $2, current_date + 60, $3, 'personal', 'publica', now()) returning id`,
      [p!.id, cat, COACH],
    );
    await this.aprobar(i!.id);
    return i!.id;
  }

  private async aprobar(id: string) {
    await this.admin(
      `insert into public.informes_carrera_versiones (informe_id, n, motivo, estado, final, final_hash, aprobada_at, aprobacion, aprobada_por)
       values ($1, 1, 'solicitud', 'aprobada', $2::jsonb, repeat('a', 64), now(), 'manual', $3)`,
      [id, JSON.stringify({ entradas: { respuestas: {} }, cifras: { plan: {} }, secciones: [], clima_origen: "tipico" }), COACH],
    );
  }

  entregas = (id: string) =>
    this.admin<{ canal: string; por: string | null; resultado: string }>(`select canal, por, resultado from public.informes_carrera_entregas where informe_id = $1 order by at`, [id]);
  fila = async (id: string) =>
    (await this.admin<{ estado: string; version: number | null; notificado_at: string | null }>(`select estado, version, notificado_at from public.informes_carrera where id = $1`, [id]))[0]!;
  estadoDeLaVersion = async (id: string) => (await this.admin<{ estado: string }>(`select estado from public.informes_carrera_versiones where informe_id = $1 and n = 1`, [id]))[0]!.estado;
  envios = async () => (await this.admin<{ n: number }>(`select count(*)::int as n from private.preparar_envios`))[0]!.n;
}

async function montar(conLa44: boolean): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  if (conLa44) {
    // Pegarla dos veces.
    await db.exec(leer(LA_44));
    await db.exec(leer(LA_44));
  }
  const b = new Base(db);
  await b.rpc(COACH, `public.encargo_aceptar($1, $2)`, [VERSION_ENCARGO, textoDelEncargo()]);
  return b;
}

let sin: Base;
let con: Base;

beforeAll(async () => {
  [sin, con] = await Promise.all([montar(false), montar(true)]);
}, 180_000);

describe("1 · sin la 44: «Marcar como enviado por correo» falla para todos", () => {
  it.each(DESTINOS)("%s: ni `correo` + `ok` (lo que mandaba la app) ni el resultado nuevo", async (destino) => {
    const id = await sin.aprobado(destino);
    expect(await sin.entregar(id, "correo", "ok")).toMatch(/informe_entregar: (canal_no_disponible|sin_prueba_de_envio)/);
    expect(await sin.entregar(id, "correo", "enviado_por_entrenador")).toMatch(/informe_entregar: resultado_no_valido/);
    expect(await sin.entregas(id)).toEqual([]);
    expect(await sin.estadoDeLaVersion(id)).toBe("aprobada");
  });
});

describe("2 · con la 44: lo apunta, con la verdad, y sale de «por enviar»", () => {
  it.each(DESTINOS)("%s: canal `correo`, por el entrenador, `enviado_por_entrenador`; a la fila, sin prueba inventada", async (destino) => {
    const id = await con.aprobado(destino);
    const envios = await con.envios();
    expect(await con.entregar(id, "correo", "enviado_por_entrenador")).toBe("NO FALLÓ");
    expect(await con.entregas(id)).toEqual([{ canal: "correo", por: COACH, resultado: "enviado_por_entrenador" }]);
    expect(await con.estadoDeLaVersion(id)).toBe("entregada");
    expect(await con.fila(id)).toMatchObject({ estado: "listo", version: 1, notificado_at: null });
    expect(await con.envios()).toBe(envios);
    // Marcarlo otra vez (otro canal o el mismo de la versión ya entregada) no rompe nada.
    expect(await con.entregar(id, "correo", "enviado_por_entrenador")).toBe("NO FALLÓ");
    expect(await con.entregar(id, "pdf", "ok")).toBe("NO FALLÓ");
  });
});

describe("3 · lo que sigue cerrado", () => {
  it("la petición pública: su correo no lo ve el entrenador, no puede haberlo mandado él", async () => {
    const id = await con.peticionAprobada();
    expect(await con.entregar(id, "correo", "enviado_por_entrenador")).toMatch(/canal_no_disponible/);
    // Y su «ok» por correo sigue pidiendo la prueba del envío (la 32).
    expect(await con.entregar(id, "correo", "ok")).toMatch(/sin_prueba_de_envio/);
  });

  it("el cron (con secreto) no lo declara; ni por PDF o Nexo; ni otro entrenador", async () => {
    const id = await con.aprobado("guia");
    expect(await con.entregar(id, "correo", "enviado_por_entrenador", null, "x")).toMatch(/resultado_no_valido/);
    expect(await con.entregar(id, "pdf", "enviado_por_entrenador")).toMatch(/resultado_no_valido/);
    expect(await con.entregar(id, "nexo", "enviado_por_entrenador")).toMatch(/resultado_no_valido/);
    expect(await con.entregar(id, "correo", "enviado_por_entrenador", OTRO)).toMatch(/no_es_tuyo/);
    expect(await con.entregas(id)).toEqual([]);
  });

  it.each(DESTINOS)("%s: el «ok» por correo sin prueba, tampoco", async (destino) => {
    const id = await con.aprobado(destino);
    expect(await con.entregar(id, "correo", "ok")).toMatch(/informe_entregar: (canal_no_disponible|sin_prueba_de_envio)/);
    expect(await con.entregas(id)).toEqual([]);
  });

  it("nadie con sesión escribe la entrega a mano (sigue siendo de la RPC)", async () => {
    const id = await con.aprobado("externo");
    await con.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${COACH}', false); set role authenticated;`);
    await expect(con.db.query(`insert into public.informes_carrera_entregas (informe_id, version_n, canal, por, resultado) values ($1, 1, 'correo', $2, 'enviado_por_entrenador')`, [id, COACH])).rejects.toThrow();
  });
});

describe("4 · el CHECK, el código y el entregable", () => {
  it("el CHECK admite justo los resultados que lee el código (`RESULTADOS_DE_ENTREGA`)", async () => {
    const [c] = await con.admin<{ def: string }>(
      `select pg_get_constraintdef(c.oid) as def from pg_constraint c
        where c.conrelid = 'public.informes_carrera_entregas'::regclass and c.conname = 'informes_carrera_entregas_resultado_check'`,
    );
    const enLaBase = [...c!.def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(enLaBase).toEqual([...RESULTADOS_DE_ENTREGA].sort());
    const checks = await con.admin(
      `select 1 from pg_constraint c where c.conrelid = 'public.informes_carrera_entregas'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%resultado%'`,
    );
    expect(checks).toHaveLength(1);
  });

  it("la copia de aplicar-en-supabase es idéntica y su único `drop` es el del CHECK", () => {
    const sql = leer(LA_44);
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(sql);
    const sinComentarios = sql.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\s+(table|column|function|policy|trigger)\b/i);
    expect([...sinComentarios.matchAll(/\bdrop\s+constraint if exists (\w+)/gi)].map((m) => m[1])).toEqual(["informes_carrera_entregas_resultado_check"]);
  });
});
