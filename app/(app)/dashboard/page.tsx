import { Suspense } from "react";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { EmptyLibrary } from "@/components/empty-states/empty-library";
import { OnboardingBanner } from "@/components/dashboard/onboarding-banner";
import { RosterSectionClient } from "@/components/dashboard/roster-section-client";
import { DashboardSectionErrorBanner } from "@/components/dashboard/dashboard-section-error-banner";
import {
  countCoachAthletes,
  countCoachPeriodizations,
  countTestAthletes,
  fetchCoachRoster,
} from "@/lib/athletes/roster-queries";
import { throwOnQueryError } from "@/lib/athletes/query-errors";
import { parseIncludeTestAthletes } from "@/lib/athletes/test-visibility";
import { fetchUnreadByAthlete } from "@/lib/messages/queries";

/* ----------------------------------------------------------------- helpers */

type RawSearchParams = Record<string, string | string[] | undefined>;

interface DashboardPageProps {
  searchParams: Promise<RawSearchParams>;
}

interface KpiProps {
  label: string;
  value: number | string;
  sublabel?: string;
}

function Kpi({ label, value, sublabel }: KpiProps) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <span className="font-mono text-3xl font-semibold tabular-nums text-foreground">
          {value}
        </span>
        {sublabel ? (
          <span className="text-xs text-muted-foreground">{sublabel}</span>
        ) : null}
      </CardContent>
    </Card>
  );
}

const KNOWN_DISCIPLINE_CODES: ReadonlySet<DisciplineCode> = new Set([
  "natacion",
  "ciclismo",
  "carrera",
]);

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}

/**
 * Línea de estado del dashboard.
 *
 * Sustituye al saludo por hora ("Buenas tardes, Miguel"): un panel de trabajo
 * abre con DATOS, no con cortesía — el coach ya sabe cómo se llama, y el
 * espacio de la cabecera vale más diciéndole en qué día está y qué tiene
 * delante. Misma decisión que toman las herramientas de entrenamiento serias.
 */
