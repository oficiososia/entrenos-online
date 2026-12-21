/**
 * CatalogMap — el MAPA del catálogo: zona × objetivo, una pantalla, sin scroll.
 *
 * Sustituye a la rejilla de 40 filas × 10 niveles. El eje de nivel no
 * desaparece: se resume. Cada celda cabe en DOS renglones — arriba la matriz
 * del nivel canónico en SU notación, abajo qué peldaños existen (los 10
 * puntitos) con los avisos, el volumen y el nombre; el detalle nivel a nivel
 * vive en su propia pantalla, `/library/celda/...`.
 *
 * Los dos renglones (2026-09-21) son lo que mete las 40 coordenadas en la
 * pantalla a 1280, 1440 y 1900 px de ancho: la casilla pasa de 114 a ~51 px y
 * la fila de zona con ella. El porqué, medido, está en el comentario largo de
 * `MapCell` y en `docs/diseno/mapa-del-catalogo-densidad.md`.
 *
 * Por qué: los 10 niveles enseñaban la misma línea diez veces cambiando un
 * número, porque una escalera es una pieza canónica + una regla de escalado, no
 * diez piezas. Ese 90% de repetición era lo que obligaba a texto de 10-11px y
 * lo que hacía que "no se viera nada".
 *
 * Server Component: son enlaces y datos, no hay estado. La edición vive en la
 * pantalla de la celda.
 *
 * ── FASE 7 (20-dic): FILTROS Y UN PUNTO ─────────────────────────────────────
 * Arriba, filtro por zona, por objetivo y «Tiene algo que revisar»
 * (`FiltrosDelMapa`, en la dirección: `lib/library/filtro-del-mapa.ts`). Los
 * avisos que piden revisar (escalera sin variantes o repetida, peldaños de la
 * IA) ya no se escriben en la casilla: son un PUNTO, y el detalle va dentro
 * del bloque (`AvisosDelBloque`). Las palabras salen de
 * `lib/library/avisos-del-bloque.ts`, que usan los dos sitios.
 */

import type { ReactNode } from "react";
import { Transicion } from "@/components/ui/transicion";
import Link from "next/link";
import { Plus } from "lucide-react";
import { nombreDeViajeDeCelda } from "@/lib/library/viaje-de-celda";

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
import { nombreParaMostrar } from "@/lib/library/nombre-de-celda";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_LEVELS } from "@/lib/library/catalog-scaffold";
import { avisosDelBloque, esPorRevisar, type AvisoDelBloque } from "@/lib/library/avisos-del-bloque";
import { SIN_FILTRO, pasaElFiltro, type FiltroDelMapa } from "@/lib/library/filtro-del-mapa";
import { PublicarAvance } from "@/components/library/avance-de-la-biblioteca";
import { FiltrosDelMapa } from "@/components/library/filtros-del-mapa";
import { PuntoDeRevisar } from "@/components/library/avisos-del-bloque";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { LadderDisc } from "@/lib/library/types";

interface CatalogMapProps {
  rows: CatalogSheetRow[];
  activeDisc: LadderDisc;
  /** Lo que se filtra (de la dirección). Sin él, se ve todo. */
  filtro?: FiltroDelMapa;
  /** «Filtros» ya va en la fila del buscador (la página lo pone allí): aquí no se pinta. */
  filtrosFuera?: boolean;
}

export function cellHref(disc: LadderDisc, zone: string, objCode: string): string {
  return `/library/celda/${disc}/${zone}/${objCode}`;
}

