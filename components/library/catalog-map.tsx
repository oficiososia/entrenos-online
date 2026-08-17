/**
 * CatalogMap — el MAPA del catálogo: zona × objetivo, una pantalla, sin scroll.
 *
 * Sustituye a la rejilla de 40 filas × 10 niveles. El eje de nivel no
 * desaparece: se resume. Cada celda dice el nombre de la pieza, el arco de
 * volumen de la escalera y qué peldaños existen (los 10 puntitos); el detalle
 * nivel a nivel vive en su propia pantalla, `/library/celda/...`.
 *
 * Por qué: los 10 niveles enseñaban la misma línea diez veces cambiando un
 * número, porque una escalera es una pieza canónica + una regla de escalado, no
 * diez piezas. Ese 90% de repetición era lo que obligaba a texto de 10-11px y
 * lo que hacía que "no se viera nada".
 *
 * Server Component: son enlaces y datos, no hay estado. La edición vive en la
 * pantalla de la celda.
 */

import Link from "next/link";
import { Plus } from "lucide-react";

import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { cn } from "@/lib/utils";
import { cellVolumeRange } from "@/lib/library/catalog-volume";
import {
  buildCatalogMap,
  catalogMapCoverage,
  missingLevelRanges,
  formatMissingLevels,
  type CatalogMapCell,
} from "@/lib/library/catalog-map";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_LEVELS } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { LadderDisc } from "@/lib/library/types";

interface CatalogMapProps {
  rows: CatalogSheetRow[];
  activeDisc: LadderDisc;
}

export function cellHref(disc: LadderDisc, zone: string, objCode: string): string {
  return `/library/celda/${disc}/${zone}/${objCode}`;
}