const LONG_DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function formatLongDate(d: Date): string {
  const formatted = LONG_DATE_FORMATTER.format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/** "1 atleta" / "3 atletas" — el español no admite el `${n}s` de andar por casa. */
function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/* ------------------------------------------------------- skeleton fallbacks */

function RosterSkeleton() {
  return (
    <Card>
      <CardContent className="py-4">
        <Skeleton className="mb-4 h-5 w-28" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 rounded-lg border border-border px-3 py-2"
            >
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-1">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function StatsSkeleton() {
  return (
    <div className="flex flex-col gap-1">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-5 w-80" />
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div className="mt-4 flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} size="sm">
            <CardContent className="flex flex-col gap-1">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-9 w-16" />
              <Skeleton className="h-3 w-20" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 py-4">
          <Skeleton className="h-5 w-48" />
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-2 flex-1 rounded-full" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------ async data sections */

/**
 * Sesiones planificadas en los próximos 7 días.
 *
 * Vivía DUPLICADA literalmente en `StatsAndGreeting` y en `loadLibraryStats`,
 * y las dos copias tiraban el `error` al destructurar (`const { count } = …`),
 * así que un fallo de lectura salía por pantalla como **«0 sesiones
 * planificadas en los próximos 7 días»** — el mismo número que ve un
 * entrenador que de verdad no tiene nada planificado. Es la avería de
 * audit/errores-tragados-como-vacio en su forma más cara: no es una lista
 * vacía, es un CONTADOR que miente, y encima en la primera pantalla que abre.
 *
 * Ahora propaga (`throwOnQueryError`), igual que sus dos compañeras de tanda
 * (`countCoachAthletes`/`countCoachPeriodizations`). No hace falta ningún
 * aviso nuevo: las dos secciones ya tienen su `try`/`catch` con
 * `DashboardSectionErrorBanner`, y esto sencillamente deja de esquivarlo.
 *
 * `head: true` la deja sin cuerpo, así que un fallo puede llegar con el
 * mensaje VACÍO — por eso el `status` va al `throwOnQueryError`, que es quien
 * sabe traducir eso a «Supabase RECHAZÓ la sesión» (ver
 * lib/athletes/query-errors.ts).
 */
async function countUpcomingAssignments(
  supabase: LibrarySupabase,
): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const plus7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { count, error, status } = await supabase
    .from("workout_assignments")
    .select(
      "id, microcycles!inner(mesocycles!inner(periodizations!inner(athlete_id)))",
      { count: "exact", head: true },
    )
    .gte("scheduled_date", today)
    .lte("scheduled_date", plus7);

  throwOnQueryError("countUpcomingAssignments", error, {
    tabla: "workout_assignments",
    status,
  });
  return count ?? 0;
}

async function StatsAndGreeting({
  userId,
  includeTest,
}: {
  userId: string;
  includeTest: boolean;
}) {
  const supabase = await createClient();

  let totalAthletes: number;
  let totalPeriodizations: number;
  let upcomingCount: number;
  try {
    [totalAthletes, totalPeriodizations, upcomingCount] = await Promise.all([
      countCoachAthletes(supabase, userId, { includeTest }),
      countCoachPeriodizations(supabase, { includeTest }),
      countUpcomingAssignments(supabase),
    ]);
  } catch (err) {
    // `countCoachAthletes`/`countCoachPeriodizations` ahora PROPAGAN un error
    // genuino (ver lib/athletes/roster-queries.ts) en vez de mentir con 0 —
    // se atrapa AQUÍ, por sección, para no tirar roster/biblioteca con ella.
    console.error("[StatsAndGreeting]", err);
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {formatLongDate(new Date())}
        </h1>
        <DashboardSectionErrorBanner label="tu resumen (atletas y periodizaciones)" />
      </div>
    );
  }

  return (
    <>
      <OnboardingBanner
        athletesCount={totalAthletes}
        periodizationsCount={totalPeriodizations}
      />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {formatLongDate(new Date())}
        </h1>
        <p className="text-sm text-muted-foreground">
          {totalAthletes === 0
            ? "Sin atletas todavía. Crea el primero para empezar a planificar."
            : [
                plural(totalAthletes, "atleta", "atletas"),
                plural(
                  totalPeriodizations,
                  "periodización",
                  "periodizaciones",
                ),
                `${plural(upcomingCount, "sesión planificada", "sesiones planificadas")} en los próximos 7 días`,
              ].join(" · ")}
        </p>
      </div>
    </>
  );
}

async function RosterSection({
  userId,
  includeTest,
}: {
  userId: string;
  includeTest: boolean;
}) {
  const supabase = await createClient();

  // `totalAny` ignores the toggle on purpose: it decides whether the section
  // renders AT ALL, so a coach whose only athletes are `is_test` still sees
  // the card (and the toggle to reveal them) instead of it vanishing.
  let rosterRows: Awaited<ReturnType<typeof fetchCoachRoster>>;
  let totalAny: number;
  let testAthleteCount: number;
  try {
    [rosterRows, totalAny, testAthleteCount] = await Promise.all([
      fetchCoachRoster(supabase, userId, { includeTest }),
      countCoachAthletes(supabase, userId, { includeTest: true }),
      countTestAthletes(supabase, userId),
    ]);
  } catch (err) {
    // `fetchCoachRoster`/`countCoachAthletes`/`countTestAthletes` ahora
    // PROPAGAN un error genuino en vez de mentir con `[]`/0 — con eso el
    // roster ya NO desaparece indistinguible de "0 atletas" (bug que el
    // coach vio en vivo). Se atrapa por sección: un fallo aquí no debe
    // tirar el saludo ni la biblioteca.
    console.error("[RosterSection]", err);
    return <DashboardSectionErrorBanner label="tus atletas" />;
  }

  if (totalAny === 0) return null;

  // Mensajes sin leer por atleta (F0 de
  // docs/specs/comunicacion-coach-atleta/spec.md): UNA query batch sobre el
  // índice parcial `cam_unread_idx`, encadenada al roster porque necesita sus
  // ids. Va como MAPA aparte y no dentro de `AthleteRosterRow` a propósito: es
  // un añadido puramente aditivo sobre `fetchCoachRoster` (fichero caliente de
  // otro carril) y, con la migración sin aplicar, devuelve un mapa vacío y el
  // roster se pinta exactamente igual que antes.
  const unreadByAthlete = await fetchUnreadByAthlete(
    supabase,
    rosterRows.map((r) => r.id),
  );

  return (
    <RosterSectionClient
      rows={rosterRows}
      includeTest={includeTest}
      testAthleteCount={testAthleteCount}
      unreadByAthlete={Object.fromEntries(unreadByAthlete)}
    />
  );
}

type LibrarySupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Las 7 consultas del resumen de biblioteca, extraídas a su propia función
 * para que `libraryData` (abajo) tenga un tipo INFERIDO por TypeScript en vez
 * de duplicado a mano — evita que una anotación manual se desincronice del
 * `select(...)` real.
 *
 * LAS SIETE PROPAGAN, y hasta hoy solo lo hacían dos. El arreglo de agosto
 * endureció `countCoachAthletes`/`countCoachPeriodizations` (viven en
 * lib/athletes/roster-queries.ts) y dejó a sus cinco compañeras de tanda
 * tirando el `error` al destructurar, con el fallback `?? []`/`?? 0` haciendo
 * de tapadera. El resultado era peor que no haber arreglado nada: con la
 * lectura de `workout_blocks` caída, esta sección pintaba el resumen del
 * catálogo ENTERO a cero —«0 entrenos», la rejilla de cobertura vacía— y el
 * aviso de la sección no saltaba, porque nadie había lanzado. Un catálogo de
 * 502 bloques enseñado como catálogo vacío es exactamente la avería que ese
 * arreglo venía a desterrar.
 *
 * No hay aviso nuevo: el `try`/`catch` de `LibrarySection` y su
 * `DashboardSectionErrorBanner` ya estaban puestos ahí abajo esperando una
 * excepción que nunca llegaba.
 */
async function loadLibraryStats(
  supabase: LibrarySupabase,
  userId: string,
  includeTest: boolean,
) {
  const [
    workoutsRes,
    totalAthletes,
    totalPeriodizations,
    disciplinesRes,
    objectivesRes,
    blockStatsRes,
    upcomingCount,
  ] = await Promise.all([
    supabase.from("workouts").select("id", { count: "exact", head: true }),
    countCoachAthletes(supabase, userId, { includeTest }),
    countCoachPeriodizations(supabase, { includeTest }),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("objectives").select("id, code, parent_code"),
    /* SIN `.range()` A PROPÓSITO, y con fecha de caducidad: hoy son 502
       bloques y PostgREST corta en 1.000 sin avisar (ver
       `leerTodasLasPaginas`, lib/library/queries.ts). Cuando esta cifra se
       acerque al tope, esta consulta empieza a MENTIR por abajo en silencio
       —que es el primo hermano de lo que este fichero acaba de arreglar— y
       hay que paginarla. No se pagina ya porque una hoja de 502 filas por
       carga del dashboard no lo justifica todavía. */
    supabase
      .from("workout_blocks")
      .select(
        "id, discipline_id, level_id, objective_id, zone_id, workouts(id)",
      ),
    countUpcomingAssignments(supabase),
  ]);

  // Una a una, con su tabla y su `status`: es el `status` lo único que queda
  // cuando PostgREST responde sin cuerpo (`head: true`), y por eso
  // `throwOnQueryError` lo exige.
  throwOnQueryError("loadLibraryStats workouts", workoutsRes.error, {
    tabla: "workouts",
    status: workoutsRes.status,
  });
  throwOnQueryError("loadLibraryStats disciplines", disciplinesRes.error, {
    tabla: "disciplines",
    status: disciplinesRes.status,
  });
  throwOnQueryError("loadLibraryStats objectives", objectivesRes.error, {
    tabla: "objectives",
    status: objectivesRes.status,
  });
  throwOnQueryError("loadLibraryStats workout_blocks", blockStatsRes.error, {
    tabla: "workout_blocks",
    status: blockStatsRes.status,
  });

  const { count: workoutsCount } = workoutsRes;
  const { data: disciplinesData } = disciplinesRes;
  const { data: objectivesData } = objectivesRes;
  const { data: blockStats } = blockStatsRes;

  return {
    workoutsCount,
    totalAthletes,
    totalPeriodizations,
    disciplinesData,
    objectivesData,
    blockStats,
    upcomingCount,
  };
}

async function LibrarySection({
  userId,
  includeTest,
}: {
  userId: string;
  includeTest: boolean;
}) {
  const supabase = await createClient();

  let libraryData: Awaited<ReturnType<typeof loadLibraryStats>>;
  try {
    libraryData = await loadLibraryStats(supabase, userId, includeTest);
  } catch (err) {
    // `countCoachAthletes`/`countCoachPeriodizations` ahora PROPAGAN un error
    // genuino en vez de mentir con 0 (ver lib/athletes/roster-queries.ts) —
    // se atrapa por sección: un fallo aquí no debe tirar el saludo ni el
    // roster.
    console.error("[LibrarySection]", err);
    return (
      <details className="group" open>
        <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium text-muted-foreground hover:text-foreground [&::marker]:hidden">
          <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">
            ›
          </span>
          Biblioteca — resumen del catálogo
        </summary>
        <div className="mt-4">
          <DashboardSectionErrorBanner label="el resumen de la biblioteca" />
        </div>
      </details>
    );
  }

  const { totalAthletes, totalPeriodizations, upcomingCount } = libraryData;
  const totalWorkouts = libraryData.workoutsCount ?? 0;
  const disciplines = libraryData.disciplinesData ?? [];
  const objectives = libraryData.objectivesData ?? [];

  type BlockRow = {
    id: number;
    discipline_id: number;
    level_id: number;
    objective_id: number;
    zone_id: number;
    workouts: Array<{ id: number }> | null;
  };
  const blocks = (libraryData.blockStats as BlockRow[] | null) ?? [];

  const countsByDiscipline = new Map<number, number>();
  const countsByLevel = new Map<number, number>();
  const zonesByDiscipline = new Map<number, Set<number>>();
  const objectivesByDiscipline = new Map<number, Set<number>>();

  for (const block of blocks) {
    const workoutsInBlock = block.workouts?.length ?? 0;
    if (workoutsInBlock === 0) continue;
    countsByDiscipline.set(
      block.discipline_id,
      (countsByDiscipline.get(block.discipline_id) ?? 0) + workoutsInBlock,
    );
    countsByLevel.set(
      block.level_id,
      (countsByLevel.get(block.level_id) ?? 0) + workoutsInBlock,
    );
    if (!zonesByDiscipline.has(block.discipline_id)) {
      zonesByDiscipline.set(block.discipline_id, new Set());
    }
    zonesByDiscipline.get(block.discipline_id)!.add(block.zone_id);
    if (!objectivesByDiscipline.has(block.discipline_id)) {
      objectivesByDiscipline.set(block.discipline_id, new Set());
    }
    objectivesByDiscipline.get(block.discipline_id)!.add(block.objective_id);
  }

  const rootObjectives = objectives.filter(
    (o) => !o.parent_code || o.parent_code === o.code || o.parent_code === "",
  );
  const totalObjectives = rootObjectives.length || objectives.length;

  const maxDisciplineCount = Math.max(
    1,
    ...Array.from(countsByDiscipline.values()),
  );
  const maxLevelCount = Math.max(1, ...Array.from(countsByLevel.values()));

  const isEmpty = totalWorkouts === 0 || blocks.length === 0;

  return (
    <details className="group" open={totalAthletes === 0}>
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium text-muted-foreground hover:text-foreground [&::marker]:hidden">
        <span
          className="inline-block transition-transform group-open:rotate-90"
          aria-hidden="true"
        >
          ›
        </span>
        Biblioteca — resumen del catálogo
      </summary>

      <div className="mt-4 flex flex-col gap-6">
        {/* KPI row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi
            label="Atletas"
            value={totalAthletes}
            sublabel="en tu lista"
          />
          <Kpi label="Entrenos en la biblioteca" value={totalWorkouts} />
          <Kpi
            label="Periodizaciones"
            value={totalPeriodizations}
            sublabel="activas y pasadas"
          />
          <Kpi
            label="Próximos 7 días"
            value={upcomingCount}
            sublabel="sesiones planificadas"
          />
        </div>

        {isEmpty ? (
          <EmptyLibrary />
        ) : (
          <>
            {/* Distribución por disciplina */}
            <Card>
              <CardContent className="flex flex-col gap-4 py-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Distribución de la biblioteca
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    por disciplina
                  </span>
                </div>
                <ul className="flex flex-col gap-3">
                  {disciplines.map((d) => {
                    const count = countsByDiscipline.get(d.id) ?? 0;
                    const pct = Math.round((count / maxDisciplineCount) * 100);
                    const code = isDisciplineCode(d.code) ? d.code : null;
                    const barClass = code
                      ? code === "natacion"
                        ? "bg-discipline-natacion"
                        : code === "ciclismo"
                          ? "bg-discipline-ciclismo"
                          : "bg-discipline-carrera"
                      : "bg-muted-foreground";

                    return (
                      <li key={d.id} className="flex items-center gap-3">
                        <div className="w-32 shrink-0">
                          {code ? (
                            <DisciplineBadge code={code} size="sm" />
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {d.name}
                            </span>
                          )}
                        </div>
                        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${barClass} transition-all`}
                            style={{ width: `${pct}%` }}
                            aria-hidden="true"
                          />
                        </div>
                        <span className="w-16 shrink-0 text-right font-mono text-sm tabular-nums text-foreground">
                          {count.toLocaleString("es-ES")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>

            {/* Cobertura por nivel (1..10) */}
            <Card>
              <CardContent className="flex flex-col gap-4 py-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Cobertura por nivel
                  </h2>
                </div>
                <div className="grid grid-cols-10 gap-1.5">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((level) => {
                    const count = countsByLevel.get(level) ?? 0;
                    const ratio = count / maxLevelCount;
                    const opacity = count === 0 ? 0.08 : 0.2 + ratio * 0.8;
                    return (
                      <div key={level} className="flex flex-col items-center gap-1">
                        <div
                          className="aspect-square w-full rounded-md bg-accent ring-1 ring-inset ring-border"
                          style={{ opacity }}
                          aria-hidden="true"
                        />
                        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          <LevelBadge n={level} size="sm" />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Separator />

            {/* Estado del catálogo */}
            <Card>
              <CardContent className="flex flex-col gap-3 py-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Estado del catálogo
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    resumen por disciplina
                  </span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Disciplina</TableHead>
                      <TableHead className="text-right">Entrenos</TableHead>
                      <TableHead className="text-right">Zonas cubiertas</TableHead>
                      <TableHead className="text-right">
                        Objetivos cubiertos
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {disciplines.map((d) => {
                      const code = isDisciplineCode(d.code) ? d.code : null;
                      const wc = countsByDiscipline.get(d.id) ?? 0;
                      const zones = zonesByDiscipline.get(d.id)?.size ?? 0;
                      const objs = objectivesByDiscipline.get(d.id)?.size ?? 0;
                      return (
                        <TableRow key={d.id}>
                          <TableCell>
                            {code ? (
                              <DisciplineBadge code={code} size="sm" />
                            ) : (
                              <span className="text-sm text-foreground">
                                {d.name}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {wc.toLocaleString("es-ES")}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {zones}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {objs}
                            {totalObjectives ? (
                              <span className="ml-1 text-xs text-muted-foreground">
                                / {totalObjectives}
                              </span>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </details>
  );
}

/* ----------------------------------------------------------- page component */

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  await requireUser();
  const user = await getCurrentUser();

  if (!user) {
    return null;
  }

  // `?testAthletes=1` revela los atletas `is_test` (los escenarios de la
  // batería de evaluación) en TODO el dashboard — roster, saludo y KPIs — no
  // sólo en la tabla. Por defecto, ocultos.
  const includeTest = parseIncludeTestAthletes(await searchParams);

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <Suspense fallback={<StatsSkeleton />}>
        <StatsAndGreeting userId={user.id} includeTest={includeTest} />
      </Suspense>

      <Suspense fallback={<RosterSkeleton />}>
        <RosterSection userId={user.id} includeTest={includeTest} />
      </Suspense>

      <Suspense fallback={<LibrarySkeleton />}>
        <LibrarySection userId={user.id} includeTest={includeTest} />
      </Suspense>
    </div>
  );
}
