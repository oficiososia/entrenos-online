// @vitest-environment node
/**
 * LA 36 (20261129120000_productos_nutricion.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 35 en su orden (NUTRICION-TOMAS.md §1.4):
 *   1. `productos_nutricion`: `anon` y el atleta leen solo lo activo y no
 *      escriben; el entrenador da de alta, cambia, desactiva y ve lo inactivo;
 *      la cuenta de prueba no escribe; NADIE borra con sesión; `service_role`
 *      sí escribe (el importador). Los CHECK de la tabla;
 *   2. la respuesta `productos`: la MISMA batería de casos da lo mismo en la
 *      base (`private.productos_elegidos_validos`) y en el código
 *      (`validarProductosElegidos`): paridad;
 *   3. `private.informes_respuestas_validas` acepta la cafeína y los productos
 *      y rechaza 7 productos, un uuid malo y un nombre con «@»; por las RPC de
 *      verdad (lanzar y la enmienda `respuesta.productos`); seis entradas
 *      libres con el nombre más largo caben en los 2 KB;
 *   4. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 *
 * Esquema mínimo como el de migracion-rol-prueba.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { validarRespuestas } from "./modelo";
import { validarProductosElegidos } from "./productos";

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
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const PRUEBA = u(2);
const U_ANA = u(11);
const A_ANA = u(21);
const CAT = u(1001);
const GEL = u(2001);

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

const ALTA = `insert into public.productos_nutricion
  (id, clave, marca, nombre, tipo, unidad_ml, hidratos_g, cafeina_mg, sodio_mg, sodio_origen, verificado, fuente_url, fuente_tipo, verificado_at, activo)
  values ($1, $2, 'Enervit', $3, 'gel', 60, 30, 0, 3, 'derivado_de_sal', true, 'https://www.enervit.com/en/products/liquid-gel-orange-4-pcs.html', 'fabricante', '2026-11-29', $4)`;

async function montar(): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_36));
  await db.exec(leer(LA_36));
  const b = new Base(db);
  await b.admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-valencia', 2026, 'Maratón Valencia', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  await b.admin(ALTA, [GEL, "enervit-liquid-gel-orange", "Liquid Gel Orange", true]);
  await b.admin(ALTA, [u(2002), "enervit-viejo", "Gel retirado", false]);
  return b;
}

let b: Base;
beforeAll(async () => {
  b = await montar();
}, 60_000);

/* ── 1. La tabla ───────────────────────────────────────────────────────────── */

