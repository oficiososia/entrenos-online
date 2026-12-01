// @vitest-environment node
/**
 * LA 45 (20261201145000_animadores.sql, la página para quien anima, F6) ejecutada
 * DE VERDAD sobre PGlite, encima de la cadena 24 → 41 en su orden:
 *   1. crear: solo el atleta dueño, solo un informe ENTREGADO y con fecha por
 *      venir; la ficha en claro sale una vez y la base guarda solo su huella;
 *      crear otro quita el anterior; 10 al día como mucho;
 *   2. ver (secreto `preparar_carrera`): lo mínimo, SIN salud, peso, tomas,
 *      cafeína ni nombre; null con ficha mala, quitada o caducada (D+2);
 *   3. quitar: solo el dueño; deja de valer al momento;
 *   4. la RLS: el atleta ve los suyos sin la huella; nadie escribe por la tabla;
 *   5. pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 * El esquema mínimo, el de migracion-formulario-por-entrenador.test.ts.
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
  "20261129100000_motor_rol_prueba.sql",
  "20261129120000_productos_nutricion.sql",
  "20261129130000_chat_lo_ve_el_entrenador.sql",
  "20261129140000_carreras_mapa_base.sql",
  "20261129150000_d7_revisar.sql",
  "20261129160000_productos_variantes.sql",
  "20261130100000_formulario_sin_correo.sql",
];
const LA_45 = "20261201145000_animadores.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const USUARIA = u(5);
const OTRA = u(6);
const ATLETA = u(50);
const ATLETA_OTRA = u(60);
const HEX64 = /^[0-9a-f]{64}$/;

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

insert into public.profiles values ('${COACH}', 'coach'), ('${USUARIA}', 'athlete'), ('${OTRA}', 'athlete');
insert into public.athletes (id, coach_id, user_id) values ('${ATLETA}', '${COACH}', '${USUARIA}'), ('${ATLETA_OTRA}', '${COACH}', '${OTRA}');
`;

let db: PGlite;
async function como(uid: string | null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
}
async function admin<T = Record<string, unknown>>(s: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(s, params)).rows;
}
async function sql<T = Record<string, unknown>>(uid: string | null, s: string, params: unknown[] = []): Promise<T[]> {
  await como(uid);
  return (await db.query<T>(s, params)).rows;
}
async function falla(uid: string | null, s: string, params: unknown[] = []): Promise<string> {
  try {
    await sql(uid, s, params);
  } catch (e) {
    return (e as Error).message;
  }
  return "NO FALLÓ";
}

/** Lo que trae una versión entregada de verdad: con salud, tomas y cafeína que NO deben salir. */
const CARRERA = {
  clave: "maraton-valencia",
  edicion: 2026,
  nombre: "Maratón Valencia",
  fecha: "2026-12-06",
  ciudad: "Valencia",
  distancia_oficial: "Maratón",
  web_oficial: "https://www.valenciaciudaddelrunning.com",
  hora_salida: "08:15",
  recorrido: { carrera: { distancia_m: 42195, perfil: "secreto-no", descripcion: "no hace falta" } },
  normativa_texto: "no hace falta",
  logistica: {
    salida: { lugar: "Plaça de la Marató", lat: 39.45, lon: -0.35 },
    meta: { lugar: "Ciutat de les Arts", lat: 39.455, lon: -0.352 },
    encuentro: { puntos: [{ nombre: "A", lugar: "Jardines del Aqua", lat: 39.456, lon: -0.345 }], url: "https://x.es" },
    consigna: { lugar: "Carpas", cierre: null, url: null },
    llegada: {
      hechos: [
        { tema: "transporte", texto: "Metro L10", url: "https://x.es" },
        { tema: "aparcamiento", texto: "Parking 8 €", url: "https://x.es" },
        { tema: "cortes", texto: "Zona cerrada", url: "https://x.es" },
      ],
    },
    tras_la_meta: { hechos: [{ tema: "encuentro", texto: "Quedad en A", url: "https://x.es" }, { tema: "duchas", texto: "Duchas", url: "https://x.es" }] },
  },
};
const PLAN = {
  triatlon: false,
  salida: { hora: "09:25", oficial: "08:15", oleada: { n: 8, hora: "09:25", marca_desde: "3:56:00", marca_hasta: "4:09:59" }, por: "marca", tiempo_s: 14400, oleadas: [] },
  pasos: [
    { km: 5, tipo: "km", tiempo_s: { rapido: 1680, lento: 1740 }, hora: { desde: "09:53", hasta: "09:54" } },
    { km: 42.2, tipo: "meta", tiempo_s: { rapido: 14200, lento: 14800 }, hora: { desde: "13:21", hasta: "13:31" } },
  ],
  hidratos: { g_h: 60 },
  cafeina: { mg: 200 },
  tomas: { lista: ["gel"] },
  sanitario: { bandera: "x" },
};

