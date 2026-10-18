// @vitest-environment node
/**
 * Leer, guardar y copiar las horas de una semana puestas a mano
 * (`microcycles.planned_hours_override`) contra un Postgres DE VERDAD en
 * memoria, con y sin la migración 20261018120000: sin ella nada falla, se lee
 * todo como calculado y guardar avisa. La copia es la del plan del grupo al
 * plan nuevo de un atleta (`escribirAtleta`, plan-del-grupo-escritura.ts).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "./mapa-temporada/bd-pglite";
import { MENSAJE_HORAS_A_MANO_PENDIENTE, copiarHorasAMano, guardarHorasAMano, leerHorasAMano } from "./horas-a-mano-queries";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261018120000_microcycles_planned_hours_override.sql"),
  "utf8",
);

const G = "40000000-0000-0000-0000-0000000000a1"; // bloque del grupo
const A = "40000000-0000-0000-0000-0000000000b1"; // bloque del atleta
const sem = (bloque: "a" | "b", n: number) => `5000000${bloque === "a" ? 0 : 1}-0000-0000-0000-00000000000${n}`;

const ESQUEMA = `
create table public.mesocycles (id uuid primary key);
create table public.microcycles (
  id uuid primary key,
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  microcycle_type text
);
insert into public.mesocycles values ('${G}'), ('${A}');
insert into public.microcycles values
  ('${sem("a", 1)}', '${G}', '2026-10-19', 'CARGA'), ('${sem("a", 2)}', '${G}', '2026-10-26', 'REC'),
  ('${sem("b", 1)}', '${A}', '2026-10-19', 'CARGA'), ('${sem("b", 2)}', '${A}', '2026-10-26', 'REC');
`;

const horasDe = async (db: Awaited<ReturnType<typeof bdEnMemoria>>) =>
  (await db.query<{ id: string; h: string | null }>("select id, planned_hours_override::text as h from microcycles order by id")).rows.map(
    (r) => [r.id, r.h == null ? null : Number(r.h)],
  );

describe("horas-a-mano-queries", () => {
  it("con la migración: guarda por id y por lunes (en sus bloques), lee y vuelve a null", async () => {
    const db = await bdEnMemoria([ESQUEMA, MIGRACION].join("\n"));
    const sb = clienteDe(db);
    expect(await guardarHorasAMano(sb, [{ microcycleId: sem("a", 1), horas: 9.5 }])).toEqual({ ok: true, aviso: null });
    expect(await guardarHorasAMano(sb, [{ lunes: "2026-10-26", horas: 4 }], { mesocycleIds: [G] })).toEqual({ ok: true, aviso: null });
    const r = await leerHorasAMano(sb, [sem("a", 1), sem("a", 2), sem("b", 1)]);
    expect(r.migracion).toBe(true);
    expect([...r.porSemana]).toEqual([
      [sem("a", 1), 9.5],
      [sem("a", 2), 4],
    ]);
    // Por lunes solo toca los bloques que se le dicen (el del atleta, no).
    expect((await horasDe(db)).find(([id]) => id === sem("b", 2))![1]).toBeNull();
    await guardarHorasAMano(sb, [{ microcycleId: sem("a", 1), horas: null }]);
    expect([...(await leerHorasAMano(sb, [sem("a", 1)])).porSemana]).toEqual([]);
    // El CHECK de 0 a 40: lo de fuera es un error, no un aviso.
    expect(await guardarHorasAMano(sb, [{ microcycleId: sem("a", 1), horas: 41 }])).toMatchObject({ ok: false });
  });

  it("copia las horas del grupo al atleta, por lunes", async () => {
    const db = await bdEnMemoria([ESQUEMA, MIGRACION].join("\n"));
    const sb = clienteDe(db);
    await db.exec(`update microcycles set planned_hours_override = 11 where id = '${sem("a", 2)}'`);
    const r = await copiarHorasAMano(
      sb,
      [
        { id: sem("a", 1), week_start: "2026-10-19" },
        { id: sem("a", 2), week_start: "2026-10-26" },
      ],
      { "2026-10-19": sem("b", 1), "2026-10-26": sem("b", 2) },
    );
    expect(r).toEqual({ ok: true, aviso: null });
    expect(await horasDe(db)).toEqual([
      [sem("a", 1), null],
      [sem("a", 2), 11],
      [sem("b", 1), null],
      [sem("b", 2), 11],
    ]);
  });

  it("sin la migración (42703): lee vacío sin fallar, guardar avisa y copiar no hace nada", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    const sb = clienteDe(db);
    expect(await leerHorasAMano(sb, [sem("a", 1)])).toEqual({ porSemana: new Map(), migracion: false });
    expect(await guardarHorasAMano(sb, [{ microcycleId: sem("a", 1), horas: 8 }])).toEqual({
      ok: true,
      aviso: MENSAJE_HORAS_A_MANO_PENDIENTE,
    });
    // Volver a lo calculado sin la columna no tiene nada que avisar.
    expect(await guardarHorasAMano(sb, [{ microcycleId: sem("a", 1), horas: null }])).toEqual({ ok: true, aviso: null });
    expect(await copiarHorasAMano(sb, [{ id: sem("a", 1), week_start: "2026-10-19" }], { "2026-10-19": sem("b", 1) })).toEqual({
      ok: true,
      aviso: null,
    });
  });
});
