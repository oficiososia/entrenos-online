// @vitest-environment node
/**
 * La migración 20261110100000_consentimientos.sql ejecutada DE VERDAD sobre
 * PGlite, encima de la cadena del alta (las cuatro migraciones de altas). Fija:
 *   · copia idéntica en docs/entregables/aplicar-en-supabase/13-consentimientos.sql;
 *   · migra el «sí» de salud de las altas de antes (con fecha, versión y tutor);
 *   · el alta nueva guarda términos + salud (obligatorios) e IA (opcional) y
 *     los pasa a la ficha al crearla; la puerta de 4 argumentos sigue viva;
 *   · el atleta da y retira los SUYOS (solo filas nuevas, sin falsear fecha,
 *     usuario ni origen); el entrenador solo lee los de sus atletas;
 *   · la vista dice el vigente (la última fila);
 *   · al borrar la ficha la prueba queda bloqueada (invisible) y la purga, con
 *     secreto, la quita pasado el corte; un alta que no llegó a ficha se los lleva;
 *   · es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const RAIZ = path.resolve(__dirname, "../..");
const leer = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");
const ALTAS = [
  "supabase/migrations/20261020120000_alta_de_atletas.sql",
  "supabase/migrations/20261020200000_alta_de_atletas_auditoria.sql",
  "supabase/migrations/20261020220000_alta_completar_y_grupo.sql",
  "supabase/migrations/20261024200000_alta_en_grupo_manda_el_grupo.sql",
].map(leer);
const MIGRACION = leer("supabase/migrations/20261110100000_consentimientos.sql");
const ENTREGABLE = leer("docs/entregables/aplicar-en-supabase/13-consentimientos.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO_COACH = "00000000-0000-0000-0000-0000000000c2";
const U_ANA = "00000000-0000-0000-0000-0000000000a1";
const U_EVA = "00000000-0000-0000-0000-0000000000e1";
const ANA = "10000000-0000-0000-0000-000000000001"; // de COACH, con cuenta
const EVA = "10000000-0000-0000-0000-000000000002"; // de OTRO_COACH, con cuenta
const VIGENTE = "a1b2c3d4e5f6";
const OTRO = "c0c0c0c0c0c0";
const VIEJA = "dddd11112222"; // un alta de antes de la migración
const SECRETO = "secreto-de-prueba-largo-de-verdad";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create schema private;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'rgpd_purga' or p_secret is distinct from '${SECRETO}' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
grant usage on schema public to anon, authenticated;
create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  user_id uuid,
  first_name text not null,
  last_name text not null,
  email text
);
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  name text not null
);
create table public.athlete_group_members (athlete_id uuid, group_id uuid);
create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
grant execute on function public.fn_mis_atletas_ids(), public.fn_mis_atletas_gestionados_ids() to authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter table public.athletes enable row level security;
alter table public.athlete_groups enable row level security;
create policy a_sel on public.athletes for select using (coach_id = auth.uid() or user_id = auth.uid());
create policy a_del on public.athletes for delete using (coach_id = auth.uid());
create policy g_sel on public.athlete_groups for select using (coach_id = auth.uid());

insert into auth.users values ('${COACH}'), ('${OTRO_COACH}'), ('${U_ANA}'), ('${U_EVA}');
insert into public.athletes (id, coach_id, user_id, first_name, last_name) values
  ('${ANA}', '${COACH}', '${U_ANA}', 'Ana', 'Ruiz'),
  ('${EVA}', '${OTRO_COACH}', '${U_EVA}', 'Eva', 'Sanz');
`;

/** Un alta de antes: el «sí» de salud vive solo en las columnas de altas_pendientes. */
const ANTES = `
insert into public.alta_invitaciones (codigo, coach_id, caduca_en) values
  ('${VIGENTE}', '${COACH}', now() + interval '10 days'),
  ('${OTRO}', '${COACH}', now() + interval '10 days'),
  ('${VIEJA}', '${COACH}', now() + interval '10 days');
select public.enviar_alta('${VIEJA}', '{"first_name":"Vieja","last_name":"Alta","tutor":{"nombre":"Marta"}}'::jsonb, true, 'salud-2026-10-20.3');
`;

