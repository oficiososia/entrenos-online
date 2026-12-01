// @vitest-environment node
/**
 * LA 46 (20261201200000_hotel.sql) ejecutada DE VERDAD sobre PGlite, encima de
 * la cadena 24 → 36 en su orden (el esquema mínimo de migracion-productos.test.ts):
 *   1. `private.hotel_valido`: la MISMA batería da lo mismo en la base y en el
 *      código (`validarHotel`, hotel/respuesta.ts): paridad;
 *   2. `private.informes_respuestas_validas` acepta `hotel` junto al resto (y lo
 *      de antes sigue igual), y rechaza la dirección, el nombre o un punto con
 *      más precisión de la que se guarda; paridad con `validarRespuestas`;
 *   3. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { validarHotel } from "./hotel/respuesta";
import { validarRespuestas } from "./modelo";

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
];
const LA_36 = "20261129120000_productos_nutricion.sql";
const LA_46 = "20261201200000_hotel.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const PRUEBA = u(2);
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


let b: Base;
beforeAll(async () => {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of [...CADENA, LA_36]) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_46));
  await db.exec(leer(LA_46));
  b = new Base(db);
}, 60_000);

const hotelValido = async (v: unknown) => {
  const [r] = await b.admin<{ r: boolean }>(`select private.hotel_valido($1::jsonb) as r`, [JSON.stringify(v)]);
  return r!.r;
};

const HOTELES: unknown[] = [
  { lat: 39.459, lon: -0.351 },
  { lat: 39, lon: 0 },
  { lat: -90, lon: 180 },
  { lat: 90.0, lon: -180 },
  { lat: 39.4593, lon: -0.351 },
  { lat: 39.459, lon: -0.3501 },
  { lat: 91, lon: 0 },
  { lat: 0, lon: -180.001 },
  { lat: "39.459", lon: -0.351 },
  { lat: 39.459 },
  { lon: 39.459, lng: 1 },
  { lat: 39.459, lon: -0.351, nombre: "Hotel X" },
  { lat: 39.459, lon: -0.351, direccion: "Calle 1" },
  { lat: null, lon: 1 },
  [39.459, -0.351],
  "39.459, -0.351",
  {},
];

describe("1 · la respuesta hotel: base y código dicen lo mismo", () => {
  it("la batería", async () => {
    for (const v of HOTELES) expect(await hotelValido(v), JSON.stringify(v)).toBe(validarHotel(v) !== null);
    expect(await hotelValido({ lat: 39.459, lon: -0.351 })).toBe(true);
    expect(await hotelValido({ lat: 39.4593, lon: -0.351 })).toBe(false);
  });
});

describe("2 · informes_respuestas_validas con el hotel", () => {
  const casos: unknown[] = [
    { objetivo: "mejorar", hotel: { lat: 39.459, lon: -0.351 } },
    { hotel: null },
    { hotel: { lat: 39.459, lon: -0.351, nombre: "Hotel Primus" } },
    { hotel: "Avinguda de França 11" },
    { hotel: { lat: 39.45934, lon: -0.35096 } },
    { objetivo: "mejorar", cafeina_quiere: "si", marca_s: 6300, productos: [] },
    { objetivo: "mejorar", direccion: "Calle 1" },
    { tiempo_objetivo_min: 9 },
  ];
  it("paridad con validarRespuestas", async () => {
    for (const v of casos) expect(await b.respuestasValidas(v), JSON.stringify(v)).toBe(validarRespuestas(v) !== null);
    expect(await b.respuestasValidas({ objetivo: "mejorar", hotel: { lat: 39.459, lon: -0.351 } })).toBe(true);
  });
});

describe("3 · el entregable", () => {
  const sinCr = (t: string) => t.replace(/\r\n/g, "\n");
  it("la copia para pegar es idéntica a la migración", () => {
    expect(sinCr(readFileSync(path.join(ENTREGABLES, "46-hotel.sql"), "utf8"))).toBe(sinCr(leer(LA_46)));
  });
  it("solo crea y reemplaza: sin drop ni delete", () => {
    expect(leer(LA_46)).not.toMatch(/^\s*(drop|delete)\b/im);
  });
});
