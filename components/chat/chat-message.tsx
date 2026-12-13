"use client";

import * as React from "react";
import {
  CheckCircle2,
  CircleSlash,
  Loader2,
  Sparkles,
  User as UserIcon,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { mensajeParaElCoach } from "@/lib/errores";
import { formatBlockTarget } from "@/lib/format";
import {
  coletillaDeToolCortada,
  type EstadoDeCierreDeTool,
} from "@/lib/chat/cierre-del-turno";
import { Button } from "@/components/ui/button";
import { AgentAvatar, AgentName } from "@/components/domain/agent-avatar";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { resolveAgentIdentity } from "@/lib/ai/agent-identity";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { acceptAssignment } from "@/app/(app)/periodization/copilot-card-actions";
import type {
  ProposeAssignmentOutput,
  SearchWorkoutsOutput,
} from "@/components/chat/types";
import {
  ProposalCard,
  type ProposalCardData,
} from "@/components/chat/proposal-card";
import {
  ProposalBatchCard,
  type ProposalBatchCardData,
} from "@/components/chat/proposal-batch-card";
import { EscribirEntrenoCard } from "@/components/chat/escribir-entreno-card";
import { LibraryWriteProposalCard } from "@/components/chat/library-write-proposal-card";
import {
  FotoProposalCard,
  type FotoProposalOutput,
} from "@/components/periodization/foto-proposal-card";
import {
  AdjustPlanVolumeCard,
  type AdjustPlanVolumeOutput,
} from "@/components/periodization/adjust-plan-volume-card";
import {
  GlobalVolumeAdjustCard,
  type GlobalVolumeAdjustOutput,
} from "@/components/periodization/global-volume-adjust-card";
import {
  AdjustMicrocycleLoadCard,
  type AdjustMicrocycleLoadOutput,
} from "@/components/periodization/adjust-microcycle-load-card";
import {
  PeriodObjectiveProposalCard,
  type PeriodObjectiveOutput,
} from "@/components/periodization/period-objective-proposal-card";
import {
  ComposeMesocycleProposalCard,
  type ComposeMesocycleOutput,
} from "@/components/periodization/compose-mesocycle-proposal-card";
import {
  InverseToggleCard,
  type InverseToggleOutput,
} from "@/components/periodization/inverse-toggle-card";
import {
  SwimSessionCard,
  type SwimSessionCardData,
  type SwimSegmentData,
  type SwimBlockSaveData,
  type SwimApplyTargetData,
} from "@/components/chat/swim-session-card";
import {
  SwimWarmupsCard,
  type SwimWarmupsCardData,
  type SwimWarmupProposalData,
} from "@/components/chat/swim-warmups-card";
import {
  SwimTechniqueCard,
  type SwimTechniqueCardData,
  type SwimDrillData,
} from "@/components/chat/swim-technique-card";
import {
  SwimEditPartCard,
  type SwimEditPartCardData,
  type EditPartView,
  type EditPartInvariant,
  type EditPartStale,
} from "@/components/chat/swim-edit-part-card";
import { type Citation, citationHref } from "@/lib/knowledge/citation";
import { objectiveLabel } from "@/lib/library/types";
import { asDisciplineCode, asZoneCode } from "@/lib/workouts/codigos";

/* -------------------------------------------------------------------------- */
/* Message parts model                                                         */
/* -------------------------------------------------------------------------- */

export type MessagePart =
  | { type: "text"; id?: string; text: string; state?: "streaming" | "done" }
  | {
      type: "tool";
      toolName: string;
      toolCallId: string;
      /**
       * Los cuatro primeros los fija el stream (protocolo UIMessageStream); los
       * dos últimos los pone el CLIENTE al cerrar el turno
       * (`lib/chat/cierre-del-turno.ts`), porque una tool que se queda a medias
       * no recibe ningún evento que la cierre: el estado que faltaba.
       */
      state:
        | "input-streaming"
        | "input-available"
        | "output-available"
        | "output-error"
        | EstadoDeCierreDeTool;
      input?: unknown;
      output?: unknown;
      errorText?: string;
    };

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  /** Agente que firma la respuesta (orquestador → subagentes con nombre). */
  agent?: { id: string; name: string } | null;
  /** Citas RAG que respaldan la respuesta (se pintan como "Fuentes"). */
  citations?: Citation[] | null;
}

/* -------------------------------------------------------------------------- */
/* Subcomponents                                                               */
/* -------------------------------------------------------------------------- */

function WorkoutInlineCard({
  workout,
}: {
  workout: SearchWorkoutsOutput["workouts"][number];
}) {
  const disc = asDisciplineCode(workout.discipline);
  const zone = asZoneCode(workout.zone);
  /* La MISMA vara que la tarjeta del calendario y la ficha del bloque
     (`formatBlockTarget`, lib/format.ts): distancia si el bloque la fija, si no
     duración — y NUNCA una medida que no se sostiene. Aquí vivía la cascada a
     mano, y por eso el copiloto podía devolver un bloque de bici anunciando
     «1 m» encima de una sesión de 51' en Z4 (los 23 bloques de ciclismo cuyo
     `target_volume_meters` es un conteo de repeticiones). */
  const target = formatBlockTarget(workout) ?? "—";

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {disc ? <DisciplineBadge code={disc} size="sm" /> : null}
        {zone ? <ZoneBadge code={zone} size="sm" /> : null}
        <LevelBadge n={workout.level} size="sm" />
        <span className="ml-auto font-mono tabular-nums text-muted-foreground">
          #{workout.id} · v{workout.variation_index}
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-snug text-foreground">
        {workout.description}
      </p>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">{target}</span>
        <span className="tracking-wider">
          {objectiveLabel(workout.objective)}
        </span>
      </div>
    </div>
  );
}

