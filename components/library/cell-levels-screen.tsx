"use client";

/**
 * CellLevelsScreen — la celda de una coordenada, en pantalla propia.
 *
 * Es el segundo piso del catálogo: mapa (zona × objetivo) → esta pantalla → la
 * ficha del bloque (un nivel entero, con su editor completo).
 *
 * ── UN SOLO NIVEL A LA VISTA (su regla, 2026-08-20) ─────────────────────────
 * *«Aquí estamos mezclando cosas: la matriz solo se tiene que ver para el nivel
 * seleccionado. Y luego eso es lo que se exporta para cada nivel hacia abajo en
 * la escala de dificultad, y el entrenador lo aprueba.»*
 *
 * De ahí sale toda la forma de esta pantalla, y por eso ya no hay una lista de
 * los diez niveles debajo de la rejilla:
 *
 *   1. La rejilla es de UN nivel — el que él elige arriba a la derecha. Nada
 *      más en la pantalla mezcla niveles.
 *   2. El trabajo va en UN sitio: se ajusta la rejilla del nivel de referencia
 *      y de ahí BAJA a los de abajo. No se editan diez rejillas.
 *   3. La regla de la bajada se enuncia arriba, junto al selector, no como nota
 *      al pie: es la regla de oro de la pantalla.
 *
 * ── Y BAJAR ES UN BOTÓN (él, 2026-08-30) ────────────────────────────────────
 * *«Que solo se generen en nivel 10, y luego bajar hacia abajo hasta los otros
 * niveles con otro botón de "bajar a todos los niveles".»*
 *
 * El botón vive aquí, pegado a la regla que lo explica, y NO trae un motor
 * nuevo: abre `AdaptToLevelsDialog`, que es el mismo camino
 * (`resolveOrCreateFamily` + `propagateFamily`) que ya existía en la ficha del
 * bloque. Lo único que aporta esta pantalla es DECIR DESDE QUÉ NIVEL se baja —
 * el que él está mirando— en vez de dejar que el motor lo deduzca de su ficha
 * de atleta y baje desde N8 por debajo de un rótulo que dice N10.
 *
 * La lista que había debajo —los diez niveles con su texto, su curva y sus
 * botones— era justo lo que mezclaba. Lo que de verdad se hacía SOLO desde
 * ella (crear un nivel vacío, abrir su ficha, hablar de un peldaño con el
 * copiloto, vaciarlo) vive ahora aquí arriba, referido al nivel seleccionado.
 * Lo que se ha ido del todo está anotado en el informe del 2026-08-20:
 * «Rellenar N→N1» (escribía el MISMO texto en los diez, que es la doctrina al
 * revés) y el vistazo a cómo quedaron los niveles inferiores.
 */

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  CornerDownLeft,
  ExternalLink,
  MessagesSquare,
  Trash2,
} from "lucide-react";

import { AdaptToLevelsDialog } from "@/components/library/adapt-to-levels-dialog";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotationInput } from "@/components/library/notation-input";
import type { NotationDisciplineCode } from "@/components/library/notation-input";
import { CellMatrixPanel } from "@/components/library/cell-matrix-panel";
import { ProgresionBarra } from "@/components/library/progresion-barra";
import { ProgresionSelector } from "@/components/library/progresion-selector";
import {
  ProgresionBlancoDialog,
  type BlancoPinchado,
} from "@/components/library/progresion-blanco-dialog";
import { useProgresionesDeCelda } from "@/components/library/use-progresiones-de-celda";
import {
  upsertCatalogCell,
  clearCatalogCell,
} from "@/app/(app)/library/catalog-cell-actions";
// GUARDAR NO DESTRUYE: enseña cuánto se perdería y reintenta solo si él acepta.
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";
import { cn } from "@/lib/utils";
import { nombreParaMostrar } from "@/lib/library/nombre-de-celda";
import { SCAFFOLD_LEVELS, type ScaffoldObjective } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { LadderDisc } from "@/lib/library/types";

const DISC_LABELS: Record<LadderDisc, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

