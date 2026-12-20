// @vitest-environment node
/**
 * «Opcional» en la sesión de un atleta (sesion-opcional-escritura.ts) sobre
 * Postgres en memoria (PGlite): antes de escribir se apunta el cambio a mano
 * en «Últimos cambios» (M6), para poder deshacerlo. `apuntarCambioAMano` se
 * simula (su escritura se prueba en lib/temporada/ultimos-cambios-queries.test.ts):
 * aquí se mira que se llama, con qué y ANTES de cambiar la marca.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

let db: PGlite;
const marcaAlApuntar: Array<boolean | null> = [];
const apuntar = vi.fn(async (_c: unknown, donde: { assignmentId: string }) => {
  const r = await db.query<{ opcional: boolean }>("select opcional from public.workout_assignments where id = $1", [donde.assignmentId]);
  marcaAlApuntar.push(r.rows[0]?.opcional ?? null);
  return "cambio-1";
});
vi.mock("@/lib/temporada/ultimos-cambios-queries", () => ({
  apuntarCambioAMano: (...a: unknown[]) => apuntar(...(a as [unknown, { assignmentId: string }])),
}));

import { marcarSesionOpcional } from "./sesion-opcional-escritura";

const A1 = "60000000-0000-0000-0000-000000000001";

beforeEach(async () => {
  db = await bdEnMemoria(`
    create table public.workout_assignments (id uuid primary key, opcional boolean not null default false);
    insert into public.workout_assignments values ('${A1}', false);
  `);
  apuntar.mockClear();
  marcaAlApuntar.length = 0;
});

describe("marcarSesionOpcional", () => {
  it("apunta el cambio a mano ANTES de marcarla (se puede deshacer desde «Últimos cambios»)", async () => {
    expect(await marcarSesionOpcional(clienteDe(db), A1, true)).toEqual({ ok: true });
    expect(apuntar).toHaveBeenCalledTimes(1);
    expect(apuntar.mock.calls[0]![1]).toEqual({ assignmentId: A1 });
    expect(marcaAlApuntar).toEqual([false]);
    expect((await db.query("select opcional from public.workout_assignments")).rows).toEqual([{ opcional: true }]);
  });

  it("si la sesión ya no existe, lo dice", async () => {
    const r = await marcarSesionOpcional(clienteDe(db), "60000000-0000-0000-0000-000000000009", true);
    expect(r).toEqual({ ok: false, error: "Esa sesión ya no existe." });
  });
});
