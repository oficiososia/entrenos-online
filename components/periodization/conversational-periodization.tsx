"use client";

/**
 * Superficie partida del alta conversacional de periodización (v1 · Básicos).
 *
 * Izquierda  = CONVERSACIÓN: mensajes (copiloto/entrenador) + input de texto + micro.
 * Derecha    = LIENZO VIVO: los campos del paso Básicos como inputs CONTROLADOS
 *              ligados a un `ConversationalDraft`.
 *
 * Se renderiza INLINE a pantalla completa en la ruta /periodization/nueva
 * (server component que aporta athletes/methodologies). Ya no es un modal.
 *
 * El contrato puro vive en lib/periodization/conversational-draft.ts (NO se toca);
 * las server actions en app/(app)/periodization/conversational-actions.ts.
 *
 * Ver docs/specs/alta-conversacional-periodizacion/spec.md (§3 UX, §6, §7).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { formatDays } from "@/lib/format";

import {
  emptyDraft,
  mergeDraftPatch,
  requiredComplete,
  type ConversationalDraft,
  type DraftField,
} from "@/lib/periodization/conversational-draft";
import {
  mesocycleWeeks,
  totalPlanWeeks,
} from "@/lib/periodization/mesocycle-duration";
import {
  creationLaunchedReply,
  detectCreateIntent,
  missingRequiredFields,
  truthfulCreationReply,
  type CopilotTurn,
} from "@/lib/ai/periodization-draft-prompt";
import { writeDraftHandoff } from "@/components/periodization/draft-handoff";
import {
  extractDraftPatch,
  getAthleteProfileLite,
  setAthleteAvailableDays,
  setAthleteWeeklyHoursTarget,
} from "@/app/(app)/periodization/conversational-actions";
import { VoiceInputGuide } from "@/components/periodization/voice-input-guide";
import {
  WeeklyPatternGrid,
  type WeeklyPatternPersist,
} from "@/components/periodization/weekly-pattern-grid";
import {
  deleteMyCoachWeekPatternPin,
  fetchMyCoachWeekPattern,
  upsertMyCoachWeekPatternPin,
  type CoachWeekPatternActionResult,
} from "@/app/(app)/periodization/coach-week-pattern-actions";
import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";
import type { AthleteProfileLite } from "@/lib/periodization/conversational-draft";
import { createPeriodization } from "@/app/(app)/periodization/actions";
import { upsertPeriodizationGoalEvent } from "@/lib/periodization/goal-events-actions";
import { distanceLabel, getDistanceOptions } from "@/lib/periodization/distance-options";
import { useVoiceRecorder } from "@/components/voice/use-voice-recorder";
import {
  PHASE_CODES,
} from "@/lib/periodization/utils";
import { buildMesocycleStructure } from "@/lib/methodologies/propose-structure";
import { MesocycleRefineCard } from "@/components/periodization/mesocycle-refine-card";
import type { RefineMesocyclesOutput } from "@/app/api/ai/refine-mesocycles/route";
import type { MethodologyListItem } from "@/lib/methodologies/queries";
import type {
  GoalDistance,
  GoalPriority,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";

/* -------------------------------------------------------------------------- */
/* Tipos y constantes                                                          */
/* -------------------------------------------------------------------------- */

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface TrainingPhaseLite {
  id: number | string;
  code: string;
  name: string;
}

export interface ConversationalPeriodizationProps {
  athletes: AthleteLite[];
  methodologies?: MethodologyListItem[];
  /**
   * Fases de entrenamiento reales (training_phases). Necesarias para proponer
   * la misma estructura de mesociclos que el diálogo clásico cuando hay
   * metodología seleccionada. Si no llegan, se usa el fallback de bloques.
   */
  trainingPhases?: TrainingPhaseLite[];
  /** Si viene, el atleta se bloquea a este id. */
  defaultAthleteId?: string;
}

interface ChatMessage {
  role: "assistant" | "user";
  text: string;
}

const PRIORITY_OPTIONS: Array<{ value: GoalPriority; label: string }> = [
  { value: "A", label: "A - Principal" },
  { value: "B", label: "B - Secundario" },
  { value: "C", label: "C - Auxiliar" },
];

const SPORT_OPTIONS: Array<{ value: GoalSport; label: string }> = [
  { value: "triathlon", label: "Triatlón" },
  { value: "run", label: "Carrera a pie" },
  { value: "bike", label: "Ciclismo" },
  { value: "swim", label: "Natación" },
  { value: "duathlon", label: "Duatlón" },
  { value: "other", label: "Otro" },
];

const NONE = "__none__";

/** Etiqueta legible de un deporte, para el trigger del <Select> (ver distanceLabel). */
function sportLabel(sport: GoalSport): string {
  return SPORT_OPTIONS.find((s) => s.value === sport)?.label ?? sport;
}

/**
 * Etiquetas legibles por phase_code, equivalentes a las del diálogo clásico
 * (new-periodization-dialog.tsx). Mantener en sincronía con ese mapeo.
 */
const PHASE_LABELS: Record<string, string> = {
  base: "Base",
  especifico: "Específico",
  pico: "Pico",
  descarga: "Descarga",
  transicion: "Transición",
  preparatorio_general: "Preparatorio General",
  preparatorio_especial: "Preparatorio Especial",
  pre_competicion: "Pre-Competición",
  competicion: "Competición",
};

