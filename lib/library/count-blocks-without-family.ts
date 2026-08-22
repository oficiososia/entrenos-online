/**
 * Cuenta cuántos `workout_blocks` del coach (owner_user_id IS NOT NULL, así
 * que excluye el seed compartido — mismo filtro que ya aplica
 * `proposeFamilyMigration` en family-migration-actions.ts) siguen sin
 * `family_id`: el trabajo pendiente real de `/library/admin/migrate-families`
 * (FamilyMigrationClient). Solo lectura — no escribe nada.
 *
 * Dos queries planas (bloques + disciplinas) en vez de un join embebido:
 * mismo motivo que ya documenta family-migration-actions.ts — "query plana
 * para evitar inner-join silencioso" — y más fácil de testear con un fake
 * mínimo (mismo patrón que fetch-empty-blocks.ts).
 *
 * Server-only en producción (usa `@/lib/supabase/server`). Para los tests
 * inyectamos un cliente vía `options.client`.
 */

import { cache } from "react";

// PostgREST corta en 1.000 filas y no avisa. Un solo recorredor en todo el
// dominio; ver `leerTodasLasPaginas`.
import { leerTodasLasPaginas } from "@/lib/library/queries";
import type { DisciplineCode } from "@/lib/library/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseLike = any;

export interface BlocksWithoutFamilyCount {
  /** Total de bloques del coach sin family_id, todas las disciplinas. */
  total: number;
  /** Desglose por disciplina — solo incluye códigos con >0. */
  byDiscipline: Partial<Record<DisciplineCode, number>>;
}

interface FetchOptions {
  client?: SupabaseLike;
}

const EMPTY_RESULT: BlocksWithoutFamilyCount = { total: 0, byDiscipline: {} };

async function fetchBlocksWithoutFamilyCountImpl(
  options: FetchOptions = {},
): Promise<BlocksWithoutFamilyCount> {
  let client: SupabaseLike = options.client;
  if (!client) {
    const mod = await import("@/lib/supabase/server");
    client = await mod.createClient();
  }

  const [
    { data: disciplineRows, error: discErr },
    { filas: blockRows, error: blockErr },
  ] = await Promise.all([
    client.from("disciplines").select("id, code"),
    /* PAGINADA (2026-08-22). Y aquí duele más que en una lista: esto CUENTA.
       Una lista truncada se nota si él busca una ficha que falta; un recuento
       truncado sale en pantalla como una cifra redonda y creíble, y nadie tiene
       cómo enterarse. PostgREST corta en 1.000 sin avisar. */
    leerTodasLasPaginas<{ id: number; discipline_id: number }>((desde, hasta) =>
      client
        .from("workout_blocks")
        .select("id, discipline_id")
        .is("family_id", null)
        .not("owner_user_id", "is", null)
        .order("id")
        .range(desde, hasta),
    ),
  ]);

  if (discErr || blockErr) {
    console.error(
      "[fetchBlocksWithoutFamilyCount] error:",
      discErr ?? blockErr,
    );
    return EMPTY_RESULT;
  }

  const codeById = new Map<number, DisciplineCode>();
  for (const d of (disciplineRows ?? []) as Array<{
    id: number;
    code: string;
  }>) {
    codeById.set(d.id, d.code as DisciplineCode);
  }

  const byDiscipline: Partial<Record<DisciplineCode, number>> = {};
  let total = 0;
  for (const b of (blockRows ?? []) as Array<{
    id: number;
    discipline_id: number | null;
  }>) {
    total += 1;
    const code =
      b.discipline_id !== null ? codeById.get(b.discipline_id) : undefined;
    if (code) {
      byDiscipline[code] = (byDiscipline[code] ?? 0) + 1;
    }
  }

  return { total, byDiscipline };
}

export const fetchBlocksWithoutFamilyCount = cache(
  async (options: FetchOptions = {}): Promise<BlocksWithoutFamilyCount> =>
    fetchBlocksWithoutFamilyCountImpl(options),
);
