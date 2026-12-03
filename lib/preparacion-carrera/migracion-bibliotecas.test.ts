// @vitest-environment node
/**
 * LA 54 (20261203100000_bibliotecas_de_hidratos.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena 24 → 44, la 49 → 52 (la misma que la de la 52):
 *   1. RLS: el entrenador ve, crea y edita solo las suyas; otro entrenador no
 *      las ve ni las toca; el atleta y `anon` no tienen ningún permiso; nadie
 *      borra;
 *   2. el trigger: editar `contenido` sube `version` y borra la firma; el
 *      nombre no; con `nutricion_firma_dn_activa` = 0 la firma no se escribe
 *      (quitarla, sí); con 1, sí (entera, no futura);
 *   3. la forma: ≤ 32 kB, momentos cerrados, sin kcal/proteína/grasa ni datos
 *      del atleta; `aprobada` exige contenido;
 *   4. la «por defecto»: una por entrenador, solo `aprobada`, se cambia en un
 *      paso; retirarla la quita;
 *   5. el informe: `biblioteca_id` solo con una `aprobada` del entrenador del
 *      informe; borrar la biblioteca la deja en null;
 *   6. pegarla dos veces y la copia del entregable;
 *   7. al recibir (`informe_auto_biblioteca`): sin el secreto, nada; con él, el
 *      contenido de la «por defecto» `aprobada` del entrenador del informe, o null.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { BIBLIOTECA_DEL_SISTEMA } from "./bibliotecas/biblioteca";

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
  "20261201100000_correo_lo_envia_el_entrenador.sql",
  "20261201190000_formulario_por_entrenador.sql",
  "20261201230000_nombre_del_formulario.sql",
  "20261202090000_nombre_en_la_guia.sql",
  "20261202120000_generar_al_recibir.sql",
];
const LA_54 = "20261203100000_bibliotecas_de_hidratos.sql";
const ENTREGABLE = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/54-bibliotecas-de-hidratos.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const OTRO = u(3);
const ATLETA_USER = u(5);
const ATLETA = u(6);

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

create table public.profiles (id uuid primary key, role text not null, display_name text);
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

insert into public.profiles values ('${BORJA}', 'coach', 'Borja'), ('${OTRO}', 'coach', 'Ana del Club'), ('${ATLETA_USER}', 'athlete', null);
insert into public.athletes (id, coach_id, user_id) values ('${ATLETA}', '${BORJA}', '${ATLETA_USER}');
`;

let db: PGlite;
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
/** Una consulta con la sesión de `uid` (null = anon). */
async function como<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role;`);
  }
}
async function falla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await como(uid, sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

const CONTENIDO = {
  alimentos: [{ clave: "arroz", hidratos_100: 78.65, unidad: "g", fija: 80, paso: 10, tope: 200, texto: "{x} g de arroz blanco (peso en crudo)", usda: { fdc_id: 169756 } }],
  plantillas: { comida: [["arroz"]], cena: [["arroz"]] },
};
const OTRO_CONTENIDO = { ...CONTENIDO, plantillas: { ...CONTENIDO.plantillas, desayuno: [["arroz"]] } };
const FIRMA = { nombre: "Laura Gómez", colegio: "CODINMA", numero: "AND-00123", fecha: "2026-11-30" };

async function crear(uid: string, nombre = "Carga clásica", contenido: unknown = CONTENIDO): Promise<string> {
  const [f] = await como<{ id: string }>(uid, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ($1, $2::jsonb) returning id`, [
    nombre,
    JSON.stringify(contenido),
  ]);
  return f!.id;
}
const fila = async (id: string) =>
  (await admin<Record<string, unknown>>(`select * from public.bibliotecas_de_hidratos where id = $1`, [id]))[0]!;
const firmar = (uid: string, id: string, f = FIRMA) =>
  como(uid, `update public.bibliotecas_de_hidratos set firma_dn_nombre = $2, firma_dn_colegio = $3, firma_dn_numero = $4, firma_dn_fecha = $5::date where id = $1`, [
    id,
    f.nombre,
    f.colegio,
    f.numero,
    f.fecha,
  ]);
const interruptor = (v: 0 | 1) => admin(`update private.informes_parametros set valor = $1 where clave = 'nutricion_firma_dn_activa'`, [v]);
const porDefecto = (uid: string, id: string | null) => como<{ r: string | null }>(uid, `select public.biblioteca_hidratos_por_defecto($1) as r`, [id]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await db.exec(leer(LA_54));
  await db.exec(leer(LA_54));
}, 120_000);

