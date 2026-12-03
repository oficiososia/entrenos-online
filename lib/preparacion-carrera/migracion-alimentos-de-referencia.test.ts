// @vitest-environment node
/**
 * LA 53 (20261203090000_alimentos_de_referencia.sql) ejecutada DE VERDAD sobre
 * PGlite (PLAN-INTEGRACION-PABLO §2.1, A1):
 *   1. la tabla tiene SOLO las columnas de hidratos: ni kcal, ni proteína, ni
 *      grasa, ni sodio, ni nada de BEDCA u Open Food Facts;
 *   2. RLS: lo lee el entrenador (o el administrador); `anon`, el atleta y la
 *      cuenta de prueba, no; nadie escribe ni borra con sesión; `service_role`
 *      sí (el importador);
 *   3. los CHECK; y el fichero versionado ENTERO cabe en la tabla (cada fila
 *      pasa sus CHECK);
 *   4. el comentario lleva la atribución de USDA; pegarla dos veces no rompe;
 *      la copia del entregable es idéntica; sin `drop` ni `delete`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { COLUMNAS_CSV, filasDesdeCsv } from "./bibliotecas/alimentos-desde-csv";

const LA_53 = "20261203090000_alimentos_de_referencia.sql";
const SQL = readFileSync(path.resolve(__dirname, "../../supabase/migrations", LA_53), "utf8");
const ENTREGABLE = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/53-alimentos-de-referencia.sql");
const CSV = readFileSync(path.resolve(__dirname, "../../docs/specs/nutricion/datos/usda-hidratos-2026-12.csv"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const ADMIN = u(2);
const PRUEBA = u(3);
const ATLETA = u(4);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.profiles (id uuid primary key, role text not null);
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;
grant usage on schema public to anon, authenticated, service_role;
insert into public.profiles values ('${COACH}', 'coach'), ('${ADMIN}', 'admin'), ('${PRUEBA}', 'prueba'), ('${ATLETA}', 'athlete');
`;

let db: PGlite;
const como = async (uid: string | null, rol?: "service_role") => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol ?? (uid ? "authenticated" : "anon")};`);
};
const sql = async <T = Record<string, unknown>>(uid: string | null, q: string, params: unknown[] = [], rol?: "service_role") => {
  await como(uid, rol);
  return (await db.query<T>(q, params)).rows;
};
const falla = async (uid: string | null, q: string, params: unknown[] = [], rol?: "service_role") => {
  try {
    await sql(uid, q, params, rol);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
};
const admin = async <T = Record<string, unknown>>(q: string, params: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(q, params)).rows;
};

const ALTA = `insert into public.alimentos_de_referencia
  (fdc_id, conjunto, nombre_es, nombre_en, categoria, hidratos_100, consultado)
  values ($1, $2, 'Arroz', 'Rice', $3, $4, '2026-12-03')`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(SQL);
  await db.exec(SQL); // pegarla dos veces
  await admin(ALTA, [169756, "SR Legacy 2018-04", "cereal", 78.65]);
}, 60_000);

describe("1 · solo hidratos", () => {
  it("las columnas son exactamente las del plan y las del CSV", async () => {
    const cols = (await admin<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'alimentos_de_referencia'`,
    )).map((c) => c.column_name);
    expect(cols.filter((c) => c !== "created_at").sort()).toEqual([...COLUMNAS_CSV].sort());
    expect(cols.join()).not.toMatch(/kcal|calor|prote|grasa|fat|sodio|sodium|bedca|off|fibra_g/i);
  });
});

describe("2 · quién lee y quién escribe", () => {
  it("lo lee el entrenador y el administrador", async () => {
    for (const quien of [COACH, ADMIN]) {
      expect(await sql(quien, `select fdc_id from public.alimentos_de_referencia`), quien).toHaveLength(1);
    }
  });

  it("anon, el atleta y la cuenta de prueba no leen nada", async () => {
    expect(await falla(null, `select 1 from public.alimentos_de_referencia`)).toMatch(/permission denied/);
    for (const quien of [ATLETA, PRUEBA, u(99)]) {
      expect(await sql(quien, `select 1 from public.alimentos_de_referencia`), quien).toHaveLength(0);
    }
  });

  it("nadie escribe ni borra con sesión", async () => {
    for (const quien of [COACH, ADMIN, ATLETA]) {
      expect(await falla(quien, ALTA, [1, "SR Legacy 2018-04", "cereal", 50]), quien).toMatch(/permission denied/);
      expect(await falla(quien, `update public.alimentos_de_referencia set hidratos_100 = 1`), quien).toMatch(/permission denied/);
      expect(await falla(quien, `delete from public.alimentos_de_referencia`), quien).toMatch(/permission denied/);
    }
    expect(await falla(null, ALTA, [1, "SR Legacy 2018-04", "cereal", 50])).toMatch(/permission denied/);
  });

  it("service_role escribe (el importador)", async () => {
    await sql(null, ALTA, [2, "Foundation 2026-04-30", "fruta", 21.3], "service_role");
    await sql(null, `update public.alimentos_de_referencia set hidratos_100 = 21.4 where fdc_id = 2`, [], "service_role");
    expect(await sql<{ hidratos_100: string }>(null, `select hidratos_100 from public.alimentos_de_referencia where fdc_id = 2`, [], "service_role")).toEqual([{ hidratos_100: "21.40" }]);
    await sql(null, `delete from public.alimentos_de_referencia where fdc_id = 2`, [], "service_role");
  });
});

describe("3 · los CHECK y el fichero entero", () => {
  it("rechazan lo que no es de USDA ni de hidratos", async () => {
    const mal = (c: string, cat: string, h: number, id = 3) => falla(null, ALTA, [id, c, cat, h], "service_role");
    expect(await mal("BEDCA", "cereal", 50)).toMatch(/check constraint/);
    expect(await mal("OpenFoodFacts", "cereal", 50)).toMatch(/check constraint/);
    expect(await mal("SR Legacy 2018-04", "carne", 50)).toMatch(/check constraint/);
    expect(await mal("SR Legacy 2018-04", "cereal", 101)).toMatch(/(check constraint|numeric field overflow)/);
    expect(await mal("SR Legacy 2018-04", "cereal", -1)).toMatch(/check constraint/);
    expect(await mal("SR Legacy 2018-04", "cereal", 50, 0)).toMatch(/check constraint/);
    expect(await falla(null, `update public.alimentos_de_referencia set unidad = 'kg'`, [], "service_role")).toMatch(/check constraint/);
    expect(await mal("SR Legacy 2018-04", "cereal", 50, 169756)).toMatch(/duplicate key/);
  });

  it("las filas del CSV versionado entran todas (cada una pasa sus CHECK)", async () => {
    const { filas, errores } = filasDesdeCsv(CSV);
    expect(errores).toEqual([]);
    const valores = filas
      .map((_, i) => `($${i * 11 + 1},$${i * 11 + 2},$${i * 11 + 3},$${i * 11 + 4},$${i * 11 + 5},$${i * 11 + 6},$${i * 11 + 7},$${i * 11 + 8},$${i * 11 + 9},$${i * 11 + 10},$${i * 11 + 11})`)
      .join(",");
    await admin(
      `insert into public.alimentos_de_referencia (${COLUMNAS_CSV.join(", ")}) values ${valores} on conflict (fdc_id) do nothing`,
      filas.flatMap((f) => COLUMNAS_CSV.map((c) => f[c])),
    );
    const [{ n }] = await admin<{ n: string }>(`select count(*) as n from public.alimentos_de_referencia`);
    expect(Number(n)).toBe(filas.length);
    const [leche] = await admin<{ hidratos_100: string }>(`select hidratos_100 from public.alimentos_de_referencia where fdc_id = 322559`);
    expect(leche!.hidratos_100).toBe("4.89");
  });
});

describe("4 · atribución, copia y solo añadir", () => {
  it("el comentario de la tabla cita a USDA", async () => {
    const [{ c }] = await admin<{ c: string }>(`select obj_description('public.alimentos_de_referencia'::regclass) as c`);
    expect(c).toMatch(/U\.S\. Department of Agriculture, Agricultural Research Service\. FoodData Central/);
    expect(c).toMatch(/CC0/);
  });

  it("la copia del entregable es idéntica y no hay drop ni delete", () => {
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(SQL);
    expect(SQL.replace(/--.*$/gm, "")).not.toMatch(/\b(drop|delete|truncate)\b/i);
  });
});
