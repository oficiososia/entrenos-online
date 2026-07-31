import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { fetchPeriodizationById, getCurrentPhase } from "@/lib/periodization/queries";
import {
  addDays,
  formatDate,
  formatLongDate,
  formatShortDate,
  parseDate,
  todayIso,
  weeksBetween,
} from "@/lib/periodization/utils";
import { planTemporalState } from "@/lib/periodization/plan-temporal-state";
import { getOrCreatePlanningConversation } from "@/lib/ai/planning-conversation";
import { PlanningCopilotPanel } from "@/components/periodization/planning-copilot-panel";
import { PlanningPageShell } from "@/components/periodization/planning-page-shell";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";
import { BlockObjectiveEditor } from "@/components/periodization/block-objective-editor";
import { WeeklyPatternGrid } from "@/components/periodization/weekly-pattern-grid";
import {
  fetchBlockDisciplineIntents,
  fetchMesocyclesForModePicker,
} from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { fetchDayPreferences } from "@/app/(app)/periodization/[id]/day-preferences-actions";

/**
 * Paso "Objetivos de los bloques" (G7 Fase 1, docs/specs/intencion-mesociclo/plan.md).
 *
 * Vive DENTRO del plan, ANTES de la Foto: el coach fija a mano, por cada
 * mesociclo, el MODO (base/calidad/descarga/afinamiento) + una FRASE de
 * objetivo libre. Server Component: carga el plan + los mesociclos ordenados
 * (con modo/limitador/objetivo/fase/fechas) y los pinta en <BlockObjectiveEditor>
 * (Client) dentro de la MISMA superficie de trabajo que el detalle del plan
 * (PlanningPageShell + copiloto). El copiloto CONDUCTOR de este paso es Fase 2;
 * aquí solo acompaña, idéntico al del detalle del plan.
 */
interface BlockObjectivesPageProps {
  params: Promise<{ id: string }>;
}