describe("1 · RLS: cada entrenador, las suyas; el atleta, nada", () => {
  it("el entrenador crea (coach_id lo pone la base, versión 1, borrador) y la ve; otro entrenador no", async () => {
    const id = await crear(BORJA);
    expect(await fila(id)).toMatchObject({ coach_id: BORJA, version: 1, estado: "borrador", por_defecto: false });
    expect(await como(BORJA, `select id from public.bibliotecas_de_hidratos where id = $1`, [id])).toHaveLength(1);
    expect(await como(OTRO, `select id from public.bibliotecas_de_hidratos where id = $1`, [id])).toHaveLength(0);
    // Ni editarla: la RLS no la encuentra.
    expect(await como(OTRO, `update public.bibliotecas_de_hidratos set nombre = 'Mía' where id = $1 returning id`, [id])).toHaveLength(0);
    expect((await fila(id)).nombre).toBe("Carga clásica");
  });

  it("no se crea a nombre de otro, ni se cambia de dueño, ni se marca la versión o la «por defecto» a mano", async () => {
    expect(await falla(OTRO, `insert into public.bibliotecas_de_hidratos (coach_id, nombre) values ($1, 'x')`, [BORJA])).toMatch(/permission denied/);
    const id = await crear(BORJA, "Dueño fijo");
    expect(await falla(BORJA, `update public.bibliotecas_de_hidratos set coach_id = $2 where id = $1`, [id, OTRO])).toMatch(/permission denied/);
    expect(await falla(BORJA, `update public.bibliotecas_de_hidratos set version = 9 where id = $1`, [id])).toMatch(/permission denied/);
    expect(await falla(BORJA, `update public.bibliotecas_de_hidratos set por_defecto = true where id = $1`, [id])).toMatch(/permission denied/);
  });

  it("el atleta y anon: ningún permiso; nadie borra", async () => {
    const id = await crear(BORJA, "No para el atleta");
    expect(await como(ATLETA_USER, `select id from public.bibliotecas_de_hidratos`)).toHaveLength(0);
    expect(await falla(ATLETA_USER, `insert into public.bibliotecas_de_hidratos (nombre) values ('mía')`)).toMatch(/row-level security|permission denied/);
    expect(await falla(null, `select id from public.bibliotecas_de_hidratos`)).toMatch(/permission denied/);
    expect(await falla(BORJA, `delete from public.bibliotecas_de_hidratos where id = $1`, [id])).toMatch(/permission denied/);
    expect(await falla(null, `select public.biblioteca_hidratos_por_defecto(null)`)).toMatch(/permission denied/);
    expect(await falla(ATLETA_USER, `select public.biblioteca_hidratos_por_defecto(null)`)).toMatch(/no_es_tuyo/);
  });
});