export function CatalogMap({ rows, activeDisc, filtro = SIN_FILTRO, filtrosFuera = false }: CatalogMapProps) {
  const cells = buildCatalogMap(rows);
  const coverage = catalogMapCoverage(cells);
  const objetivos = SCAFFOLD_OBJECTIVES.filter((o) => !filtro.objetivo || o.code === filtro.objetivo);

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
          <h1>. En esta fila NO hay prosa: solo datos en vivo, así que nada
          repite el subtítulo.

          Aquí vivía el filtro «Todo · Tuyo · Propuesto por la IA», retirado el
          2026-09-17 a petición del entrenador: *«no tenía mucho sentido»*. No
          se pierde la distinción de origen, que es donde de verdad importaba:
          cada celda sigue diciendo «propuesto por la IA» en su propio aviso
          —abajo, en `ColaDeEstado`— y eso se lee sin tener que reordenar el mapa
          entero. El filtro solo apagaba al 30% las celdas del otro lado y
          añadía un tercer par de números a esta línea. */}
      {/* El avance («23 de 40 bloques · 226 de 400 niveles») sube a la
          cabecera de marca (rediseño iPhone, 20-dic): lo publica
          `PublicarAvance`; aquí, para lectores de pantalla, sigue la línea. */}
      <PublicarAvance
        bloques={coverage.coordsFilled}
        bloquesTotal={coverage.coordsTotal}
        niveles={coverage.levelsFilled}
        nivelesTotal={coverage.levelsTotal}
      />
      <p className="sr-only">
        <span>{coverage.coordsFilled}/{coverage.coordsTotal}</span> bloques ·{" "}
        <span>{coverage.levelsFilled}/{coverage.levelsTotal}</span> niveles
      </p>
      {filtrosFuera ? null : <FiltrosDelMapa filtro={filtro} />}

      {/* La matriz en una TARJETA blanca con filetes de 1 px. */}
      <div className="relative min-h-0 flex-1 overflow-auto overscroll-x-contain rounded-xl bg-card shadow-tarjeta">
        <table
          className="w-full min-w-[44rem] table-fixed border-collapse"
          aria-label="Bloques por zona y objetivo"
        >
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <th
                scope="col"
                className="w-[76px] border-b border-r px-4 py-2.5 text-left text-[13px] font-normal text-texto-terciario"
              >
                Zona
              </th>
              {objetivos.map((obj) => (
                <th
                  key={obj.code}
                  scope="col"
                  title={obj.name}
                  className="border-b border-r border-r-border/70 px-3.5 py-2.5 text-left text-sm font-semibold text-foreground last:border-r-0"
                >
                  {obj.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...byZone.entries()].map(([zone, zoneCells]) => {
              const visibles = zoneCells.filter((c) => !filtro.objetivo || c.objective.code === filtro.objetivo);
              const pasan = visibles.filter((c) => pasaElFiltro(c, filtro));
              // Una fila sin nada que enseñar (otra zona, o nada que revisar) no se pinta.
              if (pasan.length === 0) return null;
              return (
                <tr key={zone} className="group/row">
                  <th
                    scope="row"
                    className="border-b border-b-border/70 border-r border-r-border/70 px-3 py-2.5 align-top"
                  >
                    <ZoneBadge code={zone as ZoneCode} />
                  </th>
                  {visibles.map((cell) => (
                    <td
                      key={cell.key}
                      className="border-b border-b-border/70 border-r border-r-border/70 p-0 align-top last:border-r-0"
                    >
                      {pasaElFiltro(cell, filtro) ? <MapCell cell={cell} disc={activeDisc} /> : null}
                    </td>
                  ))}
                </tr>
              );
            })}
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
 * Nombre a mostrar en la celda. La regla —descartar los nombres que son la
 * coordenada otra vez y limpiar el sufijo `N10` del backfill— vive en
 * `lib/library/nombre-de-celda.ts` desde el 2026-08-17: estaba solo aquí, así
 * que la pantalla de la celda pintaba `Z4 · desarrollo_habilidad · N3` tal cual
 * mientras este mapa lo descartaba. Dos sitios diciendo cosas distintas del
 * mismo bloque.
 *
 * Aquí, además, cuando no hay nombre real se pone la coordenada EN PALABRAS
 * (zona + objetivo), porque una casilla del mapa sin texto no se puede leer.
 */
function displayName(cell: CatalogMapCell): { text: string; isReal: boolean } {
  const { texto, esReal } = nombreParaMostrar(cell.name, cell.zone, cell.objective.code);
  if (esReal && texto) return { text: texto, isReal: true };
  return { text: `${cell.zone} · ${cell.objective.name}`, isReal: false };
}

function MapCell({
  cell,
  disc,
}: {
  cell: CatalogMapCell;
  disc: LadderDisc;
}) {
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
          // `w-full` explícito y sin margen automático: el hijo de un <td> que
          // se centra con `auto` deja de estirarse y pasa a medir su contenido.
          "flex h-full w-full min-h-[2.75rem] items-center justify-center gap-1 px-2 py-2",
          "text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        )}
      >
        <Plus className="size-3.5" aria-hidden />
        <span className="text-xs">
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

  /* ── DOS RENGLONES, Y EL DE ARRIBA ES SUYO (2026-09-21) ───────────────────
     Aquí había CUATRO renglones apilados —nombre, rango, puntos, avisos— que
     sumaban 114 px de alto y hacían que en una pantalla de 1280×800 se vieran
     15 de las 40 coordenadas (3 zonas de 8; 30 de 40 a 1900). Los cuatro eran
     cifras DERIVADAS, y el nombre —el más alto de los cuatro, el que mandaba
     en el alto de la fila entera— es en 2 de cada 3 bloques la coordenada
     escrita otra vez (`Z4 · Habilidad de mantener`), que es exactamente lo que
     ya dicen la cabecera de su fila y la de su columna. Nombre real: 166 de
     502 bloques, 33,1 %.

     Mientras tanto los 3.416 peldaños con su notación escrita no llegaban a
     esta pantalla NI UNO. Medido: mediana 23 caracteres, máximo 76 en todo el
     catálogo, 83,3 % por debajo de 40. Siempre cupo.

     Así que el renglón de arriba es la MUESTRA —su matriz del nivel canónico,
     del primer peldaño al último— y todo lo derivado se funde en el de abajo.
     Con 51 px de fila entran las 40 coordenadas en los tres anchos.

     ── LO QUE NO SE TOCA AL RECORTAR ───────────────────────────────────────
     Las señales que costaron trabajo siguen TODAS: procedencia («propuesto por
     la IA», con `notCoach` a secas — ver la nota larga en `CellFlags`),
     escalera plana, peldaños repetidos, cascarones («sin medir») y los huecos
     de nivel. Lo que cambia es su sitio, no su existencia: van en el renglón
     de abajo, **primeras**, para que sean lo último que el truncado se coma.

     ── LO VACÍO SIGUE VIÉNDOSE ────────────────────────────────────────────
     Una coordenada vacía sigue diciendo «Vacía» y sigue siendo un enlace. Y
     conviene saber que encogerla NO fue lo que dio el espacio: una fila de
     tabla mide lo que su celda más alta, y las 24 filas de zona de las tres
     disciplinas tienen todas al menos una coordenada llena. Las vacías
     costaban 0 px. El espacio salió entero de esta casilla. */
  return (
    // La celda VIAJA a la cabecera de su pantalla (`cell-levels-screen.tsx`, mismo nombre).
    <Transicion name={nombreDeViajeDeCelda(disc, cell.zone, cell.objective.code)} share="viaje" default="none">
    <Link
      href={href}
      className={cn(
        // `w-full`, no automático: dentro de un <td> una caja flex con margen
        // automático deja de estirarse y pasa a medir su contenido.
        "flex h-full w-full min-h-[2.75rem] flex-col gap-[3px] px-2 py-2",
        "transition-colors hover:bg-muted/50",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
    >
      <Muestra cell={cell} name={name} />
      <span className="flex w-full min-w-0 items-center gap-1.5">
        <LevelDots cell={cell} missing={missing} />
        <ColaDeEstado cell={cell} range={range} name={name} />
        <PuntoDeRevisar cell={cell} />
      </span>
    </Link>
    </Transicion>
  );
}

/* -------------------------------------------------------------------------- */
/* Renglón 1 — SU NOTACIÓN                                                     */
/* -------------------------------------------------------------------------- */

/**
 * El arco de la matriz del nivel canónico, tal y como él lo escribió.
 *
 * Mono y en color de primer plano: es lo único de la casilla que no es una
 * lectura nuestra. Una sola línea con `truncate` — el texto íntegro va al
 * `title`, que es donde caben los 76 caracteres del peldaño más largo del
 * catálogo cuando la columna es de 187 px (1280).
 *
 * Sin muestra —no debería pasar en una celda llena, pero el tipo lo admite—
 * cae al nombre, que es lo que se pintaba antes.
 */
function Muestra({
  cell,
  name,
}: {
  cell: CatalogMapCell;
  name: { text: string; isReal: boolean };
}) {
  const m = cell.muestra;

  if (!m) {
    return (
      <span
        title="Sin peldaños con texto en ningún nivel."
        className="w-full min-w-0 truncate text-xs italic leading-4 text-muted-foreground"
      >
        {name.text}
      </span>
    );
  }

  const titulo =
    m.peldanos === 1
      ? `N${m.nivel}, un solo peldaño: ${m.texto}`
      : m.plana
        ? `N${m.nivel}, ${m.peldanos} peldaños con el mismo texto: ${m.texto}`
        : `N${m.nivel}, ${m.peldanos} peldaños, del primero al último: ${m.texto}`;

  return (
    <span
      title={titulo}
      className={cn(
        "w-full min-w-0 truncate font-mono text-xs leading-4",
        // Una escalera que no progresa se pinta apagada — mismo criterio que
        // `ladder-preview.tsx` en modo compacto: no es contenido que él deba
        // leer, es trabajo pendiente. Y el aviso de abajo lo dice con palabras.
        m.plana ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {m.texto}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Los 10 puntos — la escalera de niveles en 88px                              */
/* -------------------------------------------------------------------------- */

function LevelDots({ cell, missing }: { cell: CatalogMapCell; missing: string }) {
  const completa = cell.filledCount === SCAFFOLD_LEVELS.length;
  const label = completa
    ? "Los 10 niveles completos"
    : `${cell.filledCount} de 10 niveles · faltan ${missing}`;

  /* EL NÚMERO, SOLO CUANDO DICE ALGO. Antes ponía `10/10` siempre, al lado de
     una barra con los diez cuadritos encendidos: la misma información dos
     veces, y 36 px de los ~170 que tiene una columna a 1280 px. Con la escalera
     completa la barra ya lo dice y el número se calla; con huecos se pinta
     resaltado, que es cuando de verdad hay algo que mirar — y en las dos el
     `title` lo dice con palabras, incluidos QUÉ niveles faltan. */
  return (
    <span className="flex shrink-0 items-center gap-1" title={label}>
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
      {completa ? null : (
        <span aria-hidden className="text-[11px] font-medium tabular-nums text-foreground">
          {cell.filledCount}/10
        </span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos — los recuentos se escriben; lo que hay que revisar es un punto      */
/* -------------------------------------------------------------------------- */

/**
 * Las frases y la cuenta de cada aviso viven en `lib/library/avisos-del-bloque.ts`
 * desde la fase 7 (ahí están también sus porqués: la procedencia en dos estados
 * y el `notCoach` a secas). En la casilla solo se escriben los recuentos
 * (peldaños, colgadas), en gris; los que piden revisar son el punto
 * (`PuntoDeRevisar`) y su detalle va dentro del bloque.
 */
const TONO_DE_RECUENTO = "text-muted-foreground";

/* -------------------------------------------------------------------------- */
/* Renglón 2 (cola) — avisos · volumen · nombre, en UNA línea que trunca       */
/* -------------------------------------------------------------------------- */

/**
 * Todo lo derivado de la celda, en una sola línea detrás de los diez puntos:
 * el rango de volumen (o «sin medir»), los recuentos (peldaños, colgadas) y el
 * nombre si es suyo de verdad. La línea trunca por la derecha y el `title` la
 * lleva entera. Lo que pide revisar ya no va aquí: es el punto que la sigue
 * (`PuntoDeRevisar`, fase 7).
 */
function ColaDeEstado({
  cell,
  range,
  name,
}: {
  cell: CatalogMapCell;
  range: string;
  name: { text: string; isReal: boolean };
}) {
  const avisos = avisosDelBloque(cell).filter((a) => !esPorRevisar(a));

  const piezas: ReactNode[] = [];
  const titulo: string[] = [];

  // El `title` va TAMBIÉN en cada aviso, no solo en la línea entera: al pasar
  // por encima de «2 propuestos por la IA» se quiere su frase («2 de 4
  // peldaños…»), no la de toda la cola. El del contenedor es el respaldo para
  // cuando la línea trunca y el aviso concreto ya no se puede señalar.
  const pinta = (a: AvisoDelBloque) => {
    piezas.push(
      <span key={a.key} title={a.title} className={TONO_DE_RECUENTO}>
        {a.text}
      </span>,
    );
    titulo.push(a.title);
  };

  if (range) {
    piezas.push(
      <span key="rango" className="tabular-nums text-muted-foreground">
        {range}
      </span>,
    );
    titulo.push(`Volumen del bloque: ${range}.`);
  } else {
    /* CALLAR NO ES DESAPARECER. Cuando la celda tiene bloques pero ninguno se
       deja medir en su propia unidad (los 26 cascarones de natación·Z5 sin un
       solo peldaño, medidos el 29-ago), antes se pintaba «12' → 30'»: una
       medida inventada por la cascada cross-unidad. Se dice que no se sabe,
       que es dato — y en un mapa que existe para ver dónde falta catálogo, es
       justo el dato que interesa. */
    piezas.push(
      <span key="sin-medir" className="italic text-muted-foreground/70">
        sin medir
      </span>,
    );
    titulo.push(
      "Sin volumen medible: ninguno de sus niveles tiene peldaños con unidad medida.",
    );
  }

  // Los recuentos, detrás del volumen: `100 peldaños` no cambia lo que hace
  // con la celda, y por delante se comía el arco en casi toda carrera.
  for (const a of avisos) pinta(a);

  // El nombre, SOLO si es suyo de verdad. El autogenerado (`Z4 ·
  // desarrollo_habilidad · N3`) ya no se pinta en ningún sitio de la casilla:
  // la fila dice la zona y la columna dice el objetivo, así que repetirlo era
  // gastar la línea más alta de la casilla en no decir nada.
  if (name.isReal) {
    piezas.push(
      <span key="nombre" className="text-muted-foreground">
        {name.text}
      </span>,
    );
    titulo.push(`Nombre: ${name.text}.`);
  }

  return (
    <span
      title={titulo.join(" ")}
      className="min-w-0 flex-1 truncate text-[11px] leading-[15px]"
    >
      {piezas.flatMap((pieza, i) => [
        i > 0 ? (
          <span key={`sep-${i}`} className="mx-1 text-muted-foreground/60" aria-hidden="true">
            ·
          </span>
        ) : null,
        pieza,
      ])}
    </span>
  );
}