function todayIso(): string {
  // yyyy-mm-dd en hora local (consistente con inputs type="date").
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

interface MesoToCreate {
  phase_code: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  weekly_hours_target: number | null;
}

/**
 * Fila editable de la estructura del plan en el lienzo. Misma forma que el
 * `MesoDraft` del diálogo clásico (new-periodization-dialog.tsx) para poder
 * reutilizar idéntica lógica de edición y refinamiento.
 */
interface MesoDraft {
  /** Código real de training_phases.code (p. ej. 'base', 'especifico'...). */
  phase_code: string;
  start_date: string;
  end_date: string;
  notes: string;
}

/**
 * Construye la estructura de mesociclos para crear la periodización, replicando
 * EXACTAMENTE la lógica de decisión de `applyProposal` en el diálogo clásico
 * (components/periodization/new-periodization-dialog.tsx):
 *
 *   - Si hay metodología seleccionada Y fases reales disponibles, usa el
 *     algoritmo determinista `proposeMesocycleStructure`.
 *   - Si eso devuelve [] (o no hay metodología), usa el macro por defecto
 *     `buildAnchoredDefaultMacro`: anclado al evento, pico único y taper por
 *     tier al final (antes: bloques rígidos de 4 semanas que ciclaban fases y
 *     se inventaban un segundo pico).
 *
 * FIX (2026-08-10, "camino de creación que cayó en el fallback antiguo" —
 * hermano del bug evs[0]/banda larga): esta función NO reenviaba
 * `event_distance`/`event_tier` a `buildMesocycleStructure`, a pesar del
 * comentario de arriba ("EXACTAMENTE la lógica... del diálogo clásico") — el
 * diálogo clásico (`applyProposal`, new-periodization-dialog.tsx) SÍ los
 * pasa. Sin metodología (`buildAnchoredDefaultMacro`), el taper se calibraba
 * con `distance=null` (cae a "custom", 7 días) y `tier="A"` por defecto en
 * vez de la distancia/prioridad REAL que el coach ya tenía en el lienzo —
 * silencioso porque casi siempre hay metodología seleccionada y
 * `proposeMesocycleStructure` no consume distancia (reparte por ratio fijo),
 * así que el síntoma solo aparecía SIN metodología. Ahora replica el diálogo
 * clásico de verdad.
 *
 * Siempre devuelve al menos un mesociclo (createPeriodization lo exige).
 */
function buildMesocycles(args: {
  start_date: string;
  end_date: string;
  event_date: string | null;
  methodology_id: string | null;
  methodologies: MethodologyListItem[];
  trainingPhases: TrainingPhaseLite[];
  /** Distancia del evento objetivo del borrador — calibra el taper (ver docblock). */
  event_distance: string | null;
  /** Prioridad del evento objetivo del borrador (A/B/C) — decide semanas de taper. */
  event_tier: GoalPriority;
  /** Ciclo de recuperación del atleta (perfil) — troceado compatible con N+1. */
  recovery_cycle_weeks: number | null;
}): MesoDraft[] {
  return buildMesocycleStructure({
    start_date: args.start_date,
    end_date: args.end_date,
    event_date: args.event_date,
    methodology_id: args.methodology_id,
    methodologies: args.methodologies,
    trainingPhases: args.trainingPhases,
    event_distance: args.event_distance,
    event_tier: args.event_tier,
    recovery_cycle_weeks: args.recovery_cycle_weeks,
  });
}

/** Lo único del borrador de lo que depende la estructura de mesociclos. */
type MesoInputs = Pick<
  ConversationalDraft,
  "start_date" | "end_date" | "event_date" | "methodology_id" | "distance" | "priority"
>;

/** ¿La estructura sirve para crear? (al menos un mesociclo bien formado). */
function isMesosValid(mesos: readonly MesoDraft[]): boolean {
  return (
    mesos.length > 0 &&
    mesos.every(
      (m) =>
        !!m.phase_code &&
        !!m.start_date &&
        !!m.end_date &&
        m.start_date <= m.end_date,
    )
  );
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

export function ConversationalPeriodizationSurface({
  athletes,
  methodologies = [],
  trainingPhases = [],
  defaultAthleteId,
}: ConversationalPeriodizationProps) {
  const router = useRouter();

  const athletesSorted = React.useMemo(
    () =>
      [...athletes].sort((a, b) =>
        `${a.first_name} ${a.last_name}`.localeCompare(
          `${b.first_name} ${b.last_name}`,
        ),
      ),
    [athletes],
  );

  const [draft, setDraft] = React.useState<ConversationalDraft>(() =>
    emptyDraft(defaultAthleteId ?? ""),
  );
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [touched, setTouched] = React.useState<DraftField[]>([]);
  // `undefined` = aún no cargado; `null` = cargado (sin datos o error);
  // `AthleteProfileLite` = cargado con datos. Esta distinción es crítica:
  // el guard del saludo espera a que la carga termine (`!== undefined`), no a
  // que el perfil exista (`!== null`). Sin ella, si la carga falla (error de
  // red, atleta no encontrado…) el saludo quedaba mudo para siempre porque el
  // guard `athleteProfile === null` nunca se liberaba (valor inicial = null
  // → igual que el resultado de error → el efecto no volvía a correr).
  const [athleteProfile, setAthleteProfile] =
    React.useState<AthleteProfileLite | null | undefined>(undefined);
  const [thinking, setThinking] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [textInput, setTextInput] = React.useState("");
  /**
   * Días de entrenamiento dictados por voz EN ESTA sesión (ISO 1-7). Los días son
   * un atributo del atleta, no del plan (no están en el borrador), así que viven
   * aparte: se muestran en el lienzo y se persisten en su perfil al crear. Van
   * ETIQUETADOS con el atleta al que pertenecen: así, si luego se cambia de
   * atleta, no se arrastran al perfil equivocado (y sin un efecto de reseteo que
   * los borre en el mismo turno en que se nombra al atleta). null = nada dictado.
   */
  const [capturedDays, setCapturedDays] = React.useState<{
    athleteId: string;
    days: number[];
  } | null>(null);
  const [highlighted, setHighlighted] = React.useState<Set<DraftField>>(
    () => new Set(),
  );

  /**
   * Estructura del plan EDITABLE (mesociclos). Misma forma que el diálogo
   * clásico. Se autogenera con `buildMesocycles` mientras el coach no la haya
   * tocado (mesosDirty=false); en cuanto edita/añade/quita/refina, se congela.
   */
  const [mesos, setMesos] = React.useState<MesoDraft[]>([]);
  const [mesosDirty, setMesosDirty] = React.useState(false);

  // Refinar con IA.
  const [refining, setRefining] = React.useState(false);
  const [refineResult, setRefineResult] =
    React.useState<RefineMesocyclesOutput | null>(null);

  // Refs para evitar closures obsoletas dentro de callbacks asíncronos.
  // Se sincronizan en un efecto (no en render) para cumplir react-hooks/refs.
  const draftRef = React.useRef(draft);
  const touchedRef = React.useRef(touched);
  const profileRef = React.useRef(athleteProfile);
  const messagesRef = React.useRef(messages);
  const mesosRef = React.useRef(mesos);
  const mesosDirtyRef = React.useRef(mesosDirty);
  const submittingRef = React.useRef(submitting);
  const capturedDaysRef = React.useRef(capturedDays);
  React.useEffect(() => {
    draftRef.current = draft;
    touchedRef.current = touched;
    profileRef.current = athleteProfile;
    messagesRef.current = messages;
    mesosRef.current = mesos;
    mesosDirtyRef.current = mesosDirty;
    submittingRef.current = submitting;
    capturedDaysRef.current = capturedDays;
  }, [draft, touched, athleteProfile, messages, mesos, mesosDirty, submitting, capturedDays]);

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const openedOnceRef = React.useRef(false);

  /* ---- helpers de estado ---- */

  const markTouched = React.useCallback((field: DraftField) => {
    setTouched((prev) => (prev.includes(field) ? prev : [...prev, field]));
  }, []);

  const updateField = React.useCallback(
    <K extends DraftField>(field: K, value: ConversationalDraft[K]) => {
      setDraft((prev) => ({ ...prev, [field]: value }));
      markTouched(field);
    },
    [markTouched],
  );

  const flashHighlight = React.useCallback((fields: DraftField[]) => {
    if (fields.length === 0) return;
    setHighlighted(new Set(fields));
    window.setTimeout(() => setHighlighted(new Set()), 1400);
  }, []);

  /* ---- estructura de mesociclos (derivada del borrador) ---- */

  /**
   * Genera la estructura de mesociclos para un borrador cualquiera, envolviendo
   * `buildMesocycles` en try/catch defensivo: un fallo del motor de estructura no
   * debe tumbar la página (devolvemos lista vacía y el coach puede ajustar a mano
   * o crear igual). Pura: no toca estado.
   *
   * Toma el borrador por parámetro (y no del estado) para que el copiloto pueda
   * crear el plan EN EL MISMO TURNO en que rellena los últimos campos, sin
   * esperar al siguiente render.
   */
  const computeMesosFor = React.useCallback(
    (d: MesoInputs): MesoDraft[] => {
      if (!d.start_date || !d.end_date || d.start_date > d.end_date) return [];
      try {
        return buildMesocycles({
          start_date: d.start_date,
          end_date: d.end_date,
          event_date: d.event_date || null,
          methodology_id: d.methodology_id || null,
          methodologies,
          trainingPhases,
          event_distance: d.distance || null,
          event_tier: d.priority,
          // Ciclo de recuperación del perfil (cargado async): mientras no haya
          // llegado (`undefined` = cargando) se comporta como hoy; al llegar,
          // este callback cambia de identidad y la estructura sugerida se
          // recalcula con él (la useMemo de abajo depende de computeMesosFor).
          recovery_cycle_weeks: athleteProfile?.recovery_cycle_weeks ?? null,
        });
      } catch (err) {
        console.error("[ConversationalPeriodization] buildMesocycles", err);
        return [];
      }
    },
    [methodologies, trainingPhases, athleteProfile?.recovery_cycle_weeks],
  );

  /* ---- crear la periodización ---- */

  /**
   * Crea la periodización a partir de un borrador concreto. Es el ÚNICO camino
   * de creación: lo usan tanto el botón "Crear periodización" como el copiloto
   * cuando el entrenador le dice "créalo ya".
   *
   * Devuelve `{ ok }` en vez de tirar toasts para que cada llamante decida cómo
   * contarlo (el botón con un toast, el copiloto con un mensaje en el chat).
   */
  const createFromDraft = React.useCallback(
    async (
      d: ConversationalDraft,
      mesosToUse: MesoDraft[],
    ): Promise<{ ok: boolean; error?: string; warning?: string }> => {
      if (submittingRef.current) return { ok: false, error: "Ya se está creando." };

      const missing = missingRequiredFields(d);
      if (missing.length > 0) {
        return { ok: false, error: truthfulCreationReply(missing) };
      }
      if (d.event_date && (d.event_date < d.start_date || d.event_date > d.end_date)) {
        return {
          ok: false,
          error:
            "La fecha del evento debe estar dentro del rango de la periodización.",
        };
      }
      if (!isMesosValid(mesosToUse)) {
        return {
          ok: false,
          error:
            "Revisa la estructura del plan: cada mesociclo necesita fase, inicio y fin válidos.",
        };
      }

      // Reutiliza EXACTAMENTE la estructura visible en el lienzo, de modo que lo
      // que se ve == lo que se crea. createPeriodization exige al menos un
      // mesociclo (isMesosValid ya lo garantiza).
      const mesocycles: MesoToCreate[] = mesosToUse.map((m) => ({
        phase_code: m.phase_code,
        start_date: m.start_date,
        end_date: m.end_date,
        notes: m.notes.trim() ? m.notes.trim() : null,
        weekly_hours_target: null,
      }));

      setSubmitting(true);
      submittingRef.current = true;
      try {
        const res = await createPeriodization({
          athlete_id: d.athlete_id,
          name: d.periodization_name.trim(),
          start_date: d.start_date,
          end_date: d.end_date,
          // Columnas SEPARADAS (antes se concatenaban en `notes` y la
          // distinción se perdía para siempre — ver migración
          // 20260809125251_periodization_preferences_text.sql): preferences_text
          // es lo que gobierna al motor/IA (lib/ai/periodization-draft-prompt.ts),
          // notes es memoria libre del coach que la IA no lee.
          notes: d.notes.trim() ? d.notes.trim() : null,
          preferences_text: d.preferences_text.trim() ? d.preferences_text.trim() : null,
          methodology_id: d.methodology_id || null,
          mesocycles,
          // El borrador YA sabe la distancia (el copiloto la dedujo del nombre de
          // la prueba y la ves en el lienzo). Va con la creación para que la
          // SIEMBRA de %zona y la PROPUESTA de objetivos usen la banda REAL:
          // `upsertPeriodizationGoalEvent` corre DESPUÉS (ver justo abajo), así
          // que dentro de createPeriodization la carrera de este plan todavía no
          // existe en BD y sin esto la banda caía a "all" (pico genérico con
          // Z5/Z6/Z7 en un Ironman, objetivos con banda VO2 en los 4 bloques).
          event_sport: d.sport || null,
          event_distance: d.distance || null,
        });

        if (!res.ok) return { ok: false, error: res.error };

        // Warning NO-fatal de createPeriodization (p.ej. la propuesta de objetivos
        // de bloque no pudo sembrarse). El plan YA existe: solo hay que avisarlo.
        // Se combina con goalEventWarning más abajo en el toast final.
        const intentWarning: string | undefined = res.warning;

        // A partir de aquí el PLAN ya existe. El enlace del evento-objetivo, las
        // horas/semana y los días disponibles son TRES escrituras independientes
        // (tablas/columnas distintas — athlete_goal_events vs. dos columnas del
        // perfil del atleta — ninguna lee lo que otra escribe) que antes iban en
        // SERIE sumando su latencia entera a la barra "Creando...". Se disparan
        // LAS TRES A LA VEZ (Promise.all) conservando cada una su propio
        // try/catch de siempre: un fallo en una NO debe tragarse ni enmascarar el
        // resultado de las otras dos, ni tirar del catch de "creación fallida"
        // (el coach creería que falló todo y reintentaría → plan DUPLICADO).
        const [goalEventWarning] = await Promise.all([
          (async (): Promise<string | null> => {
            if (!(d.event_date && res.data?.id)) return null;
            try {
              const evRes = await upsertPeriodizationGoalEvent(res.data.id, d.athlete_id, {
                name: d.event_name.trim() || d.periodization_name.trim(),
                event_date: d.event_date,
                priority: d.priority,
                sport: d.sport || null,
                distance: d.distance || null,
                notes: null,
              });
              return evRes.ok ? null : evRes.error;
            } catch (evErr) {
              console.error(
                "[ConversationalPeriodization] upsertPeriodizationGoalEvent",
                evErr,
              );
              return "No se pudo enlazar el evento objetivo.";
            }
          })(),
          // Aterrizar las horas/semana objetivo capturadas en el perfil del
          // atleta. Best-effort: no bloquea la creación si falla (spec §8).
          (async () => {
            if (!d.weekly_hours.trim()) return;
            try {
              await setAthleteWeeklyHoursTarget(d.athlete_id, d.weekly_hours);
            } catch (err) {
              console.error(
                "[ConversationalPeriodization] setAthleteWeeklyHoursTarget",
                err,
              );
            }
          })(),
          // Aterrizar los días de entrenamiento dictados por voz en el perfil
          // del atleta (mismo criterio best-effort). Solo si se dictaron para
          // ESTE atleta (no arrastrar los de otro).
          (async () => {
            const captured = capturedDaysRef.current;
            const days =
              captured && captured.athleteId === d.athlete_id ? captured.days : null;
            if (!days || days.length === 0) return;
            try {
              await setAthleteAvailableDays(d.athlete_id, days);
            } catch (err) {
              console.error(
                "[ConversationalPeriodization] setAthleteAvailableDays",
                err,
              );
            }
          })(),
        ]);

        if (goalEventWarning) {
          toast.warning(
            `Periodización creada, pero el evento objetivo no se enlazó: ${goalEventWarning} Puedes asignarlo desde el plan.`,
          );
        } else {
          toast.success("Periodización creada.");
        }
        // Aviso secundario: propuesta de objetivos de bloque no pudo sembrarse.
        // Toast separado para que el coach lea los dos mensajes de forma independiente
        // y el de "creado" no se enmascare con el aviso técnico.
        if (intentWarning) {
          toast.warning(intentWarning);
        }
        // Continuidad (G7 Fase 1): el primer paso es "Objetivos de los bloques"
        // (modo + frase por mesociclo), ANTES de la foto.
        if (res.data?.id) {
          router.push(`/periodization/${res.data.id}/objetivos`);
        } else {
          router.refresh();
        }
        return {
          ok: true,
          warning: goalEventWarning ?? intentWarning ?? undefined,
        };
      } catch (err) {
        console.error("[ConversationalPeriodization] create", err);
        return { ok: false, error: "Error inesperado al crear." };
      } finally {
        setSubmitting(false);
        submittingRef.current = false;
      }
    },
    [router],
  );

  /* ---- turno del entrenador (texto o voz) ---- */

  const runTurn = React.useCallback(
    async (transcript: string) => {
      const text = transcript.trim();
      if (!text || thinking) return;

      const history: CopilotTurn[] = messagesRef.current.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, { role: "user", text }]);
      setThinking(true);
      try {
        const result = await extractDraftPatch({
          transcript: text,
          draft: draftRef.current,
          athleteProfile: profileRef.current,
          methodologies,
          today: todayIso(),
          history,
        });

        const before = draftRef.current;
        const next = mergeDraftPatch(before, result.patch, {
          athletes: athletesSorted,
          methodologies,
          touched: touchedRef.current,
        });

        // Detectar qué cambió para resaltar brevemente.
        const changed = (Object.keys(next) as DraftField[]).filter(
          (k) => next[k] !== before[k],
        );

        setDraft(next);
        draftRef.current = next;
        flashHighlight(changed);

        // Días de entrenamiento dictados este turno: no van en el borrador (son
        // del atleta), se guardan aparte (etiquetados con el atleta ya resuelto en
        // `next`) para mostrarlos y persistirlos al crear.
        if (result.availableDays && result.availableDays.length > 0) {
          const rec = { athleteId: next.athlete_id, days: result.availableDays };
          setCapturedDays(rec);
          capturedDaysRef.current = rec;
        }

        // ¿El entrenador ha pedido CERRAR? Dos señales: el intent del modelo y un
        // detector determinista sobre lo que ha escrito. Basta con una: el fallo
        // que arreglamos es justo que decía "créalo ya" y no pasaba nada.
        const wantsCreate =
          result.intent === "create_plan" || detectCreateIntent(text);

        if (wantsCreate) {
          // Mesociclos coherentes con el borrador RECIÉN actualizado (si el coach
          // los tocó a mano, mandan los suyos).
          const mesosToUse = mesosDirtyRef.current
            ? mesosRef.current
            : computeMesosFor(next);
          const res = await createFromDraft(next, mesosToUse);
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              text: res.ok
                ? creationLaunchedReply(next.periodization_name)
                : (res.error ??
                  truthfulCreationReply(missingRequiredFields(next))),
            },
          ]);
          return;
        }

        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: result.reply },
        ]);
      } catch (err) {
        console.error("[ConversationalPeriodization] runTurn", err);
        toast.error("No hemos podido procesar tu mensaje. Reinténtalo.");
      } finally {
        setThinking(false);
      }
    },
    [
      athletesSorted,
      computeMesosFor,
      createFromDraft,
      flashHighlight,
      methodologies,
      thinking,
    ],
  );

  /* ---- voz ---- */

  const recorder = useVoiceRecorder({
    onTranscript: (text) => {
      void runTurn(text);
    },
    onError: (msg) => {
      toast.error(msg);
    },
  });
  const { state: recState, start: startRec, stop: stopRec, reset: resetRec } =
    recorder;
  const isRecording = recState === "recording";
  const isRequesting = recState === "requesting-permission";
  const isVoiceBusy =
    recState === "stopping" || recState === "transcribing";

  function handleMicClick() {
    if (isRecording) {
      stopRec();
    } else if (recState === "idle" || recState === "ready" || recState === "error") {
      if (recState === "ready" || recState === "error") resetRec();
      void startRec();
    }
  }

  const micLabel = isRecording
    ? "Detener grabación"
    : isVoiceBusy
      ? "Transcribiendo"
      : isRequesting
        ? "Pidiendo permiso de micrófono"
        : "Grabar mensaje de voz";

  /* ---- apertura: perfil + saludo ---- */

  // ¿El componente sigue montado? El saludo de apertura es una operación ÚNICA
  // (one-shot) que solo debe abortarse si el usuario se va de la ruta — NUNCA
  // porque cambie una dependencia del efecto.
  //
  // Antes el flag `cancelled` vivía dentro del propio efecto del saludo y su
  // cleanup se disparaba en CADA cambio de dependencia. Como `athleteProfile`
  // es dependencia y el efecto de carga del perfil lo actualiza en el mismo
  // mount, la petición en vuelo se cancelaba a sí misma: el mensaje nunca se
  // pintaba y `thinking` se quedaba en true para siempre → chat MUDO.
  // Verificado en vivo con Playwright (0 burbujas de saludo en /nueva).
  const unmountedRef = React.useRef(false);
  React.useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Carga el perfil del atleta cada vez que cambia athlete_id.
  React.useEffect(() => {
    const athleteId = draft.athlete_id;
    if (!athleteId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpiar perfil al quitar atleta
      setAthleteProfile(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const profile = await getAthleteProfileLite(athleteId);
      if (!cancelled) setAthleteProfile(profile);
    })();
    return () => {
      cancelled = true;
    };
  }, [draft.athlete_id]);

  // Saludo de apertura una sola vez al montar, cuando ya tenemos (o no) perfil.
  React.useEffect(() => {
    if (openedOnceRef.current) return;
    // Si hay atleta, espera a que la carga del perfil termine (undefined = en
    // curso). `null` significa "cargado: sin datos o error" → ya se puede saludar
    // con el fallback genérico. Antes se usaba `null` como valor inicial Y como
    // resultado de error, por lo que el guard nunca se liberaba si la carga fallaba.
    if (draftRef.current.athlete_id && athleteProfile === undefined) return;

    openedOnceRef.current = true;
    setThinking(true);
    void (async () => {
      try {
        const result = await extractDraftPatch({
          transcript: "",
          draft: draftRef.current,
          athleteProfile: profileRef.current,
          methodologies,
          today: todayIso(),
        });
        if (!unmountedRef.current) {
          // Si el modelo devuelve una respuesta vacía, el panel quedaría mudo
          // igualmente: caemos al saludo por defecto para que SIEMPRE haya un
          // estado visible (nunca un chat en blanco sin explicación).
          const reply = result.reply?.trim()
            ? result.reply
            : "Hola. ¿Hacia qué prueba y fecha planificamos?";
          setMessages([{ role: "assistant", text: reply }]);
        }
      } catch (err) {
        // Si el componente se DESMONTÓ antes de que llegara la respuesta
        // (p. ej. el usuario navegó a otra ruta), la request en vuelo se aborta
        // y llega un AbortError / "Failed to fetch". Ese caso es legítimo: no
        // logueamos y no actualizamos el estado (el componente ya no existe).
        // OJO: el guard es `unmountedRef` (desmontaje real), NO un flag de
        // cleanup por dependencia — ver el comentario de unmountedRef arriba.
        if (unmountedRef.current) return;
        const isAbort =
          err instanceof DOMException && err.name === "AbortError";
        const isNetworkAbort =
          err instanceof TypeError && err.message === "Failed to fetch";
        if (isAbort || isNetworkAbort) return;
        console.error("[ConversationalPeriodization] opening", err);
        setMessages([
          {
            role: "assistant",
            text: "Hola. ¿Hacia qué prueba y fecha planificamos?",
          },
        ]);
      } finally {
        if (!unmountedRef.current) setThinking(false);
      }
    })();
  }, [athleteProfile, methodologies]);

  // Auto-scroll de la conversación.
  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  /* ---- envío de texto ---- */

  function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    const text = textInput.trim();
    if (!text || thinking) return;
    setTextInput("");
    void runTurn(text);
  }

  /* ---- estructura del plan en el lienzo ---- */

  /**
   * Estructura sugerida para el borrador ACTUAL (ver `computeMesosFor`). Depende
   * solo de los cuatro campos que la determinan, para no re-disparar la
   * autorregeneración cada vez que el coach teclea en notas o preferencias.
   */
  const computeMesos = React.useCallback(
    (): MesoDraft[] =>
      computeMesosFor({
        start_date: draft.start_date,
        end_date: draft.end_date,
        event_date: draft.event_date,
        methodology_id: draft.methodology_id,
        distance: draft.distance,
        priority: draft.priority,
      }),
    [
      computeMesosFor,
      draft.start_date,
      draft.end_date,
      draft.event_date,
      draft.methodology_id,
      draft.distance,
      draft.priority,
    ],
  );

  // Auto-regeneración: mientras el coach NO haya tocado la estructura a mano
  // (mesosDirty=false), la mantenemos en sincronía con fechas/metodología/evento
  // del borrador. En cuanto edita/añade/quita/refina (mesosDirty=true), se deja
  // de regenerar para no pisar su trabajo. Añadir un botón "Reiniciar a sugerida"
  // (regenerateMesos) vuelve a mesosDirty=false.
  // OJO: `mesos` NO está en deps para evitar un bucle de regeneración; solo
  // dependemos de `computeMesos` (que ya encapsula los inputs del draft) y del
  // flag. Comparamos por JSON para no resetear estado si el resultado no cambia
  // (evita renders en cascada cuando los inputs no afectan a la estructura).
  React.useEffect(() => {
    if (mesosDirty) return;
    const next = computeMesos();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- estado derivado de los inputs del draft; se evita la cascada con la igualdad por JSON y el guard mesosDirty
    setMesos((prev) =>
      JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
    );
  }, [computeMesos, mesosDirty]);

  /** Reinicia la estructura a la sugerida por el motor y la "des-congela". */
  function regenerateMesos() {
    setMesos(computeMesos());
    setMesosDirty(false);
    setRefineResult(null);
  }

  /* ---- edición manual de mesociclos (porta el diálogo clásico) ---- */

  function updateMeso(idx: number, patch: Partial<MesoDraft>) {
    setMesos((curr) => curr.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
    setMesosDirty(true);
  }

  function addMeso() {
    setMesosDirty(true);
    if (mesos.length === 0) {
      if (!draft.start_date || !draft.end_date) return;
      setMesos([
        {
          phase_code: "base",
          start_date: draft.start_date,
          end_date: draft.end_date,
          notes: "",
        },
      ]);
      return;
    }
    const last = mesos[mesos.length - 1];
    setMesos((curr) => [
      ...curr,
      {
        phase_code: "base",
        start_date: last.end_date,
        end_date: last.end_date,
        notes: "",
      },
    ]);
  }

  function removeMeso(idx: number) {
    setMesos((curr) => curr.filter((_, i) => i !== idx));
    setMesosDirty(true);
  }

  /* ---- refinar con IA (porta el diálogo clásico) ---- */

  // Código de metodología resuelto del id seleccionado.
  const selectedMethodologyCode = React.useMemo(
    () =>
      draft.methodology_id
        ? (methodologies.find((m) => m.id === draft.methodology_id)?.code ??
          null)
        : null,
    [draft.methodology_id, methodologies],
  );

  // Construye initial_proposal a partir de los mesos actuales (shape del POST).
  function buildInitialProposal() {
    const META_PHASE_MAP: Record<string, "base" | "build" | "peak" | "race"> = {
      base: "base",
      transicion: "base",
      descarga: "base",
      especifico: "build",
      pico: "peak",
    };
    return mesos.map((m) => {
      const weeks = mesocycleWeeks(m.start_date, m.end_date) ?? 1;
      return {
        phase_code: m.phase_code,
        meta_phase: (META_PHASE_MAP[m.phase_code] ?? "base") as
          | "base"
          | "build"
          | "peak"
          | "race",
        start_date: m.start_date,
        end_date: m.end_date,
        weeks,
        notes: m.notes,
      };
    });
  }

  async function handleRefineAi() {
    if (!selectedMethodologyCode || mesos.length === 0 || refining) return;
    setRefining(true);
    setRefineResult(null);
    try {
      const res = await fetch("/api/ai/refine-mesocycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          athlete_id: draft.athlete_id,
          methodology_code: selectedMethodologyCode,
          start_date: draft.start_date,
          end_date: draft.end_date,
          event_date: draft.event_date || null,
          event_type: draft.distance || null,
          target_event: draft.event_name || null,
          // SOLO las preferencias. `notes` está rotulado en esta misma
          // pantalla como "la IA no las usa": mandarlas al refinado las metía
          // en un prompt, contradiciendo su propio rótulo.
          coach_note: draft.preferences_text.trim() || null,
          initial_proposal: buildInitialProposal(),
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Error ${res.status}`);
      }
      const data = (await res.json()) as RefineMesocyclesOutput;
      setRefineResult(data);
    } catch (err) {
      toast.error(
        `Error al refinar: ${err instanceof Error ? err.message : "Error desconocido"}`,
      );
    } finally {
      setRefining(false);
    }
  }

  function applyRefined(refined: RefineMesocyclesOutput["refined"]) {
    setMesos(
      refined.map((r) => ({
        phase_code: r.phase_code,
        start_date: r.start_date,
        end_date: r.end_date,
        notes: r.notes,
      })),
    );
    setMesosDirty(true);
    setRefineResult(null);
    toast.success("Mesociclos refinados aplicados.");
  }

  /** Validez de la estructura para crear (al menos un meso bien formado). */
  const mesosValid = isMesosValid(mesos);

  /** Qué falta para poder crear, en lenguaje de entrenador (para el footer). */
  const missing = missingRequiredFields(draft);
  const canCreate = requiredComplete(draft) && mesosValid && !submitting;

  async function handleCreate() {
    const res = await createFromDraft(draft, mesos);
    if (!res.ok && res.error) toast.error(res.error);
  }

  /**
   * Escape hatch al formulario clásico SIN perder lo hablado: deja el borrador
   * (y la estructura de mesociclos) en sessionStorage y navega; el launcher de
   * `/periodization?form=1` lo recoge y siembra el diálogo.
   */
  function handleGoToForm() {
    writeDraftHandoff({
      athlete_id: draft.athlete_id,
      periodization_name: draft.periodization_name,
      start_date: draft.start_date,
      end_date: draft.end_date,
      event_name: draft.event_name,
      event_date: draft.event_date,
      priority: draft.priority,
      sport: draft.sport,
      distance: draft.distance,
      // Cada una en SU campo. Antes se concatenaban en `notes` y el escape
      // hatch deshacía la separación que costó la migración 20260809125251:
      // lo escrito como preferencia (lo que la IA sí lee) terminaba en la
      // columna que ningún prompt mira.
      notes: draft.notes.trim(),
      preferences_text: draft.preferences_text.trim(),
      methodology_id: draft.methodology_id,
      mesos,
    });
    router.push("/periodization?form=1");
  }

  /* ---- helpers de render del lienzo ---- */

  const distanceOptions = getDistanceOptions(draft.sport);

  // Días a mostrar en el lienzo: los dictados esta sesión para ESTE atleta mandan;
  // si no, los de su perfil (contexto). null/[] => aún no hay días.
  const capturedForAthlete =
    capturedDays && capturedDays.athleteId === draft.athlete_id
      ? capturedDays.days
      : null;
  const effectiveDays =
    capturedForAthlete ?? athleteProfile?.available_days ?? null;

  function ringFor(field: DraftField): string {
    return highlighted.has(field)
      ? "ring-2 ring-primary/60 rounded-md transition-shadow"
      : "transition-shadow";
  }

  /* -------------------------------------------------------------------------- */
  /* Render                                                                      */
  /* -------------------------------------------------------------------------- */

  return (
    <div className="mx-auto flex min-h-[calc(100svh-var(--header-height))] w-full max-w-screen-2xl flex-col px-4 py-5 sm:px-6">
      {/* ── CABECERA ──────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-2 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Nueva periodización
          </h1>
          <p className="text-sm text-muted-foreground">
            Habla o escribe en lenguaje natural. El copiloto rellena el
            borrador; puedes corregir cualquier campo a mano.
          </p>
        </div>
        {/* Escape hatch: se lleva lo ya rellenado al formulario clásico. Es un
            <button> y no un <Link> porque antes de navegar hay que guardar el
            borrador (ver handleGoToForm). */}
        <button
          type="button"
          onClick={handleGoToForm}
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Prefiero el formulario (me llevo lo rellenado)
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-lg border border-border lg:grid-cols-2">
        {/* ── IZQUIERDA: CONVERSACIÓN ─────────────────────────────────── */}
        <div className="flex min-h-[22rem] flex-col border-b border-border lg:min-h-0 lg:border-b-0 lg:border-r">
            {/* Guía "qué decir por voz": fija arriba (colapsable) para que el
                entrenador sepa qué mencionar sin ir a tientas. */}
            <div className="px-4 pt-4">
              <VoiceInputGuide />
            </div>
            <div
              className="flex-1 space-y-3 overflow-y-auto px-5 py-4"
              aria-live="polite"
              aria-label="Conversación con el copiloto"
            >
              {messages.map((m, i) => (
                <ChatBubble key={i} role={m.role} text={m.text} />
              ))}
              {thinking ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  El copiloto está pensando...
                </div>
              ) : null}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSendText}
              className="flex items-end gap-2 border-t border-border px-4 py-3"
            >
              <Button
                type="button"
                variant={isRecording ? "default" : "outline"}
                size="icon"
                onClick={handleMicClick}
                disabled={isVoiceBusy || isRequesting}
                aria-label={micLabel}
                aria-pressed={isRecording}
                className={cn(
                  "shrink-0",
                  isRecording && "animate-pulse",
                )}
                title={micLabel}
              >
                {isVoiceBusy || isRequesting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : isRecording ? (
                  <Square className="size-4" aria-hidden="true" />
                ) : (
                  <Mic className="size-4" aria-hidden="true" />
                )}
              </Button>
              <Textarea
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendText(e);
                  }
                }}
                rows={1}
                placeholder={
                  isRecording
                    ? "Grabando... pulsa para parar"
                    : "Escribe un mensaje o usa el micro"
                }
                aria-label="Mensaje para el copiloto"
                disabled={isRecording || isVoiceBusy}
                className="max-h-28 min-h-9 resize-none"
              />
              <Button
                type="submit"
                size="icon"
                disabled={!textInput.trim() || thinking || isRecording}
                aria-label="Enviar mensaje"
                className="shrink-0"
              >
                <Send className="size-4" aria-hidden="true" />
              </Button>
            </form>
          </div>

          {/* ── DERECHA: LIENZO VIVO ────────────────────────────────────── */}
          <div className="flex flex-col overflow-hidden">
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* Grupo: Plan */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Plan
                </h3>
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <Label htmlFor="cp-athlete">Atleta</Label>
                    <div className={ringFor("athlete_id")}>
                      <Select
                        value={draft.athlete_id}
                        onValueChange={(v) => updateField("athlete_id", v ?? "")}
                        disabled={!!defaultAthleteId}
                      >
                        <SelectTrigger id="cp-athlete" className="w-full">
                          <SelectValue placeholder="Selecciona un atleta">
                            {draft.athlete_id
                              ? (() => {
                                  const a = athletesSorted.find(
                                    (x) => x.id === draft.athlete_id,
                                  );
                                  return a
                                    ? `${a.first_name} ${a.last_name}`
                                    : null;
                                })()
                              : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {athletesSorted.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.first_name} {a.last_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <Label htmlFor="cp-name">Nombre</Label>
                    <Input
                      id="cp-name"
                      value={draft.periodization_name}
                      onChange={(e) =>
                        updateField("periodization_name", e.target.value)
                      }
                      placeholder="P. ej. Ironman Vitoria 2027"
                      maxLength={120}
                      className={ringFor("periodization_name")}
                    />
                  </div>

                  {methodologies.length > 0 ? (
                    <div className="sm:col-span-2 flex flex-col gap-1.5">
                      <Label htmlFor="cp-methodology">
                        Metodología (sugerida)
                      </Label>
                      <div className={ringFor("methodology_id")}>
                        <Select
                          value={draft.methodology_id || NONE}
                          onValueChange={(v) =>
                            updateField(
                              "methodology_id",
                              v === NONE ? "" : (v ?? ""),
                            )
                          }
                        >
                          <SelectTrigger id="cp-methodology" className="w-full">
                            <SelectValue placeholder="Sin metodología">
                              {draft.methodology_id
                                ? (methodologies.find(
                                    (m) => m.id === draft.methodology_id,
                                  )?.name ?? draft.methodology_id)
                                : "Sin metodología"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>Sin metodología</SelectItem>
                            {methodologies.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {draft.methodology_id ? (
                        <p className="text-xs text-muted-foreground">
                          {methodologies.find(
                            (m) => m.id === draft.methodology_id,
                          )?.description_short ?? ""}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-start">Inicio</Label>
                    <Input
                      id="cp-start"
                      type="date"
                      value={draft.start_date}
                      onChange={(e) => updateField("start_date", e.target.value)}
                      className={ringFor("start_date")}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-end">Fin</Label>
                    <Input
                      id="cp-end"
                      type="date"
                      value={draft.end_date}
                      onChange={(e) => updateField("end_date", e.target.value)}
                      className={ringFor("end_date")}
                    />
                    {draft.start_date &&
                    draft.end_date &&
                    draft.start_date > draft.end_date ? (
                      <span className="text-xs text-destructive">
                        El fin debe ser posterior al inicio.
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-hours">
                      Horas/semana (semana pico)
                    </Label>
                    <Input
                      id="cp-hours"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={40}
                      step={0.5}
                      value={draft.weekly_hours}
                      onChange={(e) =>
                        updateField("weekly_hours", e.target.value)
                      }
                      placeholder="P. ej. 8"
                      aria-describedby="cp-hours-help"
                      className={ringFor("weekly_hours")}
                    />
                    <p
                      id="cp-hours-help"
                      className="text-xs text-muted-foreground"
                    >
                      El motor reparte menos en base y descarga
                      automáticamente.
                    </p>
                  </div>

                  {/* Días de entrenamiento: atributo del atleta (no del plan).
                      Solo lectura: se dicta por voz y se guarda en su perfil al
                      crear. Se muestra aquí, junto a las horas, porque es
                      disponibilidad del atleta. */}
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-days">Días de entrenamiento</Label>
                    <div
                      id="cp-days"
                      className="flex min-h-9 items-center rounded-md border border-input bg-muted/30 px-3 py-1.5 text-sm"
                    >
                      {effectiveDays && effectiveDays.length > 0 ? (
                        <span className="font-medium text-foreground">
                          {formatDays(effectiveDays)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Dilo por voz: p. ej. martes, jueves y sábado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {capturedForAthlete && capturedForAthlete.length > 0
                        ? "Se guardan en el perfil del atleta al crear."
                        : "Se toman del perfil del atleta."}
                    </p>
                  </div>

                  {/* Semana tipo del COACH (default reutilizable): el plan
                      nacerá con este patrón sembrado en su rejilla de días.
                      Si la tabla aún no está desplegada, el componente no
                      renderiza nada (fail-soft 42P01). */}
                  <CoachWeekPatternLine />
                </div>
              </div>

              {/* Grupo: Evento objetivo */}
              <div className="border-t border-border pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Evento objetivo (opcional)
                </h3>
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <Label htmlFor="cp-event">Nombre del evento</Label>
                    <Input
                      id="cp-event"
                      value={draft.event_name}
                      onChange={(e) => updateField("event_name", e.target.value)}
                      placeholder="P. ej. Ironman Vitoria"
                      className={ringFor("event_name")}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-event-date">Fecha del evento</Label>
                    <Input
                      id="cp-event-date"
                      type="date"
                      value={draft.event_date}
                      onChange={(e) => updateField("event_date", e.target.value)}
                      min={draft.start_date || undefined}
                      max={draft.end_date || undefined}
                      className={ringFor("event_date")}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-priority">Prioridad</Label>
                    <div className={ringFor("priority")}>
                      <Select
                        value={draft.priority}
                        onValueChange={(v) =>
                          updateField("priority", (v as GoalPriority) ?? "A")
                        }
                      >
                        <SelectTrigger id="cp-priority" className="w-full">
                          <SelectValue placeholder="Prioridad" />
                        </SelectTrigger>
                        <SelectContent>
                          {PRIORITY_OPTIONS.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                              {p.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-sport">Deporte</Label>
                    <div className={ringFor("sport")}>
                      <Select
                        value={draft.sport || NONE}
                        onValueChange={(v) => {
                          const raw = v as string | null;
                          const val =
                            !raw || raw === NONE ? "" : (raw as GoalSport);
                          updateField("sport", val);
                          // Si la distancia ya no encaja, límpiala.
                          if (val) {
                            const opts = getDistanceOptions(val);
                            if (
                              draft.distance &&
                              !opts.find((o) => o.value === draft.distance)
                            ) {
                              updateField("distance", "");
                            }
                          }
                        }}
                      >
                        <SelectTrigger id="cp-sport" className="w-full">
                          {/* Sin children explícitos, <SelectValue> pinta el
                              `value` CRUDO (la sentinela "__none__" o el código
                              "triathlon") en el estado cerrado. Mismo gotcha ya
                              arreglado en athlete-levels-editor.tsx. */}
                          <SelectValue placeholder="Sin especificar">
                            {draft.sport ? (
                              sportLabel(draft.sport)
                            ) : (
                              <span className="text-muted-foreground">
                                Sin especificar
                              </span>
                            )}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Sin especificar</SelectItem>
                          {SPORT_OPTIONS.map((s) => (
                            <SelectItem key={s.value} value={s.value}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cp-distance">Distancia</Label>
                    <div className={ringFor("distance")}>
                      <Select
                        value={draft.distance || NONE}
                        onValueChange={(v) => {
                          const raw = v as string | null;
                          updateField(
                            "distance",
                            !raw || raw === NONE ? "" : (raw as GoalDistance),
                          );
                        }}
                      >
                        <SelectTrigger id="cp-distance" className="w-full">
                          <SelectValue placeholder="Sin especificar">
                            {draft.distance ? (
                              distanceLabel(draft.distance)
                            ) : (
                              <span className="text-muted-foreground">
                                Sin especificar
                              </span>
                            )}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Sin especificar</SelectItem>
                          {distanceOptions.map((d) => (
                            <SelectItem key={d.value} value={d.value}>
                              {d.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grupo: Preferencias / notas */}
              <div className="border-t border-border pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Preferencias y notas del plan
                </h3>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <Label htmlFor="cp-prefs">Preferencias del plan (guían a la IA)</Label>
                  <Textarea
                    id="cp-prefs"
                    value={draft.preferences_text}
                    onChange={(e) =>
                      updateField("preferences_text", e.target.value)
                    }
                    rows={2}
                    placeholder="P. ej. poco tiempo entre semana, priorizar rodillo"
                    className={ringFor("preferences_text")}
                  />
                  <Label htmlFor="cp-notes" className="mt-1">
                    Notas del plan (opcional — la IA no las usa)
                  </Label>
                  <Textarea
                    id="cp-notes"
                    value={draft.notes}
                    onChange={(e) => updateField("notes", e.target.value)}
                    rows={2}
                    className={ringFor("notes")}
                  />
                </div>
              </div>

              {/* Grupo: Estructura del plan (editable + refinable con IA) */}
              <div className="border-t border-border pt-4 mt-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Estructura del plan
                  </h3>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={handleRefineAi}
                      disabled={
                        refining || !selectedMethodologyCode || mesos.length === 0
                      }
                      aria-label="Refinar la estructura con IA"
                      title={
                        !selectedMethodologyCode
                          ? "Selecciona una metodología primero"
                          : mesos.length === 0
                            ? "Genera los mesociclos primero"
                            : "Refinar con IA según el perfil del atleta"
                      }
                    >
                      {refining ? (
                        <Loader2
                          className="size-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Sparkles className="size-3.5" aria-hidden="true" />
                      )}
                      {refining ? "Refinando..." : "Refinar con IA"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs text-muted-foreground hover:text-foreground"
                      onClick={regenerateMesos}
                      disabled={
                        !draft.start_date ||
                        !draft.end_date ||
                        draft.start_date > draft.end_date
                      }
                      aria-label="Reiniciar a la estructura sugerida"
                      title="Reiniciar a la estructura sugerida"
                    >
                      <RotateCcw className="size-3 mr-1" aria-hidden="true" />
                      Reiniciar a sugerida
                    </Button>
                  </div>
                </div>

                {/* Tarjeta de refinamiento IA (encima de la lista). */}
                {refineResult ? (
                  <div className="mt-2.5">
                    <MesocycleRefineCard
                      result={refineResult}
                      onApply={applyRefined}
                      onDiscard={() => setRefineResult(null)}
                    />
                  </div>
                ) : null}

                {mesos.length > 0 ? (
                  <>
                    <div className="mt-2.5 flex flex-col gap-2">
                      {mesos.map((m, idx) => (
                        <div
                          key={idx}
                          /* `minmax(0,1fr)` + `min-w-0` en cada columna: sin
                             ellos el mínimo automático de los <input type=date>
                             impide encoger las tres primeras columnas y la
                             duración + papelera se salen de la tarjeta (mismo
                             gotcha de min-width:auto que breadcrumbs.tsx).
                             `items-end` alinea la duración con los inputs. */
                          className="grid grid-cols-1 items-end gap-2 rounded-md border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                        >
                          <div className="flex min-w-0 flex-col gap-1">
                            <Label
                              htmlFor={`cp-meso-phase-${idx}`}
                              className="text-xs uppercase tracking-wider text-muted-foreground"
                            >
                              Fase
                            </Label>
                            <Select
                              value={m.phase_code}
                              onValueChange={(v) => {
                                if (v) updateMeso(idx, { phase_code: v });
                              }}
                            >
                              <SelectTrigger
                                id={`cp-meso-phase-${idx}`}
                                className="w-full"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {PHASE_CODES.map((p) => (
                                  <SelectItem key={p} value={p}>
                                    {PHASE_LABELS[p] ?? p}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex min-w-0 flex-col gap-1">
                            <Label
                              htmlFor={`cp-meso-start-${idx}`}
                              className="text-xs uppercase tracking-wider text-muted-foreground"
                            >
                              Inicio
                            </Label>
                            <Input
                              id={`cp-meso-start-${idx}`}
                              type="date"
                              value={m.start_date}
                              onChange={(e) =>
                                updateMeso(idx, { start_date: e.target.value })
                              }
                            />
                          </div>
                          <div className="flex min-w-0 flex-col gap-1">
                            <Label
                              htmlFor={`cp-meso-end-${idx}`}
                              className="text-xs uppercase tracking-wider text-muted-foreground"
                            >
                              Fin
                            </Label>
                            <Input
                              id={`cp-meso-end-${idx}`}
                              type="date"
                              value={m.end_date}
                              onChange={(e) =>
                                updateMeso(idx, { end_date: e.target.value })
                              }
                            />
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <span
                              className="whitespace-nowrap text-xs font-medium tabular-nums text-muted-foreground"
                              title="Duración del mesociclo"
                            >
                              {(() => {
                                const w = mesocycleWeeks(
                                  m.start_date,
                                  m.end_date,
                                );
                                return w == null ? "—" : `${w} sem`;
                              })()}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeMeso(idx)}
                              aria-label={`Eliminar mesociclo ${idx + 1}`}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    {(() => {
                      const total = totalPlanWeeks(mesos);
                      if (total <= 0) return null;
                      return (
                        <p className="mt-2 flex flex-wrap items-center justify-end gap-x-1.5 text-xs text-muted-foreground">
                          Total del plan
                          <span className="font-semibold whitespace-nowrap tabular-nums text-foreground">
                            {total} sem
                          </span>
                        </p>
                      );
                    })()}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={addMeso}
                      className="mt-2"
                    >
                      <Plus aria-hidden="true" />
                      Añadir mesociclo
                    </Button>
                    {(() => {
                      const selected = draft.methodology_id
                        ? methodologies.find(
                            (m) => m.id === draft.methodology_id,
                          )
                        : undefined;
                      return (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {mesosDirty
                            ? "Estructura ajustada a mano. Usa Reiniciar a sugerida para volver a la propuesta del motor."
                            : selected
                              ? `Estructura propuesta según ${selected.name}. Ajustala a mano o refinala con IA.`
                              : "Sin metodología: bloques de 4 semanas. Selecciona una metodología para una estructura por fases."}
                        </p>
                      );
                    })()}
                  </>
                ) : (
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    Indica inicio y fin para ver la estructura, o añade un
                    mesociclo a mano.
                  </p>
                )}
              </div>
            </div>

            {/* Footer del lienzo: crear. Siempre visible (el área de arriba es
                la que scrollea) y diciendo la VERDAD de por qué no se puede
                crear todavía, en vez de un botón gris sin explicación. */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3">
              <p className="text-xs text-muted-foreground">
                {missing.length > 0
                  ? `Falta ${missing.join(", ")}.`
                  : !mesosValid
                    ? "Revisa la estructura del plan: cada mesociclo necesita fase, inicio y fin válidos."
                    : "Todo listo. Puedes crearlo aquí o pedírmelo en el chat."}
              </p>
              <Button onClick={handleCreate} disabled={!canCreate}>
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                Crear periodización
              </Button>
            </div>
          </div>
        </div>
      </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Burbuja de chat                                                             */
/* -------------------------------------------------------------------------- */

function ChatBubble({ role, text }: ChatMessage) {
  const isAssistant = role === "assistant";
  return (
    <div
      className={cn(
        "flex",
        isAssistant ? "justify-start" : "justify-end",
      )}
    >
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm",
          isAssistant
            ? "bg-muted text-foreground"
            : "bg-primary text-primary-foreground",
        )}
      >
        {text}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Semana tipo del coach                                                       */
/* -------------------------------------------------------------------------- */

/** Identidad de un pin — para diferenciar dos patrones sin importar el orden. */
function weekPatternKey(item: DayPreferenceItem): string {
  return `${item.disciplineCode}::${item.slotKind}::${item.dayOfWeek}`;
}

/** true si `a` y `b` tienen EXACTAMENTE los mismos pines (orden irrelevante). */
function sameWeekPattern(
  a: readonly DayPreferenceItem[],
  b: readonly DayPreferenceItem[],
): boolean {
  if (a.length !== b.length) return false;
  const keysB = new Set(b.map(weekPatternKey));
  return a.every((item) => keysB.has(weekPatternKey(item)));
}

/**
 * Diferencia mínima entre el patrón guardado (`base`) y el borrador (`next`):
 * qué pines hay que AÑADIR y cuáles QUITAR para que el servidor pase a
 * reflejar `next`. Fijar un pin y devolverlo a su sitio dentro de la misma
 * sesión de edición no genera ninguna llamada (no aparece ni en additions ni
 * en removals).
 */
function diffWeekPattern(
  base: readonly DayPreferenceItem[],
  next: readonly DayPreferenceItem[],
): { additions: DayPreferenceItem[]; removals: DayPreferenceItem[] } {
  const baseKeys = new Set(base.map(weekPatternKey));
  const nextKeys = new Set(next.map(weekPatternKey));
  return {
    additions: next.filter((item) => !baseKeys.has(weekPatternKey(item))),
    removals: base.filter((item) => !nextKeys.has(weekPatternKey(item))),
  };
}

/**
 * Chip "Semana tipo" del lienzo: anuncia que el plan nuevo nacerá con el
 * patrón de días POR DEFECTO del coach (`coach_week_pattern`) y permite
 * definirlo/editarlo en un dialog reutilizando la MISMA rejilla del plan
 * (`WeeklyPatternGrid`) contra las actions del coach — no las del plan.
 *
 * Estados (según `fetchMyCoachWeekPattern`):
 *  - `undefined` (cargando) o `null` (tabla sin desplegar — 42P01 — o error):
 *    NO renderiza nada. La feature solo aparece con estado positivo.
 *  - `[]`: "Definir mi semana tipo".
 *  - N pines: "se aplicará tu patrón (N pines) · Editar".
 *
 * Editar aquí cambia SOLO el default (los planes ya creados no se tocan); la
 * siembra real la hace createPeriodization al crear.
 *
 * MODELO DE BORRADOR (P0 UI, 2026-08-09): antes la rejilla autoguardaba en
 * cada clic y el único cierre era la X — el coach no tenía forma de saber si
 * sus clics habían quedado guardados. Ahora:
 *  - `pattern` = último estado PERSISTIDO conocido (baseline).
 *  - `draft`   = lo que el coach está tocando en el dialog, SIN persistir.
 *  - `WeeklyPatternGrid` recibe un `persist` de mentira (`draftPersist`) que
 *    nunca toca la red: solo confirma el toggle al instante para que la
 *    rejilla avance su propio estado optimista y dispare `onChange`, que
 *    aquí alimenta `draft` (no `pattern`). El tope de 3 días de calidad se
 *    sigue aplicando dentro de la rejilla (WeeklyPatternGrid.toggle) antes de
 *    llegar a `persist`, así que ese guard no cambia.
 *  - "Guardar" difiere `draft` contra `pattern` (`diffWeekPattern`) y solo
 *    manda a red los pines que de verdad cambiaron. Al terminar, SIEMPRE
 *    re-lee el servidor (verdad última) y solo cierra el dialog si todo fue
 *    bien; si algo falló, el dialog se queda abierto con el estado real
 *    recién releído (nunca finge un éxito que no ocurrió).
 *  - Cerrar con cambios sin guardar (X, Escape, clic fuera o "Cancelar") pasa
 *    por `requestOpenChange`, que interpone un AlertDialog de confirmación en
 *    vez de descartar en silencio.
 */
function CoachWeekPatternLine() {
  const [pattern, setPattern] = React.useState<DayPreferenceItem[] | null | undefined>(undefined);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<DayPreferenceItem[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchMyCoachWeekPattern()
      .then((items) => {
        if (!cancelled) setPattern(items);
      })
      .catch((err) => {
        // Desmontaje con la petición en vuelo (el coach navega fuera): llega un
        // AbortError / "Failed to fetch" / "network error" que NO es un fallo
        // real. Mismo criterio que el efecto del saludo de apertura: no se
        // loguea ni se toca estado. Verificado en vivo (ruido de consola al
        // navegar fuera de /periodization/nueva).
        if (cancelled) return;
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        const isNetworkAbort =
          err instanceof TypeError &&
          /failed to fetch|network error/i.test(err.message);
        if (isAbort || isNetworkAbort) {
          setPattern(null);
          return;
        }
        // Mismo criterio fail-soft que la action: sin estado positivo, no hay chip.
        console.error("[CoachWeekPatternLine] fetch", err);
        setPattern(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty = pattern != null && !sameWeekPattern(draft, pattern);

  // Persistencia de MENTIRA: nunca toca la red. Deja que WeeklyPatternGrid
  // avance su propio estado optimista (siempre "confirmado") y lo recoge
  // `onChange` hacia `draft` — la rejilla se convierte así en un editor
  // puramente local mientras el dialog está abierto.
  const draftPersist = React.useMemo<WeeklyPatternPersist>(
    () => ({
      upsert: async () => ({ ok: true }),
      remove: async () => ({ ok: true }),
    }),
    [],
  );

  // Único punto de entrada para abrir/cerrar: abrir siembra el borrador desde
  // el baseline; cerrar con cambios sin guardar interpone la confirmación en
  // vez de tirarlos en silencio. Cubre la X, Escape, clic fuera y "Cancelar"
  // (todos pasan por el mismo `onOpenChange` del Dialog controlado).
  const requestOpenChange = React.useCallback(
    (next: boolean) => {
      if (saving) return; // guardado en vuelo: ignora intentos de cerrar
      if (next) {
        setDraft(pattern ?? []);
        setOpen(true);
        return;
      }
      if (isDirty) {
        setConfirmDiscardOpen(true);
        return;
      }
      setOpen(false);
    },
    [saving, pattern, isDirty],
  );

  function handleDiscardConfirmed() {
    setConfirmDiscardOpen(false);
    setDraft(pattern ?? []);
    setOpen(false);
  }

  async function handleSave() {
    if (saving || !isDirty) return;
    const base = pattern ?? [];
    const { additions, removals } = diffWeekPattern(base, draft);

    setSaving(true);
    const results: CoachWeekPatternActionResult[] = await Promise.all([
      ...additions.map((item) => upsertMyCoachWeekPatternPin(item)),
      ...removals.map((item) => deleteMyCoachWeekPatternPin(item)),
    ]);
    // Verdad última: relee el servidor pase lo que pase. Si algo falló a
    // medias, el coach ve exactamente lo que quedó guardado, no lo que creía
    // haber tocado.
    const fresh = await fetchMyCoachWeekPattern();
    setSaving(false);

    const failed = results.find((r): r is { ok: false; error: string } => !r.ok);
    if (fresh != null) {
      setPattern(fresh);
      setDraft(fresh);
    } else if (!failed) {
      // La relectura falló pero todas las escrituras confirmaron ok: confía
      // en lo escrito en vez de dejar el baseline obsoleto.
      setPattern(draft);
    }
    // fresh==null y hubo fallos de escritura: no se toca pattern/draft — el
    // coach conserva su borrador tal cual para poder reintentar.

    if (failed) {
      toast.error(failed.error);
      return; // el dialog sigue abierto con el estado real recién releído
    }
    toast.success("Preferencias de días guardadas.");
    setOpen(false);
  }

  if (pattern == null) return null;

  const editLinkClass =
    "font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

  return (
    <div className="sm:col-span-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-xs">
      <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="font-medium text-foreground">Preferencias de días — por defecto:</span>
      {pattern.length > 0 ? (
        <>
          <span className="text-muted-foreground">
            se aplicará tu patrón ({pattern.length}{" "}
            {pattern.length === 1 ? "día fijado" : "días fijados"})
          </span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <button type="button" onClick={() => requestOpenChange(true)} className={editLinkClass}>
            Editar
          </button>
        </>
      ) : (
        <button type="button" onClick={() => requestOpenChange(true)} className={editLinkClass}>
          Definir mis preferencias de días
        </button>
      )}

      <Dialog open={open} onOpenChange={requestOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Preferencias de días — por defecto</DialogTitle>
            <DialogDescription>
              El día por defecto de la larga y de la calidad de cada disciplina — lo que sueles
              llamar &quot;tu semana tipo&quot;. Cada plan nuevo nace con este patrón ya puesto
              (y lo ajustas plan a plan en Objetivos).
            </DialogDescription>
          </DialogHeader>
          <WeeklyPatternGrid
            initialPreferences={draft}
            persist={draftPersist}
            onChange={setDraft}
            footnote={
              <p className="text-xs text-muted-foreground">
                Esto es lo que se pone de partida en cada plan nuevo. Cambiarlo no toca los
                planes ya creados. Los clics de aquí arriba no se guardan solos: pulsa{" "}
                <span className="font-medium text-foreground">Guardar</span> para aplicarlos.
              </p>
            }
          />
          <DialogFooter className="sm:items-center">
            <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
              {isDirty && !saving ? "Cambios sin guardar" : null}
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={() => requestOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={!isDirty || saving}
              aria-busy={saving}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Guardando…
                </>
              ) : (
                "Guardar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar cambios sin guardar?</AlertDialogTitle>
            <AlertDialogDescription>
              Has tocado tu semana tipo pero no has pulsado Guardar. Si cierras ahora, esos
              cambios se pierden y el default sigue como estaba.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleDiscardConfirmed}>
              Descartar cambios
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
