// @vitest-environment node
/**
 * LA 40 (20261129160000_productos_variantes.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la 36 (`productos_nutricion`): las columnas `producto`,
 * `sabor`, `sabores` y `color`, sus CHECK, que una fila de ANTES (sin ellas)
 * sigue valiendo y se lee igual, que el entrenador con sesión y el importador
 * las escriben (el CHECK de los sabores llama a una función de `private`), que
 * `anon` las lee y no escribe, que pegarla dos veces no rompe nada y que la
 * copia del entregable es idéntica y no borra nada.
 *
 * La 36 sola, con `check_function_bodies = off`: sus funciones de las
 * respuestas citan la cadena 24 → 35, que aquí no hace falta (la 40 no las toca).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { productoDeFila } from "./productos";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const leer = (f: string) => readFileSync(path.join(DIR, f), "utf8");
const LA_36 = "20261129120000_productos_nutricion.sql";
const LA_40 = "20261129160000_productos_variantes.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const VIEJO = u(2001);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create table public.profiles (id uuid primary key, role text not null);
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;
grant usage on schema public to anon, authenticated, service_role;
insert into public.profiles values ('${COACH}', 'coach');
`;

const ALTA = `insert into public.productos_nutricion
  (id, clave, marca, nombre, tipo, unidad_ml, hidratos_g, cafeina_mg, sodio_mg, sodio_origen, verificado, fuente_url, fuente_tipo, verificado_at)
  values ($1, $2, 'Enervit', $3, 'gel', 60, 30, 0, 3, 'derivado_de_sal', true, 'https://www.enervit.com/en/products/liquid-gel-orange-4-pcs.html', 'fabricante', '2026-11-29')`;

class Base {
  constructor(readonly db: PGlite) {}
  async sql<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = [], rol?: "service_role"): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol ?? (uid ? "authenticated" : "anon")};`);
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
}

let b: Base;
beforeAll(async () => {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(`set check_function_bodies = off;`);
  await db.exec(leer(LA_36));
  await db.exec(`set check_function_bodies = on;`);
  b = new Base(db);
  // Una fila de ANTES de la 40.
  await b.admin(ALTA, [VIEJO, "enervit-liquid-gel-orange", "Liquid Gel Orange"]);
  // Pegarla dos veces.
  await db.exec(leer(LA_40));
  await db.exec(leer(LA_40));
}, 60_000);

describe("la 40: las variantes en productos_nutricion", () => {
  it("la fila de antes sigue igual: producto, sabor y color null, sabores vacío; se lee igual", async () => {
    const [f] = await b.sql<Record<string, unknown>>(null, `select * from public.productos_nutricion where id = $1`, [VIEJO]);
    expect(f).toMatchObject({ clave: "enervit-liquid-gel-orange", producto: null, sabor: null, sabores: [], color: null });
    // PGlite da la fecha como Date; PostgREST, como texto.
    const p = productoDeFila({ ...f!, verificado_at: "2026-11-29" });
    expect(p).toMatchObject({ nombre: "Liquid Gel Orange", producto: null, sabor: null, sabores: [], color: null });
  });

  it("el importador (service_role) escribe las cuatro y anon las lee", async () => {
    await b.sql(null, ALTA, [u(2002), "enervit-carbo-gel-cola", "Carbo Gel C2:1 PRO (cola)"], "service_role");
    await b.sql(
      null,
      `update public.productos_nutricion set producto = 'Carbo Gel C2:1 PRO', sabor = 'cola', sabores = '{cola}', color = '#5b3a29' where clave = 'enervit-carbo-gel-cola'`,
      [],
      "service_role",
    );
    const [f] = await b.sql<Record<string, unknown>>(null, `select producto, sabor, sabores, color from public.productos_nutricion where clave = 'enervit-carbo-gel-cola'`);
    expect(f).toEqual({ producto: "Carbo Gel C2:1 PRO", sabor: "cola", sabores: ["cola"], color: "#5b3a29" });
  });

  it("el entrenador con sesión las cambia (el CHECK de los sabores le deja); anon no", async () => {
    await b.sql(COACH, `update public.productos_nutricion set producto = 'Liquid Gel', sabores = '{naranja,limón}', color = '#f28c28' where id = $1`, [VIEJO]);
    const [f] = await b.admin<{ sabores: string[] }>(`select sabores from public.productos_nutricion where id = $1`, [VIEJO]);
    expect(f!.sabores).toEqual(["naranja", "limón"]);
    expect(await b.falla(null, `update public.productos_nutricion set sabor = 'x' where id = $1`, [VIEJO])).toMatch(/permission denied/);
  });

  it("los CHECK: color #rrggbb en minúsculas, producto y sabor de 1 a 60, sabores hasta 12 de 1 a 40 y sin nulos", async () => {
    const cambio = (set: string) => b.falla(null, `update public.productos_nutricion set ${set} where id = $1`, [VIEJO], "service_role");
    for (const malo of [
      "color = 'naranja'",
      "color = '#F28C28'",
      "color = '#f28c2'",
      "producto = '  '",
      `producto = '${"x".repeat(61)}'`,
      "sabor = ''",
      `sabores = '{${Array.from({ length: 13 }, (_, i) => `s${i}`).join(",")}}'`,
      `sabores = '{"${"x".repeat(41)}"}'`,
      `sabores = '{" "}'`,
      "sabores = array['cola', null]",
      "sabores = null",
    ]) {
      expect(await cambio(malo), malo).toMatch(/check constraint|null value/);
    }
    expect(await cambio(`sabores = '{${Array.from({ length: 12 }, (_, i) => `s${i}`).join(",")}}', color = '#0a0b0c', producto = '${"x".repeat(60)}'`)).toBe("NO FALLÓ");
  });

  it("el índice del selector existe", async () => {
    const i = await b.admin(`select 1 from pg_indexes where indexname = 'productos_nutricion_marca_producto_idx'`);
    expect(i).toHaveLength(1);
  });
});

describe("la copia del entregable", () => {
  it("40-productos-variantes.sql es idéntica a la migración", () => {
    expect(readFileSync(path.join(ENTREGABLES, "40-productos-variantes.sql"), "utf8")).toBe(leer(LA_40));
  });

  it("solo añade y crea: ni drop ni delete", () => {
    const sinComentarios = leer(LA_40).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\b/i);
  });
});
