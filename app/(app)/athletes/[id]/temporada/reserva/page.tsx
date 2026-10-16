import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { seccionesEncendidas, type SeccionDeReservaDelPlan } from "@/lib/periodization/reserva-del-plan";
import { rutaDelPlan } from "@/lib/periodization/ruta-del-plan";
import {
  fetchCoachAthletes,
  fetchPeriodizationById,
  fetchTrainingPhases,
  type PeriodizationDetail,
} from "@/lib/periodization/queries";
import { cargarContextoDeSemana } from "@/lib/periodization/contexto-de-semana-queries";
import { fetchCoachAGoalEvents } from "@/lib/periodization/goal-events-queries";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import { fetchMethodologies } from "@/lib/methodologies/queries";
import { getMicrocycleSuggestions } from "@/lib/coaching/analysis-queries";
import type { BlockDisciplineIntent } from "@/lib/periodization/discipline-intent";
import {
  fetchBlockDisciplineIntents,
  fetchMesocyclesForModePicker,
  type MesocycleModeOption,
} from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { fetchDayPreferences } from "@/app/(app)/periodization/[id]/day-preferences-actions";
import {
  listMyPlanTemplates,
  planTemplatesFeatureAvailable,
} from "@/app/(app)/periodization/template-actions";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BlockObjectiveEditor } from "@/components/periodization/block-objective-editor";
import { WeeklyPatternGrid } from "@/components/periodization/weekly-pattern-grid";
import { ComposeMesocycleTrigger } from "@/components/periodization/compose-mesocycle-trigger";
import { PeriodObjectivePending } from "@/components/periodization/period-objective-pending";
import { CoachDialsPanel } from "@/components/periodization/coach-dials-panel";
import { SeasonBriefCard } from "@/components/periodization/season-brief-card";
import { ValidationQueuePanel } from "@/components/periodization/validation-queue-panel";
import { FotoFillToolbar } from "@/components/periodization/periodization-foto";
import { GenerateMesoWeeksButton } from "@/components/periodization/generate-meso-weeks-button";
import { CoachingSuggestionsPanel } from "@/components/periodization/coaching-suggestions";
import { ClonePeriodizationDialog } from "@/components/periodization/clone-periodization-dialog";
import { PlanTemplateSaveDialog } from "@/components/periodization/plan-template-save-dialog";
import { PlanTemplateSection } from "@/components/periodization/plan-template-section";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/athletes/[id]/temporada/reserva?plan=<id>` — LAS FUNCIONES EN RESERVA de
 * un plan que el entrenador ha vuelto a encender (Ajustes › En reserva,
 * lib/ajustes/funciones-en-reserva.ts), una sección por función y SOLO las
 * encendidas; se llega por el menú «Más» de la temporada del atleta, que
 * enlaza a cada sección (`#<clave>`, lib/periodization/reserva-del-plan.ts).
 * Sin ninguna encendida, vuelve a la temporada.
 *
 * Son las piezas de la pantalla del plan (`/periodization/[id]`, retirada el
 * 15-oct-2026) que eran FUNCIONES y no vistas: objetivos de los bloques (con
 * el patrón semanal y «¿Te falta un bloque?»), individualización, «Cuéntame la
 * temporada», «Por validar», el motor de la Foto (Rellenar / Regenerar /
 * ajustes), generar semanas con IA, los avisos por semana, plantillas y
 * clonar. Cada sección lee SOLO si está encendida.
 *
 * Ojo: varias ESCRIBEN bloques y semanas por su cuenta (componer un bloque, el
 * motor de la Foto, los modos), al margen del mapa —que es el editor del día a
 * día—. Por eso están en reserva y apagadas por defecto.
 */
