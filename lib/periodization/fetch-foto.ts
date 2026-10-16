/**
 * Wrapper server-only con caché por petición de `fetchPeriodizationFoto`; el núcleo puro está en fetch-foto-core.ts
 * para testearlo sin server-only.
 * Lo llaman app/(app)/periodization/[id]/page.tsx y `cargarFotoDelPlan` (foto-del-plan.ts,
 * con el mapa ya leído).
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  fetchPeriodizationFotoWithClient,
  type PeriodizationFoto,
  type SupabaseLike,
} from "./fetch-foto-core";

export type { PeriodizationFoto } from "./fetch-foto-core";
export { mapPhaseCodeToLabel } from "./fetch-foto-core";

/**
 * Server-only React-cached wrapper. The pure core lives in `./fetch-foto-core`
 * so it can be unit-tested without pulling in `server-only`.
 */
export const fetchPeriodizationFoto = cache(
  async function fetchPeriodizationFoto(
    periodizationId: string,
    opts?: Parameters<typeof fetchPeriodizationFotoWithClient>[2],
  ): Promise<PeriodizationFoto | null> {
    const supabase = await createClient();
    return fetchPeriodizationFotoWithClient(
      supabase as unknown as SupabaseLike,
      periodizationId,
      opts,
    );
  },
);
