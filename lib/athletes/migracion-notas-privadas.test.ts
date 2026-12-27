// @vitest-environment node
/**
 * Las notas privadas del entrenador en su tabla (20261227100000 y 20261227110000) y
 * sus revertir, ejecutadas DE VERDAD sobre PGlite con las políticas y funciones de
 * producción (sacadas de sus migraciones) y sus permisos por defecto (todo a anon y
 * authenticated). Fija:
 *   · quién lee y escribe las notas, y que el atleta no puede por ninguna vía;
 *   · que en la convivencia la columna y la tabla dicen siempre lo mismo;
 *   · que la columna solo se vacía si cada nota está, idéntica, en la tabla;
 *   · que después nadie vuelve a escribir en la columna, y que deshacer no pierde nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const sql = (archivo: string) =>
  readFileSync(path.resolve(__dirname, "../../supabase/migrations", archivo), "utf8").replace(/\r\n/g, "\n");
const TABLA = sql("20261227100000_notas_privadas_tabla.sql");
const VACIAR = sql("20261227110000_notas_privadas_vaciar_columna.sql");
const REVERTIR_TABLA = sql("REVERTIR_NO_APLICADA_notas_privadas_tabla.sql");
const REVERTIR_VACIAR = sql("REVERTIR_NO_APLICADA_notas_privadas_vaciar_columna.sql");

/** La definición de una función, tal cual está en su migración. */
function funcion(archivo: string, nombre: string): string {
  const m = new RegExp(`create (?:or replace )?function public\\.${nombre}\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1;`, "i").exec(sql(archivo));
  if (!m) throw new Error(`${nombre} no está en ${archivo}`);
  return m[0];
}

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO = u(2); // entrenador del mismo club, sin ser responsable
const RESPONSABLE = u(3);
const SUPER = u(4);
const DE_FUERA = u(5); // entrenador de otro club
const U_ANA = u(11);
const U_LUIS = u(12);
const ANA = u(21); // con nota y cuenta
const LUIS = u(22); // sin nota, con cuenta
const EVA = u(23); // con nota, sin cuenta
const CLUB = u(31);
const NOTA = "Le cuesta decir que está cansada.\n\nOjo con la rodilla.";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.profiles (id uuid primary key, role text not null);
create table public.super_admins (user_id uuid primary key references public.profiles(id));
create table public.clubs (id uuid primary key);
create table public.club_miembros (club_id uuid not null references public.clubs(id), user_id uuid not null, rol text not null);
create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid unique,
  club_id uuid references public.clubs(id) on delete set null,
  first_name text, modality text, available_days int[], weekly_hours_target numeric, min_weekly_hours numeric,
  max_weekly_hours numeric, includes_gym boolean, equipment_profile jsonb, body_weight_kg numeric,
  recovery_cycle_weeks smallint, birthdate date,
  coach_notes text
);
create table public.athlete_field_history (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  field_name text not null, old_value jsonb, new_value jsonb, updated_by uuid, updated_by_role text
);
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
${funcion("20261031120000_seguridad_altos.sql", "fn_es_entrenador")}
${funcion("20261220100000_clubes.sql", "fn_es_super_admin")}
${funcion("20261220100000_clubes.sql", "fn_mis_clubes_responsable_ids")}
${funcion("20261220100000_clubes.sql", "fn_mis_atletas_gestionados_ids")}
${funcion("20261012500400_notas_del_entrenador_fuente_unica.sql", "upsert_athlete_field_atomic")}
${funcion("20261101140000_sitios_del_tiempo.sql", "athlete_update_own_profile")}
alter table public.athletes enable row level security;
create policy athletes_owner on public.athletes for all
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy athletes_responsable on public.athletes for all to authenticated
  using (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]))
  with check (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]));
create policy athletes_self_read on public.athletes for select to authenticated using (user_id = (select auth.uid()));
create policy athletes_solo_entrenador_ins on public.athletes as restrictive for insert to authenticated
  with check ((select public.fn_es_entrenador()));
create policy athletes_solo_entrenador_upd on public.athletes as restrictive for update to authenticated
  using (true) with check ((select public.fn_es_entrenador()));