function SearchWorkoutsResultPart({ output }: { output: SearchWorkoutsOutput }) {
  if (output.error) {
    return (
      <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        {output.error}
      </p>
    );
  }
  if (!output.workouts || output.workouts.length === 0) {
    return (
      <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
        Sin resultados en la biblioteca para esa búsqueda.
      </p>
    );
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {output.workouts.map((w) => (
        <WorkoutInlineCard key={w.id} workout={w} />
      ))}
    </div>
  );
}

function ProposeAssignmentPart({
  output,
}: {
  output: ProposeAssignmentOutput;
}) {
  const [pending, startTransition] = React.useTransition();
  const [accepted, setAccepted] = React.useState(false);
  const [cancelled, setCancelled] = React.useState(false);

  const disc = asDisciplineCode(output.workout.discipline);
  const zone = asZoneCode(output.workout.zone);
  /* Misma vara que arriba: `formatBlockTarget` (lib/format.ts). */
  const target = formatBlockTarget(output.workout) ?? "—";

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">
          Propuesta de asignación
        </span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {output.proposed.scheduled_date}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {disc ? <DisciplineBadge code={disc} size="sm" /> : null}
        {zone ? <ZoneBadge code={zone} size="sm" /> : null}
        {output.workout.level != null ? (
          <LevelBadge n={output.workout.level} size="sm" />
        ) : null}
        <span className="ml-auto font-mono tabular-nums text-muted-foreground">
          #{output.workout.id} · v{output.workout.variation_index}
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-snug text-foreground">
        {output.workout.description}
      </p>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">{target}</span>
        {output.workout.objective ? (
          <span className="tracking-wider">
            {objectiveLabel(output.workout.objective)}
          </span>
        ) : null}
      </div>
      {output.proposed.reason ? (
        <p className="rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">
          {output.proposed.reason}
        </p>
      ) : null}

      {accepted ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-foreground">
          <CheckCircle2 className="size-3.5" aria-hidden />
          Asignación creada.
        </p>
      ) : cancelled ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          <XCircle className="size-3.5" aria-hidden />
          Propuesta descartada.
        </p>
      ) : (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setCancelled(true)}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await acceptAssignment({
                  microcycle_id: output.proposed.microcycle_id,
                  scheduled_date: output.proposed.scheduled_date,
                  workout_id: output.proposed.workout_id,
                });
                if (result.ok) {
                  toast.success("Asignación creada.");
                  setAccepted(true);
                } else {
                  toast.error(result.error);
                }
              });
            }}
          >
            {pending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            Aceptar y crear
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * EL SPINNER DE UNA TOOL EN MARCHA — CON EL TIEMPO REAL QUE LLEVA.
 *
 * ── EL DEFECTO QUE ESTO ARREGLA (medido, 2026-08-29) ────────────────────────
 * Una tool de la biblioteca (la que hacía crecer la matriz aritmética, retirada
 * el 15-oct) tardó más de 5 minutos en devolver, sin error, y este panel
 * enseñaba «Ejecutando…» quieto todo ese tiempo. Su lectura, en vivo: *«se ha
 * quedado pensando»*. NO estaba colgado — solo que nada en pantalla distinguía
 * «tardando» de «colgado». Vale para cualquier tool que tarde: el contador es
 * genérico.
 *
 * Este contador no inventa progreso —no hay un % que enseñar sin streaming
 * token a token, que es un cambio mucho mayor que una optimización— pero SÍ es
 * información real: cuánto tiempo lleva, en vivo, sin esperar a que termine.
 * Un `45s` que sigue subiendo es una respuesta distinta a un spinner mudo.
 *
 * Se calla los primeros segundos (`UMBRAL_S`) porque toda tool tarda un
 * pestañeo y contar «1s» a esa velocidad es ruido, no información.
 */
const UMBRAL_ELAPSED_S = 3;

function tiempoTranscurrido(segundos: number): string {
  if (segundos < 60) return `${segundos}s`;
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return `${min}'${String(seg).padStart(2, "0")}"`;
}

function RunningToolIndicator({ toolName }: { toolName: string }) {
  const [segundos, setSegundos] = React.useState(0);
  React.useEffect(() => {
    const inicio = Date.now();
    const id = setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" aria-hidden />
      Ejecutando <span className="font-mono">{toolName}</span>…
      {segundos >= UMBRAL_ELAPSED_S ? (
        <span className="font-mono tabular-nums text-muted-foreground/70">
          {tiempoTranscurrido(segundos)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * EL ESTADO QUE FALTABA: la tool que se quedó sin respuesta.
 *
 * El 27-ago el chip de arriba giró 46 minutos. No porque se pintara mal, sino
 * porque el stream cerró sin `tool-output-available` y **nada reconciliaba esa
 * parte**: el spinner era el estado real, y ese estado no tenía salida. Este
 * componente es esa salida.
 *
 * Deliberadamente NO es rojo: que una respuesta se corte no es un error de la
 * tool —a menudo es la función del servidor muriéndose en su `maxDuration`, o
 * el propio coach pulsando «Detener»— y pintarlo de rojo le haría buscar una
 * avería que no existe. Es un hecho apagado, con un icono quieto: el contraste
 * con el spinner ES la información.
 */
function ToolCortadaIndicator({
  toolName,
  estado,
}: {
  toolName: string;
  estado: EstadoDeCierreDeTool;
}) {
  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground"
      data-testid="tool-cortada"
      data-estado={estado}
    >
      <CircleSlash className="size-3.5 shrink-0" aria-hidden />
      <span className="font-mono">{toolName}</span>
      <span>— {coletillaDeToolCortada(estado)}</span>
    </div>
  );
}

function GenericToolPart({
  toolName,
  state,
  output,
  errorText,
}: {
  toolName: string;
  state: string;
  output?: unknown;
  errorText?: string;
}) {
  const label = toolName.replace(/_/g, " ");
  if (state === "output-error") {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        <span className="font-medium">{label}: </span>
        {/*
          Tercer cinturón. El servidor traduce y `chat-thread` vuelve a pasar
          por la puerta, pero este componente también pinta partes REHIDRATADAS
          de la base: los turnos guardados antes de este arreglo llevan dentro
          el texto crudo de OpenAI, y sin esto seguirían enseñándolo cada vez
          que el entrenador abriera esa conversación. La puerta es idempotente,
          así que traducir de más no estropea lo ya traducido.
        */}
        {errorText
          ? mensajeParaElCoach(errorText)
          : "No he podido completar ese paso. Vuelve a pedírmelo."}
      </div>
    );
  }
  // Segunda puerta al spinner: aquí llegan las tarjetas que no tienen salida
  // que pintar. Un estado de cierre NUNCA puede acabar girando, aunque una
  // tarjeta nueva llame a este helper sin pasar por `renderToolPart`.
  if (state === "sin-respuesta" || state === "cancelada") {
    return <ToolCortadaIndicator toolName={toolName} estado={state} />;
  }
  if (state !== "output-available") {
    return <RunningToolIndicator toolName={toolName} />;
  }
  return (
    <details className="rounded-md border border-border bg-card text-xs">
      <summary className="touch-target cursor-pointer px-3 py-2 font-mono text-muted-foreground">
        {toolName}
      </summary>
      <pre className="max-h-64 overflow-auto px-3 pb-3 font-mono text-[11px] leading-snug text-muted-foreground">
        {JSON.stringify(output, null, 2)}
      </pre>
    </details>
  );
}

/* -------------------------------------------------------------------------- */
/* Parsers for new propose_* tool outputs                                      */
/* -------------------------------------------------------------------------- */

interface ProposeSessionSegmentOutput {
  kind: "warmup" | "main" | "cooldown" | "transition" | "free";
  description: string;
  duration_minutes: number | null;
  workout_id: number | null;
}

interface ProposeSessionSummary {
  discipline: string | null;
  total_duration_minutes: number;
  segments: ProposeSessionSegmentOutput[];
}

interface ProposeAssignmentNewOutput {
  proposal_id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  microcycle_id?: string;
  batch_id?: string | null;
  rationale?: string | null;
  workout_summary?: {
    id: number;
    description: string;
    variation_index?: number;
    discipline: string | null;
    zone: string | null;
    objective?: string | null;
    level: number | null;
    target_duration_seconds?: number | null;
    target_volume_meters?: number | null;
  };
  session_id?: string;
  session_summary?: ProposeSessionSummary;
}

interface ProposeBatchOutput {
  batch_id: string;
  microcycle_id?: string;
  week_start?: string;
  proposals: Array<{
    proposal_id: string;
    scheduled_date: string;
    workout_id: number | null;
    session_id?: string | null;
    rationale?: string | null;
    session_summary?: ProposeSessionSummary | null;
  }>;
  hours_total: number;
  target_hours?: number | null;
  distribution_by_discipline: Record<string, number>;
  notes?: string | null;
  warnings?: string[] | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseProposeAssignmentNew(
  output: unknown,
): ProposeAssignmentNewOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.proposal_id !== "string") return null;
  if (typeof output.scheduled_date !== "string") return null;
  const hasWorkout =
    isObject(output.workout_summary) &&
    typeof output.workout_summary.id === "number" &&
    typeof output.workout_summary.description === "string";
  const hasSession =
    isObject(output.session_summary) &&
    Array.isArray((output.session_summary as Record<string, unknown>).segments);
  if (!hasWorkout && !hasSession) return null;
  return output as unknown as ProposeAssignmentNewOutput;
}

function parseSwimSession(
  output: unknown,
  kind: "generate" | "vary",
): SwimSessionCardData | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (!Array.isArray(output.segments)) return null;
  const segments: SwimSegmentData[] = (output.segments as unknown[])
    .filter(isObject)
    .map((s) => ({
      role: typeof s.role === "string" ? s.role : "main",
      text: typeof s.text === "string" ? s.text : "",
      stroke: typeof s.stroke === "string" ? s.stroke : null,
      mode: typeof s.mode === "string" ? s.mode : null,
      equipment: Array.isArray(s.equipment)
        ? (s.equipment.filter((e) => typeof e === "string") as string[])
        : null,
      note: typeof s.note === "string" ? s.note : null,
    }));
  const pm = output.preserved_main;
  return {
    kind,
    pool_length_m: typeof output.pool_length_m === "number" ? output.pool_length_m : null,
    total_volume_m: typeof output.total_volume_m === "number" ? output.total_volume_m : null,
    segments,
    rationale: typeof output.rationale === "string" ? output.rationale : null,
    warnings: Array.isArray(output.warnings)
      ? (output.warnings.filter((w) => typeof w === "string") as string[])
      : null,
    preserved_main:
      isObject(pm) && typeof pm.volume_m === "number"
        ? { zone: typeof pm.zone === "string" ? pm.zone : null, volume_m: pm.volume_m }
        : null,
    focus: typeof output.focus === "string" ? output.focus : null,
    block: parseSwimBlockSave(output),
    applyTarget: kind === "vary" ? parseSwimApplyTarget(output) : null,
    // Estructura ensamblada + notación legible que las 4 tools de natación
    // devuelven, para "Copiar para TrainingPeaks".
    structure: isObject(output.proposed_structure)
      ? output.proposed_structure
      : null,
    proposedText:
      typeof output.proposed_text === "string" ? output.proposed_text : null,
  };
}

/**
 * Extrae el objetivo de aplicación (REFERENCIA→MODIFICACIÓN) de un output de
 * `vary_swim_session` / `vary_swim_block`: requiere un `target_workout_id`
 * (el entreno referenciado vía ?improve=) + estructura + description. Devuelve
 * null en variaciones inline sin entreno de origen, de modo que la card NO
 * muestre "Guardar como variación" / "Reemplazar".
 */
function parseSwimApplyTarget(
  output: Record<string, unknown>,
): SwimApplyTargetData | null {
  const targetWorkoutId = output.target_workout_id;
  const structure = output.proposed_structure;
  const description = output.description ?? output.proposed_text;
  if (
    typeof targetWorkoutId !== "number" ||
    targetWorkoutId <= 0 ||
    typeof description !== "string" ||
    !isObject(structure)
  ) {
    return null;
  }
  return {
    targetWorkoutId,
    structureStatus:
      typeof output.target_structure_status === "string"
        ? output.target_structure_status
        : null,
    description,
    structure,
  };
}

/**
 * Extrae la pieza guardable de un output de `generate_swim_block` /
 * `vary_swim_block`: requiere coordenada COMPLETA (zone/objective/level) +
 * estructura + description. Devuelve null para sesiones completas o cuando
 * falta la coordenada (p.ej. una variación inline sin zona/objetivo), de modo
 * que la card no muestre el botón "Guardar como pieza".
 */
function parseSwimBlockSave(output: Record<string, unknown>): SwimBlockSaveData | null {
  if (output.granularity !== "block") return null;
  const { zone_code, objective_code, level_n, description } = output;
  const structure = output.proposed_structure;
  if (
    typeof zone_code !== "string" ||
    typeof objective_code !== "string" ||
    typeof level_n !== "number" ||
    typeof description !== "string" ||
    !isObject(structure)
  ) {
    return null;
  }
  return { zone_code, objective_code, level_n, description, structure };
}

/**
 * Valida el output de `propose_swim_warmups`. Dos formas legítimas:
 *  · `status:"faltan_metros"` — no hay propuestas, solo la PREGUNTA que el
 *    agente le hace al coach (los metros no se inventan). La card la pinta.
 *  · `status:"ok"` — 2-3 propuestas variadas, seleccionables y guardables.
 * Devuelve null para errores/malformados, que caen al GenericToolPart.
 */
function parseSwimWarmups(output: unknown): SwimWarmupsCardData | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  const status = output.status;
  if (status !== "ok" && status !== "faltan_metros") return null;

  const kind = output.granularity === "cooldown" ? "cooldown" : "warmup";
  const proposals: SwimWarmupProposalData[] = Array.isArray(output.proposals)
    ? (output.proposals as unknown[]).filter(isObject).map((p, i) => ({
        id: typeof p.id === "string" ? p.id : `p${i}`,
        variantLabel:
          typeof p.variant_label === "string" ? p.variant_label : "Propuesta",
        name: typeof p.name === "string" ? p.name : `Calentamiento ${i + 1}`,
        text: typeof p.text === "string" ? p.text : "",
        totalVolumeM: typeof p.total_volume_m === "number" ? p.total_volume_m : null,
        rationale: typeof p.rationale === "string" ? p.rationale : null,
        warnings: Array.isArray(p.warnings)
          ? (p.warnings.filter((w) => typeof w === "string") as string[])
          : [],
      }))
    : [];

  if (status === "ok" && proposals.length === 0) return null;

  return {
    kind,
    status,
    question: typeof output.question === "string" ? output.question : null,
    metersM: typeof output.meters_m === "number" ? output.meters_m : null,
    mainZone: typeof output.main_zone === "string" ? output.main_zone : null,
    mainVolumeM: typeof output.main_volume_m === "number" ? output.main_volume_m : null,
    attachToWorkoutId:
      typeof output.attach_to_workout_id === "number"
        ? output.attach_to_workout_id
        : null,
    proposals,
    warnings: Array.isArray(output.warnings)
      ? (output.warnings.filter((w) => typeof w === "string") as string[])
      : [],
  };
}

/**
 * Valida el output de `generate_swim_technique_block`. Dos formas legítimas:
 *  · `status:"faltan_metros"` — solo la pregunta (los metros no se inventan).
 *  · `status:"ok"` — el bloque con sus drills nombrados, foco, cues y el estado
 *    achieved/unmet (que se pinta HONESTO). Devuelve null para errores.
 */
function parseSwimTechnique(output: unknown): SwimTechniqueCardData | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  const status = output.status;
  if (status !== "ok" && status !== "faltan_metros") return null;

  const drills: SwimDrillData[] = Array.isArray(output.drills)
    ? (output.drills as unknown[]).filter(isObject).map((d, i) => ({
        id: typeof d.id === "string" ? d.id : `drill-${i}`,
        name: typeof d.name === "string" ? d.name : "Ejercicio",
        focus: typeof d.focus === "string" ? d.focus : "",
        cues: Array.isArray(d.cues)
          ? (d.cues.filter((c) => typeof c === "string") as string[])
          : [],
        equipment: Array.isArray(d.equipment)
          ? (d.equipment.filter((e) => typeof e === "string") as string[])
          : [],
        why: typeof d.why === "string" ? d.why : "",
      }))
    : [];

  return {
    status,
    question: typeof output.question === "string" ? output.question : null,
    carencia: typeof output.carencia === "string" ? output.carencia : null,
    carenciaLabel:
      typeof output.carencia_label === "string" ? output.carencia_label : null,
    carenciasConocidas:
      typeof output.carencias_conocidas === "string"
        ? output.carencias_conocidas
        : null,
    metersM: typeof output.meters_m === "number" ? output.meters_m : null,
    poolLengthM:
      typeof output.pool_length_m === "number" ? output.pool_length_m : null,
    name: typeof output.name === "string" ? output.name : null,
    drills,
    text: typeof output.text === "string" ? output.text : null,
    totalVolumeM:
      typeof output.total_volume_m === "number" ? output.total_volume_m : null,
    rationale: typeof output.rationale === "string" ? output.rationale : null,
    // achieved sólo aplica al bloque generado; en "faltan_metros" no hay bloque.
    achieved: output.achieved !== false,
    unmet: Array.isArray(output.unmet)
      ? (output.unmet.filter((u) => typeof u === "string") as string[])
      : [],
    warnings: Array.isArray(output.warnings)
      ? (output.warnings.filter((w) => typeof w === "string") as string[])
      : [],
  };
}

/** Normaliza una PartView del output de `edit_swim_part` (posiciones 1-based). */
function parseEditPartView(value: unknown): EditPartView | null {
  if (!isObject(value)) return null;
  return {
    position: typeof value.position === "number" ? value.position : 0,
    role: typeof value.role === "string" ? value.role : "main",
    text: typeof value.text === "string" ? value.text : "",
    note: typeof value.note === "string" ? value.note : null,
    volumeM: typeof value.volumeM === "number" ? value.volumeM : 0,
    zone: typeof value.zone === "string" ? value.zone : null,
    equipment: Array.isArray(value.equipment)
      ? (value.equipment.filter((e) => typeof e === "string") as string[])
      : [],
  };
}

/**
 * Valida el output de `edit_swim_part`. Cubre las tres salidas: el cambio
 * aplicado (`ok`), la pregunta con la sesión intacta (`faltan_metros` /
 * `parte_no_encontrada`). Devuelve null para errores/malformados.
 */
function parseSwimEditPart(output: unknown): SwimEditPartCardData | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  const status = output.status;
  if (
    status !== "ok" &&
    status !== "faltan_metros" &&
    status !== "parte_no_encontrada"
  ) {
    return null;
  }
  const action =
    output.action === "transform" || output.action === "remove"
      ? output.action
      : "regenerate";

  const untouched: EditPartView[] = Array.isArray(output.untouched)
    ? (output.untouched
        .map(parseEditPartView)
        .filter(Boolean) as EditPartView[])
    : [];

  const invariants: EditPartInvariant[] = Array.isArray(output.invariants)
    ? (output.invariants as unknown[]).filter(isObject).map((inv) => ({
        id: typeof inv.id === "string" ? inv.id : "?",
        ok: inv.ok !== false,
        relaxed: inv.relaxed === true,
        detail: typeof inv.detail === "string" ? inv.detail : "",
      }))
    : [];

  const staleParts: EditPartStale[] = Array.isArray(output.stale_parts)
    ? (output.stale_parts as unknown[]).filter(isObject).map((s) => ({
        position: typeof s.position === "number" ? s.position : 0,
        role: typeof s.role === "string" ? s.role : "main",
        reason: typeof s.reason === "string" ? s.reason : "",
        suggestion: typeof s.suggestion === "string" ? s.suggestion : "",
      }))
    : [];

  return {
    status,
    action,
    question: typeof output.question === "string" ? output.question : null,
    candidates: Array.isArray(output.candidates)
      ? (output.candidates.filter((c) => typeof c === "number") as number[])
      : null,
    totalVolumeM:
      typeof output.total_volume_m === "number" ? output.total_volume_m : null,
    partBefore: parseEditPartView(output.part_before),
    partAfter: parseEditPartView(output.part_after),
    untouched,
    invariants,
    staleParts,
    achieved: output.achieved !== false,
    unmet: Array.isArray(output.unmet)
      ? (output.unmet.filter((u) => typeof u === "string") as string[])
      : [],
    rationale: typeof output.rationale === "string" ? output.rationale : null,
    warnings: Array.isArray(output.warnings)
      ? (output.warnings.filter((w) => typeof w === "string") as string[])
      : [],
  };
}