const DISC_TO_NOTATION: Record<LadderDisc, NotationDisciplineCode> = {
  natacion: "natacion",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

interface CellLevelsScreenProps {
  disc: LadderDisc;
  zone: ZoneCode;
  objective: ScaffoldObjective;
  /** Las filas de ESTA coordenada, como mucho 10 (una por nivel). */
  rows: CatalogSheetRow[];
  /** Nombre de la pieza, ya resuelto desde el canónico. */
  name: string | null;
}

export function CellLevelsScreen({
  disc,
  zone,
  objective,
  rows,
  name,
}: CellLevelsScreenProps) {


  const byLevel = React.useMemo(() => {
    const m = new Map<number, CatalogSheetRow>();
    for (const row of rows) m.set(row.level_n, row);
    return m;
  }, [rows]);

  /**
   * EL NIVEL DE LA MATRIZ. Arranca en el más alto que tenga contenido: N10 es
   * el de referencia —«al guardarlo, los de debajo se copian de él»— así que es
   * el que enseña la forma completa. Si ese no tiene nada, se coge el mayor que
   * sí, en vez de abrir en una matriz vacía.
   */
  const nivelPorDefecto = React.useMemo(() => {
    for (const n of [...SCAFFOLD_LEVELS].sort((a, b) => b - a)) {
      if (byLevel.has(n)) return n;
    }
    return SCAFFOLD_LEVELS[SCAFFOLD_LEVELS.length - 1] ?? 10;
  }, [byLevel]);
  const [nivelElegido, setNivelDeLaMatriz] = React.useState<number | null>(null);
  const nivelDeLaMatriz = nivelElegido ?? nivelPorDefecto;
  /** La fila del nivel elegido. `null` mientras ese nivel esté vacío. */
  const filaDelNivel = byLevel.get(nivelDeLaMatriz) ?? null;
  /** El entreno del que parte la matriz de ese nivel. */
  const semillaDeLaMatriz = filaDelNivel?.peldanos[0]?.id ?? null;

  const backHref = `/library?type=block&disc=${disc}`;

  /* ---- Escribir un nivel que todavía no existe ---------------------------
     La rejilla se construye A PARTIR de un entreno suyo, así que un nivel sin
     ninguno no tiene rejilla que enseñar ni casilla que pinchar. Crearlo era lo
     único de la lista de abajo que no tenía otra puerta EN ESTA PANTALLA, así
     que se conserva aquí mismo, dentro de la sección de la matriz y para el
     nivel seleccionado — no para diez. Guarda con `upsertCatalogCell`, la misma
     acción que usan las casillas de la rejilla: no hay una segunda ruta de
     escritura. */
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [draft, setDraft] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  const coordOf = React.useCallback(
    (n: number) => ({
      discipline_code: disc,
      zone_code: zone,
      objective_code: objective.code,
      level_n: n,
    }),
    [disc, zone, objective.code],
  );

  /* ---- Hablar de un peldaño con el copiloto -------------------------------
     Mismo mecanismo que `catalog-sheet.tsx::talkAbout` (`?about=<workoutId>`,
     resuelto en servidor: texto + coordenada + dureza, ver
     `copilot-about-actions.ts`), y sigue siendo POR PELDAÑO: un nivel puede
     tener varios y «hablar de este entreno» tiene que apuntar a un
     `workouts.id` concreto. Lo que ha cambiado es de QUÉ nivel — el
     seleccionado, no los diez.

     No es redundante con el contexto que el copiloto ya se trae solo al entrar
     aquí (`copilot-cell-actions.ts` le da la COORDENADA entera): esto le da un
     entreno. */
  const talkAbout = React.useCallback(
    (workoutId: number) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("about", String(workoutId));
      params.delete("improve");
      const base = pathname ?? "/library";
      router.push(`${base}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  /** Cuenta la propagación de familia cuando se guarda el canónico. */
  function toastSave(n: number, family?: { levels_written: number; levels_skipped: number }) {
    if (!family) {
      toast.success(`N${n} guardado`);
      return;
    }
    toast.success(
      family.levels_skipped > 0
        ? `N${n} guardado · ${family.levels_written} niveles propagados, ${family.levels_skipped} bloqueados a mano`
        : `N${n} guardado · ${family.levels_written} niveles propagados`,
    );
  }

  /** Escribe el entreno del nivel seleccionado cuando todavía no tiene ninguno. */
  function crearNivel(n: number) {
    const text = draft.trim();
    if (!text) {
      toast.error("Escribe el contenido del nivel.");
      return;
    }
    startTransition(async () => {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        upsertCatalogCell({ ...coordOf(n), text, confirmar_perdida }),
      );
      if (!res) return; // el entrenador ha dicho que no quiere perderlo
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toastSave(n, res.data?.family);
      // SI EL TEXTO NO CAMBIA, MANDA LA GUARDADA: hay que decirlo.
      if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });
      setDraft("");
      router.refresh();
    });
  }

  function vaciarNivel(n: number) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`¿Vaciar N${n}? Se borra el entreno de ese nivel.`)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await clearCatalogCell(coordOf(n));
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`N${n} vaciado`);
      setDraft("");
      router.refresh();
    });
  }

  /* ── LAS PROGRESIONES, POR ENCIMA DEL CONMUTADOR DE NIVEL ─────────────────
     Aquí y no dentro de la rejilla, y la razón está medida: **sus progresiones
     cruzan niveles**. Sus tres peldaños del VOCABULARIO —750 m `C/45"`, 900 m
     `C/30"`, 1.800 m `C/1'`— son N1, N5 y N10 del mismo peldaño 1; y en todo el
     catálogo hay 355 secuencias por columna (cruzando niveles) contra 335 por
     fila. Un modo encerrado en una rejilla no podría escribir la suya.

     Y cruzar sale gratis: `nivelDeLaMatriz` es `React.useState` y el conmutador
     solo llama a `onChange`. No hay navegación de ruta, así que la cadena vive
     en este mismo estado y SOBREVIVE al cambio de nivel sin persistir nada. */
  const progresiones = useProgresionesDeCelda({
    discipline_code: disc,
    zone_code: zone,
    objective_code: objective.code,
  });

  /** La unidad de la celda, tal como la mide la rejilla. La barra la necesita. */
  const [unidad, setUnidad] = React.useState<"m" | "s" | null>(null);
  /** La casilla en blanco que acaba de pinchar estando en modo. */
  const [blanco, setBlanco] = React.useState<BlancoPinchado | null>(null);
  /**
   * REMONTAR LA REJILLA CUANDO SE ESCRIBE UN PELDAÑO NUEVO.
   *
   * La rejilla NO la pinta el servidor: sale de una acción que se llama desde el
   * cliente, así que `router.refresh()` no la alcanza — es el mismo motivo por el
   * que `CellMatrixPanel` lleva su propio contador de recarga. Aquí basta con la
   * clave: el modo vive por encima y la cadena no se pierde al remontarla.
   */
  const [recargaRejilla, setRecargaRejilla] = React.useState(0);

  const enModo = progresiones.enCurso !== null;

  /** Cuántos pasos de la que edita se han quedado fuera por no existir ya. */
  const huerfanosFuera =
    progresiones.enCurso?.editando && progresiones.encendida
      ? progresiones.encendida.pasos.filter((p) => p.huerfano).length
      : 0;

  async function guardarProgresionActual(nombre: string) {
    const res = await progresiones.guardar(nombre);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`«${nombre}» guardada`);
  }

  async function borrarProgresionActual(id: string, nombre: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `¿Borrar «${nombre}»?\n\nSe borra la progresión, no los entrenos: los peldaños siguen en su sitio.`,
      )
    ) {
      return;
    }
    const res = await progresiones.borrar(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`«${nombre}» borrada. Los peldaños siguen en su sitio.`);
  }

  /** El nivel de referencia: el más alto del andamio. Ver la regla de oro. */
  const nivelDeReferencia = SCAFFOLD_LEVELS[SCAFFOLD_LEVELS.length - 1] ?? 10;

  // El nombre, si dice algo más que la coordenada.
  const { texto: nombreVisible } = nombreParaMostrar(name, zone, objective.code);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* ── CABECERA: UNA SOLA BANDA ───────────────────────────────────────
          Aquí había DOS franjas horizontales apiladas —el enlace «← Catálogo
          de Natación» arriba, y debajo la insignia de zona con el título— para
          decir dónde estás. Y encima de las dos, la migaja de la barra de la
          app lo decía ENTERO: `Biblioteca › Coordenada › Natación › Z6 ›
          Progresión`. Tres bandas para lo mismo. (La barra y sus migas se
          retiraron el 2026-10-12: este renglón es ahora lo único que sitúa.)

          Medido el 2026-09-21 con el arnés: el marco de esta pantalla ocupaba
          400 px de 800 (50 %) a 1280 y 332 de 1010 (33 %) a 1900, y por debajo
          solo cabían 3 y 5 filas de matriz. Las filas que quedaban tapadas son
          justo su notación (`14x50/30" Z6`, `15x50Z6 r≈30"Z1`…), que es lo
          único de la pantalla que él no puede deducir.

          Así que las dos bandas se funden en una. No se pierde nada: se dicen
          las mismas palabras, en el mismo orden de lectura, en un renglón. El
          enlace conserva su texto entero —«Catálogo de Natación»— porque es lo
          que promete a dónde vuelves. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={backHref}
          className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground transition-colors pointer-coarse:min-h-11 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Catálogo de {DISC_LABELS[disc]}
        </Link>

        <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />

        <ZoneBadge code={zone} />
        <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight text-foreground">
          {objective.name}
        </h1>

        <div className="min-w-0">
          {/* SOLO EL NOMBRE, SI LO HAY.
              Aquí salían además dos cuentas —«10/10 niveles con contenido» y
              «N niveles sin variantes»— que él mandó quitar el 2026-08-17 con
              un argumento que las invalida de raíz: *«al crear las matrices
              vamos a poder meter más volúmenes de lo mismo»*. Cuentan como si
              cada nivel fuera UN entreno, y un nivel es una matriz entera: en
              cuanto se puedan añadir casillas, «10/10» y «sin variantes» dejan
              de significar nada. Una cuenta que va a mentir mañana no se
              reescribe, se quita.
              Y el nombre pasa por `nombreParaMostrar`: el backfill dejó nombres
              que son la coordenada otra vez (`Z4 · desarrollo_habilidad · N3`),
              con el código interno y su guion bajo a la vista. La coordenada ya
              está en las insignias de arriba. */}
          {nombreVisible ? (
            /* Sin `mt-1`: ya no cuelga debajo del título, va a su lado en el
               mismo renglón. Y en tono secundario — el titular de la banda es
               el objetivo, no el nombre del bloque. */
            <p className="truncate text-sm text-muted-foreground">{nombreVisible}</p>
          ) : null}
        </div>
      </div>

      {/* ── LA MATRIZ, Y SOLO LA DEL NIVEL SELECCIONADO ────────────────────
          Su corrección del 2026-08-17: «en la vista de progresión completa
          realmente no es la progresión, son todos los entrenos de matriz para
          cada nivel». Y la del 2026-08-20, que es la que manda: *«aquí estamos
          mezclando cosas: la matriz solo se tiene que ver para el nivel
          seleccionado»*.

          Hay UNA matriz, no diez, porque él mismo lo dijo: «el 4 va a ser igual
          pero en menos volumen». La forma es la misma en los diez niveles; lo
          que cambia es la dosis. Así que la matriz manda y el nivel es un
          CONTROL: al moverlo se ven las mismas filas con otras cifras.

          Debajo había una lista con los diez niveles —texto, curva, y los
          botones Editar · Ficha · Hablar · Matriz— puesta como «resumen». Era
          exactamente lo que mezclaba, y se ha ido. Sus puertas propias están
          aquí arriba, referidas al nivel seleccionado. */}
      {/* QUIÉN SE QUEDA CON EL ALTO. La lista de abajo era la que llevaba
          `flex-1 overflow-y-auto`, y la página la envuelve en un contenedor con
          `overflow-hidden`: al quitarla, una rejilla alta se habría CORTADO sin
          barra con la que bajar. Así que la sección hereda ese papel — y solo la
          rejilla rueda: el selector de nivel y la regla se quedan a la vista,
          que son con lo que él decide qué está mirando. */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border p-3">
        {/* ── EL RÓTULO Y LAS PUERTAS DEL NIVEL, EN EL MISMO RENGLÓN ───────
            Las puertas del nivel seleccionado —«Ficha de N10», «Hablar»,
            «Vaciar N10»— vivían en una banda propia justo debajo de ésta: dos
            renglones de 28 px que hablaban los dos del MISMO nivel y lo
            repetían en el texto («La matriz de N10» arriba, «Ficha de N10» y
            «Vaciar N10» abajo). Contando el selector, la frase y el botón de
            bajar, `N10` se decía SEIS veces en 90 px de alto.

            Juntarlas no cambia lo que hacen ni a qué apuntan: siguen siendo
            del nivel seleccionado y siguen desapareciendo cuando ese nivel
            está vacío (sobre un nivel sin nada no hay ficha que abrir ni
            entreno del que hablar). Lo que se gana son 28 px, que a 1280 px es
            media fila de matriz.

            «Vaciar» se queda separado de las otras dos y pegado al selector,
            en el grupo de la derecha: es el único destructivo de la fila y no
            conviene que comparta borde con «Ficha». */}
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="shrink-0 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            La matriz de N{nivelDeLaMatriz}
          </h2>

          {filaDelNivel ? (
            <>
              <Link
                href={`/library/blocks/${filaDelNivel.id}`}
                className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:px-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                title="Ficha completa del bloque: peldaños, progresión y estructura"
              >
                Ficha de N{nivelDeLaMatriz}
                <ExternalLink className="size-3" aria-hidden />
              </Link>
              <TalkAboutControl peldanos={filaDelNivel.peldanos} onTalkAbout={talkAbout} />
            </>
          ) : null}

          <div className="ml-auto flex shrink-0 items-center gap-3">
            {filaDelNivel ? (
              <button
                type="button"
                onClick={() => vaciarNivel(nivelDeLaMatriz)}
                disabled={pending}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3 hover:bg-muted hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
                title={`Borra el entreno de N${nivelDeLaMatriz}`}
              >
                <Trash2 className="size-3" aria-hidden />
                Vaciar N{nivelDeLaMatriz}
              </button>
            ) : null}
            <SelectorDeNivel
              niveles={SCAFFOLD_LEVELS}
              conContenido={byLevel}
              valor={nivelDeLaMatriz}
              onChange={setNivelDeLaMatriz}
            />
          </div>
        </div>

        {/* ── LA REGLA DE ORO, DONDE SE LEE ──────────────────────────────────
            Estaba al pie de la pantalla, en `text-xs` apagado y después de una
            lista de diez filas: la regla que explica POR QUÉ solo se trabaja en
            un nivel, escrita como nota al pie. Sube aquí, pegada al selector
            que la ejecuta. Sigue siendo una línea: no empuja la rejilla.

            ── LO QUE PROMETÍA NO SE CUMPLE CASI NUNCA (medido, 2026-08-30) ──
            Ponía: «al guardarlo, los de debajo se copian de él, salvo los que
            hayas escrito tú a mano». Guardar N10 SÍ dispara la propagación
            (`catalog-cell-actions.ts`), pero de ahí en adelante la frase
            promete tres cosas que no pasan:

              1. **Casi siempre no escribe nada.** `propagateFamily` ABORTA sin
                 tocar una fila cuando la familia no tiene regla de escalado
                 calibrada: 30 de sus 44 familias. Y 114 de los 502 bloques no
                 están en ninguna familia, así que ni llegan a intentarlo.
              2. **No se «copian».** La propagación escala la ESTRUCTURA con la
                 regla de la familia y NUNCA escribe la notación del peldaño
                 derivado (ver «LA NOTACIÓN ES SUYA» en `propagate-family.ts`).
                 Lo que baja son pasos para el reloj, no su texto.
              3. **«Salvo los que hayas escrito tú» solo vale con candado.** Lo
                 que se respeta es `peldano_locked` (9 peldaños hoy) y
                 `level_locked` (0 bloques); a los demás les pisa la estructura
                 y les pone `source: machine_generated`. Hoy hay 110 peldaños
                 derivados con notación propia y sin candado.

            Callarlo mientras el botón está al lado sería peor que antes: el
            botón haría visible una promesa falsa. Así que la línea dice que la
            bajada es un acto suyo —lo que él pidió— y el diálogo enseña lo que
            de verdad va a pasar ANTES de escribir (incluido «esta familia no
            tiene regla, así que no escribiría nada»).

            ── LA TERCERA MITAD YA ES VERDAD (2026-09-15) ────────────────────
            Las tres cifras de arriba se recontaron contra la base
            (`scripts/eval/_bajada-recuento.ts`, paginado y contrastado con
            `count: exact`) y salen EXACTAS: 30 de 44 familias sin regla, 114 de
            502 bloques sin familia, 9 candados y 0 `level_locked`, 110 peldaños
            derivados con notación y sin candado.

            Lo que ha cambiado es el punto 3: su decisión sobre este botón fue
            *«respetarlos — baja el N10 a los peldaños vacíos y a los generados,
            pero no pisa lo que escribiste tú»*, y el motor ya lo hace sin
            depender del candado (`esPeldanoDelEntrenador` en
            `lib/library/propagate-family.ts`). Por eso vuelve a la frase la
            mitad que faltaba: «y lo que hayas escrito tú se queda». Medido: de
            los 110, 43 son suyos y quedan protegidos; pulsar el botón antes les
            cambiaba la estructura a 17 de ellos y los marcaba de máquina.

            Los puntos 1 y 2 siguen en pie y por eso la frase NO promete que se
            «copien»: la bajada escala la estructura, no el texto, y en 30 de 44
            familias no escribe nada. Eso lo dice el diálogo, con la cifra. */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            N{nivelDeReferencia} es el nivel de referencia: los de debajo salen de él, y
            lo que hayas escrito tú se queda. Bájalos tú y mira antes qué se escribe.
          </p>
          {/* Solo cuando hay algo que bajar: sobre un nivel vacío no hay
              semilla, y un botón que ya se sabe que no puede funcionar sigue
              siendo un botón. Mismo criterio que `PorQueNoCrece`. */}
          {filaDelNivel ? (
            <AdaptToLevelsDialog
              blockId={filaDelNivel.id}
              anchorLevel={nivelDeLaMatriz}
              triggerLabel={`Bajar N${nivelDeLaMatriz} a todos los niveles`}
            />
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {/* ── EL SELECTOR: UNA PROGRESIÓN ENCENDIDA A LA VEZ ───────────────
              «Ninguna» es el estado por defecto y con él la rejilla se ve
              EXACTAMENTE como hoy: nada cambia si no pides nada. Al elegir una,
              sus casillas se marcan con número de orden y aro —no con relleno—,
              y las demás no se apagan ni se atenúan. */}
          <ProgresionSelector
            lectura={progresiones.lectura}
            encendidaId={progresiones.encendidaId}
            encendida={progresiones.encendida}
            unidad={unidad}
            enModo={enModo}
            ocupado={progresiones.guardando}
            onElegir={progresiones.elegir}
            onNueva={progresiones.empezar}
            onEditar={progresiones.editar}
            onBorrar={(p) => void borrarProgresionActual(p.id, p.nombre)}
          />

          {progresiones.enCurso ? (
            <ProgresionBarra
              cadena={progresiones.enCurso.cadena}
              unidad={unidad}
              editando={
                progresiones.enCurso.editando
                  ? {
                      id: progresiones.enCurso.editando,
                      nombre: progresiones.enCurso.nombreOriginal ?? "",
                    }
                  : null
              }
              huerfanosFuera={huerfanosFuera}
              guardando={progresiones.guardando}
              nivelALaVista={nivelDeLaMatriz}
              onGuardar={(nombre) => void guardarProgresionActual(nombre)}
              onQuitarUltimo={progresiones.quitarUltimo}
              onDescartar={progresiones.descartar}
              onMover={progresiones.mover}
              onQuitar={(workoutId) => {
                const e = progresiones.enCurso?.cadena.find((x) => x.workoutId === workoutId);
                if (e) progresiones.alternar(e);
              }}
            />
          ) : null}

          {semillaDeLaMatriz !== null ? (
            <CellMatrixPanel
              key={`${semillaDeLaMatriz}:${recargaRejilla}`}
              workoutId={semillaDeLaMatriz}
              onUnidad={setUnidad}
              modo={{
                activo: enModo,
                orden: progresiones.orden,
                huella: progresiones.huella,
                onEncadenar: progresiones.alternar,
                onBlanco: setBlanco,
                pasosEnCadena: progresiones.enCurso?.cadena.length ?? 0,
              }}
            />
          ) : (
            <CrearNivel
              n={nivelDeLaMatriz}
              disc={disc}
              draft={draft}
              pending={pending}
              onDraftChange={setDraft}
              onCrear={() => crearNivel(nivelDeLaMatriz)}
            />
          )}
        </div>
      </section>

      {/* PINCHAR UN BLANCO NO SE TRAGA. Dos clases de casilla en blanco y dos
          respuestas distintas: ver `ProgresionBlancoDialog`. */}
      {blanco ? (
        <ProgresionBlancoDialog
          blanco={blanco}
          disciplina={DISC_TO_NOTATION[disc]}
          onCerrar={() => setBlanco(null)}
          onEncadenar={progresiones.alternar}
          onEscrito={() => {
            progresiones.recargar();
            setRecargaRejilla((n) => n + 1);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Un nivel todavía sin entreno                                                */
/* -------------------------------------------------------------------------- */

/**
 * La rejilla se MIDE de un entreno suyo. Sin ninguno no hay rejilla, así que
 * aquí no se puede pinchar una casilla: hay que escribir el primero.
 *
 * Era lo único de la lista de abajo sin otra puerta en esta pantalla — el texto
 * que había («escribe uno abajo y la matriz sale sola») apuntaba justo a la
 * lista que se ha quitado. Guarda con `upsertCatalogCell`, la MISMA acción que
 * las casillas de la rejilla, y con el mismo freno de pérdida.
 */
function CrearNivel({
  n,
  disc,
  draft,
  pending,
  onDraftChange,
  onCrear,
}: {
  n: number;
  disc: LadderDisc;
  draft: string;
  pending: boolean;
  onDraftChange: (text: string) => void;
  onCrear: () => void;
}) {
  return (
    <div className="rounded-md border border-dashed p-3">
      <p className="text-sm text-foreground">
        N{n} todavía no tiene ningún entreno del que partir.
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Escribe el primero y la rejilla sale sola.
      </p>

      {/* Enter guarda; Shift+Enter escribe un salto de línea. Es el tecleado
          rápido de la hoja, sin el «y baja al siguiente nivel»: aquí no hay
          siguiente nivel al que bajar — se escribe el que está seleccionado. */}
      <div
        className="mt-2"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onCrear();
          }
        }}
      >
        <NotationInput
          value={draft}
          onChange={onDraftChange}
          disciplineCode={DISC_TO_NOTATION[disc]}
          rows={3}
          ariaLabel={`Entreno de N${n}`}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={onCrear} disabled={pending}>
          {pending ? "Guardando…" : `Crear N${n}`}
        </Button>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <CornerDownLeft className="size-3" aria-hidden />
          Enter guarda
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* El nivel — el único control que cambia lo que se ve                         */
/* -------------------------------------------------------------------------- */

/**
 * El nivel, como CONTROL de la matriz. Los que no tienen contenido se enseñan
 * igual pero apagados: saber que N7 está vacío es información, esconderlo no.
 *
 * Es el ÚNICO sitio de la pantalla donde se cambia de nivel: mover esto es
 * mover la rejilla entera, y nada más mezcla niveles.
 */
function SelectorDeNivel({
  niveles,
  conContenido,
  valor,
  onChange,
}: {
  niveles: readonly number[];
  conContenido: Map<number, unknown>;
  valor: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-muted-foreground">Nivel</span>
      {niveles.map((n) => {
        const tiene = conContenido.has(n);
        return (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-pressed={n === valor}
            title={tiene ? `Ver la matriz de N${n}` : `N${n} todavía no tiene entreno`}
            className={cn(
              // En iPad el botón crece DE VERDAD (los números van pegados y
              // un área invisible de 44 px se solaparía con el vecino).
              "rounded px-1.5 py-0.5 text-xs tabular-nums transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11",
              n === valor
                ? "bg-foreground text-background"
                : tiene
                  ? "text-foreground hover:bg-muted"
                  : "text-muted-foreground/50 hover:bg-muted",
            )}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Hablar de este entreno — por peldaño                                       */
/* -------------------------------------------------------------------------- */

/**
 * Con un único peldaño es un botón directo. Con varios (el caso que la hoja
 * vieja no cubría — ver `catalog-sheet.tsx::talkAbout`), un desplegable para
 * elegir CUÁL: "hablar de este entreno" tiene que apuntar a un `workouts.id`
 * concreto, no a la fila entera.
 */
function TalkAboutControl({
  peldanos,
  onTalkAbout,
}: {
  peldanos: CatalogSheetRow["peldanos"];
  onTalkAbout: (workoutId: number) => void;
}) {
  if (peldanos.length === 0) return null;

  const triggerClass =
    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  if (peldanos.length === 1) {
    const p = peldanos[0]!;
    return (
      <button
        type="button"
        onClick={() => onTalkAbout(p.id)}
        className={triggerClass}
        title="Abrir el copiloto con este entreno como contexto"
      >
        <MessagesSquare className="size-3" aria-hidden />
        Hablar
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={triggerClass}
            title="Hablar de un peldaño concreto con el copiloto"
          >
            <MessagesSquare className="size-3" aria-hidden />
            Hablar
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-64">
        {peldanos.map((p) => (
          <DropdownMenuItem key={p.id} onClick={() => onTalkAbout(p.id)}>
            <span className="mr-1.5 shrink-0 font-mono text-xs text-muted-foreground">
              P{p.idx}
            </span>
            <span className="truncate font-mono text-xs">{p.text || "—"}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
