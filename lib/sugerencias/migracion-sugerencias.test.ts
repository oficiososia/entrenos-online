// @vitest-environment node
/**
 * TEMPORAL («Mandar una mejora» de Nexo; se quita con QUITAR-SUGERENCIAS.md).
 *
 * La migración 20261109100000_nexo_sugerencias.sql ejecutada DE VERDAD sobre
 * PGlite, y luego su QUITAR. Fija:
 *   · el atleta inserta y lee SOLO las suyas; otro atleta no las ve ni puede
 *     escribir a nombre ajeno; el entrenador lee las de sus atletas (y otro
 *     entrenador, nada); un extraño y anon, nada;
 *   · nadie actualiza ni borra con sesión; `user_id` y `created_at` los pone la base;
 *   · el límite de 10 por atleta y día (de Madrid), y que lo de ayer no cuenta;
 *   · los checks de tipo y longitud; borrar al atleta las borra (RGPD);
 *   · el QUITAR deja la base sin rastro.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");
const MIGRACION = readFileSync(path.join(RAIZ, "supabase/migrations/20261109100000_nexo_sugerencias.sql"), "utf8");
const ENTREGABLE = readFileSync(path.join(RAIZ, "docs/entregables/aplicar-en-supabase/10-sugerencias.sql"), "utf8");
const QUITAR = readFileSync(path.join(RAIZ, "docs/entregables/aplicar-en-supabase/10-sugerencias-QUITAR.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const EXTRANO = u(3);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const A_CRIS = u(23); // de COACH2

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid, first_name text);
create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
grant execute on function public.fn_mis_atletas_ids(), public.fn_mis_atletas_gestionados_ids() to authenticated;
insert into auth.users values ('${COACH}'), ('${COACH2}'), ('${EXTRANO}'), ('${U_ANA}'), ('${U_BEA}');
insert into public.athletes values
  ('${A_ANA}', '${COACH}', '${U_ANA}', 'Ana'),
  ('${A_BEA}', '${COACH}', '${U_BEA}', 'Bea'),
  ('${A_CRIS}', '${COACH2}', null, 'Cris');
grant usage on schema public to authenticated, anon;
`;

let db: PGlite;

async function como(uid: string | null) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
/** Con sesión (rol authenticated) de `uid`. */
async function conSesion<T>(uid: string | null, fn: () => Promise<T>, rol = "authenticated"): Promise<T> {
  await como(uid);
  await db.exec(`set role ${rol}`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}
const insertar = (athleteId: string, texto = "La gráfica no carga", tipo = "fallo") =>
  q(`insert into public.nexo_sugerencias (athlete_id, tipo, texto, pantalla) values ($1, $2, $3, 'Analítica')`, [
    athleteId,
    tipo,
    texto,
  ]);
const ids = (filas: { athlete_id: string }[]) => filas.map((f) => f.athlete_id).sort();

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
  // Idempotente: aplicarla dos veces no rompe nada.
  await db.exec(MIGRACION);
});

describe("nexo_sugerencias — la copia del entregable", () => {
  it("10-sugerencias.sql es idéntica a la migración", () => {
    expect(ENTREGABLE.replace(/\r\n/g, "\n")).toBe(MIGRACION.replace(/\r\n/g, "\n"));
  });
});

describe("nexo_sugerencias — quién escribe y quién lee", () => {
  it("el atleta inserta a su ficha; user_id y created_at los pone la base", async () => {
    await conSesion(U_ANA, () => insertar(A_ANA, "  Una idea con espacios  ", "idea"));
    const [fila] = await q<{ user_id: string; texto: string; tipo: string }>(
      `select user_id, texto, tipo from public.nexo_sugerencias where athlete_id = $1`,
      [A_ANA],
    );
    expect(fila).toEqual({ user_id: U_ANA, texto: "Una idea con espacios", tipo: "idea" });
  });

  it("no puede falsear user_id ni created_at (sin permiso de columna)", async () => {
    await conSesion(U_ANA, async () => {
      await expect(
        q(`insert into public.nexo_sugerencias (athlete_id, user_id, tipo, texto) values ($1, $2, 'idea', 'x')`, [A_ANA, U_BEA]),
      ).rejects.toThrow(/permission denied/);
      await expect(
        q(`insert into public.nexo_sugerencias (athlete_id, tipo, texto, created_at) values ($1, 'idea', 'x', '2020-01-01')`, [A_ANA]),
      ).rejects.toThrow(/permission denied/);
    });
  });

  it("otro atleta no escribe a nombre ajeno ni ve las de Ana", async () => {
    await conSesion(U_BEA, async () => {
      await expect(insertar(A_ANA)).rejects.toThrow(/row-level security/);
      await insertar(A_BEA, "Me gustaría ver el tiempo en Hoy", "idea");
      expect(ids(await q(`select athlete_id from public.nexo_sugerencias`))).toEqual([A_BEA]);
    });
    await conSesion(U_ANA, async () => {
      expect(ids(await q(`select athlete_id from public.nexo_sugerencias`))).toEqual([A_ANA]);
    });
  });

  it("el entrenador lee las de sus atletas; otro entrenador y un extraño, nada; ninguno inserta", async () => {
    await conSesion(COACH, async () => {
      expect(ids(await q(`select athlete_id from public.nexo_sugerencias`))).toEqual([A_ANA, A_BEA]);
      await expect(insertar(A_ANA)).rejects.toThrow(/row-level security/);
    });
    await conSesion(COACH2, async () => {
      expect(await q(`select 1 from public.nexo_sugerencias`)).toEqual([]);
      await expect(insertar(A_CRIS)).rejects.toThrow(/row-level security/);
    });
    await conSesion(EXTRANO, async () => {
      expect(await q(`select 1 from public.nexo_sugerencias`)).toEqual([]);
      await expect(insertar(A_ANA)).rejects.toThrow(/row-level security/);
    });
  });

  it("nadie con sesión actualiza ni borra", async () => {
    for (const uid of [U_ANA, COACH]) {
      await conSesion(uid, async () => {
        await expect(q(`update public.nexo_sugerencias set texto = 'cambiado'`)).rejects.toThrow(/permission denied/);
        await expect(q(`delete from public.nexo_sugerencias`)).rejects.toThrow(/permission denied/);
      });
    }
  });

  it("anon no lee ni escribe", async () => {
    await conSesion(
      null,
      async () => {
        await expect(q(`select 1 from public.nexo_sugerencias`)).rejects.toThrow(/permission denied/);
        await expect(insertar(A_ANA)).rejects.toThrow(/permission denied/);
      },
      "anon",
    );
  });
});

