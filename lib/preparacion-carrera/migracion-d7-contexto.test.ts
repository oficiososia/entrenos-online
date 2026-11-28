// @vitest-environment node
/**
 * LA 33 (20261128200000_d7_contexto.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 32 en su orden; cada arreglo, con y sin ella:
 *   · `informe_d7_contexto`: lo que el cron de D-7 necesita de lo entregado y
 *     que la RLS no le deja leer sin sesión (el modo, la estructura de la fila
 *     y las enmiendas vigentes), solo con el secreto;
 *   · `informe_enmendar` y los parámetros: las tres formas de un parámetro
 *     (número, `{min, max}`, tabla por distancia), dos tramos en la ruta y el
 *     `antes` leído con la regla en MAYÚSCULAS.
 *
 * Esquema mínimo como el de migracion-ataques.test.ts. La copia de
 * docs/entregables es idéntica (último test).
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
];
const LA_33 = "20261128200000_d7_contexto.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const U_ANA = u(11);
const A_ANA = u(21);
const S_PREP = "s3creto-preparar";
const HASH = "ab".repeat(32);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_secret is null or not (p_name = 'preparar_carrera' and p_secret = '${S_PREP}') then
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

grant usage on schema public to anon, authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${U_ANA}', 'atleta');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}');
`;

const SECCIONES = (texto: string) => [{ clave: "resumen", titulo: "Resumen", texto, fuentes: [], origen: "ia" }];
const ENTRADAS = { respuestas: { objetivo: "terminar" }, parametros: { R1: { techo_absoluto_gh: 80 } } };
const contenido = (texto: string) =>
  JSON.stringify({
    estado: "borrador",
    entradas: ENTRADAS,
    entradas_ia: { respuestas: { objetivo: "terminar" } },
    cifras: { hidratos_g_h: [60, 90] },
    secciones: SECCIONES(texto),
    reglas_version: "r1",
    motor_version: "m1",
    clima_origen: "tipico",
  });
const final = (texto: string) =>
  JSON.stringify({
    entradas: ENTRADAS,
    entradas_ia: { respuestas: { objetivo: "terminar" } },
    cifras: { hidratos_g_h: [60, 90] },
    secciones: SECCIONES(texto),
    cambios: null,
    reglas_version: "r1",
    clima_origen: "tipico",
    modelo: null,
    coste_usd: null,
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
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<T>(sql, params)).rows;
  }
  abrir = (id: string, motivo = "regenerar") => this.rpc<number>(COACH, `public.informe_version_abrir($1, $2, null)`, [id, motivo]);
  guardar = (id: string, n: number, texto: string) => this.rpc<number>(COACH, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [id, n, contenido(texto)]);
  enmendar = (id: string, n: number, ruta: string, despues: unknown) =>
    this.rpc<string>(COACH, `public.informe_enmendar($1, $2, $3, $4::jsonb, null)`, [id, n, ruta, JSON.stringify(despues)]);
  enmendarFalla = (id: string, n: number, ruta: string, despues: unknown) =>
    this.falla(COACH, `public.informe_enmendar($1, $2, $3, $4::jsonb, null)`, [id, n, ruta, JSON.stringify(despues)]);

  private carreras = 0;

  /**
   * Un expediente NUEVO de Ana (cada uno con su carrera del catálogo: lanzar
   * reutiliza el de la misma carrera) con una versión abierta; con `entregar`,
   * aprobada (con una nota) y entregada por Nexo.
   */
  async expediente(entregar: boolean): Promise<{ id: string; n: number; nota: string | null }> {
    const cat = u(1000 + ++this.carreras);
    await this.admin(
      `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
       values ($1, $2, 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
      [cat, `maraton-${this.carreras}`],
    );
    const id = await this.rpc<string>(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, null)`, [JSON.stringify({ tipo: "atleta", athlete_id: A_ANA }), cat]);
    const n = await this.abrir(id, "solicitud");
    await this.guardar(id, n, "Borrador");
    if (!entregar) return { id, n, nota: null };
    const nota = await this.enmendar(id, n, "nota.cabecera", "Sal tranquila.");
    await this.rpc(COACH, `public.informe_aprobar($1, $2, $3::jsonb, $4, 'sola_si_no_cambia')`, [id, n, final("Aprobado"), HASH]);
    await this.rpc(COACH, `public.informe_entregar(null, $1, $2, 'nexo', 'ok')`, [id, n]);
    return { id, n, nota };
  }
}

async function montar(conLa33: boolean): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  if (conLa33) {
    // Pegarla dos veces.
    await db.exec(leer(LA_33));
    await db.exec(leer(LA_33));
  }
  return new Base(db);
}

let con: Base;
let sin: Base;

beforeAll(async () => {
  [con, sin] = await Promise.all([montar(true), montar(false)]);
}, 60_000);