function parseProposeBatch(output: unknown): ProposeBatchOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.batch_id !== "string") return null;
  if (!Array.isArray(output.proposals)) return null;
  if (typeof output.hours_total !== "number") return null;
  if (!isObject(output.distribution_by_discipline)) return null;
  return output as unknown as ProposeBatchOutput;
}

/**
 * Valida el output de `shape_foto_distribution` (Fase 3): requiere
 * periodization_id + un array de `proposed` con targets por microciclo. Devuelve
 * null para outputs de error ({ error }) o malformados, de modo que esos caigan
 * al GenericToolPart en vez de romper la card.
 */
function parseFotoProposal(output: unknown): FotoProposalOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (typeof output.periodization_id !== "string") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) {
    return null;
  }
  const validProposed = output.proposed.every(
    (p) =>
      isObject(p) &&
      typeof p.microcycleId === "string" &&
      isObject(p.targets),
  );
  if (!validProposed) return null;
  return output as unknown as FotoProposalOutput;
}

/**
 * Valida el output de `adjust_plan_volume`: requiere kind="adjust_plan_volume"
 * + periodization_id + proposed no vacio.
 */
function parseAdjustPlanVolume(output: unknown): AdjustPlanVolumeOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (output.kind !== "adjust_plan_volume") return null;
  if (typeof output.periodization_id !== "string") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) return null;
  return output as unknown as AdjustPlanVolumeOutput;
}