describe("nexo_sugerencias — los checks", () => {
  it("tipo solo 'fallo' o 'idea'; texto 1..1000; pantalla ≤200; user_agent ≤300", async () => {
    await conSesion(U_ANA, async () => {
      await expect(insertar(A_ANA, "x", "queja")).rejects.toThrow(/check/);
      await expect(insertar(A_ANA, "   ")).rejects.toThrow(/check/);
      await expect(insertar(A_ANA, "a".repeat(1001))).rejects.toThrow(/check/);
      await expect(
        q(`insert into public.nexo_sugerencias (athlete_id, tipo, texto, pantalla) values ($1, 'idea', 'x', $2)`, [A_ANA, "p".repeat(201)]),
      ).rejects.toThrow(/check/);
      await expect(
        q(`insert into public.nexo_sugerencias (athlete_id, tipo, texto, user_agent) values ($1, 'idea', 'x', $2)`, [A_ANA, "u".repeat(301)]),
      ).rejects.toThrow(/check/);
    });
  });
});

describe("nexo_sugerencias — el límite diario", () => {
  it("10 al día por atleta: la 11.ª se rechaza; lo de ayer no cuenta; no afecta a otro atleta", async () => {
    // Las de antes de este bloque se pasan a ayer (como superusuario).
    await db.exec(`update public.nexo_sugerencias set created_at = now() - interval '2 days'`);
    await conSesion(U_ANA, async () => {
      for (let i = 0; i < 10; i++) await insertar(A_ANA, `Fallo ${i + 1}`);
      await expect(insertar(A_ANA, "La undécima")).rejects.toThrow(/nexo_sugerencias_limite_diario/);
    });
    // Bea sigue pudiendo.
    await conSesion(U_BEA, () => insertar(A_BEA, "La mía"));
    // Con las de hoy movidas a ayer, Ana vuelve a poder.
    await db.exec(`update public.nexo_sugerencias set created_at = now() - interval '1 day 1 hour' where athlete_id = '${A_ANA}'`);
    await conSesion(U_ANA, () => insertar(A_ANA, "Otro día"));
    expect(
      (await q<{ n: number }>(`select count(*)::int as n from public.nexo_sugerencias where athlete_id = $1`, [A_ANA]))[0]!.n,
    ).toBe(12);
  });
});

describe("nexo_sugerencias — RGPD y QUITAR", () => {
  it("borrar al atleta borra sus sugerencias", async () => {
    await db.exec(`delete from public.athletes where id = '${A_BEA}'`);
    expect(await q(`select 1 from public.nexo_sugerencias where athlete_id = '${A_BEA}'`)).toEqual([]);
  });

  it("borrar su usuario de auth también las borra", async () => {
    await db.exec(`update public.athletes set user_id = null where id = '${A_ANA}'`);
    await db.exec(`delete from auth.users where id = '${U_ANA}'`);
    expect(await q(`select 1 from public.nexo_sugerencias where user_id = '${U_ANA}'`)).toEqual([]);
  });

  it("el QUITAR deja la base sin tabla ni función, y es idempotente", async () => {
    await db.exec(QUITAR);
    await db.exec(QUITAR);
    expect(await q(`select to_regclass('public.nexo_sugerencias') as t`)).toEqual([{ t: null }]);
    expect(
      await q(`select 1 from pg_proc where proname = 'fn_nexo_sugerencias_antes_de_insertar'`),
    ).toEqual([]);
    // Las funciones compartidas siguen (no son de esta sección).
    expect((await q(`select 1 from pg_proc where proname = 'fn_mis_atletas_ids'`)).length).toBe(1);
  });
});