const diasDesdeHoy = (n: number) => `current_date + ${n}`;
async function informe(o: { athlete?: string; estado?: string; fecha?: string | null; plan?: boolean } = {}): Promise<string> {
  const [r] = await admin<{ id: string }>(
    `insert into public.informes_carrera (athlete_id, estado, fecha_carrera, entradas, cifras)
     values ($1, $2, ${o.fecha === null ? "null" : (o.fecha ?? diasDesdeHoy(10))}, $3::jsonb, $4::jsonb) returning id`,
    [
      o.athlete ?? ATLETA,
      o.estado ?? "listo",
      JSON.stringify({ respuestas: {}, carrera: CARRERA, atleta: { peso_kg: 70 } }),
      JSON.stringify(o.plan === false ? { avisos: [] } : { avisos: [], plan: PLAN, hidratos_g_h: { min: 60, max: 90 } }),
    ],
  );
  return r!.id;
}
const crear = async (uid: string | null, id: string) =>
  (await sql<{ r: Record<string, unknown> }>(uid, `select public.informe_carrera_animadores_crear($1) as r`, [id]))[0]!.r;
const ver = async (ficha: string, secreto = "x") =>
  (await sql<{ r: Record<string, unknown> | null }>(null, `select public.informe_carrera_animadores_ver($1, $2) as r`, [secreto, ficha]))[0]!.r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  // Pegarla dos veces.
  await db.exec(leer(LA_45));
  await db.exec(leer(LA_45));
}, 120_000);

/* ── 1. Crear ──────────────────────────────────────────────────────────────── */

