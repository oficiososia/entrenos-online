import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarRange, Target, User } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import {
  fetchPeriodizationById,
  fetchPendingProposalsByPeriodization,
  fetchAiPlanProposalsByPeriodization,
  fetchUserSessions,
  getCurrentPhase,
} from "@/lib/periodization/queries";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  addDays,
  daysBetween,
  formatDate,
  formatLongDate,
  formatShortDate,
  getISOWeekStart,
  parseDate,
  todayIso,
  weeksBetween,
} from "@/lib/periodization/utils";
import { planTemporalState } from "@/lib/periodization/plan-temporal-state";
import { getAthleteZones } from "@/lib/athletes/zones-queries";
import { getMicrocycleSuggestions } from "@/lib/coaching/analysis-queries";
import { PeriodizationTimeline } from "@/components/periodization/periodization-timeline";
import { CoachingSuggestionsPanel } from "@/components/periodization/coaching-suggestions";
import { EditPeriodizationDialog } from "@/components/periodization/edit-periodization-dialog";
import { PeriodizationEditTrigger } from "@/components/periodization/periodization-edit-trigger";
import { PeriodizationVoiceFab } from "@/components/periodization/periodization-voice-fab";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { Badge } from "@/components/ui/badge";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { fetchMethodologies, fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import { computeMicrocycleCompliance } from "@/lib/methodologies/compliance";
import { resolveComplianceGate } from "@/lib/methodologies/compliance-gate";
import { MethodologyCompliancePanel, type SessionTypeCount } from "@/components/periodization/methodology-compliance-panel";
import { PeriodizationProposalsPanel } from "@/components/periodization/periodization-proposals-panel";
import { PeriodizationFotoView } from "@/components/periodization/periodization-foto";
import { PlanDayCalendar } from "@/components/periodization/plan-day-calendar";
import { PlanWarnings } from "@/components/periodization/plan-warnings";
import { fetchPeriodizationFoto } from "@/lib/periodization/fetch-foto";
import { createClient } from "@/lib/supabase/server";
import { AiPlanTrigger } from "@/components/periodization/ai-plan-trigger";
import { AiPhaseWizard } from "@/components/periodization/ai-phase-wizard";
import { getOrCreatePlanningConversation } from "@/lib/ai/planning-conversation";
import { PlanningCopilotPanel } from "@/components/periodization/planning-copilot-panel";
import { PlanningPageShell } from "@/components/periodization/planning-page-shell";
import { PeriodizationDetailTabs } from "@/components/periodization/periodization-detail-tabs";
import { ValidationQueuePanel } from "@/components/periodization/validation-queue-panel";
import { countGeneratedPending } from "@/lib/periodization/validation-queue";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface DetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PeriodizationDetailPage({
  params,
}: DetailPageProps) {
  await requireUser();
  const { id } = await params;

  const periodization = await fetchPeriodizationById(id);
  if (!periodization) {
    notFound();
  }

  const today = todayIso();
  const startMs = parseDate(periodization.start_date).getTime();
  const endMs = parseDate(periodization.end_date).getTime();
  const todayMs = parseDate(today).getTime();
  const totalDays = daysBetween(
    parseDate(periodization.start_date),
    parseDate(periodization.end_date),
  );
  const totalWeeks = weeksBetween(
    parseDate(periodization.start_date),
    parseDate(periodization.end_date),
  );
  const currentWeekIdx =
    todayMs < startMs
      ? 0
      : todayMs > endMs
        ? totalWeeks
        : Math.min(
            totalWeeks,
            Math.max(
              1,
              Math.ceil(((todayMs - startMs) / 86_400_000 + 1) / 7),
            ),
          );
  const daysRemaining = Math.max(
    0,
    Math.ceil((endMs - todayMs) / 86_400_000),
  );

  // Completion %
  let totalAssignments = 0;
  let completedAssignments = 0;
  for (const m of periodization.mesocycles) {
    for (const mc of m.microcycles) {
      for (const a of mc.assignments) {
        totalAssignments += 1;
        if (a.status === "completed") completedAssignments += 1;
      }
    }
  }
  const completionPct =
    totalAssignments > 0
      ? Math.round((completedAssignments / totalAssignments) * 100)
      : 0;

  // Workouts are no longer fetched server-side — the side panel and
  // add-assignment sheet lazy-load them from /api/library/workouts after the
  // page has rendered, eliminating the 4 × 60-row blocking queries.
  const allMicrocycleIds = periodization.mesocycles.flatMap((m) =>
    m.microcycles.map((mc) => mc.id),
  );

  const supabase = await createClient();

  const [
    userSessions,
    athleteZones,
    coachingSuggestions,
    zoneTargetsMap,
    methodologies,
    pendingProposals,
    foto,
    aiPlanProposals,
    warmupSessionsRes,
    cooldownSessionsRes,
    athleteGoalEvents,
    planWarningsRes,
  ] = await Promise.all([
    fetchUserSessions(),
    getAthleteZones(periodization.athlete.id),
    getMicrocycleSuggestions(periodization.id),
    periodization.methodology_id
      ? fetchMicrocycleZoneTargets(allMicrocycleIds)
      : Promise.resolve(new Map<string, { zone_code: string; target_pct: number; is_manual_override: boolean }[]>()),
    fetchMethodologies(),
    fetchPendingProposalsByPeriodization(periodization.id),
    fetchPeriodizationFoto(periodization.id),
    fetchAiPlanProposalsByPeriodization(periodization.id),
    supabase
      .from("workout_sessions")
      .select("id, name, total_duration_estimate_s, disciplines(code)")
      .eq("piece_kind", "warmup")
      .order("name"),
    supabase
      .from("workout_sessions")
      .select("id, name, total_duration_estimate_s, disciplines(code)")
      .eq("piece_kind", "cooldown")
      .order("name"),
    fetchGoalEventsByAthlete(supabase, periodization.athlete.id),
    supabase
      .from("plan_warnings")
      .select("code, message")
      .eq("periodization_id", periodization.id)
      .order("created_at"),
  ]);

  // Avisos de honestidad del motor (ventana insuficiente, datos asumidos…).
  const planWarnings = ((planWarningsRes.data ?? []) as Array<{ code: string; message: string }>);

  // The goal event linked to this specific periodization (priority A)
  const linkedGoalEvent = athleteGoalEvents.find(
    (e) => e.periodization_id === id,
  ) ?? null;

  type WcRow = {
    id: string;
    name: string;
    total_duration_estimate_s: number | null;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  function mapWcOption(row: WcRow) {
    const disc = Array.isArray(row.disciplines)
      ? (row.disciplines[0] ?? null)
      : row.disciplines;
    return {
      id: row.id,
      name: row.name,
      discipline_code: disc?.code ?? "",
      total_duration_estimate_s: row.total_duration_estimate_s,
    };
  }
  const warmupOptions = ((warmupSessionsRes.data ?? []) as WcRow[]).map(mapWcOption);
  const cooldownOptions = ((cooldownSessionsRes.data ?? []) as WcRow[]).map(mapWcOption);

  const activeMethodology = periodization.methodology_id
    ? methodologies.find((m) => m.id === periodization.methodology_id) ?? null
    : null;

  // Compute session-type counts (physiological tags) per microcycle for the
  // compliance panel stats line. Only fetched when a methodology is active.
  const sessionTypeCountsByMicrocycle = new Map<string, SessionTypeCount[]>();
  if (periodization.methodology_id) {
    // Collect all unique block_ids across all microcycles.
    const allBlockIds = new Set<number>();
    for (const meso of periodization.mesocycles) {
      for (const mc of meso.microcycles) {
        for (const a of mc.assignments) {
          if (a.workout?.block?.id) allBlockIds.add(a.workout.block.id);
          if (a.session) {
            for (const seg of a.session.segments) {
              if (seg.workout?.block?.id) allBlockIds.add(seg.workout.block.id);
            }
          }
        }
      }
    }

    if (allBlockIds.size > 0) {
      // Batch-fetch physiological tags for those blocks.
      interface PhysioTagRow {
        block_id: number;
        workout_tags: { code: string; label: string; dimension: string } | null;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const supabaseForTags = await createClient() as any;
      const { data: tagData } = await supabaseForTags
        .from("workout_tag_assignments")
        .select("block_id, workout_tags(code, label, dimension)")
        .in("block_id", [...allBlockIds])
        .eq("workout_tags.dimension", "fisiologico");

      // Build a map: block_id → physiological tag codes
      const physioTagByBlock = new Map<number, { code: string; label: string }[]>();
      for (const row of (tagData ?? []) as PhysioTagRow[]) {
        if (!row.workout_tags || row.workout_tags.dimension !== "fisiologico") continue;
        const arr = physioTagByBlock.get(row.block_id) ?? [];
        arr.push({ code: row.workout_tags.code, label: row.workout_tags.label });
        physioTagByBlock.set(row.block_id, arr);
      }

      // Aggregate per-microcycle.
      for (const meso of periodization.mesocycles) {
        for (const mc of meso.microcycles) {
          const counts = new Map<string, { label: string; count: number }>();
          for (const a of mc.assignments) {
            const blockIds: number[] = [];
            if (a.workout?.block?.id) blockIds.push(a.workout.block.id);
            if (a.session) {
              for (const seg of a.session.segments) {
                if (seg.workout?.block?.id) blockIds.push(seg.workout.block.id);
              }
            }
            for (const bid of blockIds) {
              const tags = physioTagByBlock.get(bid) ?? [];
              for (const t of tags) {
                const entry = counts.get(t.code) ?? { label: t.label, count: 0 };
                entry.count += 1;
                counts.set(t.code, entry);
              }
            }
          }
          if (counts.size > 0) {
            sessionTypeCountsByMicrocycle.set(mc.id, [
              ...counts.entries(),
            ].map(([code, v]) => ({ tagCode: code, tagLabel: v.label, count: v.count }))
              .sort((a, b) => b.count - a.count));
          }
        }
      }
    }
  }

  const currentMeso = getCurrentPhase(periodization);

  // Current microcycle: the one whose week_start falls on or before today
  // within the current meso. Falls back to the first microcycle if none found.
  const currentMicrocycle = currentMeso
    ? (currentMeso.microcycles.find(
        (mc) =>
          mc.week_start <= today &&
          new Date(mc.week_start).getTime() + 7 * 86_400_000 > new Date(today).getTime(),
      ) ?? currentMeso.microcycles[0] ?? null)
    : null;

  // Microciclo activo para el copiloto de planificación:
  // 1. El microciclo cuya semana (week_start, week_start+7d) incluye hoy.
  // 2. Si ninguno es activo (periodización futura o ya pasada), el más próximo al futuro.
  // MicrocycleRow solo tiene week_start (sin week_end); derivamos el fin como +7 días.
  const allMicrocycles = periodization.mesocycles.flatMap((m) => m.microcycles);
  const activeMicrocycle =
    allMicrocycles.find(
      (mc) =>
        mc.week_start <= today &&
        new Date(mc.week_start).getTime() + 7 * 86_400_000 >
          new Date(today).getTime(),
    ) ??
    allMicrocycles
      .filter((mc) => mc.week_start >= today)
      .sort((a, b) => a.week_start.localeCompare(b.week_start))[0];

  // F3 (docs/specs/review-interactiva-entrenador.md): rango de fechas legible
  // del microciclo activo, para los starters del copiloto de planificación.
  // `undefined` si el plan no tiene microciclos — el empty state cae a "esta
  // semana" en ese caso, en vez de mostrar una fecha stale.
  const activeWeekRangeLabel = activeMicrocycle
    ? `${formatShortDate(activeMicrocycle.week_start)} al ${formatShortDate(
        formatDate(addDays(parseDate(activeMicrocycle.week_start), 6)),
      )}`
    : undefined;

  // Hallazgo #6 (Review 2.0): estado temporal del plan (activo / terminado /
  // aún no empezado) para los starters del copiloto y su CONTEXTO DE
  // PLANIFICACIÓN. En un plan terminado, "¿Cómo va la semana?" era una
  // pregunta condenada a fallar.
  const planState = planTemporalState(
    { start_date: periodization.start_date, end_date: periodization.end_date },
    today,
  );

  // Conversación del copiloto de planificación (creada si no existe).
  const { conversationId: copilotConversationId, initialMessages: copilotMessages } =
    await getOrCreatePlanningConversation(id);

  const athleteName =
    `${periodization.athlete.first_name} ${periodization.athlete.last_name}`.trim();

  // Individualización del calendario por día: nivel representativo (media de los
  // niveles por disciplina del atleta) + días entrenables reales, en vez de los
  // valores por defecto (N6 / 7 días). Ver PlanDayCalendar.
  const athleteLevelValues = Object.values(periodization.athlete.levels ?? {});
  const representativeLevelN =
    athleteLevelValues.length > 0
      ? Math.round(athleteLevelValues.reduce((a, b) => a + b, 0) / athleteLevelValues.length)
      : undefined;
  const athleteAvailableDays = periodization.athlete.available_days ?? undefined;

  // P0-2 (auditoría interfaz entrenador): "Foto → Calendario por día" pintaba
  // SOLO una simulación cliente y nunca leía `workout_assignments`, así que
  // divergía de la pestaña "Calendario" real tras editar la foto, mover una
  // asignación o cambiar los días entrenables. Reusamos aquí las MISMAS
  // asignaciones ya cargadas por `fetchPeriodizationById` (idéntica fuente que
  // `MicrocycleGrid`/`DayCell`), agrupadas por microciclo, para que
  // `PlanDayCalendar` pinte la realidad y solo simule semanas sin asignar aún.
  const assignmentsByMicrocycle: Record<string, AssignmentRow[]> = {};
  for (const m of periodization.mesocycles) {
    for (const mc of m.microcycles) {
      assignmentsByMicrocycle[mc.id] = mc.assignments;
    }
  }

  // Obj6 (docs/specs/gaps-ui-objetivos.md) / F3 de planificacion-3-capas:
  // conteo de entrenos GENERADOS (adaptados de zona adyacente) pendientes de
  // validar, para el badge de la pestaña "Por validar".
  const pendingValidationCount = countGeneratedPending(
    periodization.mesocycles,
  );

  // Review 2.0 (FIX A): gate de la pestaña "Cumplimiento" — ver
  // lib/methodologies/compliance-gate.ts para el porqué (el gate viejo,
  // `mesocycles.length > 0 && methodology_id`, bloqueaba con un mensaje
  // genérico incluso cuando el plan ya tenía metodología + mesociclos
  // reales, y no distinguía "falta metodología" de "el macro/meso del
  // wizard está pendiente de aceptar"). Reusa `allMicrocycles` (ya
  // calculado arriba para `activeMicrocycle`).
  const complianceGate = resolveComplianceGate({
    hasMethodology: !!periodization.methodology_id,
    hasMicrocycles: allMicrocycles.length > 0,
    hasPendingMacroProposal: aiPlanProposals.some(
      (p) => p.mode === "macro" && p.coach_decision === "pending",
    ),
    hasPendingMesoProposal: aiPlanProposals.some(
      (p) => p.mode === "meso" && p.coach_decision === "pending",
    ),
  });

  return (
    <PlanningPageShell
      copilotPanel={
        <PlanningCopilotPanel
          conversationId={copilotConversationId}
          initialMessages={copilotMessages}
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
      {/* Migaja del header: nombre legible del plan en vez del uuid crudo de
          la URL (Hallazgo P1 Review 2.0). */}
      <SetBreadcrumbLabel label={periodization.name} />

      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/periodization" />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver a periodizaciones
        </Button>
      </div>

      {/* 1. Header */}
      <div className="sticky top-[var(--header-height,56px)] z-30 -mx-6 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-6 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex min-w-0 items-center gap-3">
          <AthleteAvatar
            firstName={periodization.athlete.first_name}
            lastName={periodization.athlete.last_name}
            size="md"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">
                {periodization.name}
              </h1>
              {linkedGoalEvent ? (
                <Badge variant="secondary" className="shrink-0">
                  {linkedGoalEvent.priority} — {linkedGoalEvent.distance ?? linkedGoalEvent.sport ?? "Evento"}
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Link
                href={`/athletes/${periodization.athlete.id}`}
                className="inline-flex items-center gap-1 hover:text-foreground"
              >
                <User className="size-3" aria-hidden="true" />
                {periodization.athlete.first_name}{" "}
                {periodization.athlete.last_name}
              </Link>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CalendarRange className="size-3" aria-hidden="true" />
                {formatLongDate(periodization.start_date)} —{" "}
                {formatLongDate(periodization.end_date)}
              </span>
              {linkedGoalEvent ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Target className="size-3" aria-hidden="true" />
                    {linkedGoalEvent.name}: {formatLongDate(linkedGoalEvent.event_date)}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {currentMeso && currentMicrocycle && (
            <AiPlanTrigger
              microcycleId={currentMicrocycle.id}
              methodologyId={periodization.methodology_id}
              assignmentsCount={currentMicrocycle.assignments.length}
            />
          )}
          <ZwoExportButton
            type="periodization"
            periodizationId={periodization.id}
            label="Exportar plan (.zwo)"
          />
          <CsvExportButton
            type="periodization"
            periodizationId={periodization.id}
            label="Exportar plan (CSV)"
          />
          <EditPeriodizationDialog
            id={periodization.id}
            athleteId={periodization.athlete.id}
            defaultValues={{
              name: periodization.name,
              start_date: periodization.start_date,
              end_date: periodization.end_date,
              target_event: null,
              notes: periodization.notes,
              event_type: null,
              event_date: null,
              methodology_id: periodization.methodology_id,
            }}
            linkedGoalEvent={linkedGoalEvent}
            methodologies={methodologies}
          />
        </div>
      </div>

      {/* Paso "Objetivos de los bloques" (G7 Fase 1, docs/specs/intencion-mesociclo/plan.md):
          entrada PERMANENTE para planes ya creados (el flujo de creación ya
          redirige aquí primero). Junto a los tabs, no dentro de ellos. */}
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2">
        <Target className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground">
          Objetivos de los bloques
        </span>
        <span className="text-xs text-muted-foreground">
          Fija el modo y la intención de cada mesociclo antes de la foto.
        </span>
        <Button
          variant="outline"
          size="sm"
          render={<Link href={`/periodization/${periodization.id}/objetivos`} />}
          className="ml-auto"
        >
          Abrir
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>

      {/* Contenido principal en pestañas: Resumen, Foto, Calendario, Cumplimiento */}
      <PeriodizationDetailTabs
        resumen={
          <>
            {/* Methodology hero (CTA if null, badge if set) */}
            <PeriodizationEditTrigger
              id={periodization.id}
              athleteId={periodization.athlete.id}
              defaultValues={{
                name: periodization.name,
                start_date: periodization.start_date,
                end_date: periodization.end_date,
                target_event: null,
                notes: periodization.notes,
                event_type: null,
                event_date: null,
                methodology_id: periodization.methodology_id,
              }}
              linkedGoalEvent={linkedGoalEvent}
              methodologies={methodologies}
              activeMethodologyName={activeMethodology?.name ?? null}
            />

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <KpiCard
                label="Semana"
                value={`${currentWeekIdx} / ${totalWeeks}`}
                mono
              />
              <KpiCard
                label="Días restantes"
                value={daysRemaining.toLocaleString("es-ES")}
                mono
              />
              <KpiCard
                label="Completado"
                value={`${completionPct}%`}
                mono
              />
              <KpiCard
                label="Fase actual"
                value={currentMeso?.phase.name ?? "—"}
                accentColor={currentMeso?.phase.color_hex}
              />
            </div>
          </>
        }
        foto={
          foto ? (
            <section
              aria-labelledby="foto-heading"
              className="flex flex-col gap-2"
            >
              <h2
                id="foto-heading"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                📊 Foto del plan
              </h2>
              <PlanWarnings warnings={planWarnings} />
              <PeriodizationFotoView data={foto} />
              <section
                aria-labelledby="cal-dia-heading"
                className="mt-4 flex flex-col gap-2"
              >
                <h2
                  id="cal-dia-heading"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  📅 Calendario por día
                </h2>
                <PlanDayCalendar
                  foto={foto}
                  availableDays={athleteAvailableDays}
                  levelN={representativeLevelN}
                  assignmentsByMicrocycle={assignmentsByMicrocycle}
                />
              </section>
            </section>
          ) : (
            <p className="text-sm text-muted-foreground">
              Aún no hay foto. Usa Rellenar foto.
            </p>
          )
        }
        calendario={
          <>
            {/* Wizard de fases IA (macro, meso, micro) — siempre visible */}
            <section
              aria-labelledby="ai-phase-wizard-heading"
              className="rounded-md border border-border bg-card p-4"
            >
              <AiPhaseWizard
                periodizationId={periodization.id}
                athleteId={periodization.athlete.id}
                mesocycleId={currentMeso?.id ?? null}
                microcycleId={currentMicrocycle?.id ?? null}
                proposals={aiPlanProposals}
              />
            </section>

            {periodization.mesocycles.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Esta periodización no tiene mesociclos todavía.
                  </p>
                  <div className="flex flex-col gap-2 text-xs text-muted-foreground">
                    <p>
                      <span className="font-medium text-foreground">
                        Opción 1:
                      </span>{" "}
                      Usa el wizard{" "}
                      <span className="font-medium">Plan IA — fases</span> de
                      arriba para generar el macrociclo automáticamente.
                    </p>
                    <p>
                      <span className="font-medium text-foreground">
                        Opción 2:
                      </span>{" "}
                      Usa el botón{" "}
                      <span className="font-medium">Editar</span> (esquina
                      superior derecha) para definir la estructura manualmente.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Sugerencias de entrenamiento (subidas sobre el timeline) */}
                <CoachingSuggestionsPanel microcycles={coachingSuggestions} />

                {/* Propuestas de IA pendientes (generate-week output) */}
                <PeriodizationProposalsPanel proposals={pendingProposals} />

                {/* Timeline con panel workouts colapsable */}
                <PeriodizationTimeline
                  periodizationId={periodization.id}
                  mesocycles={periodization.mesocycles}
                  periodizationStart={periodization.start_date}
                  periodizationEnd={periodization.end_date}
                  athleteLevels={periodization.athlete.levels}
                  athleteWeeklyHoursTarget={
                    periodization.athlete.weekly_hours_target
                  }
                  userSessions={userSessions}
                  athleteZones={athleteZones}
                  methodologyId={periodization.methodology_id}
                  warmupOptions={warmupOptions}
                  cooldownOptions={cooldownOptions}
                />

                {/* Totales del plan */}
                <p className="text-[11px] text-muted-foreground">
                  Total{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {totalDays}
                  </span>{" "}
                  días ·{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {totalAssignments}
                  </span>{" "}
                  asignaciones planificadas
                </p>
              </>
            )}
          </>
        }
        porValidar={
          <ValidationQueuePanel
            mesocycles={periodization.mesocycles}
            periodizationId={periodization.id}
            athleteLevels={periodization.athlete.levels}
            warmupOptions={warmupOptions}
            cooldownOptions={cooldownOptions}
          />
        }
        porValidarCount={pendingValidationCount}
        cumplimiento={
          complianceGate.showPanels ? (
            <section aria-labelledby="compliance-heading">
              <h2
                id="compliance-heading"
                className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Cumplimiento de zonas por metodología
              </h2>
              <div className="flex flex-col gap-3">
                {periodization.mesocycles.flatMap((meso) =>
                  meso.microcycles.map((mc, idx) => {
                    const targets = zoneTargetsMap.get(mc.id) ?? [];
                    const compliance = computeMicrocycleCompliance(
                      mc.id,
                      targets,
                      mc.assignments.map((a) => ({
                        workout: a.workout
                          ? {
                              workout_blocks: a.workout.block
                                ? {
                                    target_duration_seconds:
                                      a.workout.block.target_duration_seconds,
                                    zones: a.workout.block.zone_code
                                      ? { code: a.workout.block.zone_code }
                                      : null,
                                  }
                                : null,
                            }
                          : null,
                        session: a.session
                          ? {
                              session_segments: a.session.segments.map(
                                (seg) => ({
                                  workouts: seg.workout
                                    ? {
                                        workout_blocks: seg.workout.block
                                          ? {
                                              target_duration_seconds:
                                                seg.workout.block
                                                  .target_duration_seconds,
                                              zones: seg.workout.block.zone_code
                                                ? {
                                                    code: seg.workout.block
                                                      .zone_code,
                                                  }
                                                : null,
                                            }
                                          : null,
                                      }
                                    : null,
                                }),
                              ),
                            }
                          : null,
                      })),
                    );
                    const label = `${meso.phase.name} — Sem. ${formatShortDate(mc.week_start)} (${idx + 1}/${meso.microcycles.length})`;
                    return (
                      <MethodologyCompliancePanel
                        key={mc.id}
                        microcycleId={mc.id}
                        microcycleLabel={label}
                        compliance={compliance}
                        sessionTypeCounts={sessionTypeCountsByMicrocycle.get(
                          mc.id,
                        )}
                      />
                    );
                  }),
                )}
              </div>
            </section>
          ) : (
            <p className="text-sm text-muted-foreground">
              {complianceGate.message}
            </p>
          )
        }
      />

      <PeriodizationVoiceFab
        periodizationId={periodization.id}
        athleteId={periodization.athlete.id}
        athleteName={`${periodization.athlete.first_name} ${periodization.athlete.last_name}`.trim()}
        athleteZones={athleteZones}
        currentWeekStart={(() => {
          // Lunes ISO de hoy si cae dentro de la periodización, si no el
          // primer microciclo del periodo (o el último si ya pasó).
          if (todayMs >= startMs && todayMs <= endMs) {
            return formatDate(getISOWeekStart(parseDate(today)));
          }
          if (todayMs < startMs) {
            return formatDate(getISOWeekStart(parseDate(periodization.start_date)));
          }
          return formatDate(getISOWeekStart(parseDate(periodization.end_date)));
        })()}
      />
    </div>
    </PlanningPageShell>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  mono?: boolean;
  accentColor?: string;
}

function KpiCard({ label, value, mono, accentColor }: KpiCardProps) {
  return (
    <div
      className="flex flex-col gap-1 rounded-md border border-border bg-card p-3"
      style={
        accentColor
          ? { borderColor: `${accentColor}55` }
          : undefined
      }
    >
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span
        className={
          mono
            ? "font-mono text-xl tabular-nums text-foreground"
            : "text-xl font-semibold"
        }
        style={accentColor ? { color: accentColor } : undefined}
      >
        {value}
      </span>
    </div>
  );
}
