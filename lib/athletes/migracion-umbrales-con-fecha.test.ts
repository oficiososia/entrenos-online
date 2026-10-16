// @vitest-environment node
/**
 * La migración 20261016150000_umbrales_con_fecha.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite), con el esquema mínimo que toca
 * (`athletes`, `athlete_physiology` y sus políticas como en producción) y el
 * `auth.uid()` de Supabase.
 *
 * Comprueba lo que la migración promete y ningún código de la app puede
 * comprobar por ella:
 *   · al aplicarla NADA cambia: una foto por atleta con sus valores de ahora,
 *     vigente desde el 1900-01-01; y aplicarla otra vez no siembra de nuevo;
 *   · cada cambio de `athlete_physiology` deja SU foto, sin que nadie se
 *     acuerde: hoy, una por día (la última), y ninguna si vuelve a lo de antes;
 *   · la primera foto de un atleta vale hacia atrás, y el mismo día del alta
 *     se corrige ella;
 *   · «vigente desde» una fecha pasada mueve SOLO las columnas pedidas y no
 *     deja fotos incoherentes; fecha futura, no;
 *   · leer: el entrenador las de sus atletas, el atleta las suyas; escribir:
 *     nadie directamente — ni el atleta, aunque su FC sí deje foto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261016150000_umbrales_con_fecha.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const NUEVO = "10000000-0000-0000-0000-000000000003";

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
  user_id uuid references auth.users(id)
);
alter table public.athletes enable row level security;
create policy athletes_coach on public.athletes for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy athletes_self on public.athletes for select to authenticated
  using (user_id = (select auth.uid()));

-- athlete_physiology y sus tres políticas, como en producción (16-oct).
create table public.athlete_physiology (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  ftp_watts integer,
  threshold_hr integer,
  max_hr integer,
  threshold_pace_s_per_km integer,
  css_swim_s_per_100m integer,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.athlete_physiology enable row level security;
create policy athlete_physiology_athlete_read on public.athlete_physiology for select to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())));
create policy athlete_physiology_athlete_write on public.athlete_physiology for all to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())));
create policy athlete_physiology_coach_rw on public.athlete_physiology for all to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_physiology.athlete_id and a.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.athletes a where a.id = athlete_physiology.athlete_id and a.coach_id = (select auth.uid())));

grant usage on schema public, auth to authenticated, anon;
grant select, insert, update, delete on public.athletes, public.athlete_physiology to authenticated;
grant execute on function auth.uid() to authenticated, anon;

insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${USER_ANA}');
insert into public.athletes values
  ('${ANA}', '${COACH}', '${USER_ANA}'),
  ('${LUIS}', '${OTRO}', null),
  ('${NUEVO}', '${COACH}', null);

-- Lo que hay HOY, escrito hace tiempo: Ana corre a 3:40 (220 s/km).
insert into public.athlete_physiology (athlete_id, ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m, updated_at)
values ('${ANA}', 250, 165, 190, 220, 90, '2026-08-29 10:00:00+00'),
       ('${LUIS}', 200, null, null, 260, null, '2026-09-01 10:00:00+00');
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

interface Foto {
  valid_from: string;
  ftp_watts: number | null;
  threshold_pace_s_per_km: number | null;
  css_swim_s_per_100m: number | null;
  threshold_hr: number | null;
  max_hr: number | null;
}

/** Las fotos de un atleta, como superusuario, de la más vieja a la más nueva. */
async function fotos(db: PGlite, atleta: string): Promise<Foto[]> {
  const r = await db.query<Foto>(
    `select to_char(valid_from, 'YYYY-MM-DD') as valid_from, ftp_watts, threshold_pace_s_per_km,
            css_swim_s_per_100m, threshold_hr, max_hr
       from public.athlete_physiology_history where athlete_id = '${atleta}' order by valid_from`,
  );
  return r.rows;
}

async function hoy(db: PGlite, dias = 0): Promise<string> {
  const r = await db.query<{ d: string }>(`select to_char(current_date + ${dias}, 'YYYY-MM-DD') as d`);
  return r.rows[0].d;
}

const fechar = (atleta: string, desde: string, columnas: string[]) =>
  `select public.athlete_physiology_fechar('${atleta}', '${desde}', array[${columnas.map((c) => `'${c}'`).join(", ")}]::text[])`;

