// @vitest-environment node
/**
 * Los suaves entre bloques como piezas del peldaño (M16): la regla pura que
 * los saca de la principal y, sobre la migración REAL de `peldano_suaves`
 * (20261220130000, en PGlite), colgarlos, leerlos para deshacer, pintarlos
 * con el texto de su pieza y que caen con su peldaño. Sin la tabla, «no
 * disponible», nunca un fallo.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { colgarSuaves, leerEnlacesDeSuaves, suavesDeLaPrincipal, suavesPintados } from "./suaves-del-peldano";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220130000_piezas_compartidas.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const S1 = "50000000-0000-4000-8000-000000000001";
const S2 = "50000000-0000-4000-8000-000000000002";

const ANTES = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
insert into auth.users values ('${ANA}');
create table public.workouts (id bigint primary key, description text);
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_user_id uuid references auth.users(id),
  piece_kind text,
  discipline_id integer,
  created_at timestamptz not null default now()
);
alter table public.workout_sessions add constraint workout_sessions_piece_kind_check
  check (piece_kind = any (array['warmup','preparation','activation','main_block','cooldown','transition','full_session']));
create table public.session_segments (
  id bigserial primary key,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  position int not null,
  custom_description text
);
insert into public.workouts values (1, '3x100Z6 R=200Z1 + 6x50Z6 R=150Z1 + 12x25Z6'), (2, '8x100Z6');
`;

const PIEZAS = `
insert into public.workout_sessions (id, name, owner_user_id, piece_kind) values
  ('${S1}', 's1', '${ANA}', 'suave'), ('${S2}', 's2', '${ANA}', 'suave');
insert into public.session_segments (session_id, position, custom_description) values
  ('${S1}', 1, '200Z1'), ('${S2}', 1, '100 suave'), ('${S2}', 2, '50 espalda');
`;

let db: PGlite;
const cliente = () => clienteDe(db);
const enlacesEnBd = async () =>
  (await db.query<{ workout_id: string; posicion: number; session_id: string }>(
    "select workout_id::text, posicion, session_id::text from public.peldano_suaves order by workout_id, posicion",
  )).rows;

describe("suavesDeLaPrincipal — la misma regla que la ventana", () => {
  it("una serie de tres bloques deja dos suaves, con su hueco", () => {
    expect(suavesDeLaPrincipal(`3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`, "natacion")).toEqual([
      { posicion: 1, texto: "200Z1" },
      { posicion: 2, texto: "150Z1" },
    ]);
  });
  it("un bloque solo, ninguno", () => {
    expect(suavesDeLaPrincipal("8x100Z4", "natacion")).toEqual([]);
  });
});

describe("peldano_suaves de verdad (la migración aplicada)", () => {
  beforeEach(async () => {
    db = await pgliteCon([ANTES, MIGRACION, PIEZAS]);
    await db.exec(`select set_config('request.jwt.claim.sub', '${ANA}', false)`);
  }, 30_000);

  it("colgar deja los huecos EXACTAMENTE así (quita los de antes) y leer los devuelve en orden", async () => {
    expect(await colgarSuaves(cliente(), 1, [{ posicion: 2, session_id: S2 }, { posicion: 1, session_id: S1 }])).toEqual({ ok: true });
    expect(await leerEnlacesDeSuaves(cliente(), 1)).toEqual({
      ok: true,
      disponible: true,
      enlaces: [
        { posicion: 1, session_id: S1 },
        { posicion: 2, session_id: S2 },
      ],
    });
    expect(await colgarSuaves(cliente(), 1, [{ posicion: 1, session_id: S2 }])).toEqual({ ok: true });
    expect(await enlacesEnBd()).toEqual([{ workout_id: "1", posicion: 1, session_id: S2 }]);
    expect(await colgarSuaves(cliente(), 1, [])).toEqual({ ok: true });
    expect(await enlacesEnBd()).toEqual([]);
  });

  it("una pieza la llevan varios peldaños; se pinta con el texto de SU pieza", async () => {
    await colgarSuaves(cliente(), 1, [{ posicion: 1, session_id: S1 }, { posicion: 2, session_id: S2 }]);
    await colgarSuaves(cliente(), 2, [{ posicion: 1, session_id: S1 }]);
    const r = await suavesPintados(cliente(), [1, 2, 3]);
    expect(r.ok && Object.fromEntries(r.data)).toEqual({
      1: [
        { posicion: 1, texto: "200Z1" },
        { posicion: 2, texto: "100 suave + 50 espalda" },
      ],
      2: [{ posicion: 1, texto: "200Z1" }],
    });
  });

  it("caen con su peldaño y con su pieza (on delete cascade)", async () => {
    await colgarSuaves(cliente(), 1, [{ posicion: 1, session_id: S1 }, { posicion: 2, session_id: S2 }]);
    await db.exec(`delete from public.workout_sessions where id = '${S2}'`);
    expect(await enlacesEnBd()).toEqual([{ workout_id: "1", posicion: 1, session_id: S1 }]);
    await db.exec("delete from public.workouts where id = 1");
    expect(await enlacesEnBd()).toEqual([]);
  });
});

describe("sin la tabla (otra base sin la migración)", () => {
  beforeEach(async () => {
    db = await pgliteCon([ANTES]);
  }, 30_000);

  it("leer dice «no disponible» y pintar, vacío: nunca un fallo", async () => {
    expect(await leerEnlacesDeSuaves(cliente(), 1)).toEqual({ ok: true, disponible: false });
    const r = await suavesPintados(cliente(), [1]);
    expect(r.ok && r.data.size).toBe(0);
  });
});
