"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Check,
  ChevronDown,
  CircleDashed,
  CircleSlash,
  Dumbbell,
  Flame,
  Loader2,
  Pencil,
  Play,
  Plus,
  Snowflake,
  Target,
  TrendingUp,
  Trash2,
  X,
} from "lucide-react";
import {
  buildExportSessionFromAssignment,
  sessionToPlainText,
} from "@/lib/export/trainingpeaks";
import { assignmentZwo } from "@/lib/workouts/zwo-assignment";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { AUTO_RAMP_SOURCE } from "@/lib/workouts/warmup-ramp";
import { sesionEnteraConMarco } from "@/lib/workouts/marco-del-entreno";
import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import { workoutDisplayTitle } from "@/lib/workouts/workout-title";
import {
  resolveScaledWarmupSegments,
  scalingConfigForDiscipline,
} from "@/lib/library/warmup-cooldown-resolver";
import {
  brickLabel,
  disciplinesPresent,
  isBrickSession,
} from "@/lib/workouts/brick-split";
import {
  CopyTextButton,
  CsvExportButton,
  ZwoExportButton,
} from "@/components/export/export-buttons";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import { BotonCopiar, textoDeAsignaciones } from "@/components/publish/copiar-para-tp";
import { VistaPreviaEnvio } from "@/components/library/vista-previa-envio";
import { componerSesionParaCopiar } from "@/app/(app)/periodization/copiar-sesion-actions";
import type { SesionCompletaParaCopiar } from "@/lib/publish/componer-sesion-core";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import { formatAssignmentTarget } from "@/lib/workouts/assignment-duration";
import {
  avisoDeDosisDistinta,
  estructuraServida,
  prescripcionServida,
} from "@/lib/workouts/assignment-prescription";
import { resolveBlockFor, type ProgressionRules } from "@/lib/library/block-resolver";
import { EscaleraDeLaCelda } from "@/components/periodization/escalera-de-celda";
import {
  situarEnLaEscalera,
  type EscaleraDeCelda,
  type EscalerasPorCelda,
} from "@/lib/periodization/trayectoria-escalera";
import {
  formatAthleteFeeling,
  formatAthleteRpe,
  formatLongDate,
  hasAthleteFeedback,
} from "@/lib/periodization/utils";
import type {
  AssignmentRow,
  SessionSegmentSummary,
  SessionSummary,
  StrengthAssignmentItem,
  WorkoutSummary,
} from "@/lib/periodization/queries";
import {
  formatStrengthRest,
  isStrengthDoseTitle,
} from "@/lib/periodization/strength-volume";
import { updateAssignment } from "@/app/(app)/periodization/actions";
import { marcarSesionOpcionalAction } from "@/app/(app)/temporada/opcional-actions";
import { moverConDeshacer, quitarConDeshacer } from "@/components/periodization/quitar-con-deshacer";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import { PlanificadoYHecho } from "@/components/periodization/planificado-y-hecho";
import {
  addStrengthItem,
  deleteStrengthItem,
  listStrengthExercises,
  reorderStrengthItems,
  updateStrengthItem,
  type StrengthExerciseOption,
} from "@/app/(app)/periodization/strength-actions";
import { Input } from "@/components/ui/input";
import { AssignmentWarmupCooldownOverride } from "@/components/periodization/assignment-warmup-cooldown-override";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import { AssignmentStructureEditor } from "@/components/periodization/assignment-structure-editor";
import { isCoachEditedCopy } from "@/lib/periodization/assignment-structure-edit";
import { CoachAthleteThread } from "@/components/messages/coach-athlete-thread";
import {
  fetchThreadForAssignment,
  markThreadReadAsCoach,
  postMessageAsCoach,
} from "@/app/(app)/periodization/messages-actions";
import type { CoachAthleteMessage } from "@/lib/messages/types";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";

interface AssignmentDetailSheetProps {
  assignment: AssignmentRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Id de la periodización (ancla para el endpoint de export CSV/.zwo). */
  periodizationId: string;
  /** Semana dentro del mesociclo (1-indexed). Necesario para resolver la progresión. */
  weekInMeso?: number;
  /** Niveles del atleta por disciplina (ej. { natacion: 5, ciclismo: 6, carrera: 4 }). */
  athleteLevels?: Record<string, number>;
  warmupOptions?: WarmupCooldownOption[];
  cooldownOptions?: WarmupCooldownOption[];
  /**
   * Escaleras de las celdas que el plan referencia (`block_id -> peldaños`),
   * resueltas UNA vez por plan en el Server Component
   * (`lib/periodization/fetch-escaleras.ts`) y repartidas por props: sin esto
   * cada apertura del sheet habría necesitado su propia consulta.
   *
   * Opcional y aditivo: sin ellas (llamantes que no las traen) el sheet se
   * pinta exactamente como antes, sin la sección de escalera.
   */
  escaleras?: EscalerasPorCelda;
  /**
   * LO HECHO de esta sesión (actividad emparejada), si la hay. La
   * vista de semanas lo pasa desde `hechoPorAsignacion`; sin él se enseña solo
   * el estado (hecho / saltado) y el TSS apuntado.
   */
  hecho?: ActividadHecha | null;
}

/**
 * Versión "para mostrar" de los segmentos EFECTIVOS de una asignación: el
 * calentamiento escalado al tamaño REAL del principal de ESTA sesión
 * concreta (`lib/library/warmup-cooldown-resolver.ts`, cableado 2026-08-11 —
 * antes tenía 27 tests y ningún caller). No toca `session_segments` en BD, solo
 * lo que `SessionBody`/`SessionHeaderBadges` pintan — mismo principio que la
 * propia librería ("se escala lo que se SIRVE, no lo que hay en BD").
 *
 * `mainAmount` sale de la SUMA de los segmentos `main` de ESTA sesión: su
 * propio `duration_seconds`/`volume_meters` (ya resuelto, más preciso que el
 * objetivo del bloque — una asignación ya sabe lo que REALMENTE va a nadar/
 * rodar el atleta) y, si el segmento no lo trae (algunos segmentos que
 * referencian un `workout` no duplican la dosis a nivel de fila — vive en
 * `workout.structure`, sin resolver aquí), cae al objetivo del BLOQUE de ese
 * workout (`target_duration_seconds`/`target_volume_meters`) — misma idea de
 * "mide primero, declarado después" que `catalog-volume.ts` en la
 * biblioteca, adaptada a los campos que hay disponibles en una asignación.
 * Filtra por unidad (`segmentMeasure`) para no sumar segundos de un tramo de
 * carrera con metros de uno de natación si algún día hay un brick mixto.
 *
 * Vuelta a la calma: NO se escala (mismo motivo que en la biblioteca — sin
 * ratio propio calibrado para cooldown, ver comentario en
 * `app/(app)/library/blocks/[blockId]/page.tsx`).
 *
 * Solo reescribe segmentos SIN `workout` (texto suelto en
 * `custom_description` — el caso real de hoy para toda pieza de
 * calentamiento sembrada); un segmento que referencia un `workout` con su
 * propia `structure` queda intacto (el resolutor no reescribe árboles de
 * pasos, solo notación de texto) — y su botón "Copiar para TrainingPeaks"
 * (que lee `w.structure`/`w.description`) sigue mostrando exactamente lo
 * mismo que el `<pre>` de al lado: nunca un número escalado con un texto que
 * no lo describe.
 */
function segmentMeasure(disciplineCode: string | null | undefined): "meters" | "seconds" | null {
  if (disciplineCode === "natacion") return "meters";
  if (disciplineCode === "ciclismo" || disciplineCode === "carrera") return "seconds";
  return null;
}

function scaleWarmupForDisplay(
  segments: SessionSegmentSummary[],
  disciplineCode: string,
): SessionSegmentSummary[] {
  if (!isDisciplineCode(disciplineCode)) return segments;
  const { config, measure } = scalingConfigForDiscipline(disciplineCode);

  const mainAmount = segments
    .filter((s) => s.segment_kind === "main")
    .filter((s) => segmentMeasure(s.discipline_code ?? disciplineCode) === measure)
    .reduce((acc, s) => {
      const own = measure === "meters" ? s.volume_meters : s.duration_seconds;
      const blockTarget =
        measure === "meters"
          ? s.workout?.block?.target_volume_meters
          : s.workout?.block?.target_duration_seconds;
      return acc + (own ?? blockTarget ?? 0);
    }, 0);
  if (!(mainAmount > 0)) return segments;

  // EL CALENTAMIENTO ES UNA PIEZA, NO N PIEZAS (arreglado 2026-08-12). Una
  // sesión ya trae HOY dos segmentos `warmup` (preparación + activación, ver
  // `createSessionFromMain`), y al recomponer sus calentamientos reales desde
  // el histórico serán tres o cuatro. Escalando segmento a segmento, cada uno
  // pedía el 40% del principal por su cuenta: cuatro series = 160%. El ratio
  // se aplica UNA vez al TOTAL y se reparte (`resolveScaledWarmupSegments`).
  //
  // Fuera del reparto quedan (y se sirven intactos):
  //  - los segmentos con `workout` (árbol de pasos: el resolutor solo reescribe
  //    notación de texto),
  //  - los tramos SINTÉTICOS de la rampa (`AUTO_RAMP_SOURCE`), que no son
  //    contenido del entrenador sino puente/piso añadidos por el motor.
  const idxs: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg.segment_kind !== "warmup") continue;
    if (seg.workout != null || seg.source === AUTO_RAMP_SOURCE) return segments;
    idxs.push(i);
  }
  if (idxs.length === 0) return segments;

  // Zona del principal: la decide la activación (Z1 no lleva, Z2+ sí). Se lee
  // del bloque del segmento `main`; sin ella el resolutor no toca la activación.
  const mainZone =
    segments.find((s) => s.segment_kind === "main")?.workout?.block?.zone_code ?? null;

  const scaled = resolveScaledWarmupSegments({
    segments: idxs.map((i) => {
      const seg = segments[i]!;
      const own = measure === "meters" ? seg.volume_meters : seg.duration_seconds;
      return {
        text: seg.custom_description ?? "",
        amount: own ?? 0,
        swimRole: seg.swim_role ?? null,
      };
    }),
    mainAmount,
    mainZone,
    measure,
    config,
  });
  if (!scaled.wasScaled) return segments;

  // CAMBIO DE CONTRATO (2026-08-14): el ajuste ya no reescribe el texto de cada
  // serie — decide CUÁNTAS de sus series se sirven, que es su mecanismo
  // (*"un calentamiento grande se hace añadiendo series"*). Así que aquí se
  // QUITAN las series descartadas; las que quedan van con su texto original,
  // intacto. Antes se sustituían textos, y como el reescritor se rendía en el
  // 100% de sus piezas reales, esto no hacía nada en ningún caso.
  // Mecánica (a): se quitan las series descartadas.
  // Mecánica (b): se sustituye el texto y la cifra por los SERVIDOS — su misma
  // notación con los números bajados, con material y estilo intactos.
  const fuera = new Set(scaled.descartados.map((k) => idxs[k]!));
  const servidas = new Map(scaled.segments.map((s) => [idxs[s.index]!, s]));
  // Sustituir ANTES de filtrar: al filtrar, los índices se desplazan y
  // `servidas` está indexado por la posición ORIGINAL.
  return segments
    .map((seg, i) => {
      const s = servidas.get(i);
      if (s == null) return seg;
      return {
        ...seg,
        custom_description: s.text,
        duration_seconds: measure === "seconds" ? s.amount : seg.duration_seconds,
        volume_meters: measure === "meters" ? s.amount : seg.volume_meters,
      };
    })
    .filter((_, i) => !fuera.has(i));
}