export default async function ReservaDelPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { plan: planId } = await searchParams;
  if (!UUID.test(id) || !planId || !UUID.test(planId)) notFound();

  const supabase = await createClient();
  const [planRes, reserva] = await Promise.all([
    supabase.from("periodizations").select("id, name, athlete_id, methodology_id").eq("id", planId).maybeSingle(),
    leerFuncionesEnReserva(),
  ]);
  const plan = planRes.data as { id: string; name: string; athlete_id: string | null; methodology_id: string | null } | null;
  if (planRes.error) {
    return (
      <div className="mx-auto w-full max-w-screen-2xl px-4 py-4 sm:px-6">
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el plan</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar.</p>
        </div>
      </div>
    );
  }
  if (!plan || plan.athlete_id !== id) notFound();

  const volver = rutaDelPlan({ id: plan.id, athleteId: id });
  const secciones = seccionesEncendidas(reserva.visibles);
  if (secciones.length === 0) redirect(volver);
  const on = (s: SeccionDeReservaDelPlan) => secciones.includes(s);
  const objetivosDePeriodo = esVisible(reserva, "objetivos_periodo");

  // Cada lectura, solo si su sección está encendida.
  const necesitaPlanEntero = on("por_validar") || on("generar_semanas_ia");
  const [
    detalle,
    mesocycles,
    intents,
    inversa,
    preferencias,
    sugerencias,
    atletas,
    deprueba,
    plantillas,
    plantillasDisponibles,
    eventosA,
    fases,
    metodologias,
  ] = await Promise.all([
    necesitaPlanEntero ? fetchPeriodizationById(plan.id) : Promise.resolve(null),
    on("objetivos_bloques") ? fetchMesocyclesForModePicker(plan.id) : Promise.resolve([] as MesocycleModeOption[]),
    on("objetivos_bloques") ? fetchBlockDisciplineIntents(plan.id) : Promise.resolve({} as Record<string, BlockDisciplineIntent[]>),
    on("objetivos_bloques") || on("cuentame_temporada") ? fetchPeriodizationInverse(plan.id) : Promise.resolve(false),
    on("objetivos_bloques") ? fetchDayPreferences(plan.id) : Promise.resolve([]),
    on("avisos_por_semana") ? getMicrocycleSuggestions(plan.id) : Promise.resolve([]),
    on("clonar_plan") || on("plantillas") ? fetchCoachAthletes() : Promise.resolve(null),
    on("clonar_plan") || on("plantillas") ? fetchTestAthleteIds(supabase, user.id) : Promise.resolve(new Set<string>()),
    on("plantillas") ? listMyPlanTemplates() : Promise.resolve(null),
    on("plantillas") ? planTemplatesFeatureAvailable() : Promise.resolve(false),
    on("plantillas") ? fetchCoachAGoalEvents(supabase) : Promise.resolve(null),
    on("plantillas") ? fetchTrainingPhases() : Promise.resolve([]),
    on("plantillas") ? fetchMethodologies() : Promise.resolve([]),
  ]);
  const contexto =
    on("por_validar") && detalle
      ? await cargarContextoDeSemana(detalle.id, id, detalle.mesocycles.flatMap((m) => m.microcycles))
      : null;
  const ultimoBloque = mesocycles.reduce<MesocycleModeOption | null>(
    (max, m) => (max == null || m.end_date > max.end_date ? m : max),
    null,
  );
  const idsDePrueba = Array.from(deprueba);

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" render={<Link href={volver} />} className="-ml-2 min-h-11">
          <ArrowLeft aria-hidden="true" />
          Temporada
        </Button>
      </div>
      <PageHeader className="mb-0" title={`${plan.name} · Más`} />

      {on("objetivos_bloques") ? (
        <Seccion clave="objetivos_bloques" titulo="Objetivos de los bloques">
          {!plan.methodology_id ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">Sin metodología: los modos no se aplican</p>
          ) : null}
          {objetivosDePeriodo ? <PeriodObjectivePending periodizationId={plan.id} /> : null}
          <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Patrón semanal</h3>
            <WeeklyPatternGrid periodizationId={plan.id} initialPreferences={preferencias} />
          </div>
          <BlockObjectiveEditor
            key={huellaDeBloques(mesocycles, intents)}
            periodizationId={plan.id}
            mesocycles={mesocycles}
            disciplineIntents={intents}
            inverseActive={inversa}
            rutaDeLaFoto={rutaDelPlan({ id: plan.id, athleteId: id }, { vista: "foto" })}
          />
          {ultimoBloque ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">¿Te falta un bloque?</h3>
              <div>
                <ComposeMesocycleTrigger
                  periodizationId={plan.id}
                  phaseCode={ultimoBloque.phase_code ?? null}
                  phaseName={ultimoBloque.phase_name}
                  modoDeReferencia={ultimoBloque.coach_block_mode}
                  finDelPlan={ultimoBloque.end_date}
                />
              </div>
            </div>
          ) : null}
        </Seccion>
      ) : null}

      {on("individualizacion") ? (
        <Seccion clave="individualizacion" titulo="Individualización">
          <div className="rounded-lg border border-border bg-card">
            <CoachDialsPanel periodizationId={plan.id} mostrarObjetivos={objetivosDePeriodo} />
          </div>
        </Seccion>
      ) : null}

      {on("cuentame_temporada") ? (
        <Seccion clave="cuentame_temporada" titulo="Cuéntame la temporada">
          <SeasonBriefCard periodizationId={plan.id} inverseActive={inversa} />
        </Seccion>
      ) : null}

      {on("por_validar") ? (
        <Seccion clave="por_validar" titulo="Por validar">
          {detalle ? (
            <ValidationQueuePanel
              mesocycles={detalle.mesocycles}
              periodizationId={plan.id}
              athleteLevels={detalle.athlete.levels}
              warmupOptions={contexto?.warmupOptions}
              cooldownOptions={contexto?.cooldownOptions}
              escaleras={contexto?.escalerasRes.escaleras}
            />
          ) : (
            <SinLeer />
          )}
        </Seccion>
      ) : null}

      {on("motor_foto") ? (
        <Seccion clave="motor_foto" titulo="Motor de la Foto">
          <FotoFillToolbar periodizationId={plan.id} />
        </Seccion>
      ) : null}

      {on("generar_semanas_ia") ? (
        <Seccion clave="generar_semanas_ia" titulo="Generar semanas con IA">
          {detalle ? <BloquesParaGenerar detalle={detalle} /> : <SinLeer />}
        </Seccion>
      ) : null}

      {on("avisos_por_semana") ? (
        <Seccion clave="avisos_por_semana" titulo="Avisos por semana">
          <CoachingSuggestionsPanel microcycles={sugerencias} />
        </Seccion>
      ) : null}

      {on("plantillas") ? (
        <Seccion clave="plantillas" titulo="Plantillas de plan">
          {plantillasDisponibles ? (
            <div>
              <PlanTemplateSaveDialog periodizationId={plan.id} planName={plan.name} />
            </div>
          ) : null}
          {plantillas !== null ? (
            <PlanTemplateSection
              templates={plantillas}
              athletes={atletas?.rows ?? []}
              testAthleteIds={idsDePrueba}
              aEvents={eventosA?.events ?? []}
              trainingPhases={fases}
              methodologies={metodologias}
            />
          ) : null}
        </Seccion>
      ) : null}

      {on("clonar_plan") ? (
        <Seccion clave="clonar_plan" titulo="Clonar a otro atleta">
          <div>
            <ClonePeriodizationDialog
              sourcePeriodizationId={plan.id}
              sourcePeriodizationName={plan.name}
              sourceAthleteId={id}
              athletes={atletas?.rows ?? []}
              testAthleteIds={idsDePrueba}
            />
          </div>
        </Seccion>
      ) : null}
    </div>
  );
}

