import { Suspense } from "react";
import { Transicion } from "@/components/ui/transicion";
import { cookies } from "next/headers";

import { requireCoachPage } from "@/lib/auth";
import {
  parseLibraryNav,
  getPiezasDeCalentamiento,
  getUserSessions,
  getCatalogSheet,
} from "@/lib/library/queries";
import { getTransitionSessions } from "@/lib/library/transitions-queries";
import { WarmupShelvesPanel } from "@/components/library/warmup-shelves-panel";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-doctrine";
import { LibrarySessionsGrid } from "@/components/library/library-sessions-grid";
import { LibraryTransitionsGrid } from "@/components/library/library-transitions-grid";
import { CatalogSheet } from "@/components/library/catalog-sheet";
import { CatalogMap } from "@/components/library/catalog-map";
import { FiltrosDelMapa } from "@/components/library/filtros-del-mapa";
import { UltimosCambiosDeLaBiblioteca } from "@/components/library/ultimos-cambios-de-la-biblioteca";
import { filtroDelMapa, type FiltroDelMapa } from "@/lib/library/filtro-del-mapa";
import { PideUnEntrenoEnLaBiblioteca } from "@/components/library/pide-un-entreno";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { GymCatalogView } from "@/components/library/gym-catalog-view";
import { getGymCatalogSnapshot } from "@/app/(app)/library/gym-catalog-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { LadderDisc } from "@/lib/library/types";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface LibraryPageProps {
  searchParams: Promise<RawSearchParams>;
}

/**
 * Cambiar de deporte o de tipo funde el contenido en vez de saltar
 * (`<Transicion>` con `key`: el viejo sale y el nuevo entra, clase
 * `fundido` de globals.css).
 */
export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  const nav = parseLibraryNav(await searchParams);
  return (
    <Transicion
      key={`${nav.type}-${nav.disc}`}
      name="biblioteca-contenido"
      share="fundido"
      enter="fundido"
      exit="fundido"
      default="none"
    >
      <ContenidoDeLaBiblioteca searchParams={searchParams} />
    </Transicion>
  );
}

