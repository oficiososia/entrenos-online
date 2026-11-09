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
 */

import type { ReactNode } from "react";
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
import { nombreParaMostrar } from "@/lib/library/nombre-de-celda";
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
          <h1>. En esta fila NO hay prosa: solo datos en vivo, así que nada
          repite el subtítulo.

          Aquí vivía el filtro «Todo · Tuyo · Propuesto por la IA», retirado el
          2026-09-17 a petición del entrenador: *«no tenía mucho sentido»*. No
          se pierde la distinción de origen, que es donde de verdad importaba:
          cada celda sigue diciendo «propuesto por la IA» en su propio aviso
          —abajo, en `ColaDeEstado`— y eso se lee sin tener que reordenar el mapa
          entero. El filtro solo apagaba al 30% las celdas del otro lado y
          añadía un tercer par de números a esta línea. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="text-sm tabular-nums text-muted-foreground">
          <span className="font-medium text-foreground">
            {coverage.coordsFilled}/{coverage.coordsTotal}
          </span>{" "}
          coordenadas
          <span className="mx-2 text-muted-foreground">·</span>
          <span className="font-medium text-foreground">
            {coverage.levelsFilled}/{coverage.levelsTotal}
          </span>{" "}
          niveles
        </p>
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto overscroll-x-contain rounded-lg border">
        <table
          className="w-full min-w-[44rem] table-fixed border-collapse"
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
      </span>
    </Link>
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

interface Aviso {
  key: string;
  text: string;
  tone: keyof typeof FLAG_TONE_CLASS;
  title: string;
}

/**
 * Los avisos que van DELANTE del volumen en la cola — los que cambian lo que
 * él hace con la celda: dónde falta variedad (`plana`, `floja`) y qué le queda
 * por revisar (`procedencia`). Los otros dos —cuántos peldaños hay y cuántas
 * alternativas colgadas— son recuento, y van detrás.
 *
 * Importa porque la cola TRUNCA: lo que va primero es lo que sobrevive en una
 * columna de 187 px. Con `100 peldaños` por delante, el arco de volumen moría
 * en casi todas las celdas de carrera — y `100 peldaños` es además el trozo
 * más predecible de la línea (lo dicen las 10 coordenadas completas).
 */
const AVISOS_DELANTE = new Set(["plana", "floja", "procedencia"]);

function avisosDeLaCelda(cell: CatalogMapCell): Aviso[] {
  const flags: Aviso[] = [];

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
  //
  // ARREGLADO 2026-08-29: aquí ponía `notCoach + unknown`, y `unknown` YA está
  // dentro de `notCoach` (`buildCatalogMap` lo incrementa para todo lo que
  // `esDelEntrenador` niega). Las dos celdas de natación·Z4 con los 22 peldaños «sin
  // determinar» se pintaban como «22 propuestos por la IA» sobre 11 peldaños, y
  // el `title` decía literalmente «22 de 11». **`notCoach` a secas, sin sumarle
  // `unknown`**: ése es el arreglo, y no se puede perder.
  //
  // La cuenta vivió un tiempo en un módulo aparte para que el filtro de origen
  // («Todo · Tuyo · Propuesto por la IA») y este aviso no la hicieran cada uno
  // por su lado. Retirado el filtro el 2026-09-17, este aviso es el ÚNICO que la
  // necesita, así que vuelve aquí en vez de dejar un módulo de una línea.
  const { total } = cell.provenance;
  const propuestos = cell.provenance.notCoach;
  if (propuestos > 0) {
    flags.push({
      key: "procedencia",
      text: propuestos === total ? "propuesto por la IA" : `${propuestos} propuesto${propuestos === 1 ? "" : "s"} por la IA`,
      tone: "info",
      title:
        propuestos === total
          ? "Ningún peldaño de esta celda lo has escrito tú: están propuestos y puedes cambiarlos."
          : `${propuestos} de ${total} peldaños están propuestos por la IA; el resto los escribiste tú.`,
    });
  }

  return flags;
}

/* -------------------------------------------------------------------------- */
/* Renglón 2 (cola) — avisos · volumen · nombre, en UNA línea que trunca       */
/* -------------------------------------------------------------------------- */

/**
 * Todo lo derivado de la celda, en una sola línea detrás de los diez puntos.
 *
 * ── EL ORDEN ES LA PRIORIDAD, Y NO ES ARBITRARIO ───────────────────────────
 * La línea trunca por la derecha, así que lo que va primero es lo que NUNCA se
 * pierde. Y lo que no se puede perder son los AVISOS: la procedencia («propuesto
 * por la IA»), la escalera plana y los peldaños repetidos son las señales que
 * costaron trabajo y las que le dicen qué le queda por revisar. Detrás va el
 * rango de volumen, y el último el nombre — que es el que más sitio ocupaba
 * antes y el que menos aporta (2 de cada 3 son la coordenada repetida).
 *
 * El `title` lleva la línea ENTERA en palabras, con la frase larga de cada
 * aviso, así que nada de lo truncado queda ilegible: es el mismo canal
 * no-color que documenta `ladder-health-tokens.ts` para el resto de la hoja.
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
  const avisos = avisosDeLaCelda(cell);

  const piezas: ReactNode[] = [];
  const titulo: string[] = [];

  // El `title` va TAMBIÉN en cada aviso, no solo en la línea entera: al pasar
  // por encima de «2 propuestos por la IA» se quiere su frase («2 de 4
  // peldaños…»), no la de toda la cola. El del contenedor es el respaldo para
  // cuando la línea trunca y el aviso concreto ya no se puede señalar.
  const pinta = (a: Aviso) => {
    piezas.push(
      <span key={a.key} title={a.title} className={FLAG_TONE_CLASS[a.tone]}>
        {a.text}
      </span>,
    );
    titulo.push(a.title);
  };

  for (const a of avisos) if (AVISOS_DELANTE.has(a.key)) pinta(a);

  if (range) {
    piezas.push(
      <span key="rango" className="tabular-nums text-muted-foreground">
        {range}
      </span>,
    );
    titulo.push(`Volumen de la escalera: ${range}.`);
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
  for (const a of avisos) if (!AVISOS_DELANTE.has(a.key)) pinta(a);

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
