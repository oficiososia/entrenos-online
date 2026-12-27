// @vitest-environment node
/**
 * La migración 20261228100000_icu_estado_de_la_traida.sql (NO aplicada) y su
 * revertir, DE VERDAD sobre PGlite. La guarda del secreto es una de prueba.
 * PGlite no trae `safeupdate`: el DELETE con WHERE se comprueba en el texto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RESULTADOS_DE_TRAIDA } from "@/lib/intervals/resultado-de-la-traida";
import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261228100000_icu_estado_de_la_traida.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_icu_estado_de_la_traida.sql");

const id = (n: number) => `10000000-0000-0000-0000-00000000000${n}`;
const [ANA, LUIS, AJENO, SIN_ICU] = [id(1), id(2), id(3), id(4)];
const MIGUEL = "20000000-0000-0000-0000-000000000001";
const OTRO = "20000000-0000-0000-0000-000000000002";
const S = "secreto-traida";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema private; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prueba.uid', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void
language plpgsql stable security definer as $$
begin
  if p_name <> 'icu_traida' or p_secret is distinct from '${S}' then raise exception 'unauthorized' using errcode = '28000'; end if;
end;
$$;
create table public.athletes (id uuid primary key, coach_id uuid, intervals_icu_athlete_id text);
create table public.intervals_icu_connections (athlete_id uuid primary key references public.athletes(id), access_token text, connected_at timestamptz not null default now());
create table public.intervals_activities (id text primary key, athlete_id uuid references public.athletes(id), start_date_local timestamptz not null, source text);
create table private.icu_traida_turno (id boolean primary key default true check (id), hasta timestamptz not null, tomado_en timestamptz not null default now());
insert into public.athletes values ('${ANA}', '${MIGUEL}', 'i1'), ('${LUIS}', '${MIGUEL}', 'i2'), ('${AJENO}', '${OTRO}', 'i3'), ('${SIN_ICU}', '${MIGUEL}', ' ');
insert into public.intervals_icu_connections values ('${ANA}', 'tok-1', '2026-10-01'), ('${LUIS}', null, '2026-10-01'), ('${AJENO}', 'tok-3', '2026-10-01');
insert into public.intervals_activities values
  ('x1', '${ANA}', '2026-12-18T07:00:00Z', 'GARMIN_CONNECT'),
  ('x2', '${ANA}', '2026-12-26T07:00:00Z', 'NEXO_FIT'),
  ('x3', '${AJENO}', '2026-12-20T07:00:00Z', null);
`;

let db: PGlite;
beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION]);
}, 30_000);

const como = (rol: string, uid = "") => db.exec(`reset role; select set_config('prueba.uid', '${uid}', false); set role ${rol};`);
async function guardar(atleta: string, resultado: string) {
  await como("anon");
  await db.query(`select public.icu_traida_estado_guardar('${S}', '${atleta}', '${resultado}')`);
}
type Fila = Record<"athlete_id" | "resultado", string> & Record<"desde" | "funciona_desde" | "ultima_ok_en" | "ultima_actividad", Date | null> & { tiene_permiso: boolean };
async function leer(uid: string): Promise<Map<string, Fila>> {
  await como("authenticated", uid);
  const r = await db.query<Fila>("select * from public.icu_estado_de_mis_atletas()");
  return new Map(r.rows.map((f) => [f.athlete_id, f]));
}
const envejecer = (dias: number) =>
  db.exec(`reset role; update private.icu_traida_estado set comprobado_en = comprobado_en - interval '${dias} days', desde = desde - interval '${dias} days',
    funciona_desde = funciona_desde - interval '${dias} days', ultima_ok_en = ultima_ok_en - interval '${dias} days';`);
const dias = (d: Date | null) => (d ? Math.round((Date.now() - new Date(d).getTime()) / 86_400_000) : null);

describe("migración 20261228100000_icu_estado_de_la_traida", () => {
  it("cada entrenador lee SOLO a sus atletas con intervals.icu; lo subido a mano no es «última recibida»", async () => {
    const de = await leer(MIGUEL);
    expect([...de.keys()].sort()).toEqual([ANA, LUIS]);
    expect(de.get(ANA)).toMatchObject({ tiene_permiso: true, resultado: null });
    expect(new Date(de.get(ANA)!.ultima_actividad!).toISOString()).toBe("2026-12-18T07:00:00.000Z");
    expect(de.get(LUIS)).toMatchObject({ tiene_permiso: false, ultima_actividad: null });
    expect([...(await leer(OTRO)).keys()]).toEqual([AJENO]);
  });

  it("sin sesión no se lee, sin el secreto no se escribe y la tabla no se toca a mano", async () => {
    await como("anon");
    await expect(db.query("select * from public.icu_estado_de_mis_atletas()")).rejects.toThrow(/permission denied/);
    await expect(db.query(`select public.icu_traida_estado_guardar('otro', '${ANA}', 'importadas')`)).rejects.toThrow(/unauthorized/);
    await expect(db.query(`select public.icu_traida_conocidas('otro', '${ANA}', array['x1'])`)).rejects.toThrow(/unauthorized/);
    await como("authenticated", MIGUEL);
    await expect(db.query("select * from private.icu_traida_estado")).rejects.toThrow(/permission denied/);
  });

  it("guarda los seis resultados de la app y ninguno más", async () => {
    for (const r of RESULTADOS_DE_TRAIDA) {
      await guardar(ANA, r);
      expect((await leer(MIGUEL)).get(ANA)!.resultado).toBe(r);
    }
    await expect(guardar(ANA, "otra_cosa")).rejects.toThrow(/check constraint/);
  });

  it("`desde` aguanta mientras sigue igual y cambia al cambiar", async () => {
    await guardar(ANA, "importadas");
    await envejecer(5);
    await guardar(ANA, "nada_nuevo");
    let f = (await leer(MIGUEL)).get(ANA)!;
    expect([dias(f.desde), dias(f.funciona_desde), dias(f.ultima_ok_en)]).toEqual([5, 5, 0]);

    // Un fallo pasajero no mueve desde cuándo funciona el permiso; los dos errores son la misma racha.
    await guardar(ANA, "error_proveedor");
    await envejecer(2);
    await guardar(ANA, "error_nexo");
    f = (await leer(MIGUEL)).get(ANA)!;
    expect([dias(f.desde), dias(f.funciona_desde), dias(f.ultima_ok_en)]).toEqual([2, 7, 2]);

    await guardar(ANA, "sin_permiso");
    f = (await leer(MIGUEL)).get(ANA)!;
    expect([dias(f.desde), f.funciona_desde]).toEqual([0, null]);
    await guardar(ANA, "importadas");
    expect(dias((await leer(MIGUEL)).get(ANA)!.funciona_desde)).toBe(0);
  });

  it("un rechazo de antes de volver a conectar ya no cuenta", async () => {
    await guardar(ANA, "permiso_rechazado");
    expect((await leer(MIGUEL)).get(ANA)!.resultado).toBe("permiso_rechazado");
    await db.exec(`reset role; update public.intervals_icu_connections set connected_at = now() + interval '1 minute' where athlete_id = '${ANA}';`);
    expect((await leer(MIGUEL)).get(ANA)).toMatchObject({ tiene_permiso: true, resultado: null });
  });

  it("dice cuáles ya estaban, solo de ese atleta", async () => {
    await como("anon");
    const r = await db.query<{ c: string[] }>(`select public.icu_traida_conocidas('${S}', '${ANA}', array['x1','x3','nueva']) as c`);
    expect(r.rows[0]!.c).toEqual(["x1"]);
    const nada = await db.query<{ c: string[] }>(`select public.icu_traida_conocidas('${S}', '${LUIS}', array['x1']) as c`);
    expect(nada.rows[0]!.c).toEqual([]);
  });

  it("el turno: se toma, no se pisa y AL SOLTARLO queda libre; el DELETE lleva WHERE (safeupdate)", async () => {
    await como("anon");
    const turno = async (soltar = false) =>
      (await db.query<{ t: boolean }>(`select public.icu_traida_turno('${S}', 900, ${soltar}) as t`)).rows[0]!.t;
    expect(await turno()).toBe(true);
    expect(await turno()).toBe(false);
    expect(await turno(true)).toBe(true);
    expect(await turno()).toBe(true);
    expect(MIGRACION).toMatch(/delete from private\.icu_traida_turno where id;/);
    expect(MIGRACION).not.toMatch(/delete from private\.icu_traida_turno;/);
  });

  it("el revertir quita lo nuevo y deja el turno arreglado", async () => {
    await db.exec("reset role;");
    await db.exec(REVERTIR);
    const r = await db.query<{ proname: string }>("select proname from pg_proc where proname in ('icu_traida_turno', 'icu_traida_conocidas', 'icu_traida_estado_guardar', 'icu_estado_de_mis_atletas')");
    expect(r.rows.map((f) => f.proname)).toEqual(["icu_traida_turno"]);
    expect((await db.query("select to_regclass('private.icu_traida_estado') as t")).rows[0]).toEqual({ t: null });
  });
});