/**
 * Valida el output de `adjust_microcycle_load`: requiere kind="adjust_microcycle_load"
 * + periodization_id + proposed no vacio.
 */
function parseAdjustMicrocycleLoad(
  output: unknown,
): AdjustMicrocycleLoadOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (output.kind !== "adjust_microcycle_load") return null;
  if (typeof output.periodization_id !== "string") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) return null;
  return output as unknown as AdjustMicrocycleLoadOutput;
}

/**
 * Valida el output de `compose_mesocycle` (Fase 2): requiere
 * kind="compose_mesocycle" + proposed no vacio. `proposal` puede ser null (el
 * modelo no trajo el contexto vivo): la card lo maneja deshabilitando Aceptar.
 */
function parseComposeMesocycle(output: unknown): ComposeMesocycleOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (output.kind !== "compose_mesocycle") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) return null;
  return output as unknown as ComposeMesocycleOutput;
}

/**
 * Valida el output de `adjust_global_volume` (Fase 6): requiere
 * kind="adjust_global_volume" + periodization_id + proposed no vacio.
 */
function parseAdjustGlobalVolume(output: unknown): GlobalVolumeAdjustOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (output.kind !== "adjust_global_volume") return null;
  if (typeof output.periodization_id !== "string") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) return null;
  return output as unknown as GlobalVolumeAdjustOutput;
}