describe("1 · crear: solo el dueño, solo lo entregado", () => {
  it("devuelve la ficha UNA vez y guarda solo su huella, con la caducidad del D+2", async () => {
    const id = await informe();
    const r = await crear(USUARIA, id);
    expect(r.resultado).toBe("ok");
    expect(String(r.ficha)).toMatch(HEX64);
    const filas = await admin<{ huella: string; caduca_ok: boolean }>(
      `select huella, caduca_at = ((fecha_carrera + 3)::timestamp at time zone 'Europe/Madrid') as caduca_ok
         from public.informes_carrera_animadores a join public.informes_carrera i on i.id = a.informe_id where a.informe_id = $1`,
      [id],
    );
    expect(filas).toHaveLength(1);
    expect(filas[0]!.huella).not.toBe(r.ficha);
    expect(filas[0]!.huella).toMatch(HEX64);
    expect(filas[0]!.caduca_ok).toBe(true);
  });

  it("otro atleta, o sin sesión, no puede (42501, sin decir si existe)", async () => {
    const id = await informe();
    expect(await falla(OTRA, `select public.informe_carrera_animadores_crear($1)`, [id])).toMatch(/no es tuyo/);
    expect(await falla(null, `select public.informe_carrera_animadores_crear($1)`, [id])).toMatch(/permission denied|sin sesión/);
    expect(await falla(USUARIA, `select public.informe_carrera_animadores_crear($1)`, [u(9999)])).toMatch(/no es tuyo/);
  });

  it("sin entregar, sin plan, sin fecha o ya pasada (D+3), no hay enlace", async () => {
    expect((await crear(USUARIA, await informe({ estado: "pendiente" }))).resultado).toBe("sin_entregar");
    expect((await crear(USUARIA, await informe({ plan: false }))).resultado).toBe("sin_entregar");
    expect((await crear(USUARIA, await informe({ fecha: null }))).resultado).toBe("sin_fecha");
    expect((await crear(USUARIA, await informe({ fecha: diasDesdeHoy(-4) }))).resultado).toBe("pasada");
    // El D+1 aún vale (la familia mira las fotos al día siguiente).
    expect((await crear(USUARIA, await informe({ fecha: diasDesdeHoy(-1) }))).resultado).toBe("ok");
  });

  it("crear otro quita el anterior: un solo enlace vivo", async () => {
    const id = await informe();
    const a = await crear(USUARIA, id);
    const b = await crear(USUARIA, id);
    expect(await ver(String(a.ficha))).toBeNull();
    expect(await ver(String(b.ficha))).not.toBeNull();
    const [n] = await admin<{ n: number }>(`select count(*)::int as n from public.informes_carrera_animadores where informe_id = $1 and quitado_at is null`, [id]);
    expect(n!.n).toBe(1);
  });

  it("10 al día por informe como mucho", async () => {
    const id = await informe();
    for (let i = 0; i < 10; i++) expect((await crear(USUARIA, id)).resultado).toBe("ok");
    expect((await crear(USUARIA, id)).resultado).toBe("demasiadas");
  });
});

/* ── 2. Ver ────────────────────────────────────────────────────────────────── */

describe("2 · ver: lo mínimo de la versión entregada", () => {
  it("trae la carrera, su oleada, los pasos, la salida, la meta y el encuentro", async () => {
    const r = await crear(USUARIA, await informe());
    const v = (await ver(String(r.ficha)))!;
    expect(v).not.toBeNull();
    expect((v.carrera as Record<string, unknown>).nombre).toBe("Maratón Valencia");
    expect((v.carrera as Record<string, unknown>).recorrido).toEqual({ bici: { distancia_m: null }, carrera: { distancia_m: 42195 } });
    expect(v.salida).toEqual({ hora: "09:25", oficial: "08:15", oleada: { n: 8, hora: "09:25" } });
    expect((v.pasos as unknown[]).length).toBe(2);
    const l = v.logistica as Record<string, unknown>;
    expect(Object.keys(l).sort()).toEqual(["encuentro", "llegada", "meta", "salida", "tras_la_meta"]);
    expect((l.llegada as Array<{ tema: string }>).map((h) => h.tema)).toEqual(["transporte", "cortes"]);
    expect((l.tras_la_meta as Array<{ tema: string }>).map((h) => h.tema)).toEqual(["encuentro"]);
  });

  it("NADA de salud, peso, tomas, cafeína, hidratos, marca de la oleada ni identificadores", async () => {
    const r = await crear(USUARIA, await informe());
    const texto = JSON.stringify(await ver(String(r.ficha)));
    for (const prohibido of ["peso", "hidratos", "cafeina", "tomas", "sanitario", "marca_desde", "marca_hasta", "tiempo_s\":14400", "athlete", "informe_id", "consigna", "aparcamiento", "duchas", "perfil", "normativa", "respuestas"])
      expect(texto).not.toContain(prohibido);
  });

  it("null con ficha mala, con otro secreto (42501), quitada o caducada", async () => {
    expect(await ver("z".repeat(64))).toBeNull();
    expect(await ver("a".repeat(64))).toBeNull();
    expect(await falla(null, `select public.informe_carrera_animadores_ver('mal', $1)`, ["a".repeat(64)])).toMatch(/secreto no válido/);
    const id = await informe();
    const r = await crear(USUARIA, id);
    // La carrera se movió al pasado (la fila es la entregada): deja de valer aunque el enlace no haya caducado.
    await admin(`update public.informes_carrera set fecha_carrera = current_date - 3 where id = $1`, [id]);
    expect(await ver(String(r.ficha))).toBeNull();
  });

  it("si el informe deja de estar entregado, no se ve", async () => {
    const id = await informe();
    const r = await crear(USUARIA, id);
    await admin(`update public.informes_carrera set estado = 'error' where id = $1`, [id]);
    expect(await ver(String(r.ficha))).toBeNull();
  });
});

