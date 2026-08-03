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
import { SeasonBriefCard } from "@/components/periodization/season-brief-card";
import { WeeklyPatternGrid } from "@/components/periodization/weekly-pattern-grid";
import type { BlockDisciplineIntent } from "@/lib/periodization/discipline-intent";
import {
  fetchBlockDisciplineIntents,
  fetchMesocyclesForModePicker,
  type MesocycleModeOption,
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

/**
 * Huella de los datos PERSISTIDOS que siembran el borrador de
 * <BlockObjectiveEditor> (modo/limitador/frase/disciplinas por bloque). Va en
 * el `key` del editor: cuando aceptar una propuesta de "Cuéntame la temporada"
 * (SeasonBriefCard → saveBlockIntents → router.refresh()) trae valores nuevos
 * de BD, el editor se REMONTA y arranca de lo recién guardado — su estado de
 * borrador es interno y no se resincroniza con props tras montar (a propósito,
 * ver block-objective-editor.tsx). Con los mismos datos la huella no cambia y
 * no se remonta nada (los guardados del propio editor no refrescan la ruta).
 */
function blockEditorFingerprint(
  mesocycles: MesocycleModeOption[],
  intents: Record<string, BlockDisciplineIntent[]>,
): string {
  return JSON.stringify(
    mesocycles.map((m) => [
      m.id,
      m.coach_block_mode,
      m.coach_limiter_discipline,
      m.coach_block_objective,
      (intents[m.id] ?? []).map((d) => [
        d.disciplineCode,
        d.qualityEmphasis,
        d.qualityBand,
        d.intentText,
      ]),
    ]),
  );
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

        {/* Cabecera COMPACTA (rediseño 2026-08-03, skill ui-ux-pro-max): una
            línea de qué es el paso; el párrafo largo que explicaba las dos
            partes de cada tarjeta pasó a ser ayuda plegada opt-in — la
            explicación no puede ocupar más pantalla que los controles. */}
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Objetivos de los bloques
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Antes de la foto: fija el <strong className="font-medium text-foreground">patrón
            semanal</strong> (qué días van la larga y la calidad) y, por cada bloque, su{" "}
            <strong className="font-medium text-foreground">modo</strong> y la{" "}
            <strong className="font-medium text-foreground">intención de cada disciplina</strong>.
            Se aplican todos los bloques juntos.
          </p>
          <details className="group/pagehelp max-w-2xl">
            <summary className="cursor-pointer list-none text-xs font-medium text-muted-foreground outline-none transition-colors [&::-webkit-details-marker]:hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
              <span aria-hidden="true" className="mr-1 inline-block transition-transform group-open/pagehelp:rotate-90">
                ›
              </span>
              ¿Cómo funciona este paso?
            </summary>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Cada bloque va en dos partes:{" "}
              <strong className="font-medium text-foreground">todo el bloque</strong> (modo
              —base, calidad, descarga o afinamiento—, punto débil y frase de objetivo) y{" "}
              <strong className="font-medium text-foreground">cada disciplina</strong> (cuáles
              trabajan —natación, bici, carrera y fuerza— y con qué énfasis). El modo mueve el
              reparto de zona de ese bloque; las frases solo describen la intención. Nada se
              recalcula hasta guardar: la foto se recalcula UNA vez con todos los cambios.
            </p>
          </details>
        </header>

        {!periodization.methodology_id ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
            Este plan no tiene metodología asignada. Puedes fijar objetivos
            igualmente, pero{" "}
            <strong className="font-medium">asigna una metodología</strong> (desde
            el plan) para que estos objetivos y modos muevan la foto.
          </p>
        ) : null}

        {/* "Cuéntame la temporada" (autoría-directa-entrenador): el coach RELATA
            la temporada en lenguaje natural (texto o voz) y la IA la traduce a
            una PROPUESTA sobre los bloques de abajo — diff actual → propuesto,
            nunca escribe sin aceptar, y al aceptar guarda vía saveBlockIntents
            (la misma action del editor). Vive ARRIBA del paso porque es el
            atajo de entrada: contar una vez en vez de rellenar N tarjetas. */}
        <SeasonBriefCard periodizationId={periodization.id} inverseActive={inverseActive} />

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
              Fija el día de la <strong className="font-medium text-foreground">larga</strong> y los
              días —hasta 3— de la{" "}
              <strong className="font-medium text-foreground">calidad</strong> de cada disciplina
              (p.ej. &ldquo;la larga de bici el domingo, la calidad de carrera martes y
              jueves&rdquo;). El scheduler reclama esos días antes de repartir por heurística; si
              no puede honrar un pin (día no disponible, disputado, o dos calidades demasiado
              juntas), avisa en vez de fallar en silencio.
            </p>
          </div>
          <WeeklyPatternGrid periodizationId={periodization.id} initialPreferences={dayPreferences} />
        </section>

        <BlockObjectiveEditor
          // Remonta SOLO cuando cambian los datos persistidos que siembran su
          // borrador (p. ej. al aceptar una propuesta de la caja de arriba).
          key={blockEditorFingerprint(mesocycles, disciplineIntents)}
          periodizationId={periodization.id}
          mesocycles={mesocycles}
          disciplineIntents={disciplineIntents}
          inverseActive={inverseActive}
        />
      </div>
    </PlanningPageShell>
  );
}