/**
 * Valida el output de `set_inverse` (Fase 6): requiere kind="set_inverse" +
 * periodization_id + proposed no vacio.
 */
function parseInverseToggle(output: unknown): InverseToggleOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (output.kind !== "set_inverse") return null;
  if (typeof output.periodization_id !== "string") return null;
  if (!Array.isArray(output.proposed) || output.proposed.length === 0) return null;
  return output as unknown as InverseToggleOutput;
}

/**
 * Valida el output de `set_period_objective` (Fase 5): requiere objective_id +
 * plan_id + preview con zone_before/zone_after.
 */
function parsePeriodObjective(output: unknown): PeriodObjectiveOutput | null {
  if (!isObject(output)) return null;
  if (typeof output.error === "string") return null;
  if (typeof output.objective_id !== "string") return null;
  if (typeof output.plan_id !== "string") return null;
  if (!isObject(output.preview)) return null;
  return output as unknown as PeriodObjectiveOutput;
}

function toProposalCardData(
  out: ProposeAssignmentNewOutput,
): ProposalCardData {
  return {
    proposal_id: out.proposal_id,
    scheduled_date: out.scheduled_date,
    rationale: out.rationale ?? null,
    workout_summary: out.workout_summary
      ? {
          id: out.workout_summary.id,
          description: out.workout_summary.description,
          discipline: out.workout_summary.discipline,
          zone: out.workout_summary.zone,
          objective: out.workout_summary.objective ?? null,
          level: out.workout_summary.level,
          variation_index: out.workout_summary.variation_index,
          target_duration_seconds:
            out.workout_summary.target_duration_seconds ?? null,
          target_volume_meters:
            out.workout_summary.target_volume_meters ?? null,
        }
      : undefined,
    session_summary: out.session_summary
      ? {
          discipline: out.session_summary.discipline,
          total_duration_minutes: out.session_summary.total_duration_minutes,
          segments: out.session_summary.segments,
        }
      : undefined,
  };
}