create policy super_admin_todo on public.athletes for all to authenticated
  using ((select public.fn_es_super_admin())) with check ((select public.fn_es_super_admin()));

insert into public.profiles values
  ('${COACH}', 'coach'), ('${OTRO}', 'coach'), ('${RESPONSABLE}', 'coach'), ('${SUPER}', 'coach'), ('${DE_FUERA}', 'coach');
insert into public.super_admins values ('${SUPER}');
insert into public.clubs values ('${CLUB}');
insert into public.club_miembros values
  ('${CLUB}', '${COACH}', 'entrenador'), ('${CLUB}', '${OTRO}', 'entrenador'), ('${CLUB}', '${RESPONSABLE}', 'responsable');
insert into public.athletes (id, coach_id, user_id, club_id, first_name, coach_notes) values
  ('${ANA}', '${COACH}', '${U_ANA}', '${CLUB}', 'Ana', '${NOTA}'),
  ('${LUIS}', '${COACH}', '${U_LUIS}', '${CLUB}', 'Luis', null),
  ('${EVA}', '${COACH}', null, '${CLUB}', 'Eva', 'Vuelve en enero');
`;

let db: PGlite;

async function como(quien: string | null) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${quien ?? ""}', false); set role ${quien ? "authenticated" : "anon"};`,
  );
}
async function dueno<T = Record<string, unknown>>(consulta: string): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(consulta)).rows;
}
async function falla(consulta: string): Promise<string> {
  try {
    await db.exec(consulta);
  } catch (e) {
    // Una migración que aborta deja su transacción abierta.
    await db.exec("rollback");
    return (e as Error).message;
  }
  throw new Error(`no falló: ${consulta}`);
}
const enTabla = () => dueno<{ athlete_id: string; notes: string }>(`select athlete_id, notes from public.athlete_coach_notes order by 1`);
const enColumna = () =>
  dueno<{ athlete_id: string; notes: string }>(
    `select id as athlete_id, coach_notes as notes from public.athletes where coach_notes is not null order by 1`,
  );
const guardar = (id: string, nota: string) =>
  db.query(
    `insert into public.athlete_coach_notes (athlete_id, notes) values ($1, $2)
     on conflict (athlete_id) do update set athlete_id = excluded.athlete_id, notes = excluded.notes`,
    [id, nota],
  );
const DE_SERIE = [
  { athlete_id: ANA, notes: NOTA },
  { athlete_id: EVA, notes: "Vuelve en enero" },
];

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
});

describe("antes: la fuga", () => {
  it("la atleta lee la nota en su propia fila", async () => {
    await como(U_ANA);
    const { rows } = await db.query<{ coach_notes: string }>(`select coach_notes from public.athletes`);
    expect(rows).toEqual([{ coach_notes: NOTA }]);
  });
});

