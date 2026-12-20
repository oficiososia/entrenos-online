// @vitest-environment node
/**
 * `queries.ts` DE VERDAD sobre Postgres en memoria (PGlite) con la migración
 * 20261220120000 (ultimos_cambios) y la política `super_admin_todo` de la
 * 20261220160000 (aquí, con una cuenta super admin de prueba). Todo corre
 * como `authenticated`, así que mandan la RLS y los GRANT.
 *
 * Comprueba los dos arreglos del 21-dic:
 *   · por DUEÑO, no solo por RLS: el super admin (que por RLS lo ve todo) no
 *     lee, no reclama ni purga los cambios de otro entrenador;
 *   · el RECLAMO por id: deshacer dos veces el mismo cambio (toast + lista,
 *     dos pestañas) solo deshace una; si el deshacer falla, la fila se suelta.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

import { deshacerUnaVez, leerCambio, leerCambios, reclamarCambio, soltarCambio, YA_ESTABA_DESHECHO } from "./queries";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220120000_ultimos_cambios.sql");

/** La cuenta super admin (como `fn_es_super_admin` de la migración de clubes). */
const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";

const AUTH = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
`;

const SUPER_ADMIN = `
create function public.fn_es_super_admin() returns boolean language sql stable as $$
  select (select auth.uid()) = '${ANA}'::uuid
$$;
create policy super_admin_todo on public.ultimos_cambios
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));
`;

let db: PGlite;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let c: any;

async function como(sub: string): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
}

async function apuntar(owner: string, que: string, haceDias = 0): Promise<string> {
  await db.exec("reset role");
  const r = await db.query<{ id: string }>(
    `insert into public.ultimos_cambios (owner_id, ambito, tipo, que, deshacer, created_at)
     values ($1, 'biblioteca', 'escribir_entreno', $2, '{"zone_code":"Z6"}'::jsonb, now() - make_interval(days => $3))
     returning id`,
    [owner, que, haceDias],
  );
  return r.rows[0]!.id;
}

const deshecho = async (id: string) =>
  (await db.query<{ d: string | null }>(`select deshecho_at::text as d from public.ultimos_cambios where id = $1`, [id])).rows[0]?.d ?? null;

beforeEach(async () => {
  db = await pgliteCon([AUTH, MIGRACION, SUPER_ADMIN]);
  c = clienteDe(db);
}, 30_000);

describe("el super admin solo ve y deshace lo SUYO", () => {
  it("la lista y la lectura por id no traen los cambios de otro entrenador", async () => {
    const suyo = await apuntar(ANA, "lo de Ana");
    const ajeno = await apuntar(LUIS, "lo de Luis");
    await como(ANA);
    const r = await leerCambios(c, "biblioteca", ANA);
    expect(r.ok && r.data.map((x) => x.id)).toEqual([suyo]);
    expect(await leerCambio(c, ajeno, ANA)).toBeNull();
    expect((await leerCambio(c, suyo, ANA))?.que).toBe("lo de Ana");
  });

  it("no reclama (ni deshace) el de otro, y la purga no borra lo viejo de otro", async () => {
    const ajeno = await apuntar(LUIS, "lo de Luis");
    const viejoAjeno = await apuntar(LUIS, "viejo de Luis", 40);
    const viejoSuyo = await apuntar(ANA, "viejo de Ana", 40);
    await como(ANA);
    expect(await reclamarCambio(c, ajeno, ANA)).toBe("ya_deshecho");
    const hacer = vi.fn(async () => ({ ok: true as const }));
    expect(await deshacerUnaVez(c, ANA, ajeno, hacer)).toEqual({ ok: false, error: YA_ESTABA_DESHECHO });
    expect(hacer).not.toHaveBeenCalled();
    expect(await deshecho(ajeno)).toBeNull();

    await leerCambios(c, "biblioteca", ANA);
    const quedan = (await db.query<{ id: string }>(`select id::text from public.ultimos_cambios`)).rows.map((f) => f.id);
    expect(quedan).toContain(viejoAjeno);
    expect(quedan).not.toContain(viejoSuyo);
  });
});

describe("deshacer una sola vez (reclamo por id)", () => {
  it("el segundo intento no vuelve a deshacer", async () => {
    const id = await apuntar(LUIS, "guardado");
    await como(LUIS);
    const hacer = vi.fn(async () => ({ ok: true as const }));
    expect(await deshacerUnaVez(c, LUIS, id, hacer)).toEqual({ ok: true });
    expect(await deshecho(id)).not.toBeNull();
    expect(await deshacerUnaVez(c, LUIS, id, hacer)).toEqual({ ok: false, error: YA_ESTABA_DESHECHO });
    expect(hacer).toHaveBeenCalledTimes(1);
  });

  it("dos a la vez: solo uno reclama", async () => {
    const id = await apuntar(LUIS, "guardado");
    await como(LUIS);
    const r = await Promise.all([reclamarCambio(c, id, LUIS), reclamarCambio(c, id, LUIS)]);
    expect(r.sort()).toEqual(["reclamado", "ya_deshecho"]);
  });

  it("si el deshacer falla, la fila se suelta y se puede volver a intentar", async () => {
    const id = await apuntar(LUIS, "guardado");
    await como(LUIS);
    const falla = async () => ({ ok: false as const, error: "no se pudo" });
    expect(await deshacerUnaVez(c, LUIS, id, falla)).toEqual({ ok: false, error: "no se pudo" });
    expect(await deshecho(id)).toBeNull();
    expect(await reclamarCambio(c, id, LUIS)).toBe("reclamado");
    await soltarCambio(c, id, LUIS);
    expect(await deshecho(id)).toBeNull();
  });

  it("sin id (no se pudo apuntar: no hay fila) deshace sin reclamar", async () => {
    await como(LUIS);
    const hacer = vi.fn(async () => ({ ok: true as const }));
    expect(await deshacerUnaVez(c, LUIS, null, hacer)).toEqual({ ok: true });
    expect(hacer).toHaveBeenCalledTimes(1);
  });
});

describe("sin la tabla (migración sin aplicar)", () => {
  it("reclamar dice «sin_tabla» y deshacer sigue", async () => {
    const sinTabla = await pgliteCon([AUTH]);
    const c2 = clienteDe(sinTabla);
    expect(await reclamarCambio(c2 as never, "00000000-0000-0000-0000-000000000001", LUIS)).toBe("sin_tabla");
    const hacer = vi.fn(async () => ({ ok: true as const }));
    expect(await deshacerUnaVez(c2 as never, LUIS, "00000000-0000-0000-0000-000000000001", hacer)).toEqual({ ok: true });
  });
});
