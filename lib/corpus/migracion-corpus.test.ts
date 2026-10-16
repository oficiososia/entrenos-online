// @vitest-environment node
/**
 * La migración 20261015090000_corpus_temporadas.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite) con el esquema mínimo que toca (`athletes`
 * con su RLS de dueño, `tp_importaciones` como la dejó 20261014130100,
 * `fn_athlete_managed_by_coach` como está en producción) y el `auth.uid()` de
 * Supabase (lee `request.jwt.claim.sub`).
 *
 * Comprueba lo que la migración promete y que ningún código de la app puede
 * comprobar por ella:
 *   · solo el entrenador que lo importó ve y escribe el corpus; otro
 *     entrenador, el atleta y `anon`, nada;
 *   · la identidad solo apunta a un atleta tuyo, una por atleta;
 *   · una sesión no puede llevar el sello de una importación ajena;
 *   · la huella lleva el seudónimo y nunca el id del atleta; lo ejecutado
 *     (una fila sin nada planificado) no entra;
 *   · EL OLVIDO: borrar la identidad o la ficha borra el perfil y todo lo suyo,
 *     también cuando quien borra la ficha no ve el perfil (medido: eso lo
 *     garantiza ya la cascada, que corre como dueño de la tabla; el SECURITY
 *     DEFINER de la función es una garantía de más, y este test no la aísla);
 *   · deshacer borra por sello y deja la temporada;
 *   · el veredicto va encima de un resumen generado, y la temporada no cambia
 *     de perfil ni de fechas;
 *   · es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261015090000_corpus_temporadas.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const IMPORTACION = "20000000-0000-0000-0000-000000000001";
const IMPORTACION_AJENA = "20000000-0000-0000-0000-000000000002";
const PERFIL = "30000000-0000-0000-0000-000000000001";
const TEMPORADA = "40000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  user_id uuid references auth.users(id),
  first_name text
);
alter table public.athletes enable row level security;
create policy athletes_coach on public.athletes for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$function$;

create table public.tp_importaciones (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.tp_importaciones enable row level security;
create policy tp_importaciones_owner on public.tp_importaciones for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

grant usage on schema public, auth to authenticated, anon;
grant select, insert, update, delete on public.athletes, public.tp_importaciones to authenticated;
grant execute on function auth.uid() to authenticated, anon;
grant execute on function public.fn_athlete_managed_by_coach(uuid) to authenticated;

insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${USER_ANA}');
insert into public.athletes values ('${ANA}', '${COACH}', '${USER_ANA}', 'Ana'), ('${LUIS}', '${OTRO}', null, 'Luis');
insert into public.tp_importaciones (id, coach_id) values ('${IMPORTACION}', '${COACH}'), ('${IMPORTACION_AJENA}', '${OTRO}');
`;

type Resultado = { ok: boolean; error?: string; filas: number };

async function como(db: PGlite, usuario: string | "anon", sql: string): Promise<Resultado> {
  try {
    if (usuario === "anon") await db.exec("select set_config('request.jwt.claim.sub', '', false); set role anon;");
    else await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), filas: 0 };
  } finally {
    await db.exec("reset role;");
  }
}

/** Cuenta como superusuario (sin RLS): lo que de verdad hay en la base. */
async function cuenta(db: PGlite, tabla: string): Promise<number> {
  const r = await db.query<{ n: number }>(`select count(*)::int as n from public.${tabla}`);
  return r.rows[0].n;
}

const huella = (perfil: string, dia: string, n = 1) => `${perfil}|${dia}|swim|series|${n}`;

const SESION = (h: string, extra = "'10x100 Z4 r=20\"', 1.25, 4000") =>
  `insert into public.corpus_sesiones (perfil_id, importacion_id, huella, workout_day, tipo, titulo, descripcion, duracion_planificada_h, distancia_planificada_m)
   values ('${PERFIL}', '${IMPORTACION}', '${h}', '2024-10-07', 'Swim', 'Series', ${extra}) returning id`;