const DATOS = { version: 3, first_name: "Luis", last_name: "Gómez", email: "luis@example.com" };
const LISTA = [
  { tipo: "terminos", version: "terminos-2026-11-10.1", otorgado: true, texto: "He leído y acepto los términos." },
  { tipo: "salud", version: "salud-2026-11-10.1", otorgado: true, texto: "Acepto que mi entrenador trate mis datos de salud." },
  { tipo: "ia_salud", version: "ia-salud-2026-11-10.1", otorgado: false, texto: "Permito que la IA lea mi salud." },
];

function nuevaBase(): Promise<PGlite> {
  // Dos veces la migración: es idempotente.
  return pgliteCon([ESQUEMA, ...ALTAS, ANTES, MIGRACION, MIGRACION]);
}

async function como(db: PGlite, rol: "anon" | "authenticated" | "postgres", sub: string | null = null) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);${rol === "postgres" ? "" : ` set role ${rol};`}`,
  );
}
async function q<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function enviar(db: PGlite, codigo: string, lista: unknown = LISTA): Promise<string> {
  await como(db, "anon");
  const [r] = await q<{ r: string }>(db, "select public.enviar_alta($1, $2::jsonb, true, 'salud-2026-11-10.1', $3::jsonb) as r", [
    codigo,
    JSON.stringify(DATOS),
    JSON.stringify(lista),
  ]);
  return r!.r;
}
async function vigentes(db: PGlite, athleteId: string) {
  await como(db, "postgres");
  return q<{ tipo: string; otorgado: boolean; version: string }>(
    db,
    "select tipo, otorgado, version from public.consentimientos_vigentes where athlete_id = $1 order by tipo",
    [athleteId],
  );
}
const dar = (db: PGlite, athleteId: string, tipo: string, otorgado: boolean, origen = "ajustes") =>
  q(db, `insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen) values ($1, $2, 'v-1', $3, 'El texto', $4)`, [
    athleteId,
    tipo,
    otorgado,
    origen,
  ]);

describe("consentimientos — la copia del entregable", () => {
  it("13-consentimientos.sql es idéntica a la migración", () => {
    expect(ENTREGABLE.replace(/\r\n/g, "\n")).toBe(MIGRACION.replace(/\r\n/g, "\n"));
  });
});

describe("consentimientos — migración y alta", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("migra el «sí» de salud del alta de antes, una sola vez, con fecha, versión y tutor", async () => {
    await como(db, "postgres");
    const filas = await q<{ tipo: string; version: string; origen: string; tutor_nombre: string; texto: null; misma_fecha: boolean }>(
      db,
      `select c.tipo, c.version, c.origen, c.tutor_nombre, c.texto, c.en = ap.consentimiento_salud_en as misma_fecha
         from public.consentimientos c join public.altas_pendientes ap on ap.id = c.alta_id`,
    );
    expect(filas).toEqual([
      { tipo: "salud", version: "salud-2026-10-20.3", origen: "alta", tutor_nombre: "Marta", texto: null, misma_fecha: true },
    ]);
  });

  it("el alta nueva guarda los tres y los pasa a la ficha al crearla", async () => {
    expect(await enviar(db, VIGENTE)).toBe("enviada");
    await como(db, "postgres");
    const [alta] = await q<{ id: string }>(db, `select ap.id from public.altas_pendientes ap
      join public.alta_invitaciones i on i.id = ap.invitacion_id where i.codigo = $1`, [VIGENTE]);
    const nueva = "10000000-0000-0000-0000-0000000000ff";
    await q(db, `insert into public.athletes (id, coach_id, first_name, last_name) values ($1, $2, 'Luis', 'Gómez')`, [nueva, COACH]);
    // El entrenador resuelve el alta con SU sesión.
    await como(db, "authenticated", COACH);
    await q(db, `update public.altas_pendientes set estado = 'creado', athlete_id = $1 where id = $2`, [nueva, alta!.id]);
    expect(await vigentes(db, nueva)).toEqual([
      { tipo: "ia_salud", otorgado: false, version: "ia-salud-2026-11-10.1" },
      { tipo: "salud", otorgado: true, version: "salud-2026-11-10.1" },
      { tipo: "terminos", otorgado: true, version: "terminos-2026-11-10.1" },
    ]);
    const [c] = await q<{ coach_id: string; texto: string }>(db, `select coach_id, texto from public.consentimientos where athlete_id = $1 and tipo = 'salud'`, [nueva]);
    expect(c).toEqual({ coach_id: COACH, texto: LISTA[1]!.texto });
  });

  it("sin términos o sin salud no se envía; una lista mal formada tampoco", async () => {
    expect(await enviar(db, VIGENTE, LISTA.filter((c) => c.tipo !== "terminos"))).toBe("sin_terminos");
    expect(await enviar(db, VIGENTE, [LISTA[0], { ...LISTA[1], otorgado: false }])).toBe("sin_consentimiento");
    expect(await enviar(db, VIGENTE, [...LISTA, LISTA[0]])).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, [{ ...LISTA[0], tipo: "otra" }, LISTA[1]])).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, "no")).toBe("datos_no_validos");
    await como(db, "postgres");
    const [n] = await q<{ n: number }>(db, "select count(*)::int as n from public.consentimientos where origen = 'alta' and texto is not null");
    expect(n!.n).toBe(0);
  });

  it("la puerta de 4 argumentos (la Nexo desplegada) sigue enviando y deja su «sí» de salud", async () => {
    await como(db, "anon");
    const [r] = await q<{ r: string }>(db, "select public.enviar_alta($1, $2::jsonb, true, 'salud-2026-10-24.1') as r", [OTRO, JSON.stringify(DATOS)]);
    expect(r!.r).toBe("enviada");
    await como(db, "postgres");
    const filas = await q<{ tipo: string; version: string }>(db, `select c.tipo, c.version from public.consentimientos c
      join public.altas_pendientes ap on ap.id = c.alta_id join public.alta_invitaciones i on i.id = ap.invitacion_id where i.codigo = $1`, [OTRO]);
    expect(filas).toEqual([{ tipo: "salud", version: "salud-2026-10-24.1" }]);
  });

  it("un alta que no llegó a ficha se lleva sus filas al borrarse", async () => {
    await enviar(db, VIGENTE);
    await como(db, "postgres");
    await q(db, `delete from public.altas_pendientes`);
    const [n] = await q<{ n: number }>(db, "select count(*)::int as n from public.consentimientos");
    expect(n!.n).toBe(0);
  });
});

describe("consentimientos — quién da, quién retira, quién lee", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("el atleta da y retira los suyos; el vigente es el último", async () => {
    await como(db, "authenticated", U_ANA);
    await dar(db, ANA, "salud", true, "nexo");
    await dar(db, ANA, "ia_salud", true);
    await dar(db, ANA, "ia_salud", false);
    expect(await vigentes(db, ANA)).toEqual([
      { tipo: "ia_salud", otorgado: false, version: "v-1" },
      { tipo: "salud", otorgado: true, version: "v-1" },
    ]);
    await como(db, "postgres");
    const [f] = await q<{ user_id: string; coach_id: string }>(db, `select user_id, coach_id from public.consentimientos where athlete_id = $1 limit 1`, [ANA]);
    expect(f).toEqual({ user_id: U_ANA, coach_id: COACH });
  });

  it("no escribe a nombre ajeno, ni como «alta», ni sin texto, ni falsea fecha o usuario", async () => {
    await como(db, "authenticated", U_ANA);
    await expect(dar(db, EVA, "salud", true)).rejects.toThrow(/row-level security/);
    await expect(dar(db, ANA, "salud", true, "alta")).rejects.toThrow(/row-level security/);
    await expect(
      q(db, `insert into public.consentimientos (athlete_id, tipo, version, otorgado, origen) values ($1, 'salud', 'v-1', true, 'nexo')`, [ANA]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      q(db, `insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen, en) values ($1, 'salud', 'v-1', true, 't', 'nexo', '2020-01-01')`, [ANA]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      q(db, `insert into public.consentimientos (athlete_id, tipo, version, otorgado, texto, origen, user_id) values ($1, 'salud', 'v-1', true, 't', 'nexo', $2)`, [ANA, U_EVA]),
    ).rejects.toThrow(/permission denied/);
  });

  it("nadie con sesión reescribe ni borra una fila; anon no ve nada", async () => {
    await como(db, "authenticated", U_ANA);
    await dar(db, ANA, "salud", true);
    await expect(q(db, `update public.consentimientos set otorgado = false`)).rejects.toThrow(/permission denied/);
    await expect(q(db, `delete from public.consentimientos`)).rejects.toThrow(/permission denied/);
    await como(db, "authenticated", COACH);
    await expect(q(db, `update public.consentimientos set otorgado = false`)).rejects.toThrow(/permission denied/);
    await como(db, "anon");
    await expect(q(db, `select * from public.consentimientos`)).rejects.toThrow(/permission denied/);
    await expect(q(db, `select * from public.consentimientos_vigentes`)).rejects.toThrow(/permission denied/);
  });

  it("el entrenador SOLO LEE los de sus atletas; no los da por ellos", async () => {
    await como(db, "authenticated", U_ANA);
    await dar(db, ANA, "salud", true);
    await como(db, "authenticated", U_EVA);
    await dar(db, EVA, "salud", true);
    await como(db, "authenticated", COACH);
    const ve = await q<{ athlete_id: string }>(db, `select athlete_id from public.consentimientos_vigentes`);
    expect(ve.map((f) => f.athlete_id)).toEqual([ANA]);
    await expect(dar(db, ANA, "ia_salud", true)).rejects.toThrow(/row-level security/);
    await como(db, "authenticated", U_EVA);
    const eva = await q<{ athlete_id: string }>(db, `select athlete_id from public.consentimientos`);
    expect(eva.map((f) => f.athlete_id)).toEqual([EVA]);
  });
});

describe("consentimientos — al borrar la cuenta", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("la prueba queda bloqueada (invisible) y la purga la quita pasado el corte, con secreto", async () => {
    await como(db, "authenticated", U_ANA);
    await dar(db, ANA, "salud", true);
    await como(db, "postgres");
    await q(db, `delete from public.athletes where id = $1`, [ANA]);
    const [f] = await q<{ bloqueada: boolean; texto: string }>(db, `select bloqueada_en is not null as bloqueada, texto from public.consentimientos where athlete_id = $1`, [ANA]);
    expect(f).toEqual({ bloqueada: true, texto: "El texto" });
    // Con sesión ya no la ve nadie (ni un entrenador que heredara el id).
    await como(db, "authenticated", COACH);
    expect(await q(db, `select * from public.consentimientos where athlete_id = $1`, [ANA])).toEqual([]);

    await como(db, "authenticated", COACH);
    await expect(q(db, `select public.consentimientos_purgar($1, now() - interval '3 years')`, [SECRETO])).rejects.toThrow(/permission denied/);
    await como(db, "postgres");
    await expect(q(db, `select public.consentimientos_purgar('malo', now() - interval '3 years')`)).rejects.toThrow(/secreto/);
    await expect(q(db, `select public.consentimientos_purgar($1, now())`, [SECRETO])).rejects.toThrow(/fuera de rango/);
    const [nada] = await q<{ n: number }>(db, `select public.consentimientos_purgar($1, now() - interval '3 years') as n`, [SECRETO]);
    expect(nada!.n).toBe(0);
    await q(db, `update public.consentimientos set bloqueada_en = now() - interval '4 years' where athlete_id = $1`, [ANA]);
    const [una] = await q<{ n: number }>(db, `select public.consentimientos_purgar($1, now() - interval '3 years') as n`, [SECRETO]);
    expect(una!.n).toBe(1);
  });
});
