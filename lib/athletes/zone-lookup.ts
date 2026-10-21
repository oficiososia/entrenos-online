/**
 * Lookup puro (sin server) sobre las zonas ya calculadas de un atleta.
 *
 * Z-back (`lib/zones.ts`, `lib/athletes/zones-queries.ts`) es un boundary
 * cerrado: aquí solo consumimos su salida (`AthleteDisciplineZones[]`) para
 * resolver, dado un `zone_code` (Z1-Z8) + disciplina, el `ZoneRange` real del
 * atleta y formatearlo. Útil al traducir la zona genérica de un workout al
 * ritmo/potencia concretos del atleta en el momento de asignarlo.
 */

import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import {
  formatZoneRange,
  type DisciplineKind,
  type ZoneRange,
} from "@/lib/zones";

/**
 * Encuentra las zonas calculadas de una disciplina concreta.
 * `disciplineKind` coincide con el `code` de la disciplina
 * ("natacion" | "ciclismo" | "carrera").
 */
export function findDisciplineZones(
  zones: ReadonlyArray<AthleteDisciplineZones>,
  disciplineKind: DisciplineKind,
): AthleteDisciplineZones | null {
  return zones.find((z) => z.disciplineKind === disciplineKind) ?? null;
}

/**
 * Dado el set de zonas del atleta + una disciplina + un código de zona,
 * devuelve el `ZoneRange` concreto (o null si el atleta no tiene umbral para
 * esa disciplina o el código no existe).
 */
export function findZoneRange(
  zones: ReadonlyArray<AthleteDisciplineZones>,
  disciplineKind: DisciplineKind,
  zoneCode: string,
): ZoneRange | null {
  const disc = findDisciplineZones(zones, disciplineKind);
  if (!disc) return null;
  return disc.zones.find((z) => z.zoneCode === zoneCode) ?? null;
}

/**
 * Atajo de presentación: devuelve el rango formateado del atleta para
 * `zoneCode` + `disciplineKind`, o null si no se puede resolver.
 *   → "1:25–1:32" (natación) · "4:05–4:18" (carrera) · "152–210 W" (la bici va en vatios; W/kg solo si no hay FTP en W)
 */
export function formatAthleteZoneRange(
  zones: ReadonlyArray<AthleteDisciplineZones>,
  disciplineKind: DisciplineKind,
  zoneCode: string,
): string | null {
  const range = findZoneRange(zones, disciplineKind, zoneCode);
  if (!range) return null;
  return formatZoneRange(range, disciplineKind);
}
