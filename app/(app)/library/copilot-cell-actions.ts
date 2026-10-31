"use server";

/**
 * Server action que resuelve la casilla `/library/celda/[disc]/[zone]/[obj]` que
 * ve el entrenador (getCellContext), con sus niveles y ids, como contexto del
 * copiloto de biblioteca. Usa la misma fuente que pinta la pantalla
 * (getCatalogSheet y buildCatalogMap). Devuelve null si la coordenada no es válida.
 *
 * La llama components/library/library-copilot-panel.tsx.
 */

import { cookies } from "next/headers";

import { requireCoach } from "@/lib/auth";
import { getCatalogSheet } from "@/lib/library/queries";
import { buildCatalogMap, catalogMapKey } from "@/lib/library/catalog-map";
import {
  SCAFFOLD_LEVELS,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_ZONE_CODES,
} from "@/lib/library/catalog-scaffold";
import type { ZoneCode } from "@/components/domain/zone-badge";
import { LADDER_DISCS, type LadderDisc } from "@/lib/library/types";
import type { LibraryCellContext } from "@/lib/ai/library-context";

/**
 * Resuelve la CELDA que el coach está viendo en
 * `/library/celda/[disc]/[zone]/[obj]`: los 10 niveles con su texto base y su
 * workoutId, para que el copiloto pueda referenciar "este bloque" o "el nivel
 * X" sin que el coach haga clic en nada y sin que el agente tenga que buscar
 * o inventar un id.
 *
 * Es el equivalente de `getWorkoutAbout` pero para la coordenada ENTERA en
 * vez de un peldaño único — misma fuente de datos que pinta la propia
 * pantalla (`getCatalogSheet` + `buildCatalogMap`, ver
 * `app/(app)/library/celda/[disc]/[zone]/[obj]/page.tsx`), así que el chip
 * nunca puede enseñar algo distinto de lo que el coach tiene delante.
 *
 * Devuelve null ante cualquier fallo o coordenada inválida: el panel
 * simplemente no manda `cell` (mismo criterio defensivo que `getWorkoutAbout`).
 */
export async function getCellContext(
  disc: string,
  zone: string,
  objCode: string,
): Promise<LibraryCellContext | null> {
  if (!LADDER_DISCS.includes(disc as LadderDisc)) return null;
  if (!SCAFFOLD_ZONE_CODES.includes(zone as ZoneCode)) return null;
  const objective = SCAFFOLD_OBJECTIVES.find((o) => o.code === objCode);
  if (!objective) return null;

  try {
    const user = await requireCoach();
    const cookieStore = await cookies();
    const { rows: allRows } = await getCatalogSheet(
      user.id,
      disc as LadderDisc,
      cookieStore.getAll(),
    );

    const rows = allRows.filter(
      (r) => r.zone_code === zone && r.obj_code === objective.code,
    );

    // Mismo nombre que enseña la pantalla: el canónico, vía el mapa.
    const name =
      buildCatalogMap(rows).find((c) => c.key === catalogMapKey(zone, objective.code))
        ?.name ?? undefined;

    const byLevel = new Map(rows.map((r) => [r.level_n, r]));
    const levels = SCAFFOLD_LEVELS.map((n) => {
      const row = byLevel.get(n);
      if (!row) return { level: n, text: null, rungCount: 0 };
      const base = row.peldanos?.[0];
      const text = (base?.text ?? row.description ?? "").trim();
      return {
        level: n,
        text: text.length > 0 ? text : null,
        rungCount: row.peldanos?.length ?? 0,
        workoutId: base?.id,
      };
    });

    return {
      discipline: disc as LibraryCellContext["discipline"],
      zone,
      objectiveCode: objective.code,
      objectiveName: objective.name,
      name,
      levels,
    };
  } catch (err) {
    console.error("[getCellContext] failed:", err);
    return null;
  }
}