describe("informe_d7_contexto: lo entregado para el cron, solo con el secreto", () => {
  it("sin la 33 no existe (el cron deja toda D-7 por revisar)", async () => {
    const { id } = await sin.expediente(true);
    expect(await sin.falla(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, id])).toMatch(/does not exist/);
  });

  it("sin secreto, o con uno malo, nada; ni con la sesión del entrenador", async () => {
    const { id } = await con.expediente(true);
    for (const s of [null, "", "otro"]) expect(await con.falla(null, `public.informe_d7_contexto($1, $2)`, [s, id]), String(s)).toMatch(/secreto no válido/);
    expect(await con.falla(COACH, `public.informe_d7_contexto(null, $1)`, [id])).toMatch(/secreto no válido/);
  });

  it("da el modo, la estructura de la FILA y las enmiendas vigentes; sin entradas_ia ni autores", async () => {
    const { id, n, nota } = await con.expediente(true);
    const r = await con.rpc<Record<string, unknown>>(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, id]);
    expect(r).toMatchObject({ d7_modo: "sola_si_no_cambia", version: n, entradas: ENTRADAS, cifras: { hidratos_g_h: [60, 90] }, editadas_despues: false });
    expect(r.secciones).toEqual(SECCIONES("Aprobado"));
    expect(r.enmiendas).toEqual([expect.objectContaining({ id: nota, ruta: "nota.cabecera", despues: "Sal tranquila.", version_n: n, retirada_at: null, conflicto_en: null })]);
    expect(Object.keys(r).sort()).toEqual(["cifras", "d7_modo", "editadas_despues", "enmiendas", "entradas", "secciones", "version"]);
    expect(Object.keys((r.enmiendas as Array<Record<string, unknown>>)[0]!)).not.toContain("autor");
  });

  it("si el entrenador toca una enmienda DESPUÉS de aprobar, `editadas_despues` (la D-7 se queda por revisar)", async () => {
    const { id } = await con.expediente(true);
    const m = await con.abrir(id);
    await con.guardar(id, m, "Otro borrador");
    await con.enmendar(id, m, "texto.resumen", "Cambio sin aprobar.");
    const r = await con.rpc<Record<string, unknown>>(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, id]);
    expect(r.editadas_despues).toBe(true);
    // Vigentes: la nota aprobada y la nueva.
    expect((r.enmiendas as Array<{ ruta: string }>).map((e) => e.ruta).sort()).toEqual(["nota.cabecera", "texto.resumen"]);
  });

  it("sin nada entregado, o un id que no existe, null", async () => {
    const { id } = await con.expediente(false);
    expect(await con.rpc(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, id])).toBeNull();
    expect(await con.rpc(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, u(999)])).toBeNull();
  });
});

describe("informe_enmendar y los parámetros (motor/enmiendas.ts)", () => {
  it("una banda de R1 ({min, max}) y las tablas por distancia de R5 y R9: antes no se guardaban", async () => {
    for (const [ruta, valor] of [
      ["parametro.r1.banda_media_gh", { min: 30, max: 50 }],
      ["parametro.r5.dias", { marathon: { min: 10, max: 20 }, "70.3": { min: 10, max: 14 } }],
      ["parametro.r9.pct_ftp", {}],
    ] as const) {
      const a = await sin.expediente(false);
      expect(await sin.enmendarFalla(a.id, a.n, ruta, valor), ruta).toMatch(/valor_no_valido/);
      const b = await con.expediente(false);
      expect(await con.enmendarFalla(b.id, b.n, ruta, valor), ruta).toBe("NO FALLÓ");
    }
  });

  it("los números siguen valiendo; las formas raras, no", async () => {
    const { id, n } = await con.expediente(false);
    expect(await con.enmendarFalla(id, n, "parametro.r7.k_riegel", 1.08)).toBe("NO FALLÓ");
    for (const malo of [
      "60",
      [30, 50],
      { min: 50, max: 30 },
      { min: 30 },
      { min: 30, max: 50, paso: 1 },
      { min: "30", max: 50 },
      { marathon: { min: 10, max: 20 }, ironman: 3 },
      { "Ironman!": { min: 1, max: 2 } },
      Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`d${i}`, { min: 1, max: 2 }])),
      null,
    ]) {
      expect(await con.enmendarFalla(id, n, "parametro.r1.banda_media_gh", malo), JSON.stringify(malo)).toMatch(/valor_no_valido/);
    }
  });

  it("la ruta de un parámetro tiene dos tramos (antes valía uno o tres)", async () => {
    for (const ruta of ["parametro.r1", "parametro.r1.banda.media"]) {
      const a = await sin.expediente(false);
      expect(await sin.enmendarFalla(a.id, a.n, ruta, 50), ruta).toBe("NO FALLÓ");
      const b = await con.expediente(false);
      expect(await con.enmendarFalla(b.id, b.n, ruta, 50), ruta).toMatch(/ruta_no_valida/);
    }
  });

  it("el `antes` se lee con la regla en MAYÚSCULAS (antes salía null)", async () => {
    const antes = async (b: Base) => {
      const { id, n } = await b.expediente(false);
      const e = await b.enmendar(id, n, "parametro.r1.techo_absoluto_gh", 70);
      return (await b.admin<{ antes: unknown }>(`select antes from public.informes_carrera_enmiendas where id = $1`, [e]))[0]!.antes;
    };
    expect(await antes(sin)).toBeNull();
    expect(await antes(con)).toBe(80);
  });

  it("lo demás, igual que en la 30 (texto, ocultar, respuesta)", async () => {
    const { id, n } = await con.expediente(false);
    const e = await con.enmendar(id, n, "texto.resumen", "Nuevo texto.");
    expect((await con.admin<{ antes: unknown }>(`select antes from public.informes_carrera_enmiendas where id = $1`, [e]))[0]!.antes).toBe("Borrador");
    expect(await con.enmendarFalla(id, n, "ocultar.resumen", "sí")).toMatch(/valor_no_valido/);
    expect(await con.enmendarFalla(id, n, "texto.resumen", 3)).toMatch(/valor_no_valido/);
  });
});

it("la copia de docs/entregables es idéntica", () => {
  expect(readFileSync(path.join(ENTREGABLES, "33-d7-contexto.sql"), "utf8")).toBe(leer(LA_33));
});