describe("2 · la versión y la firma", () => {
  it("cambiar el contenido sube la versión; el nombre o el estado, no", async () => {
    const id = await crear(BORJA, "Versionada");
    await como(BORJA, `update public.bibliotecas_de_hidratos set nombre = 'Versionada 2' where id = $1`, [id]);
    expect((await fila(id)).version).toBe(1);
    await como(BORJA, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb where id = $1`, [id, JSON.stringify(OTRO_CONTENIDO)]);
    expect((await fila(id)).version).toBe(2);
    // El mismo contenido otra vez no es un cambio.
    await como(BORJA, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb where id = $1`, [id, JSON.stringify(OTRO_CONTENIDO)]);
    expect((await fila(id)).version).toBe(2);
  });

  it("con el interruptor a 0 (por defecto) la firma no se escribe, ni al crear", async () => {
    expect((await admin<{ valor: string }>(`select valor::text from private.informes_parametros where clave = 'nutricion_firma_dn_activa'`))[0]!.valor).toBe("0");
    const id = await crear(BORJA, "Sin firma");
    let error = "NO FALLÓ";
    try {
      await firmar(BORJA, id);
    } catch (e) {
      error = (e as Error).message;
    }
    expect(error).toMatch(/firma_no_activa/);
    expect((await fila(id)).firma_dn_nombre).toBeNull();
    // Ni por service_role, que se salta la RLS pero no el trigger.
    const comoAdmin = await admin(
      `update public.bibliotecas_de_hidratos set firma_dn_nombre = 'X', firma_dn_colegio = 'Y', firma_dn_numero = '1', firma_dn_fecha = current_date where id = $1`,
      [id],
    ).then(
      () => "NO FALLÓ",
      (e: Error) => e.message,
    );
    expect(comoAdmin).toMatch(/firma_no_activa/);
    // La función de la pantalla dice que no.
    expect((await como<{ r: boolean }>(BORJA, `select public.bibliotecas_firma_activa() as r`))[0]!.r).toBe(false);
  });

  it("con 1: se anota entera y no futura; editar el contenido la borra; quitarla, siempre", async () => {
    await interruptor(1);
    try {
      expect((await como<{ r: boolean }>(BORJA, `select public.bibliotecas_firma_activa() as r`))[0]!.r).toBe(true);
      expect((await como<{ r: boolean }>(ATLETA_USER, `select public.bibliotecas_firma_activa() as r`))[0]!.r).toBe(false);
      const id = await crear(BORJA, "Firmada");
      await firmar(BORJA, id);
      expect(await fila(id)).toMatchObject({ firma_dn_nombre: "Laura Gómez", firma_dn_numero: "AND-00123", version: 1 });
      // A medias, no (CHECK); futura, no.
      expect(await falla(BORJA, `update public.bibliotecas_de_hidratos set firma_dn_numero = null where id = $1`, [id])).toMatch(/firma_entera/);
      const otra = await crear(BORJA, "Firma futura");
      let error = "NO FALLÓ";
      try {
        await firmar(BORJA, otra, { ...FIRMA, fecha: "2999-01-01" });
      } catch (e) {
        error = (e as Error).message;
      }
      expect(error).toMatch(/firma_no_valida/);
      // Editar el contenido: versión 2 y sin firma.
      await como(BORJA, `update public.bibliotecas_de_hidratos set contenido = $2::jsonb where id = $1`, [id, JSON.stringify(OTRO_CONTENIDO)]);
      expect(await fila(id)).toMatchObject({ version: 2, firma_dn_nombre: null, firma_dn_colegio: null, firma_dn_numero: null, firma_dn_fecha: null });
      // Volver a firmar y, con el interruptor a 0, quitarla sí se puede.
      await firmar(BORJA, id);
      await interruptor(0);
      await como(BORJA, `update public.bibliotecas_de_hidratos set firma_dn_nombre = null, firma_dn_colegio = null, firma_dn_numero = null, firma_dn_fecha = null where id = $1`, [id]);
      expect((await fila(id)).firma_dn_nombre).toBeNull();
    } finally {
      await interruptor(0);
    }
  });
});

describe("3 · la forma del contenido", () => {
  it("rechaza otros nutrientes, datos del atleta, momentos fuera del enum, forma mala y más de 32 kB", async () => {
    const malos: unknown[] = [
      { ...CONTENIDO, alimentos: [{ ...CONTENIDO.alimentos[0], kcal: 350 }] },
      { ...CONTENIDO, alimentos: [{ ...CONTENIDO.alimentos[0], proteina_g: 20 }] },
      { ...CONTENIDO, extra: { grasa: 10 } },
      { ...CONTENIDO, extra: { peso_kg: 70 } },
      { ...CONTENIDO, plantillas: { ...CONTENIDO.plantillas, almuerzo_del_lunes: [["arroz"]] } },
      { alimentos: {}, plantillas: {} },
      { alimentos: [] },
      [],
      { ...CONTENIDO, relleno: "x".repeat(33_000) },
    ];
    for (const c of malos) {
      expect(await falla(BORJA, `insert into public.bibliotecas_de_hidratos (nombre, contenido) values ('Mala', $1::jsonb)`, [JSON.stringify(c)])).toMatch(
        /check constraint/,
      );
    }
    // El nombre: 1–80, sin espacios alrededor.
    expect(await falla(BORJA, `insert into public.bibliotecas_de_hidratos (nombre) values ('   ')`)).toMatch(/check constraint/);
    expect(await falla(BORJA, `insert into public.bibliotecas_de_hidratos (nombre) values ($1)`, ["x".repeat(81)])).toMatch(/check constraint/);
    // `despues_de_meta` sí es un momento.
    await crear(BORJA, "Con después de meta", { ...CONTENIDO, plantillas: { ...CONTENIDO.plantillas, despues_de_meta: [["arroz"]] } });
  });

  it("la biblioteca del sistema (raciones-de-hidratos.json) cabe y se aprueba", async () => {
    const id = await crear(BORJA, "Del sistema", BIBLIOTECA_DEL_SISTEMA);
    await como(BORJA, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [id]);
    expect((await fila(id)).estado).toBe("aprobada");
  });

  it("`aprobada` exige contenido", async () => {
    const vacia = await crear(BORJA, "Vacía", { alimentos: [], plantillas: {} });
    expect(await falla(BORJA, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [vacia])).toMatch(/aprobada_con_contenido/);
    const llena = await crear(BORJA, "Llena");
    await como(BORJA, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [llena]);
    expect((await fila(llena)).estado).toBe("aprobada");
  });
});