export default async function BlockObjectivesPage({ params }: BlockObjectivesPageProps) {
  await requireUser();
  const { id } = await params;

  const [periodization, mesocycles, disciplineIntents, inverseActive, copilot, dayPreferences] =
    await Promise.all([
      fetchPeriodizationById(id),
      fetchMesocyclesForModePicker(id),
      // Fase 2a: devuelve {} (no lanza) si la migración 20260722120000 aún no
      // está aplicada — la pantalla sigue funcionando como en Fase 1.
      fetchBlockDisciplineIntents(id),
      fetchPeriodizationInverse(id),
      getOrCreatePlanningConversation(id),
      // F1 autoría-directa-entrenador: patrón semanal (larga/calidad por
      // disciplina). [] si la migración 20260731120000 aún no está aplicada.
      fetchDayPreferences(id),
    ]);

  if (!periodization) {
    notFound();
  }

  const today = todayIso();
  const totalWeeks = weeksBetween(
    parseDate(periodization.start_date),
    parseDate(periodization.end_date),
  );
  const currentMeso = getCurrentPhase(periodization);
  const planState = planTemporalState(
    { start_date: periodization.start_date, end_date: periodization.end_date },
    today,
  );

  // Microciclo activo (misma derivación que page.tsx) — alimenta los starters
  // del copiloto acompañante.
  const allMicrocycles = periodization.mesocycles.flatMap((m) => m.microcycles);
  const activeMicrocycle =
    allMicrocycles.find(
      (mc) =>
        mc.week_start <= today &&
        new Date(mc.week_start).getTime() + 7 * 86_400_000 > new Date(today).getTime(),
    ) ??
    allMicrocycles
      .filter((mc) => mc.week_start >= today)
      .sort((a, b) => a.week_start.localeCompare(b.week_start))[0];

  const activeWeekRangeLabel = activeMicrocycle
    ? `${formatShortDate(activeMicrocycle.week_start)} al ${formatShortDate(
        formatDate(addDays(parseDate(activeMicrocycle.week_start), 6)),
      )}`
    : undefined;

  const athleteName =
    `${periodization.athlete.first_name} ${periodization.athlete.last_name}`.trim();

  return (
    <PlanningPageShell
      copilotPanel={
        <PlanningCopilotPanel
          conversationId={copilot.conversationId}
          initialMessages={copilot.initialMessages}
          athleteId={periodization.athlete.id}
          athleteName={athleteName}
          athleteFirstName={periodization.athlete.first_name}
          periodizationId={periodization.id}
          initialMicrocycleId={activeMicrocycle?.id}
          activeWeekRangeLabel={activeWeekRangeLabel}
          planStatus={planState.status}
          planStartLabel={formatLongDate(periodization.start_date)}
          planEndLabel={formatLongDate(periodization.end_date)}
          currentPhase={currentMeso?.phase.code}
          totalWeeks={totalWeeks}
        />
      }
    >
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
        {/* Migaja: el [id] intermedio muestra el nombre del plan; el segmento
            actual, "Objetivos de los bloques" (en vez de "objetivos" crudo). */}
        <SetBreadcrumbLabel
          label={periodization.name}
          href={`/periodization/${periodization.id}`}
        />
        <SetBreadcrumbLabel label="Objetivos de los bloques" />

        <div>
          <Button
            variant="ghost"
            size="sm"
            render={<Link href={`/periodization/${periodization.id}`} />}
            className="-ml-2"
          >
            <ArrowLeft aria-hidden="true" />
            Volver al plan
          </Button>
        </div>

        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Objetivos de los bloques
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Antes de la foto, fija por cada mesociclo su{" "}
            <strong className="font-medium text-foreground">modo</strong> (base,
            calidad, descarga o afinamiento), una{" "}
            <strong className="font-medium text-foreground">frase de objetivo</strong>{" "}
            y la{" "}
            <strong className="font-medium text-foreground">
              intención de cada disciplina
            </strong>{" "}
            que trabaja en él —natación, bici, carrera y{" "}
            <strong className="font-medium text-foreground">fuerza</strong>—. Cada
            tarjeta va en dos partes: <strong className="font-medium text-foreground">
              todo el bloque
            </strong>{" "}
            (modo, punto débil y frase) y{" "}
            <strong className="font-medium text-foreground">cada disciplina</strong>{" "}
            (qué disciplinas trabajan y con qué intención). El modo mueve el
            reparto de zona de ese bloque; las frases describen la intención. Se
            aplican todos los bloques juntos.
          </p>
        </header>

        {!periodization.methodology_id ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
            Este plan no tiene metodología asignada. Puedes fijar objetivos
            igualmente, pero{" "}
            <strong className="font-medium">asigna una metodología</strong> (desde
            el plan) para que estos objetivos y modos muevan la foto.
          </p>
        ) : null}

        {/* Patrón semanal (F1 autoría-directa-entrenador): declara CUÁNDO
            —qué día— va la larga y la calidad de cada disciplina, antes de
            fijar el QUÉ de cada bloque de abajo. Vive aquí (configuración del
            plan que se toca una vez, no dentro del calendario) para que el
            scheduler la obedezca en el próximo Rellenar/Regenerar. */}
        <section
          aria-labelledby="weekly-pattern-heading"
          className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
        >
          <div className="flex flex-col gap-1">
            <h2 id="weekly-pattern-heading" className="text-sm font-semibold text-foreground">
              Patrón semanal
            </h2>
            <p className="text-xs text-muted-foreground">
              Fija el día de la <strong className="font-medium text-foreground">larga</strong> y de
              la <strong className="font-medium text-foreground">calidad</strong> de cada disciplina
              (p.ej. &ldquo;la larga de bici va el domingo, la calidad de carrera el martes&rdquo;). El scheduler
              reclama ese día antes de repartir por heurística; si no puede honrarlo (día no
              disponible del atleta, o disputado por otro pin), avisa en vez de fallar en silencio.
            </p>
          </div>
          <WeeklyPatternGrid periodizationId={periodization.id} initialPreferences={dayPreferences} />
        </section>

        <BlockObjectiveEditor
          periodizationId={periodization.id}
          mesocycles={mesocycles}
          disciplineIntents={disciplineIntents}
          inverseActive={inverseActive}
        />
      </div>
    </PlanningPageShell>
  );
}