describe("1 · productos_nutricion: quién lee y quién escribe", () => {
  let siguiente = 3000;
  const nuevo = (clave: string) => [u(siguiente++), clave, "Gel de prueba", true];

  it("anon y el atleta leen SOLO lo activo", async () => {
    for (const quien of [null, U_ANA]) {
      const filas = await b.sql<{ clave: string }>(quien, `select clave from public.productos_nutricion order by clave`);
      expect(filas.map((f) => f.clave)).toEqual(["enervit-liquid-gel-orange"]);
    }
  });

  it("anon y el atleta no dan de alta ni cambian nada", async () => {
    for (const quien of [null, U_ANA]) {
      expect(await b.falla(quien, ALTA, nuevo(`del-${quien ? "atleta" : "anon"}`))).toMatch(/row-level security|permission denied/);
    }
    // anon no tiene ni el permiso; el atleta lo tiene, pero la RLS no le deja ninguna fila.
    expect(await b.falla(null, `update public.productos_nutricion set nombre = 'X' where id = $1`, [GEL])).toMatch(/permission denied/);
    await b.sql(U_ANA, `update public.productos_nutricion set nombre = 'X' where id = $1`, [GEL]);
    const [f] = await b.admin<{ nombre: string }>(`select nombre from public.productos_nutricion where id = $1`, [GEL]);
    expect(f!.nombre).toBe("Liquid Gel Orange");
  });

  it("el entrenador ve también lo inactivo, da de alta, cambia y desactiva", async () => {
    expect((await b.sql(COACH, `select 1 from public.productos_nutricion`)).length).toBe(2);
    await b.sql(COACH, ALTA, nuevo("del-entrenador"));
    await b.sql(COACH, `update public.productos_nutricion set discrepancia = 'sodio UK frente a IT', activo = false where clave = 'del-entrenador'`);
    const [f] = await b.admin<{ discrepancia: string; activo: boolean; creado_por: string }>(
      `select discrepancia, activo, creado_por from public.productos_nutricion where clave = 'del-entrenador'`,
    );
    expect(f).toEqual({ discrepancia: "sodio UK frente a IT", activo: false, creado_por: COACH });
  });

  it("la cuenta de prueba no escribe en el catálogo común (pide coach|admin)", async () => {
    expect(await b.falla(PRUEBA, ALTA, nuevo("de-la-prueba"))).toMatch(/row-level security/);
  });

  it("NADIE borra con sesión: ni anon, ni el atleta, ni el entrenador", async () => {
    for (const quien of [null, U_ANA, COACH]) {
      expect(await b.falla(quien, `delete from public.productos_nutricion where id = $1`, [GEL])).toMatch(/permission denied/);
    }
    expect((await b.admin(`select 1 from public.productos_nutricion where id = $1`, [GEL])).length).toBe(1);
  });

  it("service_role (el importador) escribe", async () => {
    await b.sql(null, ALTA, nuevo("del-importador"), "service_role");
    await b.sql(null, `update public.productos_nutricion set hidratos_g = 30.5 where clave = 'del-importador'`, [], "service_role");
    const [f] = await b.admin<{ hidratos_g: string }>(`select hidratos_g::text from public.productos_nutricion where clave = 'del-importador'`);
    expect(f!.hidratos_g).toBe("30.5");
  });

  it("los CHECK: unidad, verificado con hidratos, sodio y su origen, clave, fuente https, tipo, topes", async () => {
    const base = {
      clave: "check-ok", marca: "M", nombre: "N", tipo: "gel", unidad_ml: 60 as number | null, unidad_g: null as number | null,
      hidratos_g: 30 as number | null, cafeina_mg: 0, sodio_mg: 3 as number | null, sodio_origen: "etiqueta", verificado: true,
      fuente_url: "https://x.es/a", verificado_at: "2026-11-29",
    };
    const alta = (o: Partial<typeof base>) => {
      const f = { ...base, ...o };
      return b.falla(
        null,
        `insert into public.productos_nutricion (clave, marca, nombre, tipo, unidad_ml, unidad_g, hidratos_g, cafeina_mg, sodio_mg, sodio_origen, verificado, fuente_url, verificado_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [f.clave, f.marca, f.nombre, f.tipo, f.unidad_ml, f.unidad_g, f.hidratos_g, f.cafeina_mg, f.sodio_mg, f.sodio_origen, f.verificado, f.fuente_url, f.verificado_at],
        "service_role",
      );
    };
    expect(await alta({ clave: "sin-unidad", unidad_ml: null })).toMatch(/productos_nutricion_unidad/);
    expect(await alta({ clave: "verificado-sin-hidratos", hidratos_g: null })).toMatch(/verificado_con_hidratos/);
    expect(await alta({ clave: "sodio-sin-origen", sodio_origen: "sin_dato" })).toMatch(/sodio_y_origen/);
    expect(await alta({ clave: "origen-sin-sodio", sodio_mg: null })).toMatch(/sodio_y_origen/);
    expect(await alta({ clave: "Mal_Clave" })).toMatch(/check constraint/);
    expect(await alta({ clave: "con-http", fuente_url: "http://x.es/a" })).toMatch(/check constraint/);
    expect(await alta({ clave: "es-agua", tipo: "agua" })).toMatch(/check constraint/);
    expect(await alta({ clave: "mucha-cafeina", cafeina_mg: 401 })).toMatch(/check constraint/);
    expect(await alta({ clave: "check-ok" })).toBe("NO FALLÓ");
    expect(await alta({ clave: "check-ok" })).toMatch(/duplicate key/);
  });
});

/* ── 2. La respuesta `productos`: paridad ─────────────────────────────────── */

const libre = (o: Record<string, unknown> = {}) => ({ libre: { tipo: "gel", nombre: "Mi gel", hidratos_g: 25, cafeina_mg: null, sodio_mg: 50, ...o } });
const NOMBRE_40 = "Isotónica de limón y jengibre con sal 5%"; // 40 caracteres
const CASOS: Array<[string, unknown, boolean]> = [
  ["vacía", [], true],
  ["un ref", [{ ref: GEL }], true],
  ["un ref en mayúsculas", [{ ref: GEL.toUpperCase() }], true],
  ["una libre completa", [libre()], true],
  ["libre solo con tipo e hidratos", [{ libre: { tipo: "bebida", hidratos_g: 30 } }], true],
  ["libre con un decimal", [libre({ hidratos_g: 24.5 })], true],
  ["libre con nombre null", [libre({ nombre: null })], true],
  ["libre con el nombre de 40", [libre({ nombre: NOMBRE_40 })], true],
  ["libre con tildes, ñ y signos", [libre({ nombre: "Gominola piña (bolsa) 1/2 + sal, 'Ñu'" })], true],
  ["seis", [{ ref: GEL }, libre(), libre(), libre(), libre(), libre()], true],
  ["siete", [{ ref: GEL }, libre(), libre(), libre(), libre(), libre(), libre()], false],
  ["no es lista", { ref: GEL }, false],
  ["ref repetido", [{ ref: GEL }, { ref: GEL.toUpperCase() }], false],
  ["uuid malo", [{ ref: "no-es-un-uuid" }], false],
  ["uuid corto", [{ ref: GEL.slice(0, 35) }], false],
  ["ref numérico", [{ ref: 7 }], false],
  ["ref y libre a la vez", [{ ref: GEL, ...libre() }], false],
  ["objeto vacío", [{}], false],
  ["otra clave", [{ id: GEL }], false],
  ["elemento texto", ["gel"], false],
  ["libre no objeto", [{ libre: "gel" }], false],
  ["libre sin tipo", [{ libre: { hidratos_g: 25 } }], false],
  ["libre tipo agua", [libre({ tipo: "agua" })], false],
  ["libre sin hidratos", [{ libre: { tipo: "gel" } }], false],
  ["libre hidratos null", [libre({ hidratos_g: null })], false],
  ["libre hidratos texto", [libre({ hidratos_g: "25" })], false],
  ["libre hidratos 151", [libre({ hidratos_g: 151 })], false],
  ["libre hidratos negativos", [libre({ hidratos_g: -1 })], false],
  ["libre hidratos con dos decimales", [libre({ hidratos_g: 24.25 })], false],
  ["libre cafeína 401", [libre({ cafeina_mg: 401 })], false],
  ["libre cafeína con decimal", [libre({ cafeina_mg: 25.5 })], false],
  ["libre cafeína 400", [libre({ cafeina_mg: 400 })], true],
  ["libre sodio 3001", [libre({ sodio_mg: 3001 })], false],
  ["libre sodio 3000", [libre({ sodio_mg: 3000 })], true],
  ["libre sodio texto", [libre({ sodio_mg: "50" })], false],
  ["libre con una clave de más", [libre({ marca: "Enervit" })], false],
  ["libre con peso", [libre({ peso_kg: 70 })], false],
  ["nombre con @", [libre({ nombre: "juan@correo.es" })], false],
  ["nombre con enlace", [libre({ nombre: "https://tienda.es" })], false],
  ["nombre con www.", [libre({ nombre: "www.tienda.es" })], false],
  ["nombre con WWW.", [libre({ nombre: "WWW.TIENDA.ES" })], false],
  ["nombre con teléfono", [libre({ nombre: "Juan 666555444" })], false],
  ["nombre con teléfono con espacios", [libre({ nombre: "Gel 666 555 444" })], false],
  ["nombre con ocho cifras (no es teléfono)", [libre({ nombre: "Gel 12345678" })], true],
  ["nombre de 41", [libre({ nombre: `${NOMBRE_40}x` })], false],
  ["nombre vacío", [libre({ nombre: "" })], false],
  ["nombre solo espacios", [libre({ nombre: "   " })], false],
  ["nombre con salto de línea", [libre({ nombre: "Gel\ncon salto" })], false],
  ["nombre con <", [libre({ nombre: "<b>gel</b>" })], false],
  ["nombre con emoji", [libre({ nombre: "Gel 🍋" })], false],
  ["nombre con dos puntos", [libre({ nombre: "Gel: limón" })], false],
  ["nombre no texto", [libre({ nombre: 5 })], false],
];

describe("2 · la respuesta `productos`: la base y el código dicen lo mismo", () => {
  it.each(CASOS)("%s", async (_desc, valor, esperado) => {
    expect(validarProductosElegidos(valor) !== null).toBe(esperado);
    expect(await b.elegidosValidos(valor)).toBe(esperado);
  });
});

/* ── 3. Las respuestas y las RPC ──────────────────────────────────────────── */

describe("3 · informes_respuestas_validas con la cafeína y los productos", () => {
  const ok = { objetivo: "terminar", cafeina_quiere: "si", cafeina_probada: "no", productos: [{ ref: GEL }, libre()] };

  it("acepta la cafeína y los productos (y el código también)", async () => {
    expect(await b.respuestasValidas(ok)).toBe(true);
    expect(validarRespuestas(ok)).not.toBeNull();
    expect(await b.respuestasValidas({ cafeina_quiere: "no", productos: null })).toBe(true);
  });

  it("rechaza un tramo de cafeína que no existe, 7 productos, un uuid malo y un nombre con «@»", async () => {
    const malas = [
      { cafeina_quiere: "a_veces" },
      { cafeina_probada: true },
      { productos: [libre(), libre(), libre(), libre(), libre(), libre(), libre()] },
      { productos: [{ ref: "123" }] },
      { productos: [libre({ nombre: "ana@x.es" })] },
      { productos: "Liquid Gel Orange" },
    ];
    for (const r of malas) {
      expect(await b.respuestasValidas(r)).toBe(false);
      expect(validarRespuestas(r)).toBeNull();
    }
  });

  it("seis entradas libres con el nombre más largo (y multibyte) y todas las demás respuestas caben en los 2 KB", async () => {
    const nombre = "Ñ".repeat(40);
    const llena = {
      tiempo_objetivo_min: 210, marca_s: 5400, objetivo: "competir", experiencia: "primera_vez", volumen_semanal_h: "mas_de_10",
      sesion_larga_min: "mas_de_180", hidratos_entreno_g_h: "mas_de_60", marca_distancia: "maraton", cafeina_quiere: "si", cafeina_probada: "si",
      productos: Array.from({ length: 6 }, () => libre({ tipo: "gominola", nombre, hidratos_g: 149.5, cafeina_mg: 400, sodio_mg: 3000 })),
    };
    const [t] = await b.admin<{ n: number }>(`select octet_length($1::jsonb::text) as n`, [JSON.stringify(llena)]);
    expect(t!.n).toBeLessThanOrEqual(2048);
    expect(await b.respuestasValidas(llena)).toBe(true);
  });

  it("por las RPC: lanzar con productos y cafeína, y la enmienda `respuesta.productos`", async () => {
    const lanzar = `select public.informe_carrera_lanzar($1::jsonb, $2, $3::jsonb, true) as r`;
    const destino = JSON.stringify({ tipo: "atleta", athlete_id: A_ANA });
    expect(await b.falla(COACH, lanzar, [destino, CAT, JSON.stringify({ productos: [{ ref: "malo" }] })])).toMatch(/respuestas_no_validas/);
    const [{ r: id }] = (await b.sql<{ r: string }>(COACH, lanzar, [destino, CAT, JSON.stringify(ok)])) as [{ r: string }];
    const [s] = await b.admin<{ solicitud: Record<string, unknown> }>(`select solicitud from public.informes_carrera where id = $1`, [id]);
    expect(s!.solicitud).toMatchObject({ cafeina_quiere: "si", productos: [{ ref: GEL }, libre()] });

    const [{ n }] = (await b.sql<{ n: number }>(COACH, `select public.informe_version_abrir($1, 'solicitud', null) as n`, [id])) as [{ n: number }];
    // El borrador guardado (como migracion-rol-prueba.test.ts): solo sobre él se enmienda.
    const version = {
      estado: "borrador",
      entradas: { respuestas: ok, parametros: {} },
      entradas_ia: { respuestas: { objetivo: "terminar", cafeina_quiere: "si", cafeina_probada: "no" } },
      cifras: { hidratos_g_h: [60, 90] },
      secciones: [{ clave: "resumen", titulo: "Resumen", texto: "Borrador", fuentes: [], origen: "ia", marcadores: [] }],
      cambios: null, reglas_version: "r1", motor_version: "m1", clima_origen: "tipico", modelo: "haiku", coste_usd: 0.01,
    };
    await b.sql(COACH, `select public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [id, n, JSON.stringify(version)]);
    const enmendar = `select public.informe_enmendar($1, $2, 'respuesta.productos', $3::jsonb, null) as r`;
    await b.sql(COACH, enmendar, [id, n, JSON.stringify([libre({ nombre: "Gel del entrenador" })])]);
    expect(await b.falla(COACH, enmendar, [id, n, JSON.stringify([libre({ nombre: "Juan 666555444" })])])).toMatch(/valor_no_valido/);
    const cafeina = `select public.informe_enmendar($1, $2, 'respuesta.cafeina_probada', $3::jsonb, null) as r`;
    await b.sql(COACH, cafeina, [id, n, JSON.stringify("si")]);
    const enm = await b.admin<{ ruta: string }>(`select ruta from public.informes_carrera_enmiendas where informe_id = $1 order by creada_at`, [id]);
    expect(enm.map((e) => e.ruta)).toEqual(["respuesta.productos", "respuesta.cafeina_probada"]);
  });
});

/* ── 4. La copia ──────────────────────────────────────────────────────────── */

describe("4 · la copia del entregable", () => {
  it("36-productos-nutricion.sql es idéntica a la migración", () => {
    expect(readFileSync(path.join(ENTREGABLES, "36-productos-nutricion.sql"), "utf8")).toBe(leer(LA_36));
  });

  it("solo crea y reemplaza: ni drop ni delete", () => {
    const sinComentarios = leer(LA_36).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\b/i);
  });
});