describe.each([
  ["con la tabla (1 de 2)", async () => void (await db.exec(TABLA))],
  ["con la columna vaciada (2 de 2)", async () => { await db.exec(TABLA); await db.exec(VACIAR); }],
])("quién puede con athlete_coach_notes · %s", (_n, aplicar) => {
  beforeEach(aplicar);

  it("la copia trae todas las notas, tal cual, y solo las que hay", async () => {
    expect(await enTabla()).toEqual(DE_SERIE);
  });

  it.each([
    ["su entrenador", COACH],
    ["el responsable de su club", RESPONSABLE],
    ["el super admin", SUPER],
  ])("%s lee, escribe, corrige y borra", async (_q, quien) => {
    await como(quien);
    expect((await db.query(`select notes from public.athlete_coach_notes where athlete_id = '${ANA}'`)).rows).toEqual([{ notes: NOTA }]);
    await guardar(LUIS, "nueva");
    await guardar(LUIS, "corregida");
    expect((await db.query(`select notes from public.athlete_coach_notes where athlete_id = '${LUIS}'`)).rows).toEqual([{ notes: "corregida" }]);
    expect((await db.query(`delete from public.athlete_coach_notes where athlete_id = '${LUIS}'`)).affectedRows).toBe(1);
    expect(await enTabla()).toEqual(DE_SERIE);
  });

  it.each([
    ["la propia atleta", U_ANA],
    ["otro atleta", U_LUIS],
    ["un entrenador del mismo club que no es el suyo", OTRO],
    ["un entrenador de fuera", DE_FUERA],
  ])("%s no lee, ni crea, ni cambia, ni borra", async (_q, quien) => {
    await como(quien);
    expect((await db.query(`select * from public.athlete_coach_notes`)).rows).toEqual([]);
    // Incrustada desde `athletes`, como la pide PostgREST.
    const { rows } = await db.query(`select n.notes from public.athletes a join public.athlete_coach_notes n on n.athlete_id = a.id`);
    expect(rows).toEqual([]);
    expect((await db.query(`update public.athlete_coach_notes set notes = 'hack'`)).affectedRows).toBe(0);
    expect((await db.query(`delete from public.athlete_coach_notes`)).affectedRows).toBe(0);
    for (const id of [ANA, LUIS]) {
      await expect(guardar(id, "hack")).rejects.toThrow(/row-level security/);
    }
    await expect(db.exec(`truncate public.athlete_coach_notes`)).rejects.toThrow(/permission denied/);
    expect(await enTabla()).toEqual(DE_SERIE);
  });

  it("sin sesión (anon): ni permiso sobre la tabla", async () => {
    await como(null);
    for (const q of [
      `select * from public.athlete_coach_notes`,
      `insert into public.athlete_coach_notes values ('${ANA}', 'x')`,
      `update public.athlete_coach_notes set notes = 'x'`,
      `delete from public.athlete_coach_notes`,
    ]) {
      await expect(db.exec(q)).rejects.toThrow(/permission denied/);
    }
  });

  it("la RPC de los campos no acepta coach_notes: no llega al historial que lee el atleta", async () => {
    await como(COACH);
    await expect(
      db.query(`select public.upsert_athlete_field_atomic('${ANA}', 'coach_notes', '"x"', '${COACH}', 'coach')`),
    ).rejects.toThrow(/not editable/);
    await db.query(`select public.upsert_athlete_field_atomic('${ANA}', 'weekly_hours_target', '9', '${COACH}', 'coach')`);
    expect(await dueno(`select field_name from public.athlete_field_history`)).toEqual([{ field_name: "weekly_hours_target" }]);
  });

  it("al borrar al atleta se va su nota, y con el entrenador, las suyas", async () => {
    await dueno(`delete from public.athletes where id = '${ANA}'`);
    expect(await enTabla()).toEqual([DE_SERIE[1]]);
    await dueno(`delete from public.profiles where id = '${COACH}'`);
    expect(await enTabla()).toEqual([]);
  });
});

describe("convivencia (1 de 2): la app vieja y la nueva ven lo mismo", () => {
  beforeEach(async () => void (await db.exec(TABLA)));

  it("lo que guarda la app vieja en la columna llega a la tabla, y al borrarlo se va", async () => {
    await como(COACH);
    await db.exec(`update public.athletes set coach_notes = 'vieja' where id = '${LUIS}'`);
    await db.exec(`update public.athletes set coach_notes = null where id = '${EVA}'`);
    await db.exec(`insert into public.athletes (id, coach_id, coach_notes) values ('${u(24)}', '${COACH}', 'recién creada')`);
    const esperado = [DE_SERIE[0], { athlete_id: LUIS, notes: "vieja" }, { athlete_id: u(24), notes: "recién creada" }];
    expect(await enTabla()).toEqual(esperado);
    expect(await enColumna()).toEqual(esperado);
  });

  it("lo que guarda la app nueva en la tabla llega a la columna, y al borrarlo se va", async () => {
    await como(COACH);
    await guardar(ANA, "nueva");
    await guardar(LUIS, "primera");
    await db.exec(`delete from public.athlete_coach_notes where athlete_id = '${EVA}'`);
    const esperado = [{ athlete_id: ANA, notes: "nueva" }, { athlete_id: LUIS, notes: "primera" }];
    expect(await enTabla()).toEqual(esperado);
    expect(await enColumna()).toEqual(esperado);
  });

  it("deshacerla deja las notas en la columna y la RPC como estaba", async () => {
    await como(COACH);
    await guardar(LUIS, "escrita con la nueva");
    await dueno("select 1");
    await db.exec(REVERTIR_TABLA);
    expect(await enColumna()).toEqual([DE_SERIE[0], { athlete_id: LUIS, notes: "escrita con la nueva" }, DE_SERIE[1]]);
    expect(await dueno(`select to_regclass('public.athlete_coach_notes') as t`)).toEqual([{ t: null }]);
    await como(COACH);
    await db.exec(`update public.athletes set coach_notes = 'sigue' where id = '${ANA}'`);
    await db.query(`select public.upsert_athlete_field_atomic('${ANA}', 'coach_notes', '"por RPC"', '${COACH}', 'coach')`);
  });
});

