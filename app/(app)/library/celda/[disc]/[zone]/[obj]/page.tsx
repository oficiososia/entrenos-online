import { notFound } from "next/navigation";
import { cookies } from "next/headers";

import { requireUser } from "@/lib/auth";
import { getCatalogSheet } from "@/lib/library/queries";
import { CellLevelsScreen } from "@/components/library/cell-levels-screen";
import { CatalogReadErrorBanner } from "@/components/library/catalog-read-error-banner";
import {
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_ZONE_CODES,
} from "@/lib/library/catalog-scaffold";
import { buildCatalogMap, catalogMapKey } from "@/lib/library/catalog-map";
import type { ZoneCode } from "@/components/domain/zone-badge";
import type { SidebarDisc } from "@/lib/library/types";

const DISCIPLINES: readonly SidebarDisc[] = ["natacion", "ciclismo", "carrera"];

interface CellPageProps {
  params: Promise<{ disc: string; zone: string; obj: string }>;
}

/**
 * La pantalla de una CELDA del catálogo: los 10 niveles de una coordenada
 * (disciplina × zona × objetivo). Es lo que antes eran 10 columnas apretadas
 * dentro de la hoja y ahora es una pantalla entera.
 *
 * Las tres partes de la ruta se validan contra el scaffold: son coordenadas
 * canónicas, no texto libre, así que una URL inventada es un 404 y no una
 * pantalla vacía que parece un bug.
 */
export default async function CatalogCellPage({ params }: CellPageProps) {
  const { disc, zone, obj } = await params;

  if (!DISCIPLINES.includes(disc as SidebarDisc)) notFound();
  if (!SCAFFOLD_ZONE_CODES.includes(zone as ZoneCode)) notFound();
  const objective = SCAFFOLD_OBJECTIVES.find((o) => o.code === obj);
  if (!objective) notFound();

  const user = await requireUser();
  const cookieStore = await cookies();
  const { rows: allRows, readError } = await getCatalogSheet(
    user.id,
    disc as SidebarDisc,
    cookieStore.getAll(),
  );

  const rows = allRows
    .filter((r) => r.zone_code === zone && r.obj_code === objective.code)
    .sort((a, b) => a.level_n - b.level_n);

  // El nombre sale del canónico — misma regla que usa el mapa, para que la
  // celda y su pantalla no se llamen distinto.
  const cell = buildCatalogMap(rows).find(
    (c) => c.key === catalogMapKey(zone, objective.code),
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden px-4 py-4 sm:px-6">
      {readError ? <CatalogReadErrorBanner /> : null}
      <CellLevelsScreen
        disc={disc as SidebarDisc}
        zone={zone as ZoneCode}
        objective={objective}
        rows={rows}
        name={cell?.name ?? null}
      />
    </div>
  );
}