/** El corpus de Ana tal como lo dejaría el importador: perfil, identidad, dos sesiones y su temporada. */
async function corpusDeAna(db: PGlite): Promise<void> {
  for (const sql of [
    `insert into public.corpus_perfiles (id) values ('${PERFIL}') returning id`,
    `insert into public.corpus_identidad (perfil_id, athlete_id) values ('${PERFIL}', '${ANA}') returning perfil_id`,
    SESION(huella(PERFIL, "2024-10-07")),
    SESION(huella(PERFIL, "2024-10-07", 2)),
    `insert into public.corpus_temporadas (id, perfil_id, desde, hasta, perfil_entonces)
     values ('${TEMPORADA}', '${PERFIL}', '2024-07-01', '2025-06-30', '{"horas_semana": 8}') returning id`,
  ]) {
    const r = await como(db, COACH, sql);
    expect(r, sql).toMatchObject({ ok: true });
  }
}

describe("migración 20261015090000 · el corpus histórico", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await pgliteCon([ESQUEMA, MIGRACION]);
  });

  it("es idempotente: aplicarla otra vez no falla ni toca lo que hay", async () => {
    await corpusDeAna(db);
    await db.exec(MIGRACION);
    expect(await cuenta(db, "corpus_sesiones")).toBe(2);
    expect(await cuenta(db, "corpus_temporadas")).toBe(1);
  });

  it("solo el entrenador que lo importó ve el corpus: ni otro entrenador, ni el atleta, ni anon", async () => {
    await corpusDeAna(db);
    for (const t of ["corpus_perfiles", "corpus_identidad", "corpus_sesiones", "corpus_temporadas"]) {
      expect((await como(db, COACH, `select * from public.${t}`)).filas, t).toBeGreaterThan(0);
      expect((await como(db, OTRO, `select * from public.${t}`)).filas, t).toBe(0);
      expect((await como(db, USER_ANA, `select * from public.${t}`)).filas, t).toBe(0);
      const anon = await como(db, "anon", `select * from public.${t}`);
      expect(anon.ok, t).toBe(false);
      expect(anon.error).toMatch(/permission denied/);
    }
    // Otro entrenador tampoco borra ni escribe en un perfil ajeno.
    expect((await como(db, OTRO, `delete from public.corpus_sesiones returning id`)).filas).toBe(0);
    const intruso = await como(
      db,
      OTRO,
      `insert into public.corpus_temporadas (perfil_id, desde, hasta) values ('${PERFIL}', '2025-07-01', '2026-06-30')`,
    );
    expect(intruso.ok).toBe(false);
    expect(intruso.error).toMatch(/row-level security/);
  });

  it("la identidad solo apunta a un atleta tuyo, y un atleta tiene un solo seudónimo", async () => {
    await corpusDeAna(db);
    const otroPerfil = "30000000-0000-0000-0000-000000000002";
    expect((await como(db, COACH, `insert into public.corpus_perfiles (id) values ('${otroPerfil}')`)).ok).toBe(true);
    const ajeno = await como(
      db,
      COACH,
      `insert into public.corpus_identidad (perfil_id, athlete_id) values ('${otroPerfil}', '${LUIS}')`,
    );
    expect(ajeno.ok).toBe(false);
    expect(ajeno.error).toMatch(/row-level security/);
    const doble = await como(
      db,
      COACH,
      `insert into public.corpus_identidad (perfil_id, athlete_id) values ('${otroPerfil}', '${ANA}')`,
    );
    expect(doble.ok).toBe(false);
    expect(doble.error).toMatch(/corpus_identidad_un_perfil_por_atleta/);
  });

  it("una sesión no puede llevar el sello de una importación ajena", async () => {
    await corpusDeAna(db);
    const r = await como(
      db,
      COACH,
      SESION(huella(PERFIL, "2024-10-08")).replace(`'${IMPORTACION}'`, `'${IMPORTACION_AJENA}'`),
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/row-level security/);
  });

  it("la huella lleva el seudónimo, nunca el id del atleta, y no se repite", async () => {
    await corpusDeAna(db);
    const conAtleta = await como(db, COACH, SESION(huella(ANA, "2024-10-08")));
    expect(conAtleta.ok).toBe(false);
    expect(conAtleta.error).toMatch(/corpus_sesiones_huella_del_perfil/);
    const repetida = await como(db, COACH, SESION(huella(PERFIL, "2024-10-07")));
    expect(repetida.ok).toBe(false);
    expect(repetida.error).toMatch(/corpus_sesiones_huella_unica/);
  });

  it("lo ejecutado no entra: sin nada planificado (solo el título) la fila se niega", async () => {
    await corpusDeAna(db);
    const soloTitulo = await como(db, COACH, SESION(huella(PERFIL, "2024-10-09"), "'', null, null"));
    expect(soloTitulo.ok).toBe(false);
    expect(soloTitulo.error).toMatch(/corpus_sesiones_es_planificada/);
    const blancos = await como(db, COACH, SESION(huella(PERFIL, "2024-10-09"), "E' \\n\\t', null, null"));
    expect(blancos.ok).toBe(false);
    expect((await como(db, COACH, SESION(huella(PERFIL, "2024-10-09"), "'', 1.5, null"))).ok).toBe(true);
    expect((await como(db, COACH, SESION(huella(PERFIL, "2024-10-10"), "'rodaje suave', null, null"))).ok).toBe(true);
    const cero = await como(db, COACH, SESION(huella(PERFIL, "2024-10-11"), "'x', 0, null"));
    expect(cero.error).toMatch(/corpus_sesiones_duracion_positiva/);
  });

  it("EL OLVIDO: borrar la identidad se lleva el perfil, sus sesiones y sus temporadas", async () => {
    await corpusDeAna(db);
    expect((await como(db, COACH, `delete from public.corpus_identidad returning perfil_id`)).ok).toBe(true);
    for (const t of ["corpus_perfiles", "corpus_identidad", "corpus_sesiones", "corpus_temporadas"]) {
      expect(await cuenta(db, t), t).toBe(0);
    }
  });

  it("EL OLVIDO: borrar la ficha del atleta se lleva su corpus entero", async () => {
    await corpusDeAna(db);
    expect((await como(db, COACH, `delete from public.athletes where id = '${ANA}' returning id`)).filas).toBe(1);
    for (const t of ["corpus_perfiles", "corpus_identidad", "corpus_sesiones", "corpus_temporadas"]) {
      expect(await cuenta(db, t), t).toBe(0);
    }
  });

  it("EL OLVIDO no depende de quién borra: el entrenador nuevo de Ana, que no ve el perfil, también lo borra", async () => {
    await corpusDeAna(db);
    await db.exec(`update public.athletes set coach_id = '${OTRO}' where id = '${ANA}'`);
    // El corpus sigue siendo del entrenador que lo escribió: el nuevo no lo ve…
    expect((await como(db, OTRO, `select * from public.corpus_sesiones`)).filas).toBe(0);
    // …pero al borrar la ficha, el olvido es de verdad.
    expect((await como(db, OTRO, `delete from public.athletes where id = '${ANA}' returning id`)).filas).toBe(1);
    expect(await cuenta(db, "corpus_perfiles")).toBe(0);
    expect(await cuenta(db, "corpus_sesiones")).toBe(0);
  });

  it("borrar el perfil directamente se lleva la identidad sin tropezar con el trigger", async () => {
    await corpusDeAna(db);
    expect((await como(db, COACH, `delete from public.corpus_perfiles returning id`)).filas).toBe(1);
    for (const t of ["corpus_perfiles", "corpus_identidad", "corpus_sesiones", "corpus_temporadas"]) {
      expect(await cuenta(db, t), t).toBe(0);
    }
  });

  it("deshacer borra por sello: las sesiones se van y la temporada se queda", async () => {
    await corpusDeAna(db);
    const r = await como(db, COACH, `delete from public.corpus_sesiones where importacion_id = '${IMPORTACION}' returning id`);
    expect(r.filas).toBe(2);
    expect(await cuenta(db, "corpus_temporadas")).toBe(1);
    expect(await cuenta(db, "corpus_perfiles")).toBe(1);
    // Y si la importación desaparece (cascada de su FK), sus sesiones también.
    expect((await como(db, COACH, SESION(huella(PERFIL, "2024-11-04")))).ok).toBe(true);
    expect(await cuenta(db, "corpus_sesiones")).toBe(1);
    await db.exec(`delete from public.tp_importaciones where id = '${IMPORTACION}'`);
    expect(await cuenta(db, "corpus_sesiones")).toBe(0);
  });

  it("el veredicto va encima de un resumen generado, y regenerar exige devolverlo a pendiente", async () => {
    await corpusDeAna(db);
    const upd = (set: string) => como(db, COACH, `update public.corpus_temporadas set ${set} where id = '${TEMPORADA}' returning id`);

    const sinResumen = await upd(`veredicto = 'confirmado', veredicto_at = now()`);
    expect(sinResumen.error).toMatch(/corpus_temporadas_veredicto_sobre_resumen/);

    expect((await upd(`estado = 'generado'`)).error).toMatch(/corpus_temporadas_generado_completo/);
    expect((await upd(`estado = 'generado', resumen = '{}', modelo = 'm', generado_at = now()`)).error).toMatch(
      /corpus_temporadas_generado_completo/,
    );
    expect((await upd(`estado = 'generado', resumen = '{"idea": "base larga"}', modelo = 'm', generado_at = now(), coste_usd = 0.12`)).ok).toBe(true);

    expect((await upd(`veredicto = 'corregido', veredicto_at = now()`)).error).toMatch(
      /corpus_temporadas_correccion_con_texto/,
    );
    expect((await upd(`veredicto = 'confirmado'`)).error).toMatch(/corpus_temporadas_veredicto_fechado/);
    expect((await upd(`veredicto = 'corregido', veredicto_texto = 'el bloque 2 era de fuerza', veredicto_at = now()`)).ok).toBe(true);

    expect((await upd(`estado = 'pendiente'`)).error).toMatch(/corpus_temporadas_veredicto_sobre_resumen/);
    expect((await upd(`estado = 'pendiente', veredicto = 'pendiente', veredicto_at = null`)).ok).toBe(true);
  });

  it("la temporada no cambia de perfil ni de fechas, y crearla otra vez no duplica", async () => {
    await corpusDeAna(db);
    for (const set of [`desde = '2023-07-01'`, `hasta = '2025-06-29'`, `perfil_id = '${PERFIL}'`]) {
      const r = await como(db, COACH, `update public.corpus_temporadas set ${set} where id = '${TEMPORADA}'`);
      expect(r.ok, set).toBe(false);
      expect(r.error).toMatch(/permission denied/);
    }
    const otraVez = await como(
      db,
      COACH,
      `insert into public.corpus_temporadas (perfil_id, desde, hasta) values ('${PERFIL}', '2024-07-01', '2025-06-30')
       on conflict (perfil_id, desde) do nothing returning id`,
    );
    expect(otraVez).toMatchObject({ ok: true, filas: 0 });
    const larga = await como(
      db,
      COACH,
      `insert into public.corpus_temporadas (perfil_id, desde, hasta) values ('${PERFIL}', '2025-07-01', '2026-08-30')`,
    );
    expect(larga.error).toMatch(/corpus_temporadas_rango/);
    // Un año bisiesto entero (2023-07-01 → 2024-06-30, 365 días de diferencia) sí cabe.
    const bisiesto = await como(
      db,
      COACH,
      `insert into public.corpus_temporadas (perfil_id, desde, hasta) values ('${PERFIL}', '2023-07-01', '2024-06-30') returning id`,
    );
    expect(bisiesto.ok).toBe(true);
  });
});