function toBatchCardData(out: ProposeBatchOutput): ProposalBatchCardData {
  return {
    batch_id: out.batch_id,
    proposals: out.proposals.map((p) => ({
      proposal_id: p.proposal_id,
      scheduled_date: p.scheduled_date,
      workout_id: p.workout_id,
      session_id: p.session_id ?? null,
      rationale: p.rationale ?? null,
      session_summary: p.session_summary ?? undefined,
    })),
    hours_total: out.hours_total,
    distribution_by_discipline: out.distribution_by_discipline,
    warnings: out.warnings ?? null,
    notes: out.notes ?? null,
  };
}

function renderToolPart(part: Extract<MessagePart, { type: "tool" }>) {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return <RunningToolIndicator toolName={part.toolName} />;
  }

  // Se cortó. Va ANTES del `switch` de tarjetas a propósito: sin respuesta no
  // hay nada que pintar en una tarjeta, y cada rama del switch cae a
  // `GenericToolPart`, que para todo lo que no sea `output-available` volvía a
  // sacar el spinner — el chip eterno reaparecería por la puerta de atrás.
  if (part.state === "sin-respuesta" || part.state === "cancelada") {
    return <ToolCortadaIndicator toolName={part.toolName} estado={part.state} />;
  }

  if (part.state === "output-error") {
    return (
      <GenericToolPart
        toolName={part.toolName}
        state={part.state}
        errorText={part.errorText}
      />
    );
  }

  // output-available
  switch (part.toolName) {
    case "search_workouts":
      return (
        <SearchWorkoutsResultPart
          output={part.output as SearchWorkoutsOutput}
        />
      );
    case "propose_session": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const newShape = parseProposeAssignmentNew(part.output);
      if (newShape) {
        return <ProposalCard proposal={toProposalCardData(newShape)} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "propose_assignment": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      // Nuevo shape (F1): { proposal_id, scheduled_date, workout_summary, rationale }
      const newShape = parseProposeAssignmentNew(part.output);
      if (newShape) {
        return <ProposalCard proposal={toProposalCardData(newShape)} />;
      }
      // Legacy shape (chat antiguo): { proposed: {...}, workout: {...} }
      const legacy = part.output as ProposeAssignmentOutput | undefined;
      if (legacy && legacy.proposed && legacy.workout) {
        return <ProposeAssignmentPart output={legacy} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "generate_swim_session":
    case "vary_swim_session":
    case "generate_swim_block":
    case "vary_swim_block":
    case "transform_swim_workout": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      // La TRANSFORMACIÓN se pinta como una variación: preserva el objetivo del
      // entreno de origen y, si el coach lo referenció por id, ofrece las mismas
      // acciones (guardar como variación / reemplazar) que `vary_swim_session`.
      const isVary =
        part.toolName === "vary_swim_session" ||
        part.toolName === "vary_swim_block" ||
        part.toolName === "transform_swim_workout";
      const data = parseSwimSession(part.output, isVary ? "vary" : "generate");
      if (data) return <SwimSessionCard data={data} />;
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "propose_swim_warmups": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const data = parseSwimWarmups(part.output);
      if (data) return <SwimWarmupsCard data={data} />;
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "generate_swim_technique_block": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const data = parseSwimTechnique(part.output);
      if (data) return <SwimTechniqueCard data={data} />;
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "edit_swim_part": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const data = parseSwimEditPart(part.output);
      if (data) return <SwimEditPartCard data={data} />;
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "abrir_escribir_entreno":
      // «Créame esto»: el copiloto NO escribe; la tarjeta abre el panel de
      // escribir YA RELLENO y guarda él. Ver `escribir-entreno-card.tsx`.
      return <EscribirEntrenoCard output={part.output} />;
    case "create_library_piece":
    case "create_library_session":
    case "edit_ladder":
      // Proponen y NO escriben (auditoría 13-dic, N1): guarda el botón de la tarjeta.
      return <LibraryWriteProposalCard output={part.output} />;
    case "generate_workout_alternative":
    case "raise_workout_volume": {
      // Sin tarjeta dedicada todavía: el shape de éxito cae a GenericToolPart
      // (JSON crudo, sin cambios aquí). Lo que SÍ hay que cubrir es el error
      // honesto de `lib/ai/alternative-tools.ts` ("no tiene dureza medible…
      // Estructúralo primero") — sin este case caía al MISMO GenericToolPart,
      // que en `output-available` pinta un <details>/<pre> con el JSON crudo
      // colapsado por defecto: el coach podía no verlo nunca. Mismo patrón que
      // el resto de tools de este switch.
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "propose_microcycle_plan": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const batch = parseProposeBatch(part.output);
      if (batch) {
        return <ProposalBatchCard batch={toBatchCardData(batch)} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "shape_foto_distribution": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const foto = parseFotoProposal(part.output);
      if (foto) {
        return <FotoProposalCard output={foto} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "adjust_plan_volume": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const adjustVol = parseAdjustPlanVolume(part.output);
      if (adjustVol) {
        return <AdjustPlanVolumeCard output={adjustVol} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "adjust_global_volume": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const adjustGlobalVol = parseAdjustGlobalVolume(part.output);
      if (adjustGlobalVol) {
        return <GlobalVolumeAdjustCard output={adjustGlobalVol} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "adjust_microcycle_load": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const adjustLoad = parseAdjustMicrocycleLoad(part.output);
      if (adjustLoad) {
        return <AdjustMicrocycleLoadCard output={adjustLoad} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "set_period_objective": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const periodObjective = parsePeriodObjective(part.output);
      if (periodObjective) {
        return <PeriodObjectiveProposalCard output={periodObjective} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "compose_mesocycle": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const compose = parseComposeMesocycle(part.output);
      if (compose) {
        return <ComposeMesocycleProposalCard output={compose} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    case "set_inverse": {
      const out = part.output as { error?: string } | undefined;
      if (out && typeof out === "object" && typeof out.error === "string") {
        return (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {out.error}
          </p>
        );
      }
      const inverseToggle = parseInverseToggle(part.output);
      if (inverseToggle) {
        return <InverseToggleCard output={inverseToggle} />;
      }
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
    }
    default:
      return (
        <GenericToolPart
          toolName={part.toolName}
          state={part.state}
          output={part.output}
        />
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Citas RAG ("Fuentes")                                                       */
/* -------------------------------------------------------------------------- */

function CitationsList({ citations }: { citations: Citation[] }) {
  return (
    <div className="mt-1 flex w-full flex-col gap-1.5">
      <span className="text-[11px] font-medium text-muted-foreground">
        Fuentes
      </span>
      <ul className="flex flex-col gap-1.5">
        {citations.map((c, i) => (
          <li key={`${c.documentId}#${c.anchor}-${i}`}>
            <a
              href={citationHref(c)}
              title={c.quote}
              className="block rounded-md border border-border bg-card px-2.5 py-1.5 text-xs transition-colors hover:bg-muted"
            >
              <span className="font-medium text-foreground">
                {c.documentTitle}
                {c.heading ? (
                  <span className="font-normal text-muted-foreground">
                    {" · "}
                    {c.heading}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block border-l-2 border-border pl-2 italic leading-snug text-muted-foreground">
                {c.quote}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ChatMessage                                                                 */
/* -------------------------------------------------------------------------- */

export function ChatMessage({
  message,
  showAgentHeader = true,
  thinking = false,
}: {
  message: UiMessage;
  /**
   * Repetir la firma del agente en este mensaje. El hilo la apaga en los
   * mensajes seguidos del MISMO agente: la identidad se lee de un vistazo por
   * el avatar y repetir el nombre en cada burbuja es ruido.
   */
  showAgentHeader?: boolean;
  /** Este mensaje es el que se está generando ahora mismo. */
  thinking?: boolean;
}) {
  const isUser = message.role === "user";
  // Se resuelve por `agent_id` contra el registro; el `agent_name` guardado en
  // la fila solo entra si el id no se reconoce (ver `resolveAgentIdentity`).
  const identity = isUser
    ? null
    : resolveAgentIdentity(message.agent?.id, message.agent?.name);
  const hasContent = message.parts.some(
    (p) => (p.type === "text" && p.text.length > 0) || p.type === "tool",
  );

  return (
    <div
      className={cn(
        "flex w-full gap-3",
        isUser ? "justify-end" : "justify-start",
      )}
    >
      {!isUser ? (
        identity ? (
          <AgentAvatar
            identity={identity}
            size="md"
            pulsing={thinking}
            className="mt-0.5"
          />
        ) : (
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
            <Sparkles className="size-4" aria-hidden />
          </div>
        )
      ) : null}
      <div
        className={cn(
          "flex max-w-[min(75ch,calc(100%-3rem))] flex-col gap-2",
          isUser ? "items-end" : "items-start",
        )}
      >
        {!isUser && identity && showAgentHeader ? (
          <AgentName
            identity={identity}
            suffix={
              thinking
                ? hasContent
                  ? "escribiendo…"
                  : "pensando…"
                : (identity.tagline ?? undefined)
            }
            // `max-w-full`: la columna es `items-start`, así que sin tope la
            // firma medía lo que su texto y el lema («Diseña y revisa
            // contenido reutilizable del catálogo.») sacaba el hilo de ancho
            // con scroll horizontal en el panel de la biblioteca.
            className="max-w-full pt-0.5"
          />
        ) : null}
        {!isUser && thinking && !hasContent ? (
          <div
            className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
            data-testid="agent-thinking"
          >
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            {identity
              ? `${identity.shortName} está pensando…`
              : "Pensando…"}
          </div>
        ) : null}
        {message.parts.map((part, i) => {
          if (part.type === "text") {
            if (!part.text) return null;
            return (
              <div
                key={i}
                className={cn(
                  "whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm",
                  isUser
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-foreground",
                )}
              >
                {part.text}
              </div>
            );
          }
          if (part.type === "tool") {
            return <div key={i}>{renderToolPart(part)}</div>;
          }
          return null;
        })}
        {!isUser && message.citations?.length ? (
          <CitationsList citations={message.citations} />
        ) : null}
      </div>
      {isUser ? (
        <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
          <UserIcon className="size-3.5" aria-hidden />
        </div>
      ) : null}
    </div>
  );
}
