import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarRange, ChevronDown, Sliders, Target, User } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import {
  fetchCoachAthletes,
  fetchPeriodizationById,
  fetchPendingProposalsByPeriodization,
  fetchTrainingPhases,
  fetchUserSessions,
  getCurrentPhase,
} from "@/lib/periodization/queries";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  parseIncludeTestAthletes,
  type TestVisibilitySearchParams,
} from "@/lib/athletes/test-visibility";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  daysBetween,
  formatLongDate,
  formatShortDate,
  parseDate,
  todayIso,
} from "@/lib/periodization/utils";
import {
  estadoDeSemana,
  type EstadoDeSemana,
  type EstadoSemana,
} from "@/lib/periodization/plan-temporal-state";
import { resolverHorizonte } from "@/lib/periodization/doctrina-horizonte";
import { horizonteActivoDelPlan } from "@/lib/periodization/horizonte-del-plan";
import {
  resumenesPrevistosPorMicrociclo,
  type ResumenSemanaPrevista,
} from "@/lib/periodization/resumen-semana-prevista";
import { HorizonteNota } from "@/components/periodization/estado-semana";
import { AvisoSemanasVacias } from "@/components/periodization/aviso-semanas-vacias";
import {
  ConmutadorDeVista,
  FotoConSemanaActiva,
} from "@/components/periodization/conmutador-de-vista";
import { fetchHechoPorAsignacion } from "@/lib/strava/coach-queries";
import {
  semanaActivaPorDefecto,
  semanasVaciasPorDelante,
} from "@/lib/periodization/vista-semanas";
import { getAthleteZones } from "@/lib/athletes/zones-queries";
import { getMicrocycleSuggestions } from "@/lib/coaching/analysis-queries";
import { PeriodizationTimeline } from "@/components/periodization/periodization-timeline";
import { leerVinculoDelPlanDelAtleta } from "@/lib/grupos/plan-del-grupo-queries";
import { VinculoDelGrupoAviso } from "@/components/grupos/plan-del-grupo/vinculo-en-el-plan";
import { CoachingSuggestionsPanel } from "@/components/periodization/coaching-suggestions";
import { EditPeriodizationDialog } from "@/components/periodization/edit-periodization-dialog";
import { ClonePeriodizationDialog } from "@/components/periodization/clone-periodization-dialog";
import { PlanTemplateSaveDialog } from "@/components/periodization/plan-template-save-dialog";
import { planTemplatesFeatureAvailable } from "@/app/(app)/periodization/template-actions";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { PeriodizationEditTrigger } from "@/components/periodization/periodization-edit-trigger";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { Badge } from "@/components/ui/badge";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { selectPlanLinkedEvent } from "@/lib/periodization/resolve-target-event";
import { fetchUnreadMapForPlan } from "@/lib/messages/queries";
import { fetchMethodologies, fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import {
  assignmentsToComplianceInput,
  computeMicrocycleCompliance,
} from "@/lib/methodologies/compliance";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { resolveComplianceGate } from "@/lib/methodologies/compliance-gate";
import { MethodologyCompliancePanel, type SessionTypeCount } from "@/components/periodization/methodology-compliance-panel";
import { PeriodizationProposalsPanel } from "@/components/periodization/periodization-proposals-panel";
import { FotoFillToolbar } from "@/components/periodization/periodization-foto";
import { AddMesocycleButton } from "@/components/periodization/mesocycle-structure-menu";
import { PlanDayCalendar } from "@/components/periodization/plan-day-calendar";
import { PlanWarnings } from "@/components/periodization/plan-warnings";
import { PeriodizationDataIssuesBanner } from "@/components/periodization/periodization-data-issues-banner";
import { PlanCockpitPanel, type CockpitMesocycle } from "@/components/periodization/plan-cockpit";
import { computePlanCockpit } from "@/lib/periodization/plan-cockpit";
import {
  ctlUnknownWarning,
  noLadderBlockWarning,
  replaceWarning,
  CTL_UNKNOWN_WARNING_CODE,
  NO_LADDER_WARNING_CODE,
} from "@/lib/periodization/plan-warnings";
import { fetchPeriodizationFoto } from "@/lib/periodization/fetch-foto";
import { createClient } from "@/lib/supabase/server";
import { CoachDialsPanel } from "@/components/periodization/coach-dials-panel";
import { PeriodizationDetailTabs } from "@/components/periodization/periodization-detail-tabs";
import { ValidationQueuePanel } from "@/components/periodization/validation-queue-panel";
import { countGeneratedPending } from "@/lib/periodization/validation-queue";
import { TrayectoriaDelPlanView } from "@/components/periodization/trayectoria-del-plan";
import { fetchEscalerasDeCeldas } from "@/lib/periodization/fetch-escaleras";
import {
  celdasDelPlan,
  construirTrayectoriaDelPlan,
  contarSesionesPorEstado,
} from "@/lib/periodization/trayectoria-escalera";

interface DetailPageProps {
  params: Promise<{ id: string }>;
  /** `?testAthletes=1` revela atletas-plantilla (`is_test`) en el selector de "Clonar a otro atleta" — mismo criterio que `/periodization`. */
  searchParams: Promise<TestVisibilitySearchParams>;
}

export default async function PeriodizationDetailPage({
  params,
  searchParams,
}: DetailPageProps) {
  const user = await requireUser();
  const { id } = await params;
  const includeTestAthletes = parseIncludeTestAthletes(await searchParams);

  const periodization = await fetchPeriodizationById(id);
  if (!periodization) {
    notFound();
  }

  const today = todayIso();
  const totalDays = daysBetween(
    parseDate(periodization.start_date),
    parseDate(periodization.end_date),
  );
  // Nº de asignaciones del plan (línea de totales de la pestaña Calendario).
  let totalAssignments = 0;
  for (const m of periodization.mesocycles) {
    for (const mc of m.microcycles) {
      totalAssignments += mc.assignments.length;
    }
  }

  // Workouts are no longer fetched server-side — the side panel and
  // add-assignment sheet lazy-load them from /api/library/workouts after the
  // page has rendered, eliminating the 4 × 60-row blocking queries.
  const allMicrocycleIds = periodization.mesocycles.flatMap((m) =>
    m.microcycles.map((mc) => mc.id),
  );
  const allAssignmentIds = periodization.mesocycles.flatMap((m) =>
    m.microcycles.flatMap((mc) => mc.assignments.map((a) => a.id)),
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
    warmupSessionsRes,
    cooldownSessionsRes,
    athleteGoalEvents,
    planWarningsRes,
    coachAthletes,
    testAthleteIds,
    trainingPhases,
    planTemplatesAvailable,
    unreadByAssignment,
    escalerasRes,
    hechoPorAsignacion,
    vinculoDelGrupo,
    funcionesEnReserva,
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
    // Mismo desajuste que en /library/blocks/[blockId]: tras el split de
    // 20260805190000 las piezas del histórico se guardan como `preparation` /
    // `activation`, y pedir solo `warmup` dejaba fuera las 46 sembradas.
    supabase
      .from("workout_sessions")
      .select("id, name, piece_kind, total_duration_estimate_s, disciplines(code)")
      .in("piece_kind", ["warmup", "preparation", "activation"])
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
    // Para el diálogo "Clonar a otro atleta" (ClonePeriodizationDialog) — mismo
    // listado + criterio de ocultación de plantillas que /periodization.
    fetchCoachAthletes(),
    fetchTestAthleteIds(supabase, user.id),
    // Catálogo de fases para la edición estructural de mesociclos (menú "⋯" +
    // "Añadir mesociclo" en el timeline). Cacheado con React.cache — la misma
    // request ya lo resuelve dentro de fetchPeriodizationById, así que no
    // añade round-trip real.
    fetchTrainingPhases(),
    // L1 plantillas: sonda de despliegue. `false` (42P01, migración sin
    // aplicar) → el botón "Guardar como plantilla" no se pinta (fail-soft).
    planTemplatesFeatureAvailable(),
    // Mensajes del atleta sin leer, agrupados por asignación: UNA query sobre
    // el índice parcial `cam_unread_idx` para todo el plan (F0 de
    // docs/specs/comunicacion-coach-atleta/spec.md). Con la migración sin
    // aplicar devuelve `{}` y el calendario se pinta igual que siempre.
    fetchUnreadMapForPlan(supabase, periodization.athlete.id),
    // LAS ESCALERAS de todas las celdas que el plan referencia: UNA lectura por
    // plan (troceada en lotes paralelos por el tope de 1.000 filas de
    // PostgREST), nunca una por sesión. Alimenta las dos vistas de progresión:
    // el peldaño de cada entreno en el sheet y la trayectoria de la pestaña.
    fetchEscalerasDeCeldas(celdasDelPlan(periodization.mesocycles)),
    // LO HECHO de cada sesión (actividad de Strava emparejada) para la vista
    // de semanas: una lectura por tramos, nunca lanza.
    fetchHechoPorAsignacion(supabase, periodization.athlete.id, allAssignmentIds),
    // PLAN DEL GRUPO: qué sesiones vienen del plan de su grupo, cuáles cambió
    // él (con lo que tenía el grupo), lápidas, conflictos y lo que revisar.
    // Fail-soft: sin la migración o sin grupo, el plan se pinta como siempre.
    leerVinculoDelPlanDelAtleta(supabase, periodization.id),
    // FUNCIONES EN RESERVA (Ajustes › En reserva): plantillas, generar semanas
    // con IA, objetivos por periodo y la fila «Test» de la Foto salen de la
    // vista salvo que él las vuelva a encender. Sin la columna, todo oculto.
    leerFuncionesEnReserva(),
  ]);

  // LA TRAYECTORIA del plan: la escalera de cada celda con el peldaño que le
  // toca cada semana. Puro sobre lo que ya está cargado (mesociclos +
  // escaleras), sin una sola consulta extra.
  const { escaleras, incompleta: escalerasIncompletas } = escalerasRes;
  const trayectoria = construirTrayectoriaDelPlan({
    mesocycles: periodization.mesocycles,
    escaleras,
  });
  // Badge de la pestaña: SOLO las celdas de Z3+ con un único peldaño. Las de
  // Z1/Z2 no cuentan — no llevan escalera por diseño (doctrina-escalera.md
  // §2.9) y meterlas aquí convertiría el badge en ruido permanente.
  const progresionesAvisoCount =
    trayectoria.celdas.filter((c) => c.estado === "plana_por_carencia").length +
    trayectoria.sinCelda.length;

  // Avisos de honestidad del motor (ventana insuficiente, datos asumidos…).
  let planWarnings = ((planWarningsRes.data ?? []) as Array<{ code: string; message: string }>);

  // CTL de partida ausente: la foto deja vacías las filas de TSB y rampa (ver
  // `resolveStartCtl` en lib/periodization/coach-metrics.ts). El aviso se
  // PERSISTE al generar la foto, pero MANDA el derivado de aquí — que se
  // calcula del `current_ctl` que la foto ya trae, o sea del estado de HOY.
  //
  // Antes se respetaba el persistido y eso lo convertía en una foto congelada
  // de la generación: el plan auditado seguía mandando a «conectar Strava» y a
  // «introducir el CTL a mano en su ficha» —dos salidas que no existen— aunque
  // el texto del aviso ya estuviera arreglado en el código. Y al revés es peor:
  // un atleta que YA tiene CTL seguiría leyendo «CTL de partida desconocido»
  // hasta que alguien regenerase el plan. Derivar y sustituir arregla los dos
  // sentidos sin tocar la base.
  const derivedCtlWarning = foto ? ctlUnknownWarning(foto.periodization.athlete.current_ctl) : null;
  planWarnings = replaceWarning(planWarnings, CTL_UNKNOWN_WARNING_CODE, derivedCtlWarning);

  // BLOQUE SIN ESCALERA: se RECALCULA aquí desde la MISMA trayectoria que pinta
  // la pestaña «Progresiones», y SUSTITUYE al persistido en vez de sumarse.
  //
  // Es lo que impide que las dos superficies vuelvan a contradecirse. Medido en
  // pantalla: la cabecera avisaba de «30 sesiones de carga usan bloques SIN
  // escalera» mientras Progresiones, a un clic, declaraba 28 de esas mismas
  // «Un peldaño (por diseño)» porque son rodajes de Z1/Z2. El aviso persistido
  // se escribió con la cuenta EN BRUTO de una regeneración anterior; recalcular
  // al leer arregla también los 25 planes que ya lo tienen guardado, sin
  // obligar a regenerar ninguno. `entreno_repetido` NO se toca: ese sigue
  // siendo del motor, que es el único que sabe si hubo repetición.
  //
  // CON UNA SALVEDAD (2026-09-22): si la lectura de las escaleras vino
  // INCOMPLETA —un lote falló, o tocó el tope de 1.000 filas de PostgREST—,
  // aquí NO se recalcula nada. Las celdas que faltan del mapa se contarían
  // como «sin escalera» y este `replaceWarning` las afirmaría en la cabecera:
  // un fallo de lectura convertido en un dictamen sobre su doctrina, firmado
  // por el motor. Se deja el aviso persistido, que al menos se escribió con
  // datos completos, y el fallo consta en el log
  // (`[fetchEscalerasDeCeldas]`). Ver `EscalerasResult`.
  const sesionesPorEstado = contarSesionesPorEstado(trayectoria);
  if (!escalerasIncompletas) {
    planWarnings = replaceWarning(
      planWarnings,
      NO_LADDER_WARNING_CODE,
      noLadderBlockWarning({
        noLadderCount: sesionesPorEstado.planasPorCarencia,
        noLadderByDesignCount: sesionesPorEstado.planasPorDiseno,
      }),
    );
  }

  // La carrera de ESTE plan — misma fuente única que los avisos del motor y las
  // sugerencias del calendario (selectPlanLinkedEvent). `null` es una
  // respuesta: el plan no tiene evento objetivo.
  const linkedGoalEvent = selectPlanLinkedEvent(athleteGoalEvents, id);

  type WcRow = {
    id: string;
    name: string;
    piece_kind?: string | null;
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
      piece_kind: row.piece_kind ?? null,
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
  // Los bloques se leen de los segmentos EFECTIVOS
  // (`assignmentEffectiveSegments`): con override de calentamiento / vuelta a
  // la calma, el tag fisiológico que cuenta es el de la pieza que el atleta va
  // a hacer, no el de la sustituida.
  const sessionTypeCountsByMicrocycle = new Map<string, SessionTypeCount[]>();
  if (periodization.methodology_id) {
    // Collect all unique block_ids across all microcycles.
    const allBlockIds = new Set<number>();
    for (const meso of periodization.mesocycles) {
      for (const mc of meso.microcycles) {
        for (const a of mc.assignments) {
          if (a.workout?.block?.id) allBlockIds.add(a.workout.block.id);
          for (const seg of assignmentEffectiveSegments(a)) {
            if (seg.workout?.block?.id) allBlockIds.add(seg.workout.block.id);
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
            for (const seg of assignmentEffectiveSegments(a)) {
              if (seg.workout?.block?.id) blockIds.push(seg.workout.block.id);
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

  // Individualización del calendario por día: nivel representativo (media de los
  // niveles por disciplina del atleta) + días entrenables reales, en vez de los
  // valores por defecto (N6 / 7 días). Ver PlanDayCalendar.
  const athleteLevelValues = Object.values(periodization.athlete.levels ?? {});
  const representativeLevelN =
    athleteLevelValues.length > 0
      ? Math.round(athleteLevelValues.reduce((a, b) => a + b, 0) / athleteLevelValues.length)
      : undefined;
  // Los días que MANDAN (grupo salvo excepción → ficha), no los crudos.
  const athleteAvailableDays = periodization.athlete.dias.dias ?? undefined;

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

  /**
   * CUÁNTAS SESIONES HAY DE VERDAD esa semana — la MISMA cuenta que pinta el
   * "Calendario por día" («Real N sesiones»), derivada de la misma variable
   * para que los dos números de la pantalla no puedan separarse.
   *
   * La Foto presupuesta (`microcycle_plan_volume.planned_sessions_count`, que
   * escribe el entrenador) y NADIE la recalcula cuando el calendario cambia:
   * duplicar, mover, borrar o aceptar un entreno escriben `workout_assignments`
   * y no vuelven a tocar las tablas de la foto. Medido: duplicar 9 sesiones
   * sobre una semana de descarga dejaba la Foto diciendo «6» y el Calendario
   * por día «Real 9 sesiones» en la misma pestaña, las dos como hechos. La Foto
   * lo MARCA ahora en vez de afirmarlo; no se recalcula nada, porque el
   * presupuesto —y el tipo de semana— son suyos.
   */
  const sesionesRealesPorMicrociclo: Record<string, number> = {};
  for (const [id, filas] of Object.entries(assignmentsByMicrocycle)) {
    sesionesRealesPorMicrociclo[id] = filas.length;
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
  // reales).
  const allMicrocycles = periodization.mesocycles.flatMap((m) => m.microcycles);
  const complianceGate = resolveComplianceGate({
    hasMethodology: !!periodization.methodology_id,
    hasMicrocycles: allMicrocycles.length > 0,
  });

  /* ---------------------------------------------------------------------- */
  /* EL EJE DE TIEMPO (R2) — estado de cada semana y horizonte                */
  /* ---------------------------------------------------------------------- */

  /**
   * El ESTADO de cada semana se DERIVA siempre (es barato: `assignments` ya
   * está en memoria y `estadoDeSemana` es pura), esté el horizonte encendido o
   * no. Lo que depende del interruptor es solo si se PINTA.
   *
   * Por qué se deriva igualmente con el interruptor apagado: así el día que se
   * encienda no hay un camino de código nuevo sin estrenar, y el coste es una
   * comparación de fechas por semana.
   */
  const estadosPorMicrociclo: Record<string, EstadoDeSemana> = {};
  for (const m of periodization.mesocycles) {
    for (const mc of m.microcycles) {
      estadosPorMicrociclo[mc.id] = estadoDeSemana(
        { week_start: mc.week_start, entrenos: mc.assignments.length },
        today,
      );
    }
  }

  /**
   * EL INTERRUPTOR (variable de entorno para todos, o la marca
   * `horizonte_activo` de ESTE plan). Apagado (por defecto) el motor materializa el plan entero,
   * así que NO hay semanas previstas de las que hablar: no se pasa horizonte a
   * ningún componente y el calendario y la Foto se pintan exactamente como hoy.
   *
   * `resolverHorizonte()` sin argumentos = doctrina. Las columnas
   * `horizonte_semanas` de `athletes`/`periodizations` todavía no existen en la
   * BD (ver `doctrina-horizonte.ts`); en cuanto existan, este es el único sitio
   * que hay que cambiar para que el origen pase a decir "este atleta"/"este
   * plan" en toda la pantalla.
   */
  const horizonteActivo = await horizonteActivoDelPlan(supabase, periodization.id);
  const horizonte = horizonteActivo ? resolverHorizonte() : null;

  /**
   * Lo que una semana PREVISTA sí tiene (volumen por disciplina, reparto de
   * zonas, tipo), sacado de la Foto — que ya está cargada arriba, así que esto
   * no añade ni una query. Sin foto, el mapa queda vacío y el panel de semana
   * prevista no se monta (no se promete contenido que no se puede enseñar).
   */
  const previstosPorMicrociclo: Record<string, ResumenSemanaPrevista> =
    horizonteActivo && foto
      ? resumenesPrevistosPorMicrociclo(foto.weeks, foto.disciplines)
      : {};

  /** Los estados en el orden del plan, para el recuento de la línea de horizonte. */
  const estadosDelPlan: EstadoSemana[] = periodization.mesocycles.flatMap((m) =>
    m.microcycles.map((mc) => estadosPorMicrociclo[mc.id].estado),
  );

  /* ---------------------------------------------------------------------- */
  /* LA VISTA DE SEMANAS — todo puro, sobre lo ya cargado                     */
  /* ---------------------------------------------------------------------- */

  /** Todas las semanas del plan en orden (para «Duplicar» y el aviso). */
  const semanasDelPlan = periodization.mesocycles
    .flatMap((m) => m.microcycles.map((mc) => ({ id: mc.id, week_start: mc.week_start, entrenos: mc.assignments.length })))
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  /** La semana en curso (o la próxima): a la que abre el conmutador de vistas. */
  const semanaPorDefecto = semanaActivaPorDefecto(semanasDelPlan, today);
  /**
   * Las semanas vacías por delante, con el MISMO número de semanas que el
   * horizonte. Con el horizonte encendido el aviso pregunta al servidor; con
   * él apagado usa esto.
   */
  const vacias = semanasVaciasPorDelante(semanasDelPlan, resolverHorizonte().semanas, today);
  /** Tipo de semana tal como lo resuelve la Foto (persistido o derivado). */
  const tipoPorMicrociclo: Record<string, string | null> = {};
  for (const w of foto?.weeks ?? []) tipoPorMicrociclo[w.microcycle_id] = w.microcycle_type ?? null;

  // CABINA DE MANDO del Resumen (lib/periodization/plan-cockpit.ts). Los cuatro
  // KPIs anteriores (semana N/M, días restantes, % completado, fase actual) eran
  // cifras de vanidad: ninguna cambiaba lo que el coach hacía después. Estas se
  // computan SIN una sola query nueva — todo sale de `foto`, `periodization` y
  // `athleteGoalEvents`, que ya están cargados arriba (la pantalla arrastra
  // historial de statement_timeout 57014 con sus ~12 lecturas en paralelo).
  const cockpit = computePlanCockpit({
    weeks: foto?.weeks ?? [],
    disciplineCodes: (foto?.disciplines ?? []).map((d) => d.code),
    today,
    athleteHours: periodization.athlete.horas,
    mesocycleWeeklyHours: Object.fromEntries(
      periodization.mesocycles.map((m) => [m.id, m.weekly_hours_target]),
    ),
    linkedEvent: linkedGoalEvent,
    goalEvents: athleteGoalEvents,
  });

  // Franja de bloques: los mismos mesociclos que ya alimentan la banda
  // "Objetivos de los bloques" y el timeline, reducidos a lo que pinta la
  // cabina (fase + modo + fechas + nº de semanas).
  const cockpitMesocycles: CockpitMesocycle[] = periodization.mesocycles.map((m) => ({
    id: m.id,
    start_date: m.start_date,
    end_date: m.end_date,
    coach_block_mode: m.coach_block_mode,
    phase: { name: m.phase.name, color_hex: m.phase.color_hex },
    weeks: m.microcycles.length,
  }));

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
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
      <div className="sticky top-[var(--mobile-bar-height)] z-30 -mx-6 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-6 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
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
                className="touch-target inline-flex items-center gap-1 hover:text-foreground"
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
        {/* `flex-wrap`: en móvil las cinco acciones no caben en una línea y
            ensanchaban la página entera (scroll horizontal de 900 px). */}
        <div className="flex flex-wrap items-center gap-2">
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
          {planTemplatesAvailable && esVisible(funcionesEnReserva, "plantillas") ? (
            <PlanTemplateSaveDialog
              periodizationId={periodization.id}
              planName={periodization.name}
            />
          ) : null}
          <ClonePeriodizationDialog
            sourcePeriodizationId={periodization.id}
            sourcePeriodizationName={periodization.name}
            sourceAthleteId={periodization.athlete.id}
            athletes={coachAthletes.rows}
            testAthleteIds={includeTestAthletes ? [] : Array.from(testAthleteIds)}
          />
          <EditPeriodizationDialog
            id={periodization.id}
            athleteId={periodization.athlete.id}
            defaultValues={{
              name: periodization.name,
              start_date: periodization.start_date,
              end_date: periodization.end_date,
              notes: periodization.notes,
              preferences_text: periodization.preferences_text,
              methodology_id: periodization.methodology_id,
            }}
            linkedGoalEvent={linkedGoalEvent}
            methodologies={methodologies}
          />
        </div>
      </div>

      {/* Fallo de lectura en Q2/Q3a/Q3b de fetchPeriodizationById (asignaciones /
          workouts / sesiones): ver PeriodizationDetail.data_issues. Va ANTES que
          PlanWarnings — es un aviso sobre la FIABILIDAD de lo que sigue, no uno
          más de la lista. */}
      <PeriodizationDataIssuesBanner issues={periodization.data_issues} />

      {/* Avisos del motor A NIVEL DE PÁGINA. Vivían DENTRO de la pestaña
          "Foto", así que "faltan 8 semanas para un IM" o "no hay CTL de
          partida" eran invisibles desde Resumen, Calendario o Cumplimiento —
          justo las pestañas donde el coach decide lo que ese aviso condiciona.
          Bajo la cabecera sticky se ven desde cualquiera; la pestaña Foto
          conserva el contador (`avisosCount`), no el bloque. */}
      <PlanWarnings warnings={planWarnings} />

      {/* MATERIALIZACIÓN AL ABRIR (R2 · paso 3). Solo con el horizonte
          ENCENDIDO: apagado, el motor ya escribe el plan entero el día 1 y no
          hay nada que materializar al abrir.

          Va JUNTO a los avisos, y no dentro de una pestaña, por el mismo motivo
          que ellos: lo que la app ha hecho SOLA tiene que verse desde donde
          estés. El disparo real ocurre en el cliente, DESPUÉS del render — ver
          el porqué en el propio componente y en
          lib/periodization/materializacion-automatica.ts. */}
      {periodization.mesocycles.length > 0 ? (
        <AvisoSemanasVacias
          periodizationId={periodization.id}
          horizonteActivo={horizonteActivo}
          vaciasLocales={{
            ids: vacias.vacias.map((s) => s.id),
            weekStarts: vacias.vacias.map((s) => s.week_start),
          }}
          base={vacias.base}
          allMicrocycles={semanasDelPlan.map(({ id, week_start }) => ({ id, week_start }))}
        />
      ) : null}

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
        temporadaHref={`/periodization/${periodization.id}/temporada`}
        resumen={
          <>
            {/* Cabina de mando: lo primero que se ve. */}
            <PlanCockpitPanel
              cockpit={cockpit}
              pendingValidationCount={pendingValidationCount}
              mesocycles={cockpitMesocycles}
              currentMesocycleId={currentMeso?.id ?? null}
            />

            {/* Metodología (CTA si no hay, badge si sí). Baja aquí: era lo
                primero de la pestaña, pero es un ajuste de configuración del
                plan —se toca una vez y no se vuelve—, no el estado del plan. */}
            <PeriodizationEditTrigger
              id={periodization.id}
              athleteId={periodization.athlete.id}
              defaultValues={{
                name: periodization.name,
                start_date: periodization.start_date,
                end_date: periodization.end_date,
                notes: periodization.notes,
                preferences_text: periodization.preferences_text,
                methodology_id: periodization.methodology_id,
              }}
              linkedGoalEvent={linkedGoalEvent}
              methodologies={methodologies}
              activeMethodologyName={activeMethodology?.name ?? null}
            />

            {/* Individualización: los diales de todo el plan, el modo de cada
                bloque y los objetivos activos. Vivía dentro del copiloto de
                planificación; el copiloto quedó solo en la biblioteca (11-oct)
                y esto, que no es un chat, se queda aquí, plegado. */}
            <details className="group rounded-lg border border-border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-foreground">
                <span className="flex min-w-0 items-center gap-2">
                  <Sliders className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  Individualización
                  <span className="font-normal text-muted-foreground">
                    · modo de bloque y diales
                  </span>
                </span>
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border">
                <CoachDialsPanel
                  periodizationId={periodization.id}
                  mostrarObjetivos={esVisible(funcionesEnReserva, "objetivos_periodo")}
                />
              </div>
            </details>
          </>
        }
        foto={
          /* `weeks.length > 0` y no solo `foto`: un plan sin semanas cae al
             estado vacío de ABAJO, que es el único sitio con la información
             para ofrecer lo que toca (los bloques y el catálogo de fases los
             conoce la página, no la vista de la foto). */
          foto && foto.weeks.length > 0 ? (
            <section
              aria-labelledby="foto-heading"
              className="flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="foto-heading"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Foto del plan
                </h2>
                <ConmutadorDeVista actual="foto" semanaPorDefecto={semanaPorDefecto} />
              </div>
              {/* Los avisos ya NO se pintan aquí: viven a nivel de página
                  (bajo la cabecera sticky), visibles desde cualquier pestaña. */}
              {horizonte ? (
                <HorizonteNota horizonte={horizonte} estados={estadosDelPlan} />
              ) : null}
              <FotoConSemanaActiva
                data={foto}
                horizonte={horizonte}
                estadosPorMicrociclo={estadosPorMicrociclo}
                sesionesRealesPorMicrociclo={sesionesRealesPorMicrociclo}
                mostrarTest={esVisible(funcionesEnReserva, "semana_test")}
              />
              <section
                aria-labelledby="cal-dia-heading"
                className="mt-4 flex flex-col gap-2"
              >
                <h2
                  id="cal-dia-heading"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Calendario por día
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
            /* SIN FOTO: el estado vacío OFRECE la acción, no la nombra.
               Antes esto era un párrafo suelto ("Usa Rellenar foto") y la vista
               que contiene ese botón no llegaba a montarse: el paso
               determinista que convierte el esqueleto en plan real era
               justamente el inalcanzable. Ahora se monta la barra de relleno
               —o, si el plan ni siquiera tiene bloques, el botón que los
               crea— porque el plan sin bloques no tiene nada que repartir. */
            <section
              aria-labelledby="foto-heading"
              className="flex flex-col gap-2"
            >
              <h2
                id="foto-heading"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Foto del plan
              </h2>
              <div className="flex flex-col items-start gap-3 rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
                {periodization.mesocycles.length === 0 ? (
                  <>
                    <p>
                      Este plan todavía no tiene bloques, así que no hay semanas
                      que repartir. Crea el primero y vuelve.
                    </p>
                    {trainingPhases.length > 0 ? (
                      <AddMesocycleButton
                        periodizationId={periodization.id}
                        phases={trainingPhases}
                      />
                    ) : null}
                  </>
                ) : (
                  <>
                    <p>
                      Las semanas de este plan todavía no tienen rejilla.
                      Rellénala y quedará repartida por zona según el % del
                      método.
                    </p>
                    <FotoFillToolbar periodizationId={periodization.id} />
                  </>
                )}
              </div>
            </section>
          )
        }
        calendario={
          <>
            {periodization.mesocycles.length === 0 ? (
              /* Sin bloques, la única acción posible es CREAR el primero, y
                 ahora se ofrece aquí mismo. El texto anterior mandaba al botón
                 «Editar» de la esquina «para definir la estructura
                 manualmente», y ese diálogo dice literalmente lo contrario
                 ("Los mesociclos no se modifican desde aquí"). */
              <Card>
                <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Esta periodización no tiene bloques todavía.
                  </p>
                  <p className="max-w-md text-xs text-muted-foreground">
                    Crea el primero y sus semanas se generan con él. Después,
                    fija su intención en{" "}
                    <span className="font-medium text-foreground">
                      Objetivos de los bloques
                    </span>{" "}
                    y reparte la foto.
                  </p>
                  {trainingPhases.length > 0 ? (
                    <AddMesocycleButton
                      periodizationId={periodization.id}
                      phases={trainingPhases}
                    />
                  ) : null}
                </CardContent>
              </Card>
            ) : (
              <>
                {/* De dónde sale el número de semanas de antelación, y cómo
                    queda repartido el plan. Solo con el horizonte ENCENDIDO:
                    apagado, el motor materializa el plan entero y no hay nada
                    que explicar. */}
                {vinculoDelGrupo.estado === "activo" ? <VinculoDelGrupoAviso vinculo={vinculoDelGrupo} /> : null}

                {horizonte ? (
                  <HorizonteNota
                    horizonte={horizonte}
                    estados={estadosDelPlan}
                  />
                ) : null}

                {/* Propuestas de IA pendientes (generate-week output) */}
                <PeriodizationProposalsPanel proposals={pendingProposals} />

                {/* Timeline con panel workouts colapsable */}
                <PeriodizationTimeline
                  periodizationId={periodization.id}
                  mesocycles={periodization.mesocycles}
                  periodizationStart={periodization.start_date}
                  periodizationEnd={periodization.end_date}
                  athleteLevels={periodization.athlete.levels}
                  athleteWeeklyHoursTarget={periodization.athlete.horas.horas}
                  userSessions={userSessions}
                  athleteZones={athleteZones}
                  methodologyId={periodization.methodology_id}
                  warmupOptions={warmupOptions}
                  cooldownOptions={cooldownOptions}
                  trainingPhases={trainingPhases}
                  unreadByAssignment={unreadByAssignment}
                  horizonte={horizonte}
                  estadosPorMicrociclo={estadosPorMicrociclo}
                  previstosPorMicrociclo={previstosPorMicrociclo}
                  escaleras={escaleras}
                  hechoPorAsignacion={hechoPorAsignacion}
                  tipoPorMicrociclo={tipoPorMicrociclo}
                  semanaPorDefecto={semanaPorDefecto}
                  grupoPorAsignacion={vinculoDelGrupo.estado === "activo" ? vinculoDelGrupo.marcas : undefined}
                  mostrarGenerarSemanas={esVisible(funcionesEnReserva, "generar_semanas_ia")}
                />

                {/* Avisos de entrenamiento por semana (carga que sube de golpe,
                    poca intensidad…). Bajan DEBAJO de las semanas: en esta
                    pestaña lo primero es la vista de semanas; siguen enteros y
                    a la vista, no plegados. */}
                <CoachingSuggestionsPanel microcycles={coachingSuggestions} />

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
        progresiones={<TrayectoriaDelPlanView trayectoria={trayectoria} />}
        progresionesAvisoCount={progresionesAvisoCount}
        porValidar={
          <ValidationQueuePanel
            mesocycles={periodization.mesocycles}
            periodizationId={periodization.id}
            athleteLevels={periodization.athlete.levels}
            warmupOptions={warmupOptions}
            cooldownOptions={cooldownOptions}
            // Las MISMAS escaleras que ya recibe el timeline (se resuelven una
            // sola vez arriba). Sin ellas, «Por validar → Editar» abre el mismo
            // sheet que el calendario pero con la sección «Escalera de la
            // celda» apagada — justo cuando el coach está juzgando si el
            // entreno adaptado sirve.
            escaleras={escaleras}
          />
        }
        porValidarCount={pendingValidationCount}
        propuestasCount={pendingProposals.length}
        avisosCount={planWarnings.length}
        cumplimiento={
          complianceGate.showPanels ? (
            <section aria-labelledby="compliance-heading">
              <h2
                id="compliance-heading"
                className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Cumplimiento de zonas por metodología
              </h2>
              {/* LAS DOS ACLARACIONES QUE EVITAN DOS MENTIRAS, dichas UNA VEZ
                  (repetirlas en cada tarjeta serían diez párrafos iguales):
                  (a) esto es el PLAN midiéndose a sí mismo, no lo ejecutado —
                      la columna se llamaba «real» sin una sola actividad
                      sincronizada en toda la base;
                  (b) su total NO es el presupuesto semanal de la Foto, y por
                      eso las dos pestañas dan cifras distintas para la misma
                      semana sin que ninguna esté rota. */}
              <p className="mb-2 max-w-prose text-xs text-muted-foreground">
                Estos porcentajes son los del <strong>plan</strong>: salen de las
                sesiones que tienes puestas en el calendario, no de lo que el
                atleta haya ejecutado. Su total tampoco es el presupuesto de
                horas de la semana —eso son las «horas planeadas» de la Foto—,
                así que las dos cifras no tienen por qué coincidir.
              </p>
              <div className="flex flex-col gap-3">
                {periodization.mesocycles.flatMap((meso) =>
                  meso.microcycles.map((mc, idx) => {
                    const targets = zoneTargetsMap.get(mc.id) ?? [];
                    // `assignmentsToComplianceInput` (lib/methodologies/
                    // compliance.ts) aplica el override de calentamiento /
                    // vuelta a la calma del coach: el cumplimiento se mide
                    // sobre la pieza que el atleta VA A HACER, no sobre la de
                    // catálogo que sustituyó.
                    const compliance = computeMicrocycleCompliance(
                      mc.id,
                      targets,
                      assignmentsToComplianceInput(mc.assignments),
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

    </div>
  );
}