describe("vaciar la columna (2 de 2)", () => {
  beforeEach(async () => void (await db.exec(TABLA)));

  it.each([
    ["falta", `delete from public.athlete_coach_notes where athlete_id = '${EVA}'`],
    ["difiere", `update public.athlete_coach_notes set notes = 'otra' where athlete_id = '${EVA}'`],
  ])("si una nota %s en la tabla, aborta y no toca nada", async (_q, estropear) => {
    await dueno(`alter table public.athlete_coach_notes disable trigger trg_notas_privadas_de_tabla_a_columna`);
    await dueno(estropear);
    expect(await falla(VACIAR)).toMatch(/1 nota\(s\) no están igual/);
    expect(await enColumna()).toEqual(DE_SERIE);
  });

  it("cierra la fuga: la atleta ya no lee la nota ni en su fila ni en lo que devuelven sus RPC", async () => {
    await db.exec(VACIAR);
    await como(U_ANA);
    const { rows: fila } = await db.query(`select to_jsonb(a)::text as t from public.athletes a`);
    const { rows: rpc } = await db.query(`select to_jsonb(p)::text as t from public.athlete_update_own_profile(p_weekly_hours_target => 8) p`);
    for (const t of [...fila, ...rpc] as { t: string }[]) {
      expect(t.t).toContain("Ana");
      expect(t.t).not.toContain("rodilla");
    }
    expect(await enTabla()).toEqual(DE_SERIE);
  });

  it("nadie vuelve a escribir en la columna: la app vieja da error, sin perder la nota", async () => {
    await db.exec(VACIAR);
    await como(COACH);
    await expect(db.exec(`update public.athletes set coach_notes = 'x' where id = '${ANA}'`)).rejects.toThrow(/athletes_coach_notes_retirada/);
    await db.exec(`update public.athletes set first_name = 'Ana M.' where id = '${ANA}'`);
    await guardar(ANA, "la nueva sí guarda");
    expect(await enTabla()).toEqual([{ athlete_id: ANA, notes: "la nueva sí guarda" }, DE_SERIE[1]]);
    expect(await enColumna()).toEqual([]);
  });

  it("repetirla no hace nada", async () => {
    await db.exec(VACIAR);
    await db.exec(VACIAR);
    expect(await enTabla()).toEqual(DE_SERIE);
  });

  it("deshacerla devuelve las notas (también las de después) y la convivencia; sin ella, la 1 no se deshace", async () => {
    await db.exec(VACIAR);
    await como(COACH);
    await guardar(LUIS, "de después");
    await dueno("select 1");
    expect(await falla(REVERTIR_TABLA)).toMatch(/deshacer antes la 2 de 2/);
    await db.exec(REVERTIR_VACIAR);
    expect(await enColumna()).toEqual(await enTabla());
    expect(await enColumna()).toHaveLength(3);
    await como(COACH);
    await db.exec(`update public.athletes set coach_notes = 'vieja otra vez' where id = '${LUIS}'`);
    expect((await enTabla())[1]).toEqual({ athlete_id: LUIS, notes: "vieja otra vez" });
    await db.exec(VACIAR);
    expect(await enColumna()).toEqual([]);
    expect(await enTabla()).toHaveLength(3);
  });
});