/* ── 3. Quitar ─────────────────────────────────────────────────────────────── */

describe("3 · quitar: solo el dueño, al momento", () => {
  it("lo quita y deja de verse; otro no puede", async () => {
    const id = await informe();
    const r = await crear(USUARIA, id);
    expect(await falla(OTRA, `select public.informe_carrera_animadores_quitar($1)`, [id])).toMatch(/no es tuyo/);
    expect((await sql<{ r: boolean }>(USUARIA, `select public.informe_carrera_animadores_quitar($1) as r`, [id]))[0]!.r).toBe(true);
    expect(await ver(String(r.ficha))).toBeNull();
    expect((await sql<{ r: boolean }>(USUARIA, `select public.informe_carrera_animadores_quitar($1) as r`, [id]))[0]!.r).toBe(false);
  });
});

/* ── 4. La RLS ─────────────────────────────────────────────────────────────── */

describe("4 · la tabla: el atleta ve los suyos, sin huella; nadie escribe", () => {
  it("ve los suyos y no los de otra", async () => {
    const id = await informe();
    await crear(USUARIA, id);
    await crear(OTRA, await informe({ athlete: ATLETA_OTRA }));
    const mias = await sql<{ athlete_id: string }>(USUARIA, `select id, informe_id, athlete_id, creado_at, caduca_at, quitado_at from public.informes_carrera_animadores`);
    expect(mias.length).toBeGreaterThan(0);
    expect(mias.every((f) => f.athlete_id === ATLETA)).toBe(true);
    expect(await sql(null, `select id from public.informes_carrera_animadores`).catch((e: Error) => e.message)).toMatch(/permission denied/);
  });

  it("la huella no se puede leer y nadie inserta, cambia ni borra por la tabla", async () => {
    const id = await informe();
    expect(await falla(USUARIA, `select huella from public.informes_carrera_animadores`)).toMatch(/permission denied/);
    expect(await falla(USUARIA, `insert into public.informes_carrera_animadores (informe_id, athlete_id, huella, caduca_at) values ($1, $2, $3, now() + interval '1 day')`, [id, ATLETA, "a".repeat(64)])).toMatch(/permission denied/);
    expect(await falla(USUARIA, `update public.informes_carrera_animadores set quitado_at = null`)).toMatch(/permission denied/);
    expect(await falla(USUARIA, `delete from public.informes_carrera_animadores`)).toMatch(/permission denied/);
  });

  it("se borra con el informe (y el informe, con la cuenta del atleta)", async () => {
    const id = await informe();
    await crear(USUARIA, id);
    await admin(`delete from public.informes_carrera where id = $1`, [id]);
    const [n] = await admin<{ n: number }>(`select count(*)::int as n from public.informes_carrera_animadores where informe_id = $1`, [id]);
    expect(n!.n).toBe(0);
  });
});

/* ── 5. El entregable ──────────────────────────────────────────────────────── */

describe("5 · la copia para pegar", () => {
  it("es idéntica, sin drops", () => {
    expect(readFileSync(path.join(ENTREGABLES, "45-animadores.sql"), "utf8")).toBe(leer(LA_45));
    expect(leer(LA_45).replace(/--.*$/gm, "")).not.toMatch(/\bdrop\b/i);
  });
});
