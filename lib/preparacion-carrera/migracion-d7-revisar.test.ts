// @vitest-environment node
/**
 * LA 39 (20261129150000_d7_revisar.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 36 en su orden (docs/legal/preparar-carrera/
 * VALIDACION-DATOS.md §11):
 *   1. la D-7: `d7_modo` nace en `revisar` e `informe_aprobar` sin modo pone `revisar`;
 *   2. el nombre libre del producto sin salud ni dieta: la MISMA batería da lo
 *      mismo en la base (`private.producto_nombre_libre_valido`) y en el código
 *      (`nombreLibreValido` + `nombreConDatoDeSalud`): paridad;
 *   3. el encargo del art. 28: solo el entrenador, solo la versión vigente, una
 *      vez; nadie lo cambia ni lo borra; sin él, `informe_carrera_lanzar` no lanza;
 *   4. el externo: tramo de edad (con menos de 14, no), `p_adulto` que cuadre y
 *      la casilla con su versión, guardadas en el expediente;
 *   5. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 *
 * El esquema mínimo y `Base`, los de migracion-productos.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

import { VERSION_AVISO_DEL_EXTERNO } from "./pintar-aviso-del-externo";
import { nombreConDatoDeSalud, nombreLibreValido } from "./productos";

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
];
const LA_39 = "20261129150000_d7_revisar.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const PRUEBA = u(2);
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

insert into public.profiles values ('${COACH}', 'coach'), ('${PRUEBA}', 'prueba');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}', false);
`;

class Base {
  constructor(readonly db: PGlite) {}
  async como(uid: string | null, rol?: "service_role") {
    await this.db.exec(
      `reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol ?? (uid ? "authenticated" : "anon")};`,
    );
  }
  async sql<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = [], rol?: "service_role"): Promise<T[]> {
    await this.como(uid, rol);
    return (await this.db.query<T>(sql, params)).rows;
  }
  async falla(uid: string | null, sql: string, params: unknown[] = [], rol?: "service_role"): Promise<string> {
    try {
      await this.sql(uid, sql, params, rol);
    } catch (e) {
      return (e as Error).message;
    }
    return "NO FALLÓ";
  }
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<T>(sql, params)).rows;
  }
  async elegidosValidos(v: unknown): Promise<boolean> {
    const [r] = await this.admin<{ r: boolean }>(`select private.productos_elegidos_validos($1::jsonb) as r`, [JSON.stringify(v)]);
    return r!.r;
  }
  async respuestasValidas(v: unknown): Promise<boolean> {
    const [r] = await this.admin<{ r: boolean }>(`select private.informes_respuestas_validas($1::jsonb) as r`, [JSON.stringify(v)]);
    return r!.r;
  }
}

async function montar(): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_39));
  await db.exec(leer(LA_39));
  const b = new Base(db);
  await b.admin(`insert into public.profiles values ('${OTRO}', 'coach')`);
  await b.admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  return b;
}

let b: Base;
beforeAll(async () => {
  b = await montar();
}, 60_000);

const LANZAR = `select public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, $3) as r`;
const ACEPTAR = `select public.encargo_aceptar($1, $2) as r`;

/* ── 1. La D-7 ─────────────────────────────────────────────────────────────── */

describe("1 · la D-7: revisar por defecto", () => {
  it("la columna nace en `revisar` y `informe_aprobar` sin modo pone `revisar` (la guía, sin_d7)", async () => {
    const [c] = await b.admin<{ d: string }>(`select column_default as d from information_schema.columns where table_name = 'informes_carrera' and column_name = 'd7_modo'`);
    expect(c!.d).toMatch(/'revisar'/);
    const [f] = await b.admin<{ def: string }>(`select pg_get_functiondef('public.informe_aprobar(uuid,integer,jsonb,text,text)'::regprocedure) as def`);
    expect(f!.def).toContain("else 'revisar' end");
    expect(f!.def).not.toContain("'sola_si_no_cambia'");
  });
});

/* ── 2. El nombre libre ──────────────────────────────────────────────────── */