function Seccion({ clave, titulo, children }: { clave: SeccionDeReservaDelPlan; titulo: string; children: ReactNode }) {
  return (
    <section id={clave} aria-labelledby={`${clave}-titulo`} className="flex scroll-mt-20 flex-col gap-3">
      <h2 id={`${clave}-titulo`} className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function SinLeer() {
  return (
    <p role="alert" className="text-sm text-destructive">
      No se pudo leer el plan. Recarga la página para reintentar.
    </p>
  );
}

/** «Generar semanas con IA»: el botón de cada bloque (antes, en su cabecera de la vista de semanas). */
function BloquesParaGenerar({ detalle }: { detalle: PeriodizationDetail }) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
      {detalle.mesocycles.map((m) => (
        <li key={m.id} className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-2">
          <span className="text-sm font-medium text-foreground">{m.phase.name}</span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {m.start_date} → {m.end_date}
          </span>
          <span className="ml-auto">
            <GenerateMesoWeeksButton
              weeks={m.microcycles.map((mc) => ({ id: mc.id, week_start: mc.week_start, assignmentsCount: mc.assignments.length }))}
              methodologyId={detalle.methodology_id}
              mesoLabel={`${m.phase.name} · ${m.start_date} → ${m.end_date}`}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Huella de lo GUARDADO que siembra el borrador de <BlockObjectiveEditor>: al
 * aceptar «Cuéntame la temporada» (que guarda y refresca), el editor se
 * remonta desde lo nuevo; con los mismos datos no se remonta.
 */
function huellaDeBloques(mesocycles: MesocycleModeOption[], intents: Record<string, BlockDisciplineIntent[]>): string {
  return JSON.stringify(
    mesocycles.map((m) => [
      m.id,
      m.coach_block_mode,
      m.coach_limiter_discipline,
      m.coach_block_objective,
      (intents[m.id] ?? []).map((d) => [d.disciplineCode, d.qualityEmphasis, d.qualityBand, d.intentText]),
    ]),
  );
}
