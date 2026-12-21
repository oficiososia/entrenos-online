// @vitest-environment node
/**
 * La migración 20261223100000_semanas_tipo.sql (NO aplicada) y su revertir,
 * ejecutadas DE VERDAD sobre un Postgres en memoria (PGlite) con lo mínimo de
 * las tablas que lee y el `auth` de Supabase (`auth.uid()` lee
 * `request.jwt.claim.sub`). Las pruebas de permisos cambian de ROL para que
 * manden la RLS y los GRANT.
 *
 * Comprueba: que el relleno traduce cada semana tipo de hoy (entrenador,
 * grupo, temporada del atleta) EXACTAMENTE como la traduce el código
 * (`sesionesDesdeLosPines`), que la temporada de un atleta que es copia de la
 * de su grupo pasa a heredarla, que nada fuera de natación/ciclismo/carrera
 * entra, los CHECK (un solo dueño, gimnasio), la RLS por dueño, que se puede
 * aplicar dos veces sin duplicar, y que el revertir la quita sin tocar las
 * tablas de origen.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import type { DayPreferenceItem, SlotKind } from "@/lib/periodization/day-preferences";
import { sesionesDesdeLosPines } from "@/lib/periodization/mini-semana";
import { leerNivelesDeArriba } from "./semana-tipo-herencia-queries";
import { reflejarPinesDelPlan } from "./semanas-tipo-tabla";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261223100000_semanas_tipo.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_semanas_tipo.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA_USUARIO = "00000000-0000-0000-0000-0000000000c3";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const A1 = "10000000-0000-0000-0000-000000000001";
const A2 = "10000000-0000-0000-0000-000000000002";
const A3 = "10000000-0000-0000-0000-000000000003";
const A4 = "10000000-0000-0000-0000-000000000004";
const AL = "10000000-0000-0000-0000-0000000000b1";
const PG = "30000000-0000-0000-0000-0000000000f1"; // plan del grupo
const P1 = "30000000-0000-0000-0000-000000000001"; // sigue al grupo, copia exacta → hereda
const P2 = "30000000-0000-0000-0000-000000000002"; // sigue al grupo, la suya distinta
const P3 = "30000000-0000-0000-0000-000000000003"; // suelto, larga y calidad el mismo día
const P4 = "30000000-0000-0000-0000-000000000004"; // suelto, sin semana tipo
const PL = "30000000-0000-0000-0000-0000000000b1"; // de Luis
const MESO = "60000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.profiles (id uuid primary key references auth.users(id), role text);
create table public.disciplines (id smallint primary key, code text not null unique);
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id),
  group_plan_id uuid references public.periodizations(id) on delete set null
);
create table public.mesocycles (id uuid primary key, periodization_id uuid not null references public.periodizations(id) on delete cascade);
create table public.coach_week_pattern (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id),
  slot_kind text not null check (slot_kind in ('larga', 'calidad')),
  day_of_week smallint not null check (day_of_week between 1 and 7),
  unique (coach_id, discipline_id, slot_kind, day_of_week)
);
create table public.periodization_day_preferences (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id),
  slot_kind text not null check (slot_kind in ('larga', 'calidad')),
  day_of_week smallint not null check (day_of_week between 1 and 7),
  unique (periodization_id, discipline_id, slot_kind, day_of_week)
);
create function public.fn_es_entrenador() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin', 'prueba'))
$$;
create function public.fn_periodization_managed_by_coach(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_id and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$$;
create function public.fn_mesocycle_managed_by_coach(p_meso_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mesocycles m where m.id = p_meso_id and public.fn_periodization_managed_by_coach(m.periodization_id));
$$;
grant select, insert, update, delete on all tables in schema public to authenticated;

insert into auth.users values ('${ANA}'), ('${LUIS}'), ('${ATLETA_USUARIO}');
insert into public.profiles values ('${ANA}', 'coach'), ('${LUIS}', 'coach');
insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera'), (9, 'transicion');
insert into public.athletes values ('${A1}', '${ANA}'), ('${A2}', '${ANA}'), ('${A3}', '${ANA}'), ('${A4}', '${ANA}'), ('${AL}', '${LUIS}');
insert into public.athlete_groups values ('${GRUPO}', '${ANA}');
insert into public.periodizations (id, athlete_id, group_id, group_plan_id) values
  ('${PG}', null, '${GRUPO}', null),
  ('${P1}', '${A1}', null, '${PG}'),
  ('${P2}', '${A2}', null, '${PG}'),
  ('${P3}', '${A3}', null, null),
  ('${P4}', '${A4}', null, null),
  ('${PL}', '${AL}', null, null);
insert into public.mesocycles values ('${MESO}', '${P3}');
insert into public.coach_week_pattern (coach_id, discipline_id, slot_kind, day_of_week) values
  ('${ANA}', 2, 'larga', 7), ('${ANA}', 3, 'calidad', 2), ('${ANA}', 3, 'calidad', 4),
  ('${ANA}', 1, 'calidad', 2), ('${ANA}', 9, 'larga', 6);
insert into public.periodization_day_preferences (periodization_id, discipline_id, slot_kind, day_of_week) values
  ('${PG}', 2, 'larga', 6), ('${PG}', 1, 'calidad', 3),
  ('${P1}', 1, 'calidad', 3), ('${P1}', 2, 'larga', 6),
  ('${P2}', 2, 'larga', 7), ('${P2}', 1, 'calidad', 3),
  ('${P3}', 3, 'calidad', 7), ('${P3}', 3, 'larga', 7), ('${P3}', 2, 'calidad', 7),
  ('${PL}', 3, 'larga', 6);
`;

let db: PGlite;

async function como(rol: "anon" | "authenticated" | "postgres", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);${rol === "postgres" ? "" : ` set role ${rol};`}`);
}

async function falla(q: string): Promise<string> {
  try {
    await db.exec(q);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`debía fallar: ${q}`);
}

type FilaComparable = { dia: number; orden: number; disciplina: string; tipo: string; zonas: string | null };

/** Las filas de un dueño en `semanas_tipo`, en su orden. */
async function filasDe(columna: "coach_id" | "periodization_id", id: string): Promise<FilaComparable[]> {
  const r = await db.query<FilaComparable>(
    `select day_of_week as dia, orden, discipline as disciplina, tipo, zonas from public.semanas_tipo
      where ${columna} = $1 order by day_of_week, orden`,
    [id],
  );
  return r.rows;
}