const NOMBRES = [
  "Gel cola", "Gel sin gluten", "GEL SIN GLÚTEN", "Barrita celíaca", "Isotónica sin lactosa", "Gel para diabéticos", "Gominola VEGANA",
  "Bebida vegetariana", "Gel sin azúcar", "Barrita sugar free", "Para hipertensos", "Gel sin sal", "Barrita halal", "Gel kosher",
  "Apto embarazadas", "Gel low FODMAP", "Barrita dietética", "Farmacia gel", "Medicamento", "Intolerancias", "Alérgenos 0",
  "Insulina", "Colesterol bajo", "Glucemia", "Isotónica limón", "Gel cafeína 100", "Barrita de avena", "Gominola piña (bolsa) 1/2",
  "Gel 12345678", "gel@x.es", "www.tienda.es", "",
];

describe("2 · el nombre libre sin salud ni dieta: la base y el código dicen lo mismo", () => {
  it.each(NOMBRES)("«%s»", async (n) => {
    const [r] = await b.admin<{ r: boolean }>(`select private.producto_nombre_libre_valido($1) as r`, [n]);
    expect(r!.r).toBe(nombreLibreValido(n) && !nombreConDatoDeSalud(n));
  });

  it("la respuesta `productos` con un nombre así la rechaza la base (el código la manda sin nombre)", async () => {
    const con = JSON.stringify([{ libre: { tipo: "gel", nombre: "Gel sin gluten", hidratos_g: 25 } }]);
    const sin = JSON.stringify([{ libre: { tipo: "gel", nombre: null, hidratos_g: 25 } }]);
    const [r] = await b.admin<{ r: boolean }>(`select private.productos_elegidos_validos($1::jsonb) as r`, [con]);
    expect(r!.r).toBe(false);
    const [s] = await b.admin<{ r: boolean }>(`select private.productos_elegidos_validos($1::jsonb) as r`, [sin]);
    expect(s!.r).toBe(true);
  });
});

/* ── 3. El encargo ───────────────────────────────────────────────────────── */