describe("4 · la «por defecto»", () => {
  it("solo una aprobada suya; cambiarla quita la anterior; retirarla la quita; null la quita", async () => {
    const a = await crear(OTRO, "A");
    const b = await crear(OTRO, "B");
    expect(await falla(OTRO, `select public.biblioteca_hidratos_por_defecto($1)`, [a])).toMatch(/no_aprobada/);
    await como(OTRO, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id in ($1, $2)`, [a, b]);
    expect((await porDefecto(OTRO, a))[0]!.r).toBe(a);
    expect((await porDefecto(OTRO, b))[0]!.r).toBe(b);
    const defectos = () => admin<{ id: string }>(`select id from public.bibliotecas_de_hidratos where coach_id = $1 and por_defecto`, [OTRO]);
    expect(await defectos()).toEqual([{ id: b }]);
    // La de otro entrenador, no.
    const deBorja = await crear(BORJA, "De Borja");
    expect(await falla(OTRO, `select public.biblioteca_hidratos_por_defecto($1)`, [deBorja])).toMatch(/no_es_tuyo/);
    // Retirarla le quita el «por defecto».
    await como(OTRO, `update public.bibliotecas_de_hidratos set estado = 'retirada' where id = $1`, [b]);
    expect(await defectos()).toEqual([]);
    await porDefecto(OTRO, a);
    await porDefecto(OTRO, null);
    expect(await defectos()).toEqual([]);
    // Dos «por defecto» a la vez, ni por service_role.
    await admin(`update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [b]);
    await admin(`update public.bibliotecas_de_hidratos set por_defecto = true where id = $1`, [a]);
    expect(await admin(`update public.bibliotecas_de_hidratos set por_defecto = true where id = $1`, [b]).then(() => "NO FALLÓ", (e: Error) => e.message)).toMatch(
      /duplicate key|unique/,
    );
  });
});