function statusLabel(status: AssignmentRow["status"]): string {
  switch (status) {
    case "completed":
      return "Completado";
    case "skipped":
      return "Saltado";
    default:
      return "Planificado";
  }
}

export function AssignmentDetailSheet({
  assignment,
  open,
  onOpenChange,
  periodizationId,
  weekInMeso = 1,
  athleteLevels = {},
  warmupOptions = [],
  cooldownOptions = [],
  escaleras,
  hecho = null,
}: AssignmentDetailSheetProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  // «Mover a…»: el día destino, a la vista en el pie (sin menús).
  const [moverA, setMoverA] = React.useState<string>("");
  // «Opcional» (decisión 15): lo recién marcado, hasta que llegue la página releída.
  const [opcionalMarcado, setOpcionalMarcado] = React.useState<{ id: string; opcional: boolean } | null>(null);
  const esOpcional =
    assignment != null && opcionalMarcado?.id === assignment.id ? opcionalMarcado.opcional : assignment?.opcional === true;

  // Reset al cerrar (durante el render).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setEditOpen(false);
      setMoverA("");
    }
  }

  async function setStatus(next: AssignmentRow["status"]) {
    if (!assignment || pending) return;
    setPending(true);
    try {
      const res = await updateAssignment(assignment.id, { status: next });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Estado actualizado.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function alternarOpcional() {
    if (!assignment || pending) return;
    const siguiente = !esOpcional;
    setPending(true);
    try {
      const res = await marcarSesionOpcionalAction(assignment.id, siguiente);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setOpcionalMarcado({ id: assignment.id, opcional: siguiente });
      toast.success(siguiente ? "Marcada opcional." : "Ya no es opcional.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  // «Quitar» sin «¿seguro?»: el toast trae «Deshacer» y la sesión vuelve tal
  // cual (mismo id, estado, ejercicios) — quitar-con-deshacer.ts.
  async function handleQuitar() {
    if (!assignment || pending) return;
    setPending(true);
    try {
      const ok = await quitarConDeshacer({
        assignmentId: assignment.id,
        periodizationId,
        refrescar: () => router.refresh(),
      });
      if (ok) onOpenChange(false);
    } finally {
      setPending(false);
    }
  }

  // «Mover a…» con «Deshacer» (vuelve al día de antes). Mismo camino que
  // arrastrar la tarjeta: `moveAssignment`, que la marca como tuya.
  async function handleMover() {
    if (!assignment || pending || !moverA) return;
    setPending(true);
    try {
      const ok = await moverConDeshacer({
        assignmentId: assignment.id,
        desde: assignment.scheduled_date,
        hasta: moverA,
        refrescar: () => router.refresh(),
      });
      if (ok) setMoverA("");
    } finally {
      setPending(false);
    }
  }


  const hasSession = assignment?.session != null;
  const block = assignment?.workout?.block ?? null;
  // El texto SERVIDO, el mismo que pinta la tarjeta del calendario
  // (`lib/workouts/assignment-prescription.ts`): la ficha de detalle es el
  // desglose de esa tarjeta y no puede decir otra duración que ella.
  const servida = prescripcionServida(assignment);
  // Con el marco que él editó («Pide un entreno», o el que aceptó en el panel),
  // la sesión entera: su antes, la principal de esta fila (con la recuperación
  // que aceptó) y su después.
  const marcoEditado = assignment?.marco_editado ?? null;
  const discDelTexto = block?.disc_code ?? disciplinaDelLibre(assignment?.custom_description);
  const desc =
    marcoEditado && servida.texto
      ? sesionEnteraConMarco(servida.texto, marcoEditado, isDisciplineCode(discDelTexto) ? discDelTexto : null)
      : (servida.texto ?? "—");
  const avisoDosis = avisoDeDosisDistinta(servida);
  // FUERZA (spec-v3 §2.1): una asignación sin workout ni sesión cuyo título es
  // una dosis de fuerza (`4 x 5 (10) ~80% 1RM`) O que trae `strength_items`. Va
  // ANTES de `isCustom`: antes de v3 caía en la rama «Libre» y se pintaba como
  // «Entrenamiento libre», con los ejercicios de la BD invisibles.
  const isStrength =
    !!assignment &&
    !assignment.workout &&
    !hasSession &&
    (isStrengthDoseTitle(assignment.custom_description) ||
      (assignment.strength_items?.length ?? 0) > 0);
  const isCustom = !assignment?.workout && !hasSession && !isStrength;

  // "Editar sesión" (copy-on-write): solo para asignaciones con entreno
  // DIRECTO del que se pueda resolver la disciplina (el editor y la notación
  // regenerada la necesitan). Las sesiones compuestas y las libres quedan
  // fuera de este incremento — la action lo rechaza igual (defensa doble).
  const editableWorkout =
    !hasSession && assignment?.workout && isDisciplineCode(block?.disc_code)
      ? assignment.workout
      : null;
  // Señal discreta "Editada por ti": la asignación ya apunta a una copia
  // propia (linaje source='coach' + parent_workout_id — version-lineage.ts).
  const editedByCoach =
    assignment?.workout != null &&
    isCoachEditedCopy({
      source: assignment.workout.source ?? null,
      parent_workout_id: assignment.workout.parent_workout_id ?? null,
    });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 sm:max-w-xl"
        >
          {assignment ? (
            <>
              <SheetHeader className="sticky top-0 z-10 border-b border-border bg-popover">
                <div className="flex flex-wrap items-center gap-2 pr-10">
                  {hasSession ? (
                    <SessionHeaderBadges assignment={assignment} />
                  ) : (
                    <>
                      {isDisciplineCode(block?.disc_code) ? (
                        <DisciplineBadge
                          code={block!.disc_code as DisciplineCode}
                          size="sm"
                        />
                      ) : null}
                      {isZoneCode(block?.zone_code) ? (
                        <ZoneBadge
                          code={block!.zone_code as ZoneCode}
                          size="sm"
                        />
                      ) : null}
                      {block?.level_n ? (
                        <LevelBadge n={block.level_n} size="sm" />
                      ) : null}
                      {block?.obj_name ? (
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                          {block.obj_name}
                        </span>
                      ) : null}
                      {editedByCoach ? (
                        <Badge
                          variant="secondary"
                          className="shrink-0"
                          title={
                            assignment.workout?.parent_workout_id != null
                              ? `Tu copia propia — deriva del entreno #${assignment.workout.parent_workout_id}`
                              : "Tu copia propia"
                          }
                        >
                          <Pencil aria-hidden="true" className="size-3" />
                          Editada por ti
                        </Badge>
                      ) : null}
                      {isStrength ? (
                        <Badge variant="secondary" className="shrink-0">
                          <Dumbbell aria-hidden="true" className="size-3" />
                          Fuerza
                        </Badge>
                      ) : null}
                      {isCustom ? (
                        <Badge variant="secondary" className="shrink-0">
                          Libre
                        </Badge>
                      ) : null}
                    </>
                  )}
                  <Badge
                    variant={
                      assignment.status === "completed"
                        ? "default"
                        : assignment.status === "skipped"
                          ? "outline"
                          : "secondary"
                    }
                    className="ml-auto"
                  >
                    {statusLabel(assignment.status)}
                  </Badge>
                </div>
                <SheetTitle>
                  {hasSession
                    ? assignment.session!.name
                    : assignment.workout
                      ? // El "· variación N" que iba aquí se RETIRA: decía el
                        // índice crudo, sin decir de cuántos ni con qué dureza.
                        // Esa información, completa, la da ahora la sección
                        // "Escalera de la celda" del cuerpo del sheet.
                        //
                        // Y el título ya NO es `Entrenamiento #1842`: ése era
                        // `workouts.id`, la clave primaria de la tabla, puesta
                        // de nombre. El repo ya tenía resuelto este problema
                        // exacto —«un workout suelto no tiene nombre propio»—
                        // en `lib/workouts/workout-title.ts`, la fuente ÚNICA
                        // que titula el `.zwo` y las dos rutas de export:
                        // disciplina · objetivo · notación. Se usa la misma
                        // aquí, así que el entreno se llama IGUAL en la ficha
                        // que en lo que llega a TrainingPeaks. El fallback lo
                        // elige el llamante (así lo documenta ese módulo): un
                        // rótulo genérico, nunca el id.
                        (workoutDisplayTitle({
                          disciplineCode: block?.disc_code ?? "",
                          objectiveName: block?.obj_name ?? null,
                          // La SERVIDA: el título lleva la notación, así que
                          // con la del catálogo el encabezado de la ficha
                          // contradecía a su propia dosis.
                          description: servida.texto,
                        }) ??
                          formatAssignmentTarget(assignment) ??
                          "Entreno del catálogo")
                      : isStrength
                        ? "Fuerza"
                        : "Entrenamiento libre"}
                </SheetTitle>
                <SheetDescription>
                  {formatLongDate(assignment.scheduled_date)}
                  {assignment.scheduled_time
                    ? ` · ${assignment.scheduled_time}`
                    : null}
                  {assignment.autoria === "tuya"
                    ? " · puesta por ti"
                    : assignment.autoria === "maquina"
                      ? " · de la máquina"
                      : null}
                </SheetDescription>
              </SheetHeader>

              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                {/* Lo planificado junto a lo hecho, como en TP; lo planificado, editable. */}
                <PlanificadoYHecho key={assignment.id} assignment={assignment} hecho={hecho} />
                {hasSession ? (
                  <SessionBody assignment={assignment} />
                ) : isStrength ? (
                  <StrengthBody
                    assignmentId={assignment.id}
                    items={assignment.strength_items ?? []}
                    doseTitle={assignment.custom_description}
                  />
                ) : (
                  <WorkoutBody
                    desc={desc}
                    avisoDosis={avisoDosis}
                    block={block}
                    weekInMeso={weekInMeso}
                    athleteLevelN={
                      block
                        ? (athleteLevels[block.disc_code] ?? block.level_n)
                        : 1
                    }
                    escalera={
                      block && escaleras
                        ? (escaleras.get(block.id) ?? null)
                        : null
                    }
                    workoutId={assignment.workout?.id ?? null}
                    plannedDurationS={assignment.planned_duration_s ?? null}
                  />
                )}

                {hasAthleteFeedback(assignment) ? (
                  <>
                    <Separator />
                    <AthleteFeedbackSection assignment={assignment} />
                  </>
                ) : null}

                {/* La CONVERSACIÓN va justo debajo del reporte del atleta y no
                    lo sustituye: el RPE/sensación/nota estructurados son el
                    REPORTE; el hilo es la conversación SOBRE ese reporte
                    (spec §5.1). `key` remonta la sección al cambiar de
                    asignación para que no arrastre el hilo anterior. */}
                <ConversationSection
                  key={assignment.id}
                  assignmentId={assignment.id}
                />

                {/* El selector también en las SESIONES: hasta ahora solo salía
                    para entrenos sueltos (`workout.block`), así que en una sesión
                    asignada el coach no podía ni fijar el override. Ahora que el
                    override SÍ se aplica (render + export), la sesión es
                    justamente el caso donde sustituye a un segmento real. Los
                    defaults de bloque solo existen en el entreno suelto. */}
                {(assignment.workout?.block || assignment.session) &&
                (warmupOptions.length > 0 || cooldownOptions.length > 0) ? (
                  <>
                    <Separator />
                    <AssignmentWarmupCooldownOverride
                      assignmentId={assignment.id}
                      warmupOptions={warmupOptions}
                      cooldownOptions={cooldownOptions}
                      overrideWarmupId={assignment.override_warmup_session_id}
                      overrideCooldownId={assignment.override_cooldown_session_id}
                      blockDefaultWarmupId={assignment.workout?.block?.default_warmup_session_id}
                      blockDefaultCooldownId={assignment.workout?.block?.default_cooldown_session_id}
                    />
                  </>
                ) : null}

                <Separator />
                <ExportSection
                  assignment={assignment}
                  periodizationId={periodizationId}
                />
              </div>

              <SheetFooter className="border-t border-border">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant={
                      assignment.status === "completed" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() =>
                      setStatus(
                        assignment.status === "completed"
                          ? "planned"
                          : "completed",
                      )
                    }
                    disabled={pending}
                  >
                    <Check aria-hidden="true" />
                    {assignment.status === "completed"
                      ? "Quitar completado"
                      : "Completar"}
                  </Button>
                  <Button
                    variant={
                      assignment.status === "skipped" ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() =>
                      setStatus(
                        assignment.status === "skipped" ? "planned" : "skipped",
                      )
                    }
                    disabled={pending}
                  >
                    <CircleSlash aria-hidden="true" />
                    {assignment.status === "skipped"
                      ? "Quitar saltado"
                      : "Saltar"}
                  </Button>
                  {/* Opcional (decisión 15): no cuenta como no hecha ni suma a lo previsto. Sin la columna, no se ofrece. */}
                  {assignment.opcional !== undefined ? (
                  <Button
                    variant={esOpcional ? "default" : "outline"}
                    size="sm"
                    aria-pressed={esOpcional}
                    onClick={alternarOpcional}
                    disabled={pending}
                    className="pointer-coarse:min-h-11"
                  >
                    <CircleDashed aria-hidden="true" />
                    Opcional
                  </Button>
                  ) : null}
                  <BotonCopiar
                    etiqueta="Copiar"
                    variant="outline"
                    texto={() => textoDeAsignaciones([assignment], { modo: "sesion" })}
                  />
                  {editableWorkout ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditOpen(true)}
                      disabled={pending}
                    >
                      <Pencil aria-hidden="true" />
                      Editar sesión
                    </Button>
                  ) : null}
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleQuitar}
                    disabled={pending}
                    className="ml-auto"
                    title="Se puede deshacer desde el aviso que sale abajo"
                  >
                    <Trash2 aria-hidden="true" />
                    Quitar
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="mover-a" className="text-xs text-muted-foreground">
                    Mover a
                  </label>
                  <Input
                    id="mover-a"
                    type="date"
                    value={moverA}
                    onChange={(e) => setMoverA(e.target.value)}
                    className="h-8 w-40 text-xs pointer-coarse:h-11"
                    disabled={pending}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleMover}
                    disabled={pending || !moverA || moverA === assignment.scheduled_date}
                  >
                    <ArrowRightLeft aria-hidden="true" />
                    Mover
                  </Button>
                  <span className="text-xs text-muted-foreground">Se puede deshacer.</span>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Editor de estructura (copy-on-write). `key` reinicia el borrador al
          cambiar de asignación o al re-apuntarse a la copia tras guardar. */}
      {assignment && editableWorkout ? (
        <AssignmentStructureEditor
          key={`${assignment.id}:${editableWorkout.id}`}
          assignmentId={assignment.id}
          disciplineCode={block!.disc_code as DisciplineCode}
          initialStructure={editableWorkout.structure}
          workoutDescription={editableWorkout.description}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      ) : null}

    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Sub-components                                                             */
/* -------------------------------------------------------------------------- */

/**
 * "Feedback del atleta" — RPE, sensación y nota libre que el atleta reporta
 * desde `entrenos-atleta` (RPC `athlete_log_assignment`). Antes de este
 * cambio solo se mostraba `athlete_feedback` (la nota); `athlete_rpe` y
 * `athlete_feeling` ya se capturaban desde hace meses pero no se pintaban en
 * ningún sitio del coach (docs/specs/app-atleta/mapa-y-divergencias.md §4.1).
 *
 * Solo se monta cuando `hasAthleteFeedback(assignment)` es true (ver caller)
 * — si el atleta no dejó nada, la sección entera se omite (mismo criterio que
 * `FeedbackTags` en entrenos-atleta/components/agenda/_shared.tsx: null en
 * vez de un hueco vacío o un "sin feedback" permanente en cada asignación
 * planificada que aún no ha ocurrido).
 *
 * Deliberadamente NO muestra fecha: no hay columna fiable para "cuándo dejó
 * el feedback el atleta" — ver la nota larga en
 * `lib/periodization/queries.ts` (`AssignmentRow.athlete_feeling`) sobre por
 * qué `completed_at` no sirve para esto (es cuándo se HIZO, no cuándo escribió).
 */
function AthleteFeedbackSection({ assignment }: { assignment: AssignmentRow }) {
  const rpeLabel = formatAthleteRpe(assignment.athlete_rpe);
  const feeling = formatAthleteFeeling(assignment.athlete_feeling);

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold text-muted-foreground">
        Feedback del atleta
      </h3>
      {rpeLabel || feeling ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {rpeLabel ? (
            <Badge variant="secondary" className="font-mono tabular-nums">
              RPE {rpeLabel}
            </Badge>
          ) : null}
          {feeling ? (
            <Badge variant="secondary">
              <span aria-hidden="true">{feeling.emoji}</span>
              {feeling.label}
            </Badge>
          ) : null}
        </div>
      ) : null}
      {assignment.athlete_feedback ? (
        <p className="whitespace-pre-wrap text-sm text-foreground">
          {assignment.athlete_feedback}
        </p>
      ) : null}
    </section>
  );
}