describe("3 · el encargo del tratamiento (art. 28)", () => {
  const guia = JSON.stringify({ tipo: "guia" });

  it("sin el encargo aceptado, no se lanza", async () => {
    expect(await b.falla(COACH, LANZAR, [guia, CAT, null])).toMatch(/sin_encargo/);
  });

  it("el atleta y anon no lo aceptan; una versión vieja o un texto corto, tampoco", async () => {
    expect(await b.falla(U_ANA, ACEPTAR, [VERSION_ENCARGO, textoDelEncargo()])).toMatch(/no_es_tuyo/);
    expect(await b.falla(null, ACEPTAR, [VERSION_ENCARGO, textoDelEncargo()])).toMatch(/permission denied|no_es_tuyo/);
    expect(await b.falla(COACH, ACEPTAR, ["encargo-2026-01-01.1", textoDelEncargo()])).toMatch(/version_vieja/);
    expect(await b.falla(COACH, ACEPTAR, [VERSION_ENCARGO, "Acepto."])).toMatch(/texto_no_valido/);
  });

  it("el entrenador lo acepta una vez por versión, con su texto y la fecha; entonces lanza", async () => {
    const [{ r: id1 }] = (await b.sql<{ r: string }>(COACH, ACEPTAR, [VERSION_ENCARGO, textoDelEncargo()])) as [{ r: string }];
    const [{ r: id2 }] = (await b.sql<{ r: string }>(COACH, ACEPTAR, [VERSION_ENCARGO, textoDelEncargo()])) as [{ r: string }];
    expect(id2).toBe(id1);
    const filas = await b.admin<{ coach_id: string; version: string; texto: string }>(`select coach_id, version, texto from public.encargos_del_entrenador`);
    expect(filas).toEqual([{ coach_id: COACH, version: VERSION_ENCARGO, texto: textoDelEncargo() }]);
    const [{ r }] = (await b.sql<{ r: string }>(COACH, LANZAR, [guia, CAT, null])) as [{ r: string }];
    expect(r).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("cada uno ve solo los suyos; nadie lo cambia, lo borra ni lo mete a mano con sesión", async () => {
    expect((await b.sql(OTRO, `select 1 from public.encargos_del_entrenador`)).length).toBe(0);
    expect((await b.sql(COACH, `select 1 from public.encargos_del_entrenador`)).length).toBe(1);
    expect(await b.falla(COACH, `update public.encargos_del_entrenador set version = 'x'`)).toMatch(/permission denied/);
    expect(await b.falla(COACH, `delete from public.encargos_del_entrenador`)).toMatch(/permission denied/);
    const meter = `insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`;
    expect(await b.falla(COACH, meter, [COACH, VERSION_ENCARGO, textoDelEncargo()])).toMatch(/permission denied/);
  });

  it("el de otro entrenador no vale para ti (ni para la cuenta de prueba sin el suyo)", async () => {
    expect(await b.falla(OTRO, LANZAR, [guia, CAT, null])).toMatch(/sin_encargo/);
    expect(await b.falla(PRUEBA, LANZAR, [guia, CAT, null])).toMatch(/sin_encargo/);
  });
});

/* ── 4. El externo ───────────────────────────────────────────────────────── */

describe("4 · el externo: 14 o más, con la casilla del entrenador", () => {
  const externo = (o: Record<string, unknown>) => JSON.stringify({ tipo: "externo", etiqueta: "Pedro (WA)", ...o });
  const AVISO = VERSION_AVISO_DEL_EXTERNO;

  it("sin tramo, con menos de 14, con un adulto que no cuadra o sin la casilla en su versión: no", async () => {
    expect(await b.falla(COACH, LANZAR, [externo({ aviso: AVISO }), CAT, true])).toMatch(/edad_no_valida/);
    expect(await b.falla(COACH, LANZAR, [externo({ edad: "menos_de_14", aviso: AVISO }), CAT, false])).toMatch(/edad_no_valida/);
    expect(await b.falla(COACH, LANZAR, [externo({ edad: "14_a_17", aviso: AVISO }), CAT, true])).toMatch(/edad_no_valida/);
    expect(await b.falla(COACH, LANZAR, [externo({ edad: "18_o_mas" }), CAT, true])).toMatch(/sin_aviso_del_externo/);
    expect(await b.falla(COACH, LANZAR, [externo({ edad: "18_o_mas", aviso: "externo-aviso-2026-01-01.1" }), CAT, true])).toMatch(/sin_aviso_del_externo/);
  });

  it("con todo, lanza y guarda el tramo, la versión de la casilla y cuándo; al relanzar, la de ese momento", async () => {
    const [{ r: id }] = (await b.sql<{ r: string }>(COACH, LANZAR, [externo({ edad: "14_a_17", aviso: AVISO }), CAT, false])) as [{ r: string }];
    const leerla = `select externo_edad, externo_aviso_version, externo_aviso_at is not null as con_fecha, adulto from public.informes_carrera where id = $1`;
    const [f] = await b.admin(leerla, [id]);
    expect(f).toEqual({ externo_edad: "14_a_17", externo_aviso_version: AVISO, con_fecha: true, adulto: false });
    const [{ r: otra }] = (await b.sql<{ r: string }>(COACH, LANZAR, [externo({ edad: "18_o_mas", aviso: AVISO }), CAT, true])) as [{ r: string }];
    expect(otra).toBe(id);
    const [g] = await b.admin(leerla, [id]);
    expect(g).toMatchObject({ externo_edad: "18_o_mas", adulto: true });
  });

  it("el atleta no lleva nada de esto", async () => {
    const [{ r: id }] = (await b.sql<{ r: string }>(COACH, LANZAR, [JSON.stringify({ tipo: "atleta", athlete_id: A_ANA }), CAT, true])) as [{ r: string }];
    const [f] = await b.admin(`select externo_edad, externo_aviso_version from public.informes_carrera where id = $1`, [id]);
    expect(f).toEqual({ externo_edad: null, externo_aviso_version: null });
  });
});

/* ── 5. La copia ──────────────────────────────────────────────────────────── */

describe("5 · la copia del entregable", () => {
  it("39-d7-revisar-y-encargo.sql es idéntica a la migración", () => {
    expect(readFileSync(path.join(ENTREGABLES, "39-d7-revisar-y-encargo.sql"), "utf8")).toBe(leer(LA_39));
  });

  it("solo crea, añade y reemplaza: ni drop ni delete", () => {
    const sinComentarios = leer(LA_39).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\b/i);
  });
});