async function ContenidoDeLaBiblioteca({ searchParams }: LibraryPageProps) {
  const user = await requireCoachPage();
  const raw = await searchParams;

  const nav = parseLibraryNav(raw);

  const qVal = raw.q;
  const q =
    typeof qVal === "string"
      ? qVal.trim()
      : Array.isArray(qVal) && typeof qVal[0] === "string"
        ? qVal[0].trim()
        : "";

  const cookieStore = await cookies();
  const cookieList = cookieStore.getAll();

  // Gimnasio (2026-08-11): superficie PROPIA, no un disc más dentro de
  // bloques/calentamientos/cooldowns/sesiones/transiciones. No tiene zona ni
  // objetivo ni escalera de niveles — forzarla por SheetPanel/
  // LibraryContentPanel abajo mostraría una hoja/mapa/grilla vacía que
  // parecería "sin contenido" en vez de "esto no es una escalera". Corta
  // aquí, antes de que `nav.type` importe para nada.
  if (nav.disc === "gimnasio") {
    return (
      <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
        <div className="mb-4 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em] text-foreground">Gimnasio</h1>
            {/* El subtítulo NO cuenta ejercicios: el número lo pone el panel, que
                los ha contado. Antes aquí ponía «Catálogo de 39 ejercicios» —
                un literal escrito a mano, justo encima de un «36/39» que sí
                estaba medido. Dos números vecinos, uno contado y otro no,
                indistinguibles. */}
            <p className="mt-0.5 text-sm text-muted-foreground">
              Qué entra en cada fase, con qué dosis, y con el material de quién.
            </p>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          <Suspense fallback={<LibraryGridSkeleton />}>
            <GimnasioPanel />
          </Suspense>
        </div>
      </div>
    );
  }

  // «Últimos cambios» es una pestaña más (fase 7): la lista entera, sin hoja.
  if (nav.type === "cambios") {
    return (
      <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
        <h1 className="sr-only">Últimos cambios de la biblioteca</h1>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          <UltimosCambiosDeLaBiblioteca />
        </div>
      </div>
    );
  }

  const isSheet = nav.type === "block";
  // El MAPA (zona × objetivo) es la vista por defecto. La hoja de 400 celdas
  // ya NO es imprescindible — crear, editar, vaciar y rellenar hacia abajo
  // viven en la pantalla de celda — pero sigue a un clic porque es la única
  // que hace operaciones a lo ANCHO: pegar un bloque desde Excel, rellenar una
  // columna entera, seleccionar rangos entre zonas.
  const vista = raw.vista === "hoja" ? "hoja" : "mapa";
  const filtro = filtroDelMapa(raw);

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
      {/* Header — título. Solo en la vista de BLOQUES, donde dice algo propio
          («Catálogo» / «Hoja del catálogo», qué es una coordenada y sus
          acciones). En calentamientos, vueltas a la calma, sesiones y
          transiciones decía «Biblioteca · Explora y gestiona tus recursos»:
          lo mismo que la entrada activa del lateral y la pestaña activa de la
          barra de la biblioteca. Ahí el título queda solo para lectores de
          pantalla. */}
      {/* El título visible es el de la cabecera de marca («Biblioteca»,
          `library-topbar.tsx`), con «Ver hoja completa» y Nuevo (dentro,
          «Meter entreno»). Aquí queda el h1 de la página, para lectores de
          pantalla: «Catálogo» / «Hoja del catálogo» en bloques. */}
      <h1 className="sr-only">
        {isSheet ? (vista === "hoja" ? "Hoja del catálogo" : "Catálogo") : "Biblioteca"}
      </h1>

      {/* «Pide un entreno»: busca en su biblioteca y, si no hay nada, lo propone
          la IA y se guarda (sin «Poner»: aquí no hay hueco). La lista rueda
          dentro de su caja para no empujar el mapa fuera de la pantalla. */}
      {isSheet ? (
        <PideUnEntrenoEnLaBiblioteca
          disciplina={nav.disc}
          // «Filtros» del mapa en la misma línea del campo (pulido 21-dic-2026):
          // antes ocupaba una fila sola debajo.
          accesorio={vista === "mapa" ? <FiltrosDelMapa filtro={filtro} /> : null}
          className="mb-3 max-h-[45dvh] shrink-0 overflow-y-auto"
        />
      ) : null}

      {/* Catalog sheet — vista de bloques (mantiene sus propias pestañas de disciplina) */}
      {isSheet && (
        <Suspense
          key={`sheet-${nav.disc}-${vista}`}
          fallback={<SheetSkeleton />}
        >
          <SheetPanel
            userId={user.id}
            cookieList={cookieList}
            activeDisc={nav.disc}
            vista={vista}
            filtro={filtro}
          />
        </Suspense>
      )}

      {/* Calentamientos / cooldowns / sesiones — vistas de lista */}
      {!isSheet && (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Calentamientos y vueltas a la calma traen SU PROPIO buscador
              dentro del panel, y no busca lo mismo: aquí se busca por nombre y
              allí por la NOTACIÓN, la forma y el tamaño — porque en esa familia
              95 de 112 nombres repiten el texto de su propia serie. Dos cajas de
              búsqueda con criterios distintos en la misma pantalla serían dos
              respuestas para la misma pregunta. */}
          <div
            hidden={nav.type === "warmup" || nav.type === "cooldown"}
            className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end shrink-0"
          >
            <form
              method="GET"
              action="/library"
              className="flex w-full items-center gap-2 sm:w-auto"
            >
              <input type="hidden" name="type" value={nav.type} />
              <input type="hidden" name="disc" value={nav.disc} />
              <Input
                type="search"
                name="q"
                placeholder="Buscar por nombre o descripción..."
                defaultValue={q}
                className="w-full sm:w-80"
              />
              <Button type="submit" variant="secondary" size="sm">
                Buscar
              </Button>
            </form>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <Suspense
              key={`${nav.type}-${nav.disc}-${q}`}
              fallback={<LibraryGridSkeleton />}
            >
              <LibraryContentPanel
                nav={nav}
                q={q}
                userId={user.id}
                cookieList={cookieList}
              />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Gimnasio                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Server Component: lee el catálogo de gimnasio MÁS lo que la pantalla afirma
 * de él (`getGymCatalogSnapshot`, gym-catalog-actions.ts) y se lo pasa al panel
 * de cliente.
 *
 * Los tres estados que hoy se confundían quedan separados:
 *   · la CONSULTA FALLÓ → banner de error, diciendo qué lectura falló;
 *   · leyó bien y devolvió CERO → estado vacío explícito, dentro del panel;
 *   · leyó bien y hay ejercicios → la tabla.
 * Y las lecturas secundarias (uso, atletas) fallan por su cuenta sin borrar el
 * catálogo: cada una lleva su motivo y la pantalla dice «no lo sabemos» en vez
 * de escribir un cero.
 */
async function GimnasioPanel() {
  const result = await getGymCatalogSnapshot();
  if (!result.ok) {
    return (
      <ReadErrorBanner
        titulo="No hemos podido leer el catálogo de gimnasio"
        queFallo={[result.error]}
      />
    );
  }
  return <GymCatalogView snapshot={result.data!} />;
}

/* -------------------------------------------------------------------------- */
/* Panels                                                                      */
/* -------------------------------------------------------------------------- */

interface SheetPanelProps {
  userId: string;
  cookieList: Array<{ name: string; value: string }>;
  activeDisc: LadderDisc;
  vista: "mapa" | "hoja";
  filtro: FiltroDelMapa;
}

async function SheetPanel({
  userId,
  cookieList,
  activeDisc,
  vista,
  filtro,
}: SheetPanelProps) {
  const { rows, readError } = await getCatalogSheet(userId, activeDisc, cookieList);
  return (
    <>
      {readError ? <ReadErrorBanner /> : null}
      {vista === "hoja" ? (
        <CatalogSheet rows={rows} activeDisc={activeDisc} />
      ) : (
        <CatalogMap rows={rows} activeDisc={activeDisc} filtro={filtro} filtrosFuera />
      )}
    </>
  );
}

interface LibraryContentPanelProps {
  nav: ReturnType<typeof parseLibraryNav>;
  q: string;
  userId: string;
  cookieList: Array<{ name: string; value: string }>;
}

async function LibraryContentPanel({
  nav,
  q,
  userId,
  cookieList,
}: LibraryContentPanelProps) {
  const hasActiveFilters = q.length > 0;
  const clearHref = `/library?type=${nav.type}&disc=${nav.disc}`;

  if (nav.type === "warmup" || nav.type === "cooldown") {
    // EL PANEL DE LOS DOS ESTANTES sustituye a la rejilla de tarjetas. Lee las
    // piezas CON SUS SERIES (`getPiezasDeCalentamiento`) porque la ficha enseña
    // las series y no el nombre — la query vieja las devolvía aplanadas en una
    // sola línea, y volver a partirla por " · " sería adivinar dónde cortaba.
    const { piezas, fallosDeLectura } = await getPiezasDeCalentamiento(
      { tipo: nav.type, disciplina: nav.disc },
      cookieList,
    );
    // La banda ABSOLUTA solo existe en natación (1.300-2.100 m, su decisión del
    // 2026-08-16). Fuera del agua la banda es POR ZONA del principal, así que no
    // hay una sola contra la que juzgar el catálogo entero: se pasa `null` y el
    // filtro de tamaño se apaga en vez de juzgar con un criterio inventado.
    const doctrina =
      nav.disc === "natacion" || nav.disc === "ciclismo" || nav.disc === "carrera"
        ? scalingConfigForDiscipline(nav.disc)
        : null;
    // LA VUELTA A LA CALMA NO TIENE BANDA, Y NO SE LE PRESTA LA DEL
    // CALENTAMIENTO. Los ratios están calibrados contra piezas de
    // CALENTAMIENTO; juzgar una vuelta de 400 m contra 1.300-2.100 marca 142 de
    // 162 como «se queda corta» — ruido puro, y encima le pondría en boca del
    // coach un número que él no ha fijado. Es la misma decisión que ya tomó
    // `lib/library/reparto-calentamientos.ts` (apagar el eje de tamaño en
    // `cooldown`); aquí el filtro de tamaño simplemente no se ofrece.
    const banda =
      nav.type === "cooldown" ? null : (doctrina?.config.bandaAbsoluta ?? null);
    return (
      <WarmupShelvesPanel
        tipo={nav.type}
        disciplina={nav.disc}
        piezas={piezas}
        fallosDeLectura={fallosDeLectura}
        banda={banda}
        unidad={doctrina?.measure === "seconds" ? "s" : "m"}
      />
    );
  }

  if (nav.type === "session") {
    const result = await getUserSessions(
      { disciplines: [nav.disc], q },
      userId,
      cookieList,
    );
    return (
      <LibrarySessionsGrid
        byDiscipline={result.byDiscipline}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }

  if (nav.type === "transition") {
    // Sin filtro de disciplina: una transición combina dos (ver LibraryTopbar
    // y docs/specs/biblioteca-transiciones/design.md §5).
    const result = await getTransitionSessions({ q }, userId, cookieList);
    return (
      <LibraryTransitionsGrid
        cards={result.cards}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={`/library?type=${nav.type}`}
      />
    );
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Skeletons                                                                   */
/* -------------------------------------------------------------------------- */

function LibraryGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="space-y-3 rounded-lg border bg-card/50 p-4">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-12 shrink-0" />
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ))}
    </div>
  );
}

function SheetSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex gap-4 border-b pb-2">
        {["natacion", "ciclismo", "carrera"].map((d) => (
          <Skeleton key={d} className="h-5 w-20" />
        ))}
      </div>
      <div className="overflow-hidden rounded-md border">
        <div className="space-y-2 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-6 w-full" />
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