/**
 * "Conversación" — el hilo coach<->atleta anclado a ESTA asignación
 * (F0 de docs/specs/comunicacion-coach-atleta/spec.md).
 *
 * Va DEBAJO de `AthleteFeedbackSection` y no la sustituye: el RPE/sensación/
 * nota son el REPORTE estructurado del atleta; esto es la conversación sobre
 * ese reporte. Hasta ahora el canal era half-duplex — el atleta hablaba y el
 * coach no tenía ningún camino dentro del producto para contestar.
 *
 * DEPLOY-GATED: `fetchThreadForAssignment` devuelve `null` cuando la migración
 * no está aplicada (o la lectura falla) y entonces la sección NO se monta —
 * mejor ausente que un hilo vacío que se leería como "aquí no habéis hablado".
 *
 * MARCAR LEÍDO AUTOMÁTICO al abrir (decisión abierta #4 de la spec): abrir el
 * sheet por otra razón —editar el calentamiento— también marca leído, y se
 * asume: el coste de un "leído" de más es menor que el de badges que nunca se
 * apagan. Corre una sola vez por montaje (`markedRef`), y la sección se
 * remonta por `key={assignment.id}`.
 */
function ConversationSection({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const [messages, setMessages] = React.useState<CoachAthleteMessage[] | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const markedRef = React.useRef(false);

  // `loading` arranca en true y NO se reinicia aquí: la sección se remonta por
  // `key={assignment.id}`, así que un `setLoading(true)` dentro del efecto
  // solo añadiría un render en cascada (regla react-hooks/set-state-in-effect).
  React.useEffect(() => {
    let alive = true;
    void fetchThreadForAssignment(assignmentId).then((thread) => {
      if (!alive) return;
      setMessages(thread);
      setLoading(false);
      // Solo se marca leído si hay algo del atleta sin leer: así no se
      // dispara una escritura por cada apertura de sheet.
      const pendingUnread =
        thread?.some((m) => m.sender_role === "athlete" && m.read_at === null) ??
        false;
      if (pendingUnread && !markedRef.current) {
        markedRef.current = true;
        void markThreadReadAsCoach(assignmentId).then(() => {
          // Repinta el calendario para apagar el punto ámbar de la tarjeta.
          router.refresh();
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [assignmentId, router]);

  async function handleSubmit(body: string): Promise<string | null> {
    const res = await postMessageAsCoach({ assignmentId, body });
    if (!res.ok) return res.error;
    // Se relee el hilo en vez de insertar la burbuja a mano: la fila real trae
    // su `created_at` y su `id` de la BD, y así el orden no depende del reloj
    // del navegador.
    const fresh = await fetchThreadForAssignment(assignmentId);
    if (fresh) setMessages(fresh);
    return null;
  }

  // Feature no disponible (tabla sin aplicar / lectura fallida): ni separador
  // ni encabezado — la sección desaparece entera.
  if (!loading && messages === null) return null;

  return (
    <>
      <Separator />
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Conversación
        </h3>
        <CoachAthleteThread
          messages={messages ?? []}
          viewerRole="coach"
          onSubmit={handleSubmit}
          loading={loading}
          emptyLabel="Todavía no habéis hablado sobre esta sesión."
        />
      </section>
    </>
  );
}

function ExportSection({
  assignment,
  periodizationId,
}: {
  assignment: AssignmentRow;
  periodizationId: string;
}) {
  // (La línea de gomas de los días de nado se declara más abajo: la decide la
  // acción que compone la sesión, que es quien lee las otras sesiones del día.)

  // Predicción PURA (sin round-trip) de si esta sesión sale como .zwo o texto,
  // para etiquetar el botón y avisar de la cobertura con honestidad.
  const zwo = React.useMemo(() => assignmentZwo(assignment), [assignment]);

  // Entreno directo (no-sesión): ofrecemos copiar bloques/descripción del
  // modelo dual al portapapeles. La disciplina sale del bloque del workout.
  const workout = assignment.workout;
  const workoutDisc = workout?.block?.disc_code;
  const showCopyDual = !!workout && isDisciplineCode(workoutDisc);

  /* LA SESIÓN COMPLETA (2026-08-17). Su encargo: *«cuando lo exporte desde la
     periodización, COMPLETO, FUNCIONAL y con su entreno de calentamiento y
     enfriamiento»*.

     Un *workout suelto* —el caso normal del calendario— no trae segmentos: sus
     piezas viven en `workout_blocks.default_warmup_session_id`/`_cooldown_*`,
     que hasta hoy solo se usaban para prerrellenar el desplegable de override.
     Así que el botón de copiar mandaba el bloque principal a pelo, sin calentar
     y sin soltar. Se piden al abrir la ficha, no antes: es una lectura extra y
     solo hace falta cuando él está mirando ESTE entreno. */
  const [sesionCompleta, setSesionCompleta] = React.useState<
    | { fase: "cargando" }
    | { fase: "error"; mensaje: string }
    | { fase: "listo"; datos: SesionCompletaParaCopiar }
  >({ fase: "cargando" });
  const workoutId = workout?.id;

  // Cualquier cosa que cambie la petición → vuelve a «cargando» (ajuste de
  // estado durante el render; el efecto de abajo solo lee).
  const entradasDeLaSesion = [
    showCopyDual,
    workoutId,
    assignment.id,
    assignment.override_warmup_session_id,
    assignment.override_cooldown_session_id,
    assignment.planned_duration_s,
    assignment.marco_editado,
  ];
  const [entradasVistas, setEntradasVistas] = React.useState(entradasDeLaSesion);
  if (entradasVistas.some((v, i) => v !== entradasDeLaSesion[i])) {
    setEntradasVistas(entradasDeLaSesion);
    if (showCopyDual && workoutId != null) setSesionCompleta({ fase: "cargando" });
  }

  React.useEffect(() => {
    if (!showCopyDual || workoutId == null) return;
    let vivo = true;
    componerSesionParaCopiar({
      workout_id: workoutId,
      override_warmup_session_id: assignment.override_warmup_session_id,
      override_cooldown_session_id: assignment.override_cooldown_session_id,
      // Puesta con su duración («Pide un entreno»): el resto en Z1-Z2 va dentro.
      duracion_pedida_s: assignment.planned_duration_s ?? null,
      // Si viene de un hueco del grupo, el marco (calentar y soltar) es el común.
      assignment_id: assignment.id,
      // El que él editó manda sobre el calculado.
      marco_editado: assignment.marco_editado ?? null,
    })
      .then((res) => {
        if (!vivo) return;
        setSesionCompleta(
          res.ok ? { fase: "listo", datos: res.data } : { fase: "error", mensaje: res.error },
        );
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» NUNCA se sirve como «no hay datos» (P0).
        console.error("[ExportSection] fallo componiendo la sesión completa:", err);
        setSesionCompleta({
          fase: "error",
          mensaje: "No se pudo leer el calentamiento y la vuelta a la calma de este entreno.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [
    showCopyDual,
    workoutId,
    assignment.id,
    assignment.override_warmup_session_id,
    assignment.override_cooldown_session_id,
    assignment.planned_duration_s,
    assignment.marco_editado,
  ]);

  const piezas = sesionCompleta.fase === "listo" ? sesionCompleta.datos : null;

  // La línea de gomas de hombro de los días de nado (19-oct): la decide la
  // acción de arriba (lee las otras sesiones del día) y el texto entero de la
  // sesión lleva la MISMA que el botón de copiar. Hasta que llega, sale sin ella.
  const lineaDeGomas = piezas?.lineaDeGomas ?? null;
  const exportSession = React.useMemo(
    () => buildExportSessionFromAssignment(assignment, null, lineaDeGomas),
    [assignment, lineaDeGomas],
  );
  const plainText = React.useMemo(() => {
    if (!exportSession) return "";
    // Intensidad como zona + % del umbral (DEFAULT_ZONE_DEFINITIONS). El ritmo
    // absoluto del atleta NO se exporta: TP lo calcula desde su perfil en TP.
    return sessionToPlainText({ session: exportSession });
  }, [exportSession]);

  // Aviso honesto cuando NO hay .zwo (natación / sin estructura estructurable).
  // "Copiar" es la alternativa real (pega texto en TP); el CSV NO lo es — ver
  // la sección separada más abajo — así que no se nombra aquí.
  const zwoUnavailableNote =
    zwo && !zwo.ok
      ? zwo.reason === "swim"
        ? "Natación: va como texto"
        : "Sin equivalente en .zwo: va como texto"
      : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Exportar a TrainingPeaks
        </h3>
        {showCopyDual ? (
          <>
            {/* Lo SERVIDO, no lo del catálogo: este botón es lo que el coach
                pega en TrainingPeaks, así que tiene que decir lo mismo que la
                tarjeta, que el CSV y que el `.zwo`. Con `workout.description`
                a pelo, la vista previa rotulada «es lo que lee tu atleta»
                enseñaba «208' continuo Z2» debajo de una cabecera de 3h.
                (`lib/workouts/assignment-prescription.ts`.) */}
            <CopyToTrainingPeaks
              structure={
                estructuraServida(assignment, workout.structure) ??
                workout.structure
              }
              description={
                prescripcionServida(assignment).texto ?? workout.description
              }
              disciplineCode={workoutDisc as DisciplineCode}
              warmup={piezas?.calentamiento}
              cooldown={piezas?.vueltaALaCalma}
              contexto={piezas?.contexto}
            />
            {/* Mientras se compone, se DICE — si no, el botón parece listo y
                copiaría solo el principal sin avisar de que faltan las piezas. */}
            {sesionCompleta.fase === "cargando" ? (
              <p className="text-xs text-muted-foreground">
                Buscando tu calentamiento y tu vuelta a la calma…
              </p>
            ) : null}
            {sesionCompleta.fase === "error" ? (
              <p className="text-xs text-destructive">
                {sesionCompleta.mensaje} · se copia solo el principal
              </p>
            ) : null}
            {piezas && !piezas.calentamiento && !piezas.vueltaALaCalma ? (
              <p className="text-xs text-muted-foreground">
                Sin calentamiento ni vuelta a la calma: se copia solo el principal
              </p>
            ) : null}
          </>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {zwo?.ok ? (
            <ZwoExportButton
              type="session"
              periodizationId={periodizationId}
              assignmentId={assignment.id}
              label="Descargar .zwo"
              icon="download"
            />
          ) : null}
          <CopyTextButton text={plainText} />
        </div>
        {/* EL TEXTO COMPUESTO, VISIBLE. Es el que acaba en TrainingPeaks y el
            que lee el atleta, y hasta hoy `sessionToPlainText` lo calculaba
            aquí mismo para entregárselo al botón SIN PINTARLO: la única forma
            de saber qué salía era copiarlo y pegarlo allí. La parte medible de
            una sesión no es texto —viaja en el `.zwo`— así que aquí solo se
            enseña el texto, sin hueco de bloques que no existe. */}
        {/* El rótulo lo distingue del OTRO desplegable de esta misma sección
            (el de «Copiar bloques»/«Copiar descripción», que enseña las dos
            cadenas por separado). Dos «Mira lo que se copia» seguidos en el
            mismo panel no se distinguirían, y son cosas distintas: aquél son
            las dos partes sueltas, éste el texto entero de la sesión. */}
        <VistaPreviaEnvio
          descripcion={plainText}
          tituloDescripcion="El texto entero"
          ayudaDescripcion=""
          resumen="Mira el texto de la sesión entera"
        />
        {zwo?.ok && zwo.degradedSteps > 0 ? (
          <p className="text-xs text-muted-foreground">
            {zwo.degradedSteps === 1
              ? "1 paso sin equivalente en .zwo (va como texto)"
              : `${zwo.degradedSteps} pasos sin equivalente en .zwo (van como texto)`}
          </p>
        ) : null}
        {zwoUnavailableNote ? (
          <p className="text-xs text-muted-foreground">{zwoUnavailableNote}</p>
        ) : null}
      </section>

      {/* Hoja de referencia (CSV) — DELIBERADAMENTE fuera de "Exportar a
          TrainingPeaks": TP no tiene botón de importar CSV para planes
          (docs/specs/trainingpeaks-export/plan-completo.md §1.2), así que
          agruparla con Copiar/.zwo (que sí aterrizan en TP) prometía una vía
          de entrada que no existe. Sigue siendo útil como hoja de trabajo
          (Excel/Sheets) o para un puente de terceros — por eso se conserva,
          solo que con su propio rótulo honesto. */}
      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Hoja de referencia (CSV)
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <CsvExportButton
            type="session"
            periodizationId={periodizationId}
            assignmentId={assignment.id}
            label="Descargar CSV"
            icon="download"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          No se importa en TrainingPeaks
        </p>
      </section>
    </div>
  );
}

function SessionHeaderBadges({ assignment }: { assignment: AssignmentRow }) {
  const session = assignment.session!;
  // La cabecera suma los MISMOS segmentos que `SessionBody` pinta debajo: los
  // EFECTIVOS (con el override de calentamiento / vuelta a la calma aplicado).
  // Con la suma en crudo, un calentamiento sustituido dejaba el total de la
  // cabecera contando la pieza vieja — incoherente con la lista de justo
  // debajo. (`total_duration_estimate_s` es la estimación guardada de la
  // sesión de catálogo; cuando existe sigue mandando, como en el resto de la
  // app.)
  const segments = scaleWarmupForDisplay(
    assignmentEffectiveSegments(assignment),
    session.discipline.code,
  );
  const total =
    session.total_duration_estimate_s ??
    segments.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);

  // Detección de brick: ≥2 disciplinas efectivas distintas entre los segmentos.
  // Los segmentos de transición heredan la disciplina de la sesión (discipline_code
  // null) → no cuentan como segunda disciplina, no confunden el detector.
  const brickSegInputs = segments.map((s) => ({
    disciplineCode: s.discipline_code ?? null,
    durationSeconds: s.duration_seconds ?? null,
    volumeMeters: s.volume_meters ?? null,
  }));
  const isBrick = isBrickSession(brickSegInputs, session.discipline.code);
  const brickDisciplines = isBrick
    ? disciplinesPresent(brickSegInputs, session.discipline.code)
    : null;

  return (
    <>
      {isBrick && brickDisciplines ? (
        <>
          {/* Muestra los iconos de AMBAS disciplinas del brick, sin etiqueta
              (showLabel=false) para no repetir el nombre que ya da brickLabel). */}
          {brickDisciplines.map((code) =>
            isDisciplineCode(code) ? (
              <DisciplineBadge key={code} code={code} size="sm" showLabel={false} />
            ) : null,
          )}
          <Badge variant="secondary" className="shrink-0">
            {brickLabel(brickDisciplines)}
          </Badge>
        </>
      ) : isDisciplineCode(session.discipline.code) ? (
        <DisciplineBadge code={session.discipline.code} size="sm" />
      ) : null}
      <Badge variant="outline" className="shrink-0">
        Sesión
      </Badge>
      {total > 0 ? (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatDuration(total)}
        </span>
      ) : null}
    </>
  );
}

interface BlockInfo {
  id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  progression_rules: any | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
}

function WorkoutBody({
  desc,
  avisoDosis = null,
  block,
  weekInMeso,
  athleteLevelN,
  escalera = null,
  workoutId = null,
  plannedDurationS = null,
}: {
  desc: string;
  /**
   * Una línea cuando el plan fija una dosis que SU texto no puede expresar sin
   * inventar qué parte encoge (`avisoDeDosisDistinta`). `null` si no aplica.
   */
  avisoDosis?: string | null;
  block: BlockInfo | null;
  weekInMeso: number;
  athleteLevelN: number;
  /** Escalera de la celda de este entreno (ver `fetch-escaleras.ts`). */
  escalera?: EscaleraDeCelda | null;
  /** El workout servido — el que se destaca dentro de la escalera. */
  workoutId?: number | null;
  /**
   * `workout_assignments.planned_duration_s` — la duración que el PLAN fija
   * para ESTA sesión. MANDA sobre la del catálogo y sobre la resuelta por la
   * progresión (ver `displayDuration` más abajo).
   */
  plannedDurationS?: number | null;
}) {
  // DÓNDE ESTÁ este entreno en la escalera de su celda. `null` cuando el
  // llamante no trajo las escaleras (prop opcional): la sección no se monta y
  // el sheet queda como estaba.
  const posicion = React.useMemo(
    () =>
      block
        ? situarEnLaEscalera({
            escalera,
            zona: block.zone_code ?? null,
            workoutId,
          })
        : null,
    [block, escalera, workoutId],
  );
  // Resolve progression if block has rules
  const resolved = React.useMemo(() => {
    if (!block?.progression_rules) return null;
    return resolveBlockFor(
      {
        id: block.id,
        structure: null,
        progression_rules: block.progression_rules as ProgressionRules,
      },
      athleteLevelN,
      weekInMeso,
    );
  }, [block, athleteLevelN, weekInMeso]);

  // Una única fuente de verdad: la progresión "está activa" si y solo si
  // `resolveBlockFor` devolvió un valor > 0. `computed_value === 0` significa
  // que las reglas existen pero no pudieron resolverse (nivel no definido,
  // modo relativo sin semilla medible, etc.): en ese caso la píldora NO se
  // muestra y los números caen al base — así píldora y números SIEMPRE
  // coinciden. Sin esta guarda la píldora decía "Descarga" mientras los
  // números mostraban el bloque sin modificar.
  const progressionResolved = !!resolved && resolved.computed_value > 0;
  const isDeload = progressionResolved ? resolved!.is_deload : false;

  // Métricas derivadas de la progresión (solo cuando está activa).
  //
  // LA DURACIÓN DEL PLAN VA DELANTE DE LAS DOS. `planned_duration_s` es lo
  // último que se escribe —el motor la pone DESPUÉS de elegir el peldaño,
  // cuando recorta o alarga la pieza compartida para este atleta y esta
  // semana—, así que si está, es la prescripción. Esta ficha es la que se
  // exporta: aquí decía 3h 28' (catálogo) donde el plan fija 3h 00'.
  //
  // Las dos fuentes NO chocan hoy: de las 630 asignaciones con duración de
  // plan, **0** tienen reglas de progresión en su bloque (medido 2026-08-30).
  // Si algún día chocan, quién manda es decisión del entrenador; el orden que
  // se deja escrito aquí es «lo que el plan fijó explícitamente gana».
  const displayDuration =
    plannedDurationS ??
    (progressionResolved
      ? (block?.progression_rules?.dimension === "duration_s" ? resolved!.computed_value : block?.target_duration_seconds)
      : block?.target_duration_seconds);
  const displayVolume = progressionResolved
    ? (block?.progression_rules?.dimension === "distance_m" ? resolved!.computed_value : block?.target_volume_meters)
    : block?.target_volume_meters;

  return (
    <>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Descripción
        </h3>
        <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed text-foreground">
          {desc}
        </pre>
        {/* Su notación se sirve como la escribió, así que aquí conviven dos
            números y hay que decir cuál manda: el del plan (la regla de
            `lib/workouts/assignment-duration.ts`). Reescribir un «30' suaves +
            6x40" progresivos + 5' suaves» a 15 minutos exigiría decidir qué
            parte encoge, y esa decisión es del entrenador. */}
        {avisoDosis ? (
          <p className="text-xs text-amber-600 dark:text-amber-500">
            {avisoDosis} — manda el plan
          </p>
        ) : null}
      </section>

      {block ? (
        <>
          <Separator />
          <section className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              {/* «Bloque» era la peor colisión de vocabulario de esta pantalla
                  (docs/biblioteca/VOCABULARIO.md, colisión nº 1): esto es UNA
                  fila de `workout_blocks` —UN nivel—, mientras que el «bloque»
                  del entrenador es otra cosa (en periodización, el mesociclo;
                  en la biblioteca, la familia con sus diez niveles). Misma
                  palabra, dos cosas, y nada avisaba. Se rotula por lo que la
                  sección ENSEÑA —la dosis objetivo de este entreno— y así
                  ninguna palabra suya queda usada con el sentido del código. */}
              <h3 className="text-xs font-semibold text-muted-foreground">
                Dosis objetivo
              </h3>
              {progressionResolved ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-medium leading-none",
                    isDeload
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
                  )}
                >
                  <TrendingUp className="size-2.5" aria-hidden="true" />
                  {isDeload ? `Semana ${weekInMeso} · Descarga` : `Semana ${weekInMeso} · Auto-progresión`}
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  Duración
                </span>
                <span className="font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatDuration(displayDuration ?? null)}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  Volumen
                </span>
                <span className="font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatVolume(displayVolume ?? null)}
                </span>
              </div>
            </div>
          </section>

          {/* LA ESCALERA. Va justo debajo del bloque porque es la MISMA celda
              mirada desde dentro: arriba la coordenada y su dosis objetivo,
              aquí el peldaño que toca y sus hermanos. */}
          {posicion ? (
            <>
              <Separator />
              <EscaleraDeLaCelda posicion={posicion} />
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/**
 * Techo de espera de una mutación de fuerza. Una server action puede no
 * resolver NUNCA (la cola de acciones del App Router es serie: si una acción
 * anterior se queda aplicando un árbol RSC que no termina, las siguientes ni
 * siquiera salen por la red). Sin este techo, el `await` no vuelve, el `finally`
 * no llega y el botón gira para siempre — el peor estado posible, porque el
 * coach no sabe si guardó o no.
 */
const STRENGTH_ACTION_TIMEOUT_MS = 30_000;

type StrengthResult = { ok: true } | { ok: false; error: string };

/**
 * Envuelve una server action de fuerza para que SIEMPRE resuelva: nunca lanza,
 * nunca se cuelga. Cualquier rechazo (throw en el servidor → promesa rechazada
 * en el cliente) o cualquier espera por encima del techo se traduce a un
 * `{ ok: false, error }` que el llamante pinta como toast.
 */
async function runStrengthAction(
  op: () => Promise<{ ok: boolean; error?: string }>,
): Promise<StrengthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([
      op(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("__timeout__")),
          STRENGTH_ACTION_TIMEOUT_MS,
        );
      }),
    ]);
    if (res.ok) return { ok: true };
    return { ok: false, error: res.error ?? "No hemos podido guardar el cambio." };
  } catch (err) {
    const timedOut = err instanceof Error && err.message === "__timeout__";
    return {
      ok: false,
      error: timedOut
        ? "El servidor no ha respondido en 30 s. Recarga la página para comprobar si el cambio llegó a guardarse."
        : "No hemos podido contactar con el servidor. Vuelve a intentarlo.",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Cuerpo de una sesión de FUERZA (spec-v3 §2.4). Lista ordenada por `ord`, cada
 * línea con el formato de su RÉGIMEN. El resumen del entrenador
 * (`custom_description`, la dosis del principal) queda de subtítulo para no
 * perder la información que ya se veía. Estado vacío cuando no hay ítems
 * detallados (backfill pendiente, decisión D).
 *
 * EDITABLE (P0 auditoría UI): el coach puede editar la dosis de cada línea
 * (series/reps/duración/%1RM/descanso/nota/principal), añadir un ejercicio del
 * catálogo, borrarlo o reordenarlo — cableado a `strength-actions.ts`. Cada
 * mutación exitosa hace `router.refresh()` para que la lista deje de estar
 * stale. La zod/ownership/RLS ya vive en las actions; aquí solo se recogen los
 * campos, se comunica idle→saving→saved/error y se garantiza que el estado
 * SIEMPRE vuelve a idle (`runStrengthAction` + `finally`).
 */
function StrengthBody({
  assignmentId,
  items,
  doseTitle,
}: {
  assignmentId: string;
  items: StrengthAssignmentItem[];
  doseTitle: string | null;
}) {
  const router = useRouter();
  const ordered = React.useMemo(
    () => [...items].sort((a, b) => a.ord - b.ord),
    [items],
  );

  const [editingId, setEditingId] = React.useState<number | null>(null);
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const [reordering, setReordering] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);

  const onDelete = React.useCallback(
    async (itemId: number) => {
      setBusyId(itemId);
      try {
        const res = await runStrengthAction(() => deleteStrengthItem(itemId));
        if (res.ok) {
          toast.success("Ejercicio eliminado.");
          router.refresh();
        } else {
          toast.error(res.error);
        }
      } finally {
        setBusyId(null);
      }
    },
    [router],
  );

  const onMove = React.useCallback(
    async (index: number, dir: -1 | 1) => {
      const target = index + dir;
      if (target < 0 || target >= ordered.length) return;
      const next = [...ordered];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved!);
      setReordering(true);
      try {
        const res = await runStrengthAction(() =>
          reorderStrengthItems(
            assignmentId,
            next.map((i) => i.id),
          ),
        );
        if (res.ok) {
          router.refresh();
        } else {
          toast.error(res.error);
        }
      } finally {
        setReordering(false);
      }
    },
    [assignmentId, ordered, router],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold text-muted-foreground">
            Sesión de fuerza
          </h3>
          {doseTitle ? (
            <p className="font-mono text-xs text-muted-foreground">{doseTitle}</p>
          ) : null}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-7 shrink-0 gap-1 text-xs pointer-coarse:h-11"
          onClick={() => setAddOpen((v) => !v)}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Añadir ejercicio
        </Button>
      </div>

      {addOpen ? (
        <StrengthAddForm
          assignmentId={assignmentId}
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            router.refresh();
          }}
        />
      ) : null}

      {ordered.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-md border border-dashed border-border py-6 text-center">
          <Dumbbell className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">
            Sin ejercicios
          </p>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {ordered.map((item, index) =>
            editingId === item.id ? (
              <StrengthItemEditor
                key={item.id}
                item={item}
                onClose={() => setEditingId(null)}
                onSaved={() => {
                  setEditingId(null);
                  router.refresh();
                }}
              />
            ) : (
              <StrengthItemLine
                key={item.id}
                item={item}
                index={index}
                total={ordered.length}
                busy={busyId === item.id || reordering}
                onEdit={() => setEditingId(item.id)}
                onDelete={() => onDelete(item.id)}
                onMoveUp={() => onMove(index, -1)}
                onMoveDown={() => onMove(index, 1)}
              />
            ),
          )}
        </ol>
      )}
    </section>
  );
}

/** Formatea la dosis de una línea según su régimen (spec-v3 §2.4). */
function formatStrengthDose(item: StrengthAssignmentItem): string {
  const rest = `R ${formatStrengthRest(item.rest_s)}`;
  switch (item.regimen) {
    case "carga": {
      const pct = item.pct_1rm != null ? ` · ~${item.pct_1rm}% 1RM` : "";
      return `${item.sets} × ${item.reps ?? "—"}${pct} · ${rest}`;
    }
    case "tiempo":
      return `${item.sets} × ${item.duration_s ?? "—"}s · ${rest}`;
    case "contactos":
      return `${item.sets} × ${item.reps ?? "—"} saltos · ${rest}`;
    case "reps":
    default:
      return `${item.sets} × ${item.reps ?? "—"} · ${rest}`;
  }
}

function StrengthItemLine({
  item,
  index,
  total,
  busy,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: {
  item: StrengthAssignmentItem;
  index: number;
  total: number;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  return (
    <li className="flex gap-2 rounded-md border border-border bg-card px-3 py-2">
      {item.media_url ? (
        <StrengthMediaThumb url={item.media_url} name={item.name} />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium text-foreground">{item.name}</span>
        {item.principal ? (
          <Badge variant="outline" className="shrink-0 text-xs">
            Principal
          </Badge>
        ) : null}
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          {formatStrengthDose(item)}
        </span>
      </div>
      {item.note ? (
        <p className="text-xs text-muted-foreground">{item.note}</p>
      ) : item.catalog_note ? (
        <p className="text-xs text-muted-foreground">{item.catalog_note}</p>
      ) : null}

      <div className="mt-1 flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className={`size-6 text-muted-foreground ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
          disabled={busy || index === 0}
          onClick={onMoveUp}
          aria-label="Subir ejercicio"
          title="Subir"
        >
          <ArrowUp className="size-3.5" aria-hidden="true" />
          <TouchLabel>Subir</TouchLabel>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={`size-6 text-muted-foreground ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
          disabled={busy || index === total - 1}
          onClick={onMoveDown}
          aria-label="Bajar ejercicio"
          title="Bajar"
        >
          <ArrowDown className="size-3.5" aria-hidden="true" />
          <TouchLabel>Bajar</TouchLabel>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1 px-1.5 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
          disabled={busy}
          onClick={onEdit}
        >
          <Pencil className="size-3" aria-hidden="true" />
          Editar
        </Button>
        {confirmDelete ? (
          <span className="ml-auto flex items-center gap-1">
            <span className="text-xs text-muted-foreground">¿Borrar?</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              No
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="h-6 px-1.5 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
              disabled={busy}
              onClick={onDelete}
            >
              {busy ? (
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                "Sí, borrar"
              )}
            </Button>
          </span>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className={`ml-auto size-6 text-muted-foreground hover:text-destructive ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            aria-label="Borrar ejercicio"
            title="Borrar"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <TouchLabel>Borrar</TouchLabel>
          </Button>
        )}
      </div>
      </div>
    </li>
  );
}

/** Extensiones de vídeo reconocidas en `media_url` (mismos 3 mime types que
 * acepta el bucket `strength-media`, ver la migración del bucket). Sin
 * columna `media_type` propia: el catálogo es 39 filas, la extensión del
 * path ya basta para distinguir foto de vídeo. */
const STRENGTH_VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;

/**
 * Miniatura clicable del ejercicio (spec de esta pantalla, ver
 * `docs/specs/gym-fuerza`): foto → recorte cuadrado; vídeo → icono de play
 * (sin reproductor inline, abre el fichero en pestaña nueva). Bucket público:
 * la URL ya es servible tal cual, sin firmar.
 */
// Exportado SOLO para test (assignment-detail-sheet.strength-media.test.tsx):
// el resto del fichero se consume vía <AssignmentDetailSheet>, esta es la
// única pieza nueva que merece un render test aislado sin arrastrar el sheet
// entero (Base UI Dialog, useRouter, copiloto...).
export function StrengthMediaThumb({ url, name }: { url: string; name: string }) {
  const isVideo = STRENGTH_VIDEO_EXT_RE.test(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted"
      title={isVideo ? `Ver vídeo — ${name}` : `Ver foto — ${name}`}
    >
      {isVideo ? (
        <Play className="size-4 text-muted-foreground" aria-hidden="true" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- bucket público de Storage, next/image no está configurado en este proyecto.
        <img src={url} alt="" className="size-full object-cover" />
      )}
    </a>
  );
}

/**
 * Editor inline de la dosis de una línea de fuerza. Los campos visibles
 * dependen del RÉGIMEN del ejercicio (que NO cambia al editar — es del
 * catálogo): `carga` muestra reps + %1RM; `reps`/`contactos` solo reps;
 * `tiempo` solo duración. Llama a `updateStrengthItem` con el patch.
 */
function StrengthItemEditor({
  item,
  onClose,
  onSaved,
}: {
  item: StrengthAssignmentItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [sets, setSets] = React.useState(String(item.sets));
  const [reps, setReps] = React.useState(item.reps != null ? String(item.reps) : "");
  const [durationS, setDurationS] = React.useState(
    item.duration_s != null ? String(item.duration_s) : "",
  );
  const [pct, setPct] = React.useState(item.pct_1rm != null ? String(item.pct_1rm) : "");
  const [restS, setRestS] = React.useState(String(item.rest_s));
  const [note, setNote] = React.useState(item.note ?? "");
  const [principal, setPrincipal] = React.useState(item.principal);
  const [saving, setSaving] = React.useState(false);

  const showReps = item.regimen !== "tiempo";
  const showDuration = item.regimen === "tiempo";
  const showPct = item.regimen === "carga";

  const onSave = React.useCallback(async () => {
    if (saving) return;
    const setsN = Number(sets);
    const restN = Number(restS);
    if (!Number.isFinite(setsN) || setsN < 1) {
      toast.error("Series ≥ 1.");
      return;
    }
    if (!Number.isFinite(restN) || restN < 0) {
      toast.error("Descanso ≥ 0.");
      return;
    }
    const patch: Parameters<typeof updateStrengthItem>[1] = {
      sets: setsN,
      rest_s: restN,
      note: note.trim() ? note.trim() : null,
      principal,
    };
    if (showReps) patch.reps = reps.trim() ? Number(reps) : null;
    if (showDuration) patch.duration_s = durationS.trim() ? Number(durationS) : null;
    if (showPct) patch.pct_1rm = pct.trim() ? Number(pct) : null;

    setSaving(true);
    try {
      const res = await runStrengthAction(() => updateStrengthItem(item.id, patch));
      if (res.ok) {
        toast.success("Ejercicio actualizado.");
        onSaved();
      } else {
        toast.error(res.error);
      }
    } finally {
      // Pase lo que pase —error, rechazo, cuelgue— el botón vuelve a idle y el
      // coach puede reintentar. Nunca un spinner que no acaba.
      setSaving(false);
    }
  }, [
    saving,
    sets,
    restS,
    note,
    principal,
    reps,
    durationS,
    pct,
    showReps,
    showDuration,
    showPct,
    item.id,
    onSaved,
  ]);

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2.5">
      <span className="text-sm font-medium text-foreground">{item.name}</span>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Series" value={sets} onChange={setSets} min={1} />
        <NumField label="Descanso (s)" value={restS} onChange={setRestS} min={0} />
        {showReps ? (
          <NumField label="Repeticiones" value={reps} onChange={setReps} min={1} />
        ) : null}
        {showDuration ? (
          <NumField
            label="Duración (s)"
            value={durationS}
            onChange={setDurationS}
            min={1}
          />
        ) : null}
        {showPct ? (
          <NumField label="%1RM" value={pct} onChange={setPct} min={1} max={100} />
        ) : null}
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Nota
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          className="h-8 text-xs pointer-coarse:h-11"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-foreground pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={principal}
          onChange={(e) => setPrincipal(e.target.checked)}
        />
        Ejercicio principal
      </label>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs pointer-coarse:h-11"
          disabled={saving}
          onClick={onClose}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          className="h-7 text-xs pointer-coarse:h-11"
          disabled={saving}
          onClick={onSave}
        >
          {saving ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-3.5" aria-hidden="true" />
          )}
          Guardar
        </Button>
      </div>
    </li>
  );
}

/** Formulario de "añadir ejercicio": selector del catálogo + dosis por régimen. */
function StrengthAddForm({
  assignmentId,
  onClose,
  onSaved,
}: {
  assignmentId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [options, setOptions] = React.useState<StrengthExerciseOption[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [exerciseId, setExerciseId] = React.useState<number | null>(null);
  const [sets, setSets] = React.useState("3");
  const [reps, setReps] = React.useState("10");
  const [durationS, setDurationS] = React.useState("30");
  const [pct, setPct] = React.useState("");
  const [restS, setRestS] = React.useState("120");
  const [note, setNote] = React.useState("");
  const [principal, setPrincipal] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    void listStrengthExercises().then((res) => {
      if (!alive) return;
      if (res.ok) {
        setOptions(res.data ?? []);
        setExerciseId((res.data ?? [])[0]?.id ?? null);
      } else {
        setLoadError(res.error);
        setOptions([]);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const selected = React.useMemo(
    () => options?.find((o) => o.id === exerciseId) ?? null,
    [options, exerciseId],
  );
  const regimen = selected?.regimen ?? "reps";
  const showReps = regimen !== "tiempo";
  const showDuration = regimen === "tiempo";
  const showPct = regimen === "carga";

  const onSave = React.useCallback(async () => {
    if (saving) return;
    if (exerciseId == null) {
      toast.error("Elige un ejercicio.");
      return;
    }
    const setsN = Number(sets);
    const restN = Number(restS);
    if (!Number.isFinite(setsN) || setsN < 1) {
      toast.error("Series ≥ 1.");
      return;
    }
    if (!Number.isFinite(restN) || restN < 0) {
      toast.error("Descanso ≥ 0.");
      return;
    }
    const input: Parameters<typeof addStrengthItem>[1] = {
      exercise_id: exerciseId,
      sets: setsN,
      rest_s: restN,
      note: note.trim() ? note.trim() : null,
      principal,
    };
    if (showReps) input.reps = reps.trim() ? Number(reps) : null;
    if (showDuration) input.duration_s = durationS.trim() ? Number(durationS) : null;
    if (showPct && pct.trim()) input.pct_1rm = Number(pct);

    setSaving(true);
    try {
      const res = await runStrengthAction(() => addStrengthItem(assignmentId, input));
      if (res.ok) {
        toast.success("Ejercicio añadido.");
        onSaved();
      } else {
        toast.error(res.error);
      }
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    exerciseId,
    sets,
    restS,
    note,
    principal,
    reps,
    durationS,
    pct,
    showReps,
    showDuration,
    showPct,
    assignmentId,
    onSaved,
  ]);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground">
          Añadir ejercicio
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 text-muted-foreground"
          onClick={onClose}
          aria-label="Cerrar"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      {options == null ? (
        <p className="text-xs text-muted-foreground">Cargando catálogo…</p>
      ) : loadError ? (
        <p className="text-xs text-destructive">{loadError}</p>
      ) : options.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No hay ejercicios en el catálogo.
        </p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Ejercicio
            <select
              value={exerciseId ?? ""}
              onChange={(e) => setExerciseId(Number(e.target.value))}
              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.pattern} · {o.regimen}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <NumField label="Series" value={sets} onChange={setSets} min={1} />
            <NumField label="Descanso (s)" value={restS} onChange={setRestS} min={0} />
            {showReps ? (
              <NumField label="Repeticiones" value={reps} onChange={setReps} min={1} />
            ) : null}
            {showDuration ? (
              <NumField
                label="Duración (s)"
                value={durationS}
                onChange={setDurationS}
                min={1}
              />
            ) : null}
            {showPct ? (
              <NumField label="%1RM" value={pct} onChange={setPct} min={1} max={100} />
            ) : null}
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Nota (opcional)
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="h-8 text-xs pointer-coarse:h-11"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={principal}
              onChange={(e) => setPrincipal(e.target.checked)}
            />
            Ejercicio principal
          </label>
          <div className="flex justify-end">
            <Button
              size="sm"
              className="h-7 text-xs pointer-coarse:h-11"
              disabled={saving || exerciseId == null}
              onClick={onSave}
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-3.5" aria-hidden="true" />
              )}
              Añadir
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Campo numérico compacto reutilizado por el editor/alta de fuerza. */
function NumField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        type="number"
        inputMode="numeric"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 text-xs tabular-nums pointer-coarse:h-11"
      />
    </label>
  );
}

const SEGMENT_META: Record<
  "warmup" | "main" | "cooldown" | "transition",
  { label: string; icon: React.ReactNode }
> = {
  warmup: {
    label: "Calentamiento",
    icon: <Flame className="size-4" aria-hidden="true" />,
  },
  main: {
    label: "Principal",
    icon: <Target className="size-4" aria-hidden="true" />,
  },
  cooldown: {
    label: "Vuelta a la calma",
    icon: <Snowflake className="size-4" aria-hidden="true" />,
  },
  // La transición T1/T2 tenía su icono decidido (`ArrowRightLeft`, el mismo
  // que ya usa `BrickTransitionBlock`) y no llegaba a pintarse nunca: la
  // ternaria que elegía el `kind` tenía las DOS ramas a `"main"`, así que una
  // transición salía con la diana de "Principal". Existe: 7 segmentos
  // `transition` en BD (medido 2026-08-29).
  transition: {
    label: "Transición",
    icon: <ArrowRightLeft className="size-4" aria-hidden="true" />,
  },
};

function SessionBody({ assignment }: { assignment: AssignmentRow }) {
  const session = assignment.session!;
  // Fuente ÚNICA (lib/workouts/assignment-segments.ts → effective-segments.ts):
  // lo que se PINTA es el calentamiento / la vuelta a la calma EFECTIVOS — el
  // override del coach cuando lo hay — exactamente los mismos que salen por el
  // export y los mismos que suma la cabecera. `scaleWarmupForDisplay` además
  // escala el calentamiento al tamaño REAL del principal de esta sesión (ver
  // su docstring) — cubre tanto el flujo agrupado de debajo como
  // `BrickSessionBody`, que pinta este mismo `ordered` en orden de posición.
  const ordered = scaleWarmupForDisplay(
    assignmentEffectiveSegments(assignment),
    session.discipline.code,
  );

  // Detección de brick: ≥2 disciplinas efectivas distintas entre los segmentos.
  const brickSegInputs = ordered.map((s) => ({
    disciplineCode: s.discipline_code ?? null,
    durationSeconds: s.duration_seconds ?? null,
    volumeMeters: s.volume_meters ?? null,
  }));
  const isBrick = isBrickSession(brickSegInputs, session.discipline.code);

  if (isBrick) {
    // En un brick los segmentos se pintan EN ORDEN de posición:
    // main(bici) → transición → main(carrera). No se agrupan por kind
    // porque lo que el coach quiere VER es el flujo — las zonas de cada
    // mitad y la transición en su sitio.
    return <BrickSessionBody session={session} segments={ordered} />;
  }

  // Group: warmup / main / cooldown / others (transition, free)
  const warmup = ordered.filter((s) => s.segment_kind === "warmup");
  const main = ordered.filter((s) => s.segment_kind === "main");
  const cooldown = ordered.filter((s) => s.segment_kind === "cooldown");
  const others = ordered.filter(
    (s) => s.segment_kind === "transition" || s.segment_kind === "free",
  );

  return (
    <section className="flex flex-col gap-2">
      {session.notes ? (
        <p className="rounded-md border border-border p-2 text-xs text-muted-foreground">
          {session.notes}
        </p>
      ) : null}
      <h3 className="text-xs font-semibold text-muted-foreground">
        Partes
      </h3>
      <div className="flex flex-col gap-2">
        <SegmentAccordionItem kind="warmup" segments={warmup} defaultOpen />
        <SegmentAccordionItem kind="main" segments={main} defaultOpen />
        <SegmentAccordionItem kind="cooldown" segments={cooldown} defaultOpen />
        {others.map((s) => (
          <SegmentAccordionItem
            key={s.id}
            kind={s.segment_kind === "transition" ? "transition" : "main"}
            label={s.segment_kind === "transition" ? "Transición" : "Libre"}
            segments={[s]}
            defaultOpen={false}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Cuerpo del sheet para sesiones BRICK (≥2 disciplinas encadenadas).
 *
 * Pinta los segmentos EN ORDEN DE POSICIÓN — que es exactamente el flujo de la
 * sesión (main bici → transición → main carrera) — en vez de agruparlos por
 * kind. Cada segmento lleva su etiqueta propia:
 *  - main con `discipline_code` explícita → etiqueta de esa disciplina.
 *  - segment_kind === 'transition' → bloque "T1/T2" con icono propio.
 *  - warmup / cooldown / free → etiqueta estándar.
 *
 * NO confundir `segment_kind='transition'` (la T1/T2 del triatlón — puente
 * entre disciplinas físicas) con la FASE `transicion` de Friel (semanas de
 * recuperación entre bloques de periodización). Son conceptos distintos en
 * niveles distintos del modelo.
 */
function BrickSessionBody({
  session,
  segments,
}: {
  session: SessionSummary;
  segments: SessionSegmentSummary[];
}) {
  return (
    <section className="flex flex-col gap-2">
      {session.notes ? (
        <p className="rounded-md border border-border p-2 text-xs text-muted-foreground">
          {session.notes}
        </p>
      ) : null}
      <h3 className="text-xs font-semibold text-muted-foreground">
        Secuencia del brick
      </h3>
      <div className="flex flex-col gap-2">
        {segments.map((seg, idx) => {
          if (seg.segment_kind === "transition") {
            return (
              <BrickTransitionBlock key={seg.id} segment={seg} index={idx} />
            );
          }
          // Para los main del brick se muestra la disciplina PROPIA del segmento
          // (discipline_code), no la de la sesión (que es la líder).
          const segDisc = seg.discipline_code ?? session.discipline.code;
          const kindLabel =
            seg.segment_kind === "warmup"
              ? "Calentamiento"
              : seg.segment_kind === "cooldown"
                ? "Vuelta a la calma"
                : seg.segment_kind === "free"
                  ? "Libre"
                  : isDisciplineCode(segDisc)
                    ? DISCIPLINE_SHORT_LABEL[segDisc]
                    : "Principal";
          return (
            <SegmentAccordionItem
              key={seg.id}
              kind={
                seg.segment_kind === "warmup"
                  ? "warmup"
                  : seg.segment_kind === "cooldown"
                    ? "cooldown"
                    : "main"
              }
              label={kindLabel}
              segments={[seg]}
              defaultOpen
            />
          );
        })}
      </div>
    </section>
  );
}

/** Etiqueta larga de disciplina para la cabecera del tramo del brick. */
const DISCIPLINE_SHORT_LABEL: Record<string, string> = {
  natacion: "Principal · Natación",
  ciclismo: "Principal · Ciclismo",
  carrera: "Principal · Carrera",
};

/**
 * Bloque visual de la transición T1/T2 en el detalle del brick. Diferenciado
 * visualmente del resto de segmentos (borde punteado, icono propio) para que
 * el coach no lo confunda con un tramo de entrenamiento normal. Si la
 * transición tiene nombre y/o duración, se muestran.
 */
function BrickTransitionBlock({
  segment,
  index,
}: {
  segment: SessionSegmentSummary;
  index: number;
}) {
  const label =
    segment.custom_description ??
    segment.notes ??
    `T${index + 1}`;
  return (
    <div className="flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2">
      <ArrowRightLeft
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <span className="text-sm font-medium text-muted-foreground">
        Transición · {label}
      </span>
      {segment.duration_seconds ? (
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          {formatDuration(segment.duration_seconds)}
        </span>
      ) : null}
    </div>
  );
}

interface SegmentAccordionItemProps {
  kind: "warmup" | "main" | "cooldown" | "transition";
  label?: string;
  segments: SessionSegmentSummary[];
  defaultOpen: boolean;
}

function SegmentAccordionItem({
  kind,
  label,
  segments,
  defaultOpen,
}: SegmentAccordionItemProps) {
  const meta = SEGMENT_META[kind];
  const [open, setOpen] = React.useState(defaultOpen && segments.length > 0);
  const empty = segments.length === 0;

  const totalDuration = segments.reduce(
    (acc, s) => acc + (s.duration_seconds ?? 0),
    0,
  );
  const totalVolume = segments.reduce(
    (acc, s) => acc + (s.volume_meters ?? 0),
    0,
  );

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border border-border bg-card",
        empty && "opacity-50",
      )}
    >
      <button
        type="button"
        onClick={() => !empty && setOpen((v) => !v)}
        disabled={empty}
        aria-expanded={open}
        className={cn(
          "touch-target flex w-full items-center gap-2 px-3 py-2 text-left transition-colors",
          !empty && "hover:bg-muted/50",
          empty && "cursor-not-allowed",
        )}
      >
        <span className="text-foreground">{meta.icon}</span>
        <span className="text-sm font-medium text-foreground">
          {label ?? meta.label}
        </span>
        <span className="ml-auto flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
          {totalDuration > 0 ? formatDuration(totalDuration) : null}
          {totalVolume > 0 ? <span>· {formatVolume(totalVolume)}</span> : null}
          {empty ? (
            <span className="italic">—</span>
          ) : (
            <ChevronDown
              className={cn(
                "size-4 transition-transform",
                open && "rotate-180",
              )}
              aria-hidden="true"
            />
          )}
        </span>
      </button>
      {open && !empty ? (
        <div className="flex flex-col gap-2 border-t border-border p-3">
          {segments.map((s) => (
            <SegmentDetail key={s.id} segment={s} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SegmentDetail({ segment }: { segment: SessionSegmentSummary }) {
  const w = segment.workout;
  const block = w?.block ?? null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {block && isDisciplineCode(block.disc_code) ? (
          <DisciplineBadge code={block.disc_code} size="sm" showLabel={false} />
        ) : null}
        {block && isZoneCode(block.zone_code) ? (
          <ZoneBadge code={block.zone_code} size="sm" />
        ) : null}
        {block?.level_n ? <LevelBadge n={block.level_n} size="sm" /> : null}
        {block?.obj_name ? (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
            {block.obj_name}
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
          {segment.duration_seconds
            ? formatDuration(segment.duration_seconds)
            : null}
          {segment.volume_meters
            ? `· ${formatVolume(segment.volume_meters)}`
            : null}
        </span>
      </div>
      {w?.description ? (
        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">
          {w.description}
        </pre>
      ) : segment.custom_description ? (
        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">
          {segment.custom_description}
        </pre>
      ) : (
        <p className="text-xs italic text-muted-foreground">
          Sin descripción.
        </p>
      )}
      {segment.notes ? (
        <p className="text-xs text-muted-foreground">{segment.notes}</p>
      ) : null}
      {block ? <WorkoutTargets workout={w!} /> : null}
      {w && isDisciplineCode(block?.disc_code) ? (
        <CopyToTrainingPeaks
          structure={w.structure}
          description={w.description}
          disciplineCode={block!.disc_code as DisciplineCode}
        />
      ) : null}
    </div>
  );
}

function WorkoutTargets({ workout }: { workout: WorkoutSummary }) {
  const b = workout.block;
  if (!b) return null;
  if (!b.target_duration_seconds && !b.target_volume_meters) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {b.target_duration_seconds ? (
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background px-2 py-1.5">
          <span className="text-xs font-semibold text-muted-foreground">
            Duración
          </span>
          <span className="font-mono text-xs tabular-nums text-foreground">
            {formatDuration(b.target_duration_seconds)}
          </span>
        </div>
      ) : null}
      {b.target_volume_meters ? (
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background px-2 py-1.5">
          <span className="text-xs font-semibold text-muted-foreground">
            Volumen
          </span>
          <span className="font-mono text-xs tabular-nums text-foreground">
            {formatVolume(b.target_volume_meters)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