describe("5 · la biblioteca de un informe", () => {
  async function informe(athlete: string): Promise<string> {
    const [f] = await admin<{ id: string }>(
      `insert into public.informes_carrera (athlete_id, coach_id, fecha_carrera) values ($1, $2, current_date + 30) returning id`,
      [athlete, BORJA],
    );
    return f!.id;
  }

  it("solo una aprobada del entrenador del informe; null siempre; borrar la biblioteca la deja en null", async () => {
    const inf = await informe(ATLETA);
    const borrador = await crear(BORJA, "Para informe (borrador)");
    const aprobada = await crear(BORJA, "Para informe");
    await como(BORJA, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [aprobada]);
    const deOtro = await crear(OTRO, "De Ana");
    await admin(`update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [deOtro]);

    const asignar = (uid: string, b: string | null) => como(uid, `select public.informe_biblioteca_asignar($1, $2)`, [inf, b]);
    expect(await falla(BORJA, `select public.informe_biblioteca_asignar($1, $2)`, [inf, borrador])).toMatch(/no_valida/);
    expect(await falla(BORJA, `select public.informe_biblioteca_asignar($1, $2)`, [inf, deOtro])).toMatch(/no_es_tuyo/);
    expect(await falla(OTRO, `select public.informe_biblioteca_asignar($1, $2)`, [inf, deOtro])).toMatch(/no_es_tuyo/);
    expect(await falla(ATLETA_USER, `select public.informe_biblioteca_asignar($1, null)`, [inf])).toMatch(/no_es_tuyo/);
    // Ni por service_role con la de otro entrenador (la guarda es un trigger).
    expect(await admin(`update public.informes_carrera set biblioteca_id = $2 where id = $1`, [inf, deOtro]).then(() => "NO FALLÓ", (e: Error) => e.message)).toMatch(
      /no_valida/,
    );

    await asignar(BORJA, aprobada);
    expect((await admin<{ b: string }>(`select biblioteca_id as b from public.informes_carrera where id = $1`, [inf]))[0]!.b).toBe(aprobada);
    // Retirarla después no rompe el informe (lo aprobado manda con su copia).
    await como(BORJA, `update public.bibliotecas_de_hidratos set estado = 'retirada' where id = $1`, [aprobada]);
    await admin(`update public.informes_carrera set fecha_carrera = fecha_carrera + 1 where id = $1`, [inf]);
    // El borrado del entrenador (cascada) deja el informe en null.
    await admin(`delete from public.bibliotecas_de_hidratos where id = $1`, [aprobada]);
    expect((await admin<{ b: string | null }>(`select biblioteca_id as b from public.informes_carrera where id = $1`, [inf]))[0]!.b).toBeNull();
    await asignar(BORJA, null);
  });
});

describe("6 · la copia y la forma", () => {
  it("la copia de aplicar-en-supabase es idéntica y no lleva ningún `drop` ni `delete`", () => {
    expect(readFileSync(ENTREGABLE, "utf8")).toBe(leer(LA_54));
    const sinComentarios = leer(LA_54).replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
  });

  it("ninguna columna de kcal, proteína, grasa ni del atleta", async () => {
    const cols = (await admin<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'bibliotecas_de_hidratos'`)).map((r) => r.c);
    expect(cols.join(" ")).not.toMatch(/kcal|prote|grasa|fibra|peso|athlete|alerg/);
  });

  it("el tope de bibliotecas por entrenador", async () => {
    await admin(`update private.informes_parametros set valor = 0 where clave = 'max_bibliotecas_por_entrenador'`);
    try {
      expect(await falla(BORJA, `insert into public.bibliotecas_de_hidratos (nombre) values ('Una más')`)).toMatch(/demasiadas/);
    } finally {
      await admin(`update private.informes_parametros set valor = 50 where clave = 'max_bibliotecas_por_entrenador'`);
    }
  });
});

describe("7 · al recibir: `informe_auto_biblioteca` (secreto)", () => {
  const LUIS = u(7);
  const alRecibir = (informe: string, secreto: string | null = "x") =>
    como<{ r: unknown }>(null, `select public.informe_auto_biblioteca($1, $2) as r`, [secreto, informe]).then((f) => f[0]!.r);

  it("sin el secreto (o con otro), error; con él, la «por defecto» aprobada o null", async () => {
    await admin(`insert into public.profiles values ($1, 'coach', 'Luis')`, [LUIS]);
    await admin(`insert into public.athletes (id, coach_id) values ($1, $2)`, [u(8), LUIS]);
    const [f] = await admin<{ id: string }>(
      `insert into public.informes_carrera (athlete_id, coach_id, fecha_carrera) values ($1, $2, current_date + 30) returning id`,
      [u(8), LUIS],
    );
    const inf = f!.id;
    expect(await falla(null, `select public.informe_auto_biblioteca(null, $1)`, [inf])).toMatch(/secreto no válido/);
    expect(await falla(null, `select public.informe_auto_biblioteca('mal', $1)`, [inf])).toMatch(/secreto no válido/);

    // Sin ninguna biblioteca, o con una aprobada que no es la «por defecto»: null.
    expect(await alRecibir(inf)).toBeNull();
    const id = await crear(LUIS, "La de Luis");
    await como(LUIS, `update public.bibliotecas_de_hidratos set estado = 'aprobada' where id = $1`, [id]);
    expect(await alRecibir(inf)).toBeNull();

    // La «por defecto» aprobada: su contenido.
    await porDefecto(LUIS, id);
    expect(await alRecibir(inf)).toEqual(CONTENIDO);
    // La de otro entrenador nunca (OTRO tiene «por defecto» desde el bloque 4), ni un informe que no existe.
    expect(await alRecibir(u(999))).toBeNull();
    // Retirada: ya no es la «por defecto» y vuelve a null.
    await como(LUIS, `update public.bibliotecas_de_hidratos set estado = 'retirada' where id = $1`, [id]);
    expect(await alRecibir(inf)).toBeNull();
  });
});