/** Lo que el CÓDIGO de hoy hace con los pines de ese dueño en las tablas viejas. */
async function loQueTraduceElCodigo(tabla: "coach_week_pattern" | "periodization_day_preferences", columna: string, id: string) {
  const r = await db.query<{ code: string; slot_kind: string; day_of_week: number }>(
    `select d.code, t.slot_kind, t.day_of_week from public.${tabla} t join public.disciplines d on d.id = t.discipline_id where t.${columna} = $1`,
    [id],
  );
  const pines: DayPreferenceItem[] = r.rows.map((f) => ({ disciplineCode: f.code, slotKind: f.slot_kind as SlotKind, dayOfWeek: f.day_of_week }));
  return sesionesDesdeLosPines(pines, () => "").map(
    (s): FilaComparable => ({ dia: s.dia, orden: s.orden, disciplina: s.disciplina, tipo: s.tipo, zonas: s.zonas.length > 0 ? s.zonas.join(",") : null }),
  );
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION]);
}, 30_000);

describe("migración 20261223100000_semanas_tipo", () => {
  it("la del entrenador sale igual que la traduce el código (sin lo que no es nado, bici o carrera)", async () => {
    const filas = await filasDe("coach_id", ANA);
    expect(filas).toEqual(await loQueTraduceElCodigo("coach_week_pattern", "coach_id", ANA));
    expect(filas).toHaveLength(4);
    expect(filas.some((f) => f.dia === 6)).toBe(false); // la transición del sábado no entra
  });

  it("la del grupo y la de cada temporada propia, igual que el código; larga primero en el día", async () => {
    for (const plan of [PG, P2, P3, PL]) {
      expect(await filasDe("periodization_id", plan)).toEqual(await loQueTraduceElCodigo("periodization_day_preferences", "periodization_id", plan));
    }
    expect(await filasDe("periodization_id", P3)).toEqual([
      { dia: 7, orden: 0, disciplina: "carrera", tipo: "larga", zonas: "Z1" },
      { dia: 7, orden: 1, disciplina: "ciclismo", tipo: "series", zonas: null },
      { dia: 7, orden: 2, disciplina: "carrera", tipo: "series", zonas: null },
    ]);
  });

  it("la temporada que es copia exacta de la de su grupo hereda (sin filas); sin semana tipo, sin filas", async () => {
    expect(await filasDe("periodization_id", P1)).toEqual([]);
    expect(await filasDe("periodization_id", P4)).toEqual([]);
    expect((await filasDe("periodization_id", P2)).length).toBe(2);
  });

  it("las tablas de origen no se tocan", async () => {
    const r = await db.query<{ cwp: number; pdp: number }>(
      `select (select count(*)::int from coach_week_pattern) as cwp, (select count(*)::int from periodization_day_preferences) as pdp`,
    );
    expect(r.rows[0]).toEqual({ cwp: 5, pdp: 10 });
  });

  it("un solo dueño, y el gimnasio sin zona ni carácter", async () => {
    expect(
      await falla(`insert into semanas_tipo (coach_id, periodization_id, day_of_week, discipline, tipo) values ('${ANA}', '${P4}', 1, 'carrera', 'suave')`),
    ).toMatch(/semanas_tipo_un_dueno/);
    expect(await falla(`insert into semanas_tipo (day_of_week, discipline, tipo) values (1, 'carrera', 'suave')`)).toMatch(/semanas_tipo_un_dueno/);
    expect(
      await falla(`insert into semanas_tipo (mesocycle_id, day_of_week, discipline, tipo, zonas) values ('${MESO}', 1, 'gimnasio', 'gym', 'Z2')`),
    ).toMatch(/semanas_tipo_gym_check/);
    await db.exec(`insert into semanas_tipo (mesocycle_id, day_of_week, discipline, tipo) values ('${MESO}', 1, 'gimnasio', 'gym')`);
    // El mismo (día, orden) en dueños distintos no choca; en el mismo, sí.
    await db.exec(`insert into semanas_tipo (periodization_id, day_of_week, orden, discipline, tipo) values ('${P4}', 7, 0, 'carrera', 'suave')`);
    expect(
      await falla(`insert into semanas_tipo (periodization_id, day_of_week, orden, discipline, tipo) values ('${P4}', 7, 0, 'natacion', 'suave')`),
    ).toMatch(/semanas_tipo_plan_dia_orden_key/);
  });

  it("cada entrenador ve y escribe SOLO lo suyo; el atleta no escribe; anon nada", async () => {
    await como("authenticated", ANA);
    const deAna = await db.query<{ n: number }>(`select count(*)::int as n from semanas_tipo`);
    expect(deAna.rows[0]!.n).toBe(4 + 2 + 2 + 3); // entrenador + grupo + P2 + P3
    await db.exec(`insert into semanas_tipo (periodization_id, day_of_week, discipline, tipo) values ('${P4}', 1, 'carrera', 'suave')`);
    await db.exec(`insert into semanas_tipo (mesocycle_id, day_of_week, discipline, tipo) values ('${MESO}', 2, 'natacion', 'tecnica')`);
    expect(await falla(`insert into semanas_tipo (coach_id, day_of_week, discipline, tipo) values ('${LUIS}', 1, 'carrera', 'suave')`)).toMatch(
      /row-level security/i,
    );
    expect(await falla(`insert into semanas_tipo (periodization_id, day_of_week, discipline, tipo) values ('${PL}', 1, 'carrera', 'suave')`)).toMatch(
      /row-level security/i,
    );

    await como("authenticated", LUIS);
    const deLuis = await db.query<{ periodization_id: string | null; coach_id: string | null }>(`select periodization_id, coach_id from semanas_tipo`);
    expect(deLuis.rows).toEqual([{ periodization_id: PL, coach_id: null }]);
    await db.exec(`update semanas_tipo set nota = 'x' where coach_id = '${ANA}'`); // no ve nada: no cambia nada
    await como("postgres");
    expect((await db.query(`select 1 from semanas_tipo where nota is not null`)).rows).toHaveLength(0);

    await como("authenticated", ATLETA_USUARIO);
    expect(
      await falla(`insert into semanas_tipo (coach_id, day_of_week, discipline, tipo) values ('${ATLETA_USUARIO}', 1, 'carrera', 'suave')`),
    ).toMatch(/row-level security/i);

    await como("anon");
    expect(await falla(`select * from semanas_tipo`)).toMatch(/permission denied/i);
  });

  it("borrar la temporada se lleva su semana tipo", async () => {
    await db.exec(`delete from periodization_day_preferences where periodization_id = '${P3}'; delete from mesocycles where periodization_id = '${P3}'; delete from periodizations where id = '${P3}'`);
    expect(await filasDe("periodization_id", P3)).toEqual([]);
  });

  it("aplicarla dos veces no duplica nada", async () => {
    const antes = await db.query<{ n: number }>(`select count(*)::int as n from semanas_tipo`);
    await db.exec(MIGRACION);
    const despues = await db.query<{ n: number }>(`select count(*)::int as n from semanas_tipo`);
    expect(despues.rows[0]!.n).toBe(antes.rows[0]!.n);
  });

  it("el revertir la quita limpia, deja las de origen y se puede volver a aplicar", async () => {
    await db.exec(REVERTIR);
    const t = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name = 'semanas_tipo'`,
    );
    expect(t.rows[0]!.n).toBe(0);
    const origen = await db.query<{ cwp: number; pdp: number }>(
      `select (select count(*)::int from coach_week_pattern) as cwp, (select count(*)::int from periodization_day_preferences) as pdp`,
    );
    expect(origen.rows[0]).toEqual({ cwp: 5, pdp: 10 });
    await db.exec(MIGRACION);
    expect(await filasDe("coach_id", ANA)).toHaveLength(4);
  });
});

/* -------------------------------------------------------------------------- */
/* La escritura doble y la lectura, contra la tabla DE VERDAD                  */
/* -------------------------------------------------------------------------- */

/**
 * El cliente de prueba (`clienteDe`) más el «embed» `disciplines(code)` de
 * PostgREST, que es como leen los pines `leerDayPreferences` y
 * `leerCoachWeekPattern`.
 */
function clienteConPines(base: PGlite) {
  const cliente = clienteDe(base);
  return {
    from(tabla: string) {
      if (tabla !== "periodization_day_preferences" && tabla !== "coach_week_pattern") return cliente.from(tabla);
      const filtros: Array<[string, unknown]> = [];
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (filtros.push([c, v]), q),
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
          base
            .query(
              `select t.slot_kind, t.day_of_week, json_build_object('code', d.code) as disciplines
                 from public.${tabla} t join public.disciplines d on d.id = t.discipline_id
                ${filtros.length > 0 ? `where ${filtros.map(([c], i) => `t.${c} = $${i + 1}`).join(" and ")}` : ""}`,
              filtros.map(([, v]) => v),
            )
            .then(
              (r) => ({ data: r.rows, error: null }),
              (e: { code?: string; message?: string }) => ({ data: null, error: { code: e.code, message: e.message ?? "" } }),
            )
            .then(ok, ko),
      };
      return q;
    },
  };
}

describe("escritura doble (reflejarPinesDelPlan) y lectura (leerNivelesDeArriba) sobre `semanas_tipo`", () => {
  it("reflejar cada plan deja EXACTAMENTE lo que dejó el relleno (también la copia del grupo, sin filas)", async () => {
    const antes = new Map<string, FilaComparable[]>();
    for (const plan of [PG, P1, P2, P3, P4]) antes.set(plan, await filasDe("periodization_id", plan));
    await como("authenticated", ANA);
    const sb = clienteConPines(db);
    for (const plan of [PG, P1, P2, P3, P4]) expect((await reflejarPinesDelPlan(sb, plan)).estado).toBe("ok");
    await como("postgres");
    for (const plan of [PG, P1, P2, P3, P4]) expect(await filasDe("periodization_id", plan)).toEqual(antes.get(plan));
  });

  it("un pin nuevo en la temporada se refleja; si vuelve a ser copia del grupo, hereda otra vez", async () => {
    await db.exec(`insert into periodization_day_preferences (periodization_id, discipline_id, slot_kind, day_of_week) values ('${P1}', 3, 'calidad', 2)`);
    await como("authenticated", ANA);
    const sb = clienteConPines(db);
    expect(await reflejarPinesDelPlan(sb, P1)).toEqual({ estado: "ok", filas: 3 });
    await como("postgres");
    expect(await filasDe("periodization_id", P1)).toEqual(await loQueTraduceElCodigo("periodization_day_preferences", "periodization_id", P1));

    await db.query(`delete from periodization_day_preferences where periodization_id = $1 and day_of_week = 2`, [P1]);
    await como("authenticated", ANA);
    expect(await reflejarPinesDelPlan(sb, P1)).toEqual({ estado: "ok", filas: 0 });
    await como("postgres");
    expect(await filasDe("periodization_id", P1)).toEqual([]);
  });

  it("el plan de otro entrenador: la RLS no lo deja tocar y no se pierde nada", async () => {
    await como("authenticated", ANA);
    // Las tablas viejas del esquema de prueba no tienen RLS; `semanas_tipo`
    // sí: Ana no ve las filas de Luis (el borrado no hace nada) y el INSERT choca.
    const r = await reflejarPinesDelPlan(clienteConPines(db), PL);
    expect(r.estado).toBe("error");
    await como("postgres");
    expect(await filasDe("periodization_id", PL)).toHaveLength(1);
  });

  it("leerNivelesDeArriba lee la tabla: el atleta que copiaba al grupo hereda la del grupo", async () => {
    await como("authenticated", ANA);
    const r = await leerNivelesDeArriba(clienteConPines(db), P1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dueno).toBe("atleta_en_grupo");
    expect(r.niveles.temporada).toBeNull();
    expect(r.niveles.grupo?.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([
      [3, "natacion", "series"],
      [6, "ciclismo", "larga"],
    ]);
    expect(r.niveles.entrenador).toHaveLength(4); // solo la de Ana (la RLS)
    expect(r.noLeidos).toEqual([]);
  });

  it("sin la tabla (revertida): reflejar no hace nada y la lectura vuelve a las viejas", async () => {
    await db.exec(REVERTIR);
    await como("authenticated", ANA);
    const sb = clienteConPines(db);
    expect(await reflejarPinesDelPlan(sb, P2)).toEqual({ estado: "sin_tabla" });
    const r = await leerNivelesDeArriba(sb, P1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Con las viejas, P1 tiene sus pines (la copia del grupo) como suyos.
    expect(r.niveles.temporada?.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([
      [3, "natacion", "series"],
      [6, "ciclismo", "larga"],
    ]);
    expect(r.niveles.entrenador).toHaveLength(4);
  });
});
