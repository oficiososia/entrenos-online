"use server";

/**
 * Server action que calcula hasta 4 sugerencias proactivas para el copiloto de
 * la biblioteca a partir del catálogo real de una disciplina (bloques sin
 * estructura y huecos de cobertura por zona). Ante cualquier fallo devuelve [].
 *
 * La llama components/library/library-copilot-panel.tsx.
 */

import { cookies } from "next/headers";

import { requireCoach } from "@/lib/auth";
import { getCatalogSheet } from "@/lib/library/queries";
import type { LadderDisc } from "@/lib/library/types";

export interface CatalogSuggestion {
  id: string;
  label: string;
  prompt: string;
}

const DISC_LABEL: Record<LadderDisc, string> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

/**
 * Calcula hasta 4 sugerencias proactivas para el copiloto de la biblioteca,
 * basadas en datos reales del catálogo de la disciplina solicitada.
 *
 * Sugerencias:
 * 1. Bloques sin estructura (structure_status != 'parsed' ⟶ peldanos vacíos)
 * 2–4. Huecos de cobertura por zona (zonas sin bloques con peldaños)
 *
 * Cualquier fallo devuelve [].
 */
export async function getCatalogSuggestions(
  discipline: LadderDisc,
): Promise<CatalogSuggestion[]> {
  try {
    const user = await requireCoach();
    const cookieStore = await cookies();
    const cookieList = cookieStore.getAll();

    const { rows } = await getCatalogSheet(user.id, discipline, cookieList);

    const suggestions: CatalogSuggestion[] = [];
    const discLabel = DISC_LABEL[discipline];

    // ── Sugerencia 1: bloques / peldaños sin estructura ──────────────────────
    // Un bloque "sin estructurar" es aquel donde ningún peldaño tiene texto
    // (equivale a structure_status != 'parsed' en el modelo anterior).
    const unparsedBlocks = rows.filter(
      (r) => r.ladder_count === 0 || r.peldanos.length === 0,
    );
    if (unparsedBlocks.length > 0) {
      const n = unparsedBlocks.length;
      suggestions.push({
        id: "unparsed",
        label: `Estructurar ${n} entreno${n !== 1 ? "s" : ""}`,
        prompt: `Tengo ${n} entreno${n !== 1 ? "s" : ""} sin estructurar en ${discLabel}. Ayúdame a revisarlos y estructurarlos.`,
      });
    }

    // ── Sugerencias 2-4: huecos de cobertura por zona ────────────────────────
    // Una zona "con hueco" es aquella donde el total de peldaños reales
    // (bloques con al menos 1 peldaño) es menor de 3.
    const zoneStats = new Map<string, { total: number; withPeldanos: number }>();
    for (const row of rows) {
      const z = row.zone_code;
      if (!z) continue;
      const entry = zoneStats.get(z) ?? { total: 0, withPeldanos: 0 };
      entry.total += 1;
      if (row.peldanos.length > 0) entry.withPeldanos += 1;
      zoneStats.set(z, entry);
    }

    // Ordena zonas por código y filtra las que tienen menos de 3 bloques con peldaños
    const gapZones = Array.from(zoneStats.entries())
      .filter(([, s]) => s.withPeldanos < 3)
      .sort(([a], [b]) => a.localeCompare(b, "es"))
      .slice(0, 3); // máx 3 sugerencias de zona para no superar el límite de 4

    for (const [zone, stats] of gapZones) {
      const missing = Math.max(0, 3 - stats.withPeldanos);
      suggestions.push({
        id: `gap-${zone.toLowerCase()}`,
        label: `Cubrir hueco ${zone}`,
        prompt: `En ${discLabel}, la zona ${zone} solo tiene ${stats.withPeldanos} bloque${stats.withPeldanos !== 1 ? "s" : ""} con peldaños. Necesito al menos ${missing} más. Ayúdame a crear o completar entrenos para esa zona.`,
      });
    }

    // Limitamos a 4 en total
    return suggestions.slice(0, 4);
  } catch (err) {
    // Degradamos a [] (sin sugerencias) pero dejamos rastro: así un bug real no
    // se confunde con "no hay huecos que cubrir" (P2).
    console.error("[getCatalogSuggestions] failed:", err);
    return [];
  }
}