describe("migración 20261016150000 · los umbrales del TSS con fecha", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(MIGRACION);
  }, 30_000);

  it("al aplicarla NADA cambia: una foto por atleta, sus valores de ahora, vigente desde 1900", async () => {
    expect(await fotos(db, ANA)).toEqual([
      { valid_from: "1900-01-01", ftp_watts: 250, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 90, threshold_hr: 165, max_hr: 190 },
    ]);
    expect(await fotos(db, LUIS)).toEqual([
      { valid_from: "1900-01-01", ftp_watts: 200, threshold_pace_s_per_km: 260, css_swim_s_per_100m: null, threshold_hr: null, max_hr: null },
    ]);
    // Sin fila en athlete_physiology, sin foto.
    expect(await fotos(db, NUEVO)).toEqual([]);
  });

  it("es idempotente: aplicarla otra vez no siembra de nuevo ni toca lo que hay", async () => {
    await db.exec(`update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
    const antes = await fotos(db, ANA);
    await db.exec(MIGRACION);
    expect(await fotos(db, ANA)).toEqual(antes);
  });

  it("un cambio deja SU foto de hoy; lo de antes sigue en la de 1900", async () => {
    const r = await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
    expect(r).toMatchObject({ ok: true, filas: 1 });
    const f = await fotos(db, ANA);
    expect(f.map((x) => [x.valid_from, x.threshold_pace_s_per_km])).toEqual([
      ["1900-01-01", 220],
      [await hoy(db), 215],
    ]);
    // La foto de hoy lleva la fila ENTERA, no solo lo que cambió.
    expect(f[1]).toMatchObject({ ftp_watts: 250, css_swim_s_per_100m: 90, threshold_hr: 165, max_hr: 190 });
  });

  it("varios cambios el mismo día: UNA foto, la última", async () => {
    for (const ritmo of [218, 216, 215]) {
      await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = ${ritmo} where athlete_id = '${ANA}'`);
    }
    await como(db, COACH, `update public.athlete_physiology set threshold_hr = 168 where athlete_id = '${ANA}'`);
    const f = await fotos(db, ANA);
    expect(f).toHaveLength(2);
    expect(f[1]).toMatchObject({ valid_from: await hoy(db), threshold_pace_s_per_km: 215, threshold_hr: 168 });
  });

  it("volver el mismo día a lo de antes no deja foto (sería igual a la anterior)", async () => {
    await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
    await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 220 where athlete_id = '${ANA}'`);
    expect((await fotos(db, ANA)).map((x) => x.valid_from)).toEqual(["1900-01-01"]);
  });

  it("tocar solo `updated_at` no deja foto", async () => {
    await como(db, COACH, `update public.athlete_physiology set updated_at = now() where athlete_id = '${ANA}'`);
    expect(await fotos(db, ANA)).toHaveLength(1);
  });

  it("la primera foto de un atleta vale hacia atrás, y el mismo día del alta se corrige ELLA", async () => {
    await como(db, COACH, `insert into public.athlete_physiology (athlete_id, threshold_pace_s_per_km) values ('${NUEVO}', 230)`);
    expect((await fotos(db, NUEVO)).map((x) => [x.valid_from, x.threshold_pace_s_per_km])).toEqual([["1900-01-01", 230]]);
    // Era 3:30, no 3:50: el mismo día, se corrige la del alta.
    await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 210 where athlete_id = '${NUEVO}'`);
    expect((await fotos(db, NUEVO)).map((x) => [x.valid_from, x.threshold_pace_s_per_km])).toEqual([["1900-01-01", 210]]);
  });

  it("la SIEMBRA no se corrige: un cambio el día de aplicarla es una foto nueva (su created_at es el de la fila)", async () => {
    await como(db, COACH, `update public.athlete_physiology set ftp_watts = 260 where athlete_id = '${ANA}'`);
    expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.ftp_watts])).toEqual([
      ["1900-01-01", 250],
      [await hoy(db), 260],
    ]);
  });

  describe("«vigente desde» una fecha pasada (athlete_physiology_fechar)", () => {
    it("el test fue hace 3 días: la foto pasa a esa fecha y lo de antes queda con 3:40", async () => {
      await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
      const hace3 = await hoy(db, -3);
      expect((await como(db, COACH, fechar(ANA, hace3, ["threshold_pace_s_per_km"]))).ok).toBe(true);
      expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.threshold_pace_s_per_km])).toEqual([
        ["1900-01-01", 220],
        [hace3, 215],
      ]);
    });

    it("solo mueve las columnas pedidas: una FC cambiada ayer no se arrastra a hace 3 días", async () => {
      const ayer = await hoy(db, -1);
      // Ayer cambió la FC umbral (foto de ayer, como la habría dejado el disparador).
      await db.exec(`
        insert into public.athlete_physiology_history (athlete_id, valid_from, ftp_watts, threshold_pace_s_per_km, css_swim_s_per_100m, threshold_hr, max_hr, created_at)
        values ('${ANA}', '${ayer}', 250, 220, 90, 170, 190, now() - interval '1 day');
        update public.athlete_physiology set threshold_hr = 170 where athlete_id = '${ANA}';
      `);
      // Hoy, el ritmo, vigente desde hace 3 días.
      await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
      const hace3 = await hoy(db, -3);
      expect((await como(db, COACH, fechar(ANA, hace3, ["threshold_pace_s_per_km"]))).ok).toBe(true);
      expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.threshold_pace_s_per_km, x.threshold_hr])).toEqual([
        ["1900-01-01", 220, 165],
        [hace3, 215, 165],
        [ayer, 215, 170],
      ]);
    });

    it("hoy (o mañana UTC, el navegador va por delante) no hace nada: ya lo hizo el disparador", async () => {
      await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = 215 where athlete_id = '${ANA}'`);
      const antes = await fotos(db, ANA);
      expect((await como(db, COACH, fechar(ANA, await hoy(db), ["threshold_pace_s_per_km"]))).ok).toBe(true);
      expect((await como(db, COACH, fechar(ANA, await hoy(db, 1), ["threshold_pace_s_per_km"]))).ok).toBe(true);
      expect(await fotos(db, ANA)).toEqual(antes);
    });

    it("fecha futura, no; columnas que no son del TSS, no", async () => {
      const futura = await como(db, COACH, fechar(ANA, await hoy(db, 5), ["threshold_pace_s_per_km"]));
      expect(futura.ok).toBe(false);
      expect(futura.error).toMatch(/futura/);
      const mala = await como(db, COACH, fechar(ANA, await hoy(db, -3), ["updated_by"]));
      expect(mala.ok).toBe(false);
      expect(mala.error).toMatch(/columnas/);
    });

    it("otro entrenador no puede; el atleta solo su FC; anon, nada", async () => {
      const hace3 = await hoy(db, -3);
      const otro = await como(db, OTRO, fechar(ANA, hace3, ["threshold_pace_s_per_km"]));
      expect(otro.ok).toBe(false);
      expect(otro.error).toMatch(/no puedes/);
      const atletaRitmo = await como(db, USER_ANA, fechar(ANA, hace3, ["threshold_pace_s_per_km"]));
      expect(atletaRitmo.ok).toBe(false);
      await como(db, USER_ANA, `update public.athlete_physiology set threshold_hr = 172 where athlete_id = '${ANA}'`);
      expect((await como(db, USER_ANA, fechar(ANA, hace3, ["threshold_hr"]))).ok).toBe(true);
      expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.threshold_hr])).toEqual([
        ["1900-01-01", 165],
        [hace3, 172],
      ]);
      expect((await como(db, "anon", fechar(ANA, hace3, ["threshold_hr"]))).ok).toBe(false);
    });

    it("al principio de los tiempos (descartar el valor del atleta): corrige todas las fotos de esa columna", async () => {
      await db.exec(`
        insert into public.athlete_physiology_history (athlete_id, valid_from, ftp_watts, threshold_pace_s_per_km, css_swim_s_per_100m, threshold_hr, max_hr, created_at)
        values ('${ANA}', current_date - 10, 250, 220, 90, 170, 190, now() - interval '10 days');
      `);
      await como(db, COACH, `update public.athlete_physiology set threshold_pace_s_per_km = null, threshold_hr = 170 where athlete_id = '${ANA}'`);
      expect((await como(db, COACH, fechar(ANA, "1900-01-01", ["threshold_pace_s_per_km"]))).ok).toBe(true);
      expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.threshold_pace_s_per_km, x.threshold_hr])).toEqual([
        ["1900-01-01", null, 165],
        [await hoy(db, -10), null, 170],
      ]);
    });
  });

  describe("quién lee y quién escribe", () => {
    it("el entrenador lee las de sus atletas; otro entrenador, nada; anon, error", async () => {
      expect(await como(db, COACH, "select * from public.athlete_physiology_history")).toMatchObject({ ok: true, filas: 1 });
      expect(await como(db, OTRO, `select * from public.athlete_physiology_history where athlete_id = '${ANA}'`)).toMatchObject({ ok: true, filas: 0 });
      expect((await como(db, "anon", "select * from public.athlete_physiology_history")).ok).toBe(false);
    });

    it("el atleta lee las suyas", async () => {
      expect(await como(db, USER_ANA, "select * from public.athlete_physiology_history")).toMatchObject({ ok: true, filas: 1 });
    });

    it("nadie escribe directamente: ni el entrenador ni el atleta", async () => {
      const ins = `insert into public.athlete_physiology_history (athlete_id, valid_from, threshold_pace_s_per_km) values ('${ANA}', '2026-01-01', 200)`;
      for (const quien of [COACH, USER_ANA]) {
        const r = await como(db, quien, ins);
        expect(r.ok, quien).toBe(false);
        expect(r.error, quien).toMatch(/permission denied/);
        expect((await como(db, quien, `update public.athlete_physiology_history set threshold_pace_s_per_km = 1`)).ok, quien).toBe(false);
        expect((await como(db, quien, `delete from public.athlete_physiology_history`)).ok, quien).toBe(false);
      }
      expect(await fotos(db, ANA)).toHaveLength(1);
    });

    it("…pero el atleta que cambia su FC SÍ deja foto (el disparador escribe por él)", async () => {
      expect((await como(db, USER_ANA, `update public.athlete_physiology set max_hr = 192 where athlete_id = '${ANA}'`)).ok).toBe(true);
      expect((await fotos(db, ANA)).map((x) => [x.valid_from, x.max_hr])).toEqual([
        ["1900-01-01", 190],
        [await hoy(db), 192],
      ]);
    });

    it("borrar el atleta se lleva sus fotos", async () => {
      await db.exec(`delete from public.athletes where id = '${ANA}'`);
      expect(await fotos(db, ANA)).toEqual([]);
    });
  });
});