export function CatalogMap({ rows, activeDisc }: CatalogMapProps) {
  const cells = buildCatalogMap(rows);
  const coverage = catalogMapCoverage(cells);

  // 8 zonas × 5 objetivos, en el orden del scaffold.
  const byZone = new Map<string, CatalogMapCell[]>();
  for (const cell of cells) {
    const list = byZone.get(cell.zone);
    if (list) list.push(cell);
    else byZone.set(cell.zone, [cell]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* La explicación de "qué es esta pantalla" vive UNA sola vez, en el
          subtítulo de la página (app/(app)/library/page.tsx). Antes se decía
          tres veces: aquí, otra vez en un <caption> sr-only, y otra vez en el
          <h1>. Lo único que sobrevive en esta fila es el contador — es dato
          en vivo, no prosa, así que no es redundante con el subtítulo. */}
      <div className="flex items-baseline justify-end">
        <p className="text-sm tabular-nums text-muted-foreground">
          <span className="font-medium text-foreground">
            {coverage.coordsFilled}/{coverage.coordsTotal}
          </span>{" "}
          coordenadas
          <span className="mx-2 text-muted-foreground/40">·</span>
          <span className="font-medium text-foreground">
            {coverage.levelsFilled}/{coverage.levelsTotal}
          </span>{" "}
          niveles
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
        <table
          className="w-full table-fixed border-collapse"
          aria-label="Catálogo por zona y objetivo"
        >
          <thead className="sticky top-0 z-10 bg-background">
            <tr>
              <th
                scope="col"
                className="w-14 border-b border-r px-2 py-2 text-left text-xs font-medium text-muted-foreground"
              >
                Zona
              </th>
              {SCAFFOLD_OBJECTIVES.map((obj) => (
                <th
                  key={obj.code}
                  scope="col"
                  title={obj.name}
                  className="border-b border-r px-3 py-2 text-left text-sm font-semibold text-foreground last:border-r-0"
                >
                  {obj.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...byZone.entries()].map(([zone, zoneCells]) => (
              <tr key={zone} className="group/row">
                <th
                  scope="row"
                  className="border-b border-r bg-muted/30 px-2 py-2 align-top"
                >
                  <ZoneBadge code={zone as ZoneCode} />
                </th>
                {zoneCells.map((cell) => (
                  <td
                    key={cell.key}
                    className="border-b border-r p-0 align-top last:border-r-0"
                  >
                    <MapCell cell={cell} disc={activeDisc} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Celda — nombre: el real, o la coordenada en palabras cuando no lo hay       */
/* -------------------------------------------------------------------------- */

/**
 * El backfill de niveles crea cada fila derivada con un `name` de relleno:
 * literalmente `${zone} · ${objective.code} · N${level}` (ver
 * scripts/backfill-swim-z3-levels.ts:592, p.ej. "Z3 · desarrollo_activar ·
 * N3"). Es una COORDENADA disfrazada de nombre — pintada tal cual, el coach
 * lee "desarrollo_activar" (jerga interna, con guion bajo) como si fuera el
 * título de la pieza. La tratamos igual que un `name` null: no es un nombre
 * real, así que no se muestra como si lo fuera.
 */
function isAutogeneratedName(
  cell: Pick<CatalogMapCell, "zone" | "objective" | "name">,
): boolean {
  if (!cell.name) return false;
  const prefix = `${cell.zone} · ${cell.objective.code} · N`;
  return cell.name.startsWith(prefix) && /^\d{1,2}$/.test(cell.name.slice(prefix.length));
}

/** El mismo backfill deja este vestigio incluso en nombres SÍ reales. */
const LEVEL_SUFFIX_RE = /\s+N\d{1,2}$/;

/**
 * Nombre a mostrar en la celda: el real (limpio del sufijo "N10" que deja el
 * backfill) si existe; si no, la coordenada en palabras — zona + objetivo,
 * nunca el código con guiones bajos, y nunca uno inventado. `isReal` decide
 * el tratamiento tipográfico (título vs. placeholder).
 */
function displayName(cell: CatalogMapCell): { text: string; isReal: boolean } {
  if (cell.name && !isAutogeneratedName(cell)) {
    const cleaned = cell.name.replace(LEVEL_SUFFIX_RE, "").trim();
    return { text: cleaned || cell.name, isReal: true };
  }
  return { text: `${cell.zone} · ${cell.objective.name}`, isReal: false };
}

function MapCell({ cell, disc }: { cell: CatalogMapCell; disc: LadderDisc }) {
  const href = cellHref(disc, cell.zone, cell.objective.code);
  const isEmpty = cell.filledCount === 0;

  if (isEmpty) {
    // De-enfatizada a propósito (P3 del encargo): con 23/40 coordenadas vacías,
    // un icono+palabra a tamaño completo pesaba tanto como el contenido real y
    // se comía la rejilla. Sigue diciendo "Vacía" — no se oculta la
    // información — pero en una sola línea muy tenue que solo se aclara al
    // pasar el ratón/foco, para que las 17 celdas con contenido destaquen.
    return (
      <Link
        href={href}
        title={`Vacía — ${cell.zone} ${cell.objective.name}. Abrir para crearla.`}
        className={cn(
          "flex h-full min-h-[3.5rem] items-center justify-center gap-1 p-3",
          "text-muted-foreground/40 transition-colors hover:bg-muted/40 hover:text-foreground",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        )}
      >
        <Plus className="size-3.5" aria-hidden />
        <span className="text-[11px]">
          Vacía
          <span className="sr-only">
            {" "}
            — {cell.zone} {cell.objective.name}. Abrir para crearla.
          </span>
        </span>
      </Link>
    );
  }

  const range = cellVolumeRange(cell.low, cell.high);
  const missing = formatMissingLevels(missingLevelRanges(cell));
  const name = displayName(cell);

  return (
    <Link
      href={href}
      className={cn(
        "flex h-full min-h-[5.25rem] flex-col gap-2 p-3",
        "transition-colors hover:bg-muted/50",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
    >
      <span
        title={
          name.isReal
            ? undefined
            : "Sin nombre propio todavía — se muestra la coordenada."
        }
        className={cn(
          "line-clamp-2 text-sm leading-snug",
          name.isReal
            ? "font-medium text-foreground"
            : "font-normal italic text-muted-foreground",
        )}
      >
        {name.text}
      </span>

      {range ? (
        <span className="text-xs tabular-nums text-muted-foreground">{range}</span>
      ) : null}

      <LevelDots cell={cell} missing={missing} />

      <CellFlags cell={cell} />
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Los 10 puntos — la escalera de niveles en 88px                              */
/* -------------------------------------------------------------------------- */

function LevelDots({ cell, missing }: { cell: CatalogMapCell; missing: string }) {
  const label =
    missing.length > 0
      ? `${cell.filledCount} de 10 niveles · faltan ${missing}`
      : "Los 10 niveles completos";

  return (
    <span className="mt-auto flex items-center gap-1.5" title={label}>
      <span className="flex gap-[2px]" role="img" aria-label={label}>
        {SCAFFOLD_LEVELS.map((n, i) => (
          <span
            key={n}
            className={cn(
              "h-2.5 w-[6px] rounded-[1px]",
              cell.filled[i] ? "bg-primary" : "bg-muted-foreground/20",
            )}
          />
        ))}
      </span>
      <span
        aria-hidden
        className={cn(
          "text-[11px] tabular-nums",
          cell.filledCount === SCAFFOLD_LEVELS.length
            ? "text-muted-foreground"
            : "font-medium text-foreground",
        )}
      >
        {cell.filledCount}/10
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos — solo cuando hay algo que decir                                     */
/* -------------------------------------------------------------------------- */

/**
 * Tono tipográfico de cada aviso (P4 del encargo). Antes cada uno era una
 * píldora de fondo sólido — una caja más, al mismo peso visual que el nombre
 * de la celda. Aquí el aviso es texto de ESTADO, no un título: solo el color
 * de la letra distingue "problema" (plana, rojo) de "floja" (parcial, ámbar)
 * de "informativo" (gris — ni bien ni mal, cuenta variantes/colgadas). El
 * `title` con la frase completa sigue siendo el canal no-color, igual que
 * documenta ladder-health-tokens.ts para el resto de la hoja.
 */
const FLAG_TONE_CLASS = {
  problem: "font-medium text-red-700 dark:text-red-400",
  warn: "font-medium text-amber-700 dark:text-amber-400",
  info: "text-muted-foreground",
} as const;

function CellFlags({ cell }: { cell: CatalogMapCell }) {
  const flags: Array<{
    key: string;
    text: string;
    tone: keyof typeof FLAG_TONE_CLASS;
    title: string;
  }> = [];

  if (cell.flatLevels > 0 && cell.flatLevels === cell.filledCount) {
    // Plano por dos motivos MUY distintos, y decirlos igual confunde: o hay un
    // solo peldaño por nivel, o hay varios pero con el texto repetido. Lo
    // segundo con el chip "N peldaños" al lado se leía como contradicción.
    const repetidos = cell.peldanos > cell.filledCount;
    flags.push({
      key: "plana",
      text: repetidos ? "peldaños repetidos" : "sin variantes",
      tone: "problem",
      title: repetidos
        ? "Hay varios peldaños por nivel, pero con el mismo texto: no varían nada."
        : "Ningún nivel tiene más de un peldaño: no hay con qué variar el entreno.",
    });
  } else if (cell.flatLevels > 0) {
    flags.push({
      key: "floja",
      text: `${cell.flatLevels} sin variantes`,
      tone: "warn",
      title: `${cell.flatLevels} de ${cell.filledCount} niveles tienen un solo peldaño.`,
    });
  }

  if (cell.peldanos > cell.filledCount) {
    flags.push({
      key: "peldanos",
      text: `${cell.peldanos} peldaños`,
      tone: "info",
      title: `${cell.peldanos} variantes repartidas por los ${cell.filledCount} niveles con contenido.`,
    });
  }

  if (cell.colgadas > 0) {
    flags.push({
      key: "colgadas",
      text: `${cell.colgadas} colgadas`,
      tone: "info",
      title: "Alternativas guardadas sin sitio en la escalera.",
    });
  }

  // QUIÉN LO ESCRIBIÓ: dos estados, no cuatro.
  //
  // Aquí había tres etiquetas distintas —«sin procedencia», «no es tuyo», «N de
  // M no los escribiste tú»— en tono de problema, y el entrenador de ojos
  // nuevos las leyó como una acusación: *«¿no es mío? ¿de quién es entonces?
  // ¿se lo estoy robando a alguien?»*. Su decisión del 2026-08-16: *«que no
  // haya dueños y tal; puede estar si lo ha propuesto el agente o lo ha hecho
  // el entrenador, y punto»*.
  //
  // Así que se reduce a lo único que cambia lo que él hace: si algún peldaño lo
  // propuso la IA, se dice —para que sepa qué le queda por revisar— y ya. Lo
  // que no se sabe quién lo escribió se cuenta con los propuestos: para el
  // trabajo del entrenador, «no lo escribí yo» y «no consta» son lo mismo.
  const { total, notCoach, unknown } = cell.provenance;
  const propuestos = notCoach + unknown;
  if (propuestos > 0) {
    flags.push({
      key: "procedencia",
      text: propuestos === total ? "propuesto por la IA" : `${propuestos} propuestos por la IA`,
      tone: "info",
      title:
        propuestos === total
          ? "Ningún peldaño de esta celda lo has escrito tú: están propuestos y puedes cambiarlos."
          : `${propuestos} de ${total} peldaños están propuestos por la IA; el resto los escribiste tú.`,
    });
  }

  if (flags.length === 0) return null;

  return (
    <span className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-[10px] leading-tight">
      {flags.flatMap((flag, i) => [
        i > 0 ? (
          <span
            key={`${flag.key}-sep`}
            className="text-muted-foreground/30"
            aria-hidden="true"
          >
            ·
          </span>
        ) : null,
        <span key={flag.key} title={flag.title} className={FLAG_TONE_CLASS[flag.tone]}>
          {flag.text}
        </span>,
      ])}
    </span>
  );
}
