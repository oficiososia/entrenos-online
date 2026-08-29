"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, Calendar, RotateCcw, Sparkles } from "lucide-react"; // AI-REFINE
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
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
  formatLongDate,
  PHASE_CODES,
} from "@/lib/periodization/utils";
import {
  mesocycleWeeks,
  totalPlanWeeks,
} from "@/lib/periodization/mesocycle-duration";
import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { createPeriodization } from "@/app/(app)/periodization/actions";
import { getAthleteProfileLite } from "@/app/(app)/periodization/conversational-actions";
import { upsertPeriodizationGoalEvent } from "@/lib/periodization/goal-events-actions";
import type { MethodologyCode, MethodologyListItem } from "@/lib/methodologies/queries";
import type { GoalPriority, GoalDistance, GoalSport } from "@/lib/periodization/goal-events-queries";
import { distanceLabel, getDistanceOptions } from "@/lib/periodization/distance-options";
import { MethodologyAiSuggestion } from "@/components/periodization/methodology-ai-suggestion";
import type { PeriodizationDraftHandoff } from "@/components/periodization/draft-handoff";
import { buildMesocycleStructure } from "@/lib/methodologies/propose-structure";
// AI-REFINE: Refine card + output type
import { MesocycleRefineCard } from "@/components/periodization/mesocycle-refine-card";
import type { RefineMesocyclesOutput } from "@/app/api/ai/refine-mesocycles/route";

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

interface NewPeriodizationDialogProps {
  athletes: AthleteLite[];
  /**
   * Ids de atletas `is_test` (batería de evaluación) a ocultar del selector.
   * Vacío = no se oculta ninguno (p. ej. con `?testAthletes=1` activo).
   * El atleta YA seleccionado nunca se oculta — ver `athletesSorted`.
   */
  testAthleteIds?: string[];
  methodologies?: MethodologyListItem[];
  trainingPhases?: TrainingPhaseLite[];
  triggerLabel?: string;
  /** When provided, the athlete select is locked to this athlete. */
  defaultAthleteId?: string;
  /** Optional small trigger (used inside the athlete profile tab). */
  triggerVariant?: "default" | "outline";
  triggerSize?: "sm" | "default";
  /** When true, the dialog opens automatically on mount (e.g. ?form=1). */
  autoOpen?: boolean;
  /**
   * Borrador traído de la superficie conversacional ("Prefiero el formulario").
   * Siembra el formulario para NO perder lo que el entrenador ya había dicho.
   * Solo se lee al montar (el launcher remonta con `key` cuando llega), y
   * `resetForm` vuelve a él para que cerrar/reabrir no lo tire.
   */
  initialValues?: PeriodizationDraftHandoff;
}

interface MesoDraft {
  /** Real training_phases.code value (e.g. 'base', 'especifico', 'pico', 'descarga'). */
  phase_code: string;
  start_date: string;
  end_date: string;
  notes: string;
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

/** Etiqueta legible de un deporte, para el trigger del <Select> (ver distanceLabel). */
function sportLabel(sport: GoalSport): string {
  return SPORT_OPTIONS.find((s) => s.value === sport)?.label ?? sport;
}

const PHASE_LABELS: Record<string, string> = {
  base: "Base",
  especifico: "Específico",
  pico: "Pico",
  descarga: "Descarga",
  transicion: "Transición",
  // Support additional DB code variants
  preparatorio_general: "Preparatorio General",
  preparatorio_especial: "Preparatorio Especial",
  pre_competicion: "Pre-Competición",
  competicion: "Competición",
};

function phaseLabel(code: string): string {
  return PHASE_LABELS[code] ?? code;
}

/**
 * Rótulo de una fecha DEL FORMULARIO, que puede estar todavía sin elegir.
 *
 * El resumen de la pestaña «Revisión» se construye SIEMPRE, aunque esa pestaña
 * no esté activa e incluso con el diálogo cerrado: `Tabs.Panel` de Base UI no
 * monta el panel oculto (`keepMounted` es `false` por defecto), pero los hijos
 * JSX se evalúan en el render del PADRE, antes de que el panel decida si se
 * monta. Y al abrir el formulario en blanco `startDate`/`endDate` valen `""`
 * (el valor inicial de un `<input type="date">` sin tocar); los mesociclos
 * traspasados por el copiloto pueden traer las suyas vacías por el mismo
 * motivo (`parseMesos`, en draft-handoff.ts, normaliza a `""` lo que falte).
 * `formatLongDate("")` lanzaba y se llevaba por delante /periodization ENTERA
 * al error boundary, sin que nadie hubiese abierto el diálogo siquiera.
 *
 * El parser NO se relaja: `parseDate` es estricto a propósito desde la cirugía
 * del 2026-08-21 para que una fecha corrupta rompa en vez de colarse como
 * "NaN-NaN-NaN" hasta el plan guardado. Lo que estaba mal era la pregunta —
 * `""` no es una fecha corrupta, es la AUSENCIA de fecha, y de una fecha que
 * aún no existe no se pide rótulo. Una fecha no vacía pero malformada sigue
 * lanzando, que es justo lo que se quiere conservar.
 */
export function draftDateLabel(iso: string): string {
  return iso ? formatLongDate(iso) : "—";
}

export function NewPeriodizationDialog({
  athletes,
  testAthleteIds = [],
  methodologies = [],
  trainingPhases = [],
  triggerLabel = "Nueva periodización",
  defaultAthleteId,
  triggerVariant = "default",
  triggerSize = "default",
  autoOpen = false,
  initialValues,
}: NewPeriodizationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(autoOpen);
  const [step, setStep] = React.useState<"basics" | "mesos" | "preview">(
    "basics",
  );
  const [submitting, setSubmitting] = React.useState(false);

  const [athleteId, setAthleteId] = React.useState<string>(
    defaultAthleteId ?? initialValues?.athlete_id ?? "",
  );
  const [name, setName] = React.useState(initialValues?.periodization_name ?? "");
  const [startDate, setStartDate] = React.useState(initialValues?.start_date ?? "");
  const [endDate, setEndDate] = React.useState(initialValues?.end_date ?? "");
  const [eventName, setEventName] = React.useState(initialValues?.event_name ?? "");
  const [eventDate, setEventDate] = React.useState(initialValues?.event_date ?? "");
  const [eventPriority, setEventPriority] = React.useState<GoalPriority>(
    (initialValues?.priority as GoalPriority) || "A",
  );
  const [eventSport, setEventSport] = React.useState<GoalSport | "">(
    (initialValues?.sport as GoalSport) || "",
  );
  const [eventDistance, setEventDistance] = React.useState<GoalDistance | "">(
    (initialValues?.distance as GoalDistance) || "",
  );
  const [notes, setNotes] = React.useState(initialValues?.notes ?? "");
  /**
   * Preferencias del plan (`periodizations.preferences_text`, migración
   * 20260809125251). Este formulario NO tenía el campo, así que crear un plan
   * por aquí dejaba la columna a null y el coach no tenía dónde escribir lo
   * único que la IA sí lee del plan — mientras el lienzo conversacional sí lo
   * distinguía. Se siembra del traspaso ("Prefiero el formulario"), que ahora
   * lo trae por separado en vez de fundido en `notes`.
   */
  const [preferencesText, setPreferencesText] = React.useState(
    initialValues?.preferences_text ?? "",
  );
  const [methodologyId, setMethodologyId] = React.useState<string>(
    initialValues?.methodology_id ?? "",
  );
  const [mesos, setMesos] = React.useState<MesoDraft[]>(
    initialValues?.mesos ?? [],
  );
  /**
   * Tracks the (start, end, methodologyId, eventDate) tuple that mesos were
   * last generated from. Used to detect stale proposals.
   */
  const [mesosSource, setMesosSource] = React.useState<string>("");

  // Ciclo de recuperación del atleta seleccionado (N cargas por descarga):
  // empuja el troceado de la propuesta hacia bloques compatibles con su ciclo
  // (propose-structure). Se carga async al elegir atleta; null (sin declarar o
  // aún cargando) = propuesta de hoy — y entra en `proposalKey`, así que al
  // llegar el dato la propuesta se marca obsoleta y se regenera sola.
  const [athleteRecoveryCycle, setAthleteRecoveryCycle] = React.useState<number | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    setAthleteRecoveryCycle(null);
    if (!open || !athleteId) return;
    void getAthleteProfileLite(athleteId).then((profile) => {
      if (!cancelled) setAthleteRecoveryCycle(profile?.recovery_cycle_weeks ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, athleteId]);

  // AI-REFINE: state for "Refinar con IA"
  const [refining, setRefining] = React.useState(false);
  const [refineResult, setRefineResult] = React.useState<RefineMesocyclesOutput | null>(null);

  /**
   * Opciones del selector: los atletas de prueba fuera, PERO nunca el que ya
   * está seleccionado (ni el bloqueado por `defaultAthleteId`). Si se
   * evaporase, el formulario quedaría con un `athleteId` que el desplegable no
   * sabe nombrar — y al guardar crearía el plan bajo un atleta invisible.
   */
  const athletesSorted = React.useMemo(
    () =>
      hideTestAthletes(
        athletes,
        (a) => a.id,
        new Set(testAthleteIds),
        (a) => a.id === athleteId || a.id === defaultAthleteId,
      ).sort((a, b) =>
        `${a.first_name} ${a.last_name}`.localeCompare(
          `${b.first_name} ${b.last_name}`,
        ),
      ),
    [athletes, testAthleteIds, athleteId, defaultAthleteId],
  );

  // Cerrar el diálogo vuelve al punto de partida. Si vinimos de la superficie
  // conversacional, ese punto de partida es SU borrador (no el formulario en
  // blanco): cerrar sin querer no debe borrar lo que el entrenador ya dijo.
  function resetForm() {
    setStep("basics");
    setSubmitting(false);
    setAthleteId(defaultAthleteId ?? initialValues?.athlete_id ?? "");
    setName(initialValues?.periodization_name ?? "");
    setStartDate(initialValues?.start_date ?? "");
    setEndDate(initialValues?.end_date ?? "");
    setEventName(initialValues?.event_name ?? "");
    setEventDate(initialValues?.event_date ?? "");
    setEventPriority((initialValues?.priority as GoalPriority) || "A");
    setEventSport((initialValues?.sport as GoalSport) || "");
    setEventDistance((initialValues?.distance as GoalDistance) || "");
    setNotes(initialValues?.notes ?? "");
    setPreferencesText(initialValues?.preferences_text ?? "");
    setMethodologyId(initialValues?.methodology_id ?? "");
    setMesos(initialValues?.mesos ?? []);
    setMesosSource("");
    // AI-REFINE: reset refine state
    setRefining(false);
    setRefineResult(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      resetForm();
    }
    setOpen(next);
  }

  /**
   * Returns a stable key representing the inputs that determine the auto-proposal.
   * When this key changes, the proposal is stale.
   */
  function proposalKey() {
    return `${startDate}::${endDate}::${methodologyId}::${eventDate}::${eventDistance}::${eventPriority}::${athleteRecoveryCycle ?? ""}`;
  }

  /**
   * Computes and applies the mesocycle proposal. Con metodología usa su reparto
   * de fases; sin metodología, el macro por defecto del proyecto. En ambos
   * casos la estructura ancla en el evento y cierra en el taper (la distancia y
   * la prioridad calibran cuántas semanas de afinamiento).
   */
  function applyProposal() {
    if (!startDate || !endDate || startDate > endDate) return;

    const draft = buildMesocycleStructure({
      start_date: startDate,
      end_date: endDate,
      event_date: eventDate || null,
      methodology_id: methodologyId || null,
      methodologies,
      trainingPhases,
      event_distance: eventDistance || null,
      event_tier: eventPriority,
      recovery_cycle_weeks: athleteRecoveryCycle,
    });
    setMesos(
      draft.map((d) => ({
        phase_code: d.phase_code,
        start_date: d.start_date,
        end_date: d.end_date,
        notes: d.notes,
      })),
    );
    setMesosSource(proposalKey());
  }

  /** Ensure mesos are populated (or refreshed when inputs change) when entering step 2. */
  function ensureMesos() {
    if (!startDate || !endDate || startDate > endDate) return;
    const key = proposalKey();
    if (key === mesosSource && mesos.length > 0) return;
    applyProposal();
  }

  function goToMesos() {
    ensureMesos();
    setStep("mesos");
  }

  function updateMeso(idx: number, patch: Partial<MesoDraft>) {
    setMesos((curr) => curr.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  }

  function addMeso() {
    if (mesos.length === 0) {
      if (!startDate || !endDate) return;
      setMesos([
        {
          phase_code: "base",
          start_date: startDate,
          end_date: endDate,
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
  }

  function canAdvanceFromBasics(): boolean {
    return (
      athleteId.length > 0 &&
      name.trim().length > 0 &&
      startDate.length > 0 &&
      endDate.length > 0 &&
      startDate <= endDate
    );
  }

  function canAdvanceFromMesos(): boolean {
    return (
      mesos.length > 0 &&
      mesos.every(
        (m) =>
          m.phase_code &&
          m.start_date &&
          m.end_date &&
          m.start_date <= m.end_date,
      )
    );
  }

  // AI-REFINE: resolve methodology code from selected methodologyId
  const selectedMethodologyCode = React.useMemo(
    () => (methodologyId ? (methodologies.find((m) => m.id === methodologyId)?.code ?? null) : null),
    [methodologyId, methodologies],
  );

  // AI-REFINE: build initial_proposal from current mesos for the endpoint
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
        meta_phase: (META_PHASE_MAP[m.phase_code] ?? "base") as "base" | "build" | "peak" | "race",
        start_date: m.start_date,
        end_date: m.end_date,
        weeks,
        notes: m.notes,
      };
    });
  }

  // AI-REFINE: handler for "Refinar con IA" button
  async function handleRefineAi() {
    if (!selectedMethodologyCode || mesos.length === 0 || refining) return;
    setRefining(true);
    setRefineResult(null);
    try {
      const res = await fetch("/api/ai/refine-mesocycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          athlete_id: athleteId,
          methodology_code: selectedMethodologyCode,
          start_date: startDate,
          end_date: endDate,
          event_date: eventDate || null,
          event_type: eventDistance || null,
          target_event: eventName || null,
          // SOLO las preferencias: `notes` es memoria libre del coach que
          // ningún prompt debe leer (mismo criterio que el lienzo).
          coach_note: preferencesText.trim() || null,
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
      toast.error(`Error al refinar: ${err instanceof Error ? err.message : "Error desconocido"}`);
    } finally {
      setRefining(false);
    }
  }

  // AI-REFINE: apply refined mesocycles from the card
  function applyRefined(refined: RefineMesocyclesOutput["refined"]) {
    setMesos(
      refined.map((r) => ({
        phase_code: r.phase_code,
        start_date: r.start_date,
        end_date: r.end_date,
        notes: r.notes,
      })),
    );
    setRefineResult(null);
    toast.success("Mesociclos refinados aplicados.");
  }

  async function handleSubmit() {
    if (submitting) return;
    if (!canAdvanceFromBasics() || !canAdvanceFromMesos()) {
      toast.error("Revisa los campos antes de crear la periodización.");
      return;
    }

    // Validar event_date dentro del rango.
    if (eventDate && (eventDate < startDate || eventDate > endDate)) {
      toast.error(
        "La fecha del evento debe estar dentro del rango de la periodización.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await createPeriodization({
        athlete_id: athleteId,
        name: name.trim(),
        start_date: startDate,
        end_date: endDate,
        notes: notes.trim() ? notes.trim() : null,
        preferences_text: preferencesText.trim() ? preferencesText.trim() : null,
        methodology_id: methodologyId || null,
        // El BORRADOR manda la banda de distancia de la siembra. Sin esto, la
        // carrera se enlaza DESPUÉS de crear (mismo orden que el flujo
        // conversacional) y la siembra caía a la plantilla genérica "all" para
        // un atleta sin carreras previas en BD.
        event_sport: eventSport || null,
        event_distance: eventDistance || null,
        mesocycles: mesos.map((m) => ({
          phase_code: m.phase_code,
          start_date: m.start_date,
          end_date: m.end_date,
          notes: m.notes.trim() ? m.notes.trim() : null,
          weekly_hours_target: null,
        })),
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      // El PLAN ya existe a partir de aquí. El enlace del evento-objetivo es un
      // paso posterior y NO debe tragarse: si falla (throw o {ok:false}) el
      // coach tiene que enterarse SIN creer que la creación entera falló (o
      // reintentaría y duplicaría el plan). Se avisa como advertencia y se sigue
      // navegando al plan ya creado.
      let goalEventWarning: string | null = null;
      if (eventDate && res.data?.id) {
        try {
          const evRes = await upsertPeriodizationGoalEvent(res.data.id, athleteId, {
            name: eventName.trim() || name.trim(),
            event_date: eventDate,
            priority: eventPriority,
            sport: eventSport || null,
            distance: eventDistance || null,
            notes: null,
          });
          if (!evRes.ok) goalEventWarning = evRes.error;
        } catch (evErr) {
          console.error("[NewPeriodizationDialog] upsertPeriodizationGoalEvent", evErr);
          goalEventWarning = "No se pudo enlazar el evento objetivo.";
        }
      }

      if (goalEventWarning) {
        toast.warning(
          `Periodización creada, pero el evento objetivo no se enlazó: ${goalEventWarning} Puedes asignarlo desde el plan.`,
        );
      } else {
        toast.success("Periodización creada.");
      }
      if (res.data?.id) {
        // G7 Fase 1: el primer paso del plan es "Objetivos de los bloques"
        // (modo + frase por mesociclo), ANTES de la foto.
        router.push(`/periodization/${res.data.id}/objetivos`);
      } else {
        router.refresh();
      }
      setOpen(false);
    } catch (err) {
      console.error("[NewPeriodizationDialog]", err);
      toast.error("Error inesperado al crear.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant={triggerVariant} size={triggerSize}>
            <Plus aria-hidden="true" />
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nueva periodización</DialogTitle>
          <DialogDescription>
            Define el plan en tres pasos: datos básicos, mesociclos y revisión.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={step}
          onValueChange={(v) => {
            const next = v as typeof step;
            if (next === "mesos") {
              goToMesos();
            } else {
              setStep(next);
            }
          }}
          className="w-full"
        >
          <TabsList className="w-full">
            <TabsTrigger value="basics" className="flex-1 gap-2">
              <span className="flex size-5 items-center justify-center rounded-full border border-current text-xs font-semibold tabular-nums">
                1
              </span>
              Básicos
            </TabsTrigger>
            <TabsTrigger
              value="mesos"
              disabled={!canAdvanceFromBasics()}
              className="flex-1 gap-2"
            >
              <span className="flex size-5 items-center justify-center rounded-full border border-current text-xs font-semibold tabular-nums">
                2
              </span>
              Mesociclos
            </TabsTrigger>
            <TabsTrigger
              value="preview"
              disabled={!canAdvanceFromBasics() || !canAdvanceFromMesos()}
              className="flex-1 gap-2"
            >
              <span className="flex size-5 items-center justify-center rounded-full border border-current text-xs font-semibold tabular-nums">
                3
              </span>
              Revisión
            </TabsTrigger>
          </TabsList>

          {/* Step 1 */}
          <TabsContent value="basics" className="pt-4">
            {/* Grupo A: Plan */}
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Plan
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-athlete">Atleta</Label>
                <Select
                  value={athleteId}
                  onValueChange={(v) => setAthleteId(v ?? "")}
                  disabled={!!defaultAthleteId}
                >
                  <SelectTrigger id="np-athlete">
                    <SelectValue placeholder="Selecciona un atleta">
                      {athleteId
                        ? (() => {
                            const a = athletesSorted.find(
                              (x) => x.id === athleteId,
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
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-name">Nombre</Label>
                <Input
                  id="np-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="P. ej. Pretemporada 2026"
                  maxLength={120}
                />
              </div>
              {methodologies.length > 0 ? (
                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <Label htmlFor="np-methodology">Metodología</Label>
                  <Select
                    value={methodologyId}
                    onValueChange={(v) => setMethodologyId(v === "__none__" ? "" : (v ?? ""))}
                  >
                    <SelectTrigger id="np-methodology">
                      <SelectValue placeholder="Sin metodología">
                        {methodologyId
                          ? (methodologies.find((m) => m.id === methodologyId)?.name ?? methodologyId)
                          : null}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin metodología</SelectItem>
                      {methodologies.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {methodologyId ? (
                    <p className="text-xs text-muted-foreground">
                      {methodologies.find((m) => m.id === methodologyId)
                        ?.description_short ?? ""}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {/* AI methodology suggestion — visible only when athlete + dates are set */}
              {methodologies.length > 0 && athleteId && startDate && endDate && startDate <= endDate ? (
                <div className="sm:col-span-2">
                  <MethodologyAiSuggestion
                    athleteId={athleteId}
                    startDate={startDate}
                    endDate={endDate}
                    eventDistance={eventDistance || null}
                    eventDate={eventDate || null}
                    eventName={eventName || null}
                    methodologies={methodologies}
                    onApply={(code: MethodologyCode) => {
                      const found = methodologies.find((m) => m.code === code);
                      if (found) {
                        setMethodologyId(found.id);
                      }
                    }}
                  />
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-start">Inicio</Label>
                <Input
                  id="np-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-end">Fin</Label>
                <Input
                  id="np-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              {/* Mismos DOS campos y mismos rótulos que el lienzo
                  conversacional: la distinción preferencias/notas es del
                  modelo de datos (dos columnas), no de una superficie. */}
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-prefs">
                  Preferencias del plan (guían a la IA)
                </Label>
                <Textarea
                  id="np-prefs"
                  value={preferencesText}
                  onChange={(e) => setPreferencesText(e.target.value)}
                  rows={2}
                  placeholder="P. ej. poco tiempo entre semana, priorizar rodillo"
                />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-notes">
                  Notas del plan (opcional — la IA no las usa)
                </Label>
                <Textarea
                  id="np-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                />
              </div>
            </div>

            {/* Grupo B: Evento objetivo */}
            <h3 className="mt-5 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Evento objetivo (opcional)
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-event">Nombre del evento (opcional)</Label>
                <Input
                  id="np-event"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="P. ej. Ironman Vitoria 2026"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-event-date">Fecha del evento</Label>
                <Input
                  id="np-event-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  min={startDate || undefined}
                  max={endDate || undefined}
                />
                {eventDate &&
                startDate &&
                endDate &&
                (eventDate < startDate || eventDate > endDate) ? (
                  <span className="text-xs text-destructive">
                    La fecha debe estar dentro del rango.
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-event-priority">Prioridad</Label>
                <Select
                  value={eventPriority}
                  onValueChange={(v) => setEventPriority((v as GoalPriority) ?? "A")}
                >
                  <SelectTrigger id="np-event-priority">
                    <SelectValue placeholder="Prioridad" />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_OPTIONS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-event-sport">Deporte</Label>
                <Select
                  value={eventSport}
                  onValueChange={(v) => {
                    const raw = v as string | null;
                    const val = (!raw || raw === "__none__") ? "" : raw as GoalSport;
                    setEventSport(val);
                    if (val) {
                      const opts = getDistanceOptions(val);
                      if (eventDistance && !opts.find((o) => o.value === eventDistance)) {
                        setEventDistance("");
                      }
                    }
                  }}
                >
                  <SelectTrigger id="np-event-sport">
                    {/* Sin children explícitos, <SelectValue> pinta el `value`
                        CRUDO (el código "triathlon", o la sentinela "__none__")
                        en el estado cerrado. Mismo gotcha que en
                        athlete-levels-editor.tsx. */}
                    <SelectValue placeholder="Sin especificar">
                      {eventSport ? (
                        sportLabel(eventSport)
                      ) : (
                        <span className="text-muted-foreground">Sin especificar</span>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin especificar</SelectItem>
                    {SPORT_OPTIONS.map((s) => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-event-distance">Distancia</Label>
                <Select
                  value={eventDistance}
                  onValueChange={(v) => { const raw = v as string | null; setEventDistance((!raw || raw === "__none__") ? "" : raw as GoalDistance); }}
                >
                  <SelectTrigger id="np-event-distance">
                    <SelectValue placeholder="Sin especificar">
                      {eventDistance ? (
                        distanceLabel(eventDistance)
                      ) : (
                        <span className="text-muted-foreground">Sin especificar</span>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin especificar</SelectItem>
                    {getDistanceOptions(eventSport).map((d) => (
                      <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <Button
                onClick={goToMesos}
                disabled={!canAdvanceFromBasics()}
              >
                Siguiente
              </Button>
            </div>
          </TabsContent>

          {/* Step 2 */}
          <TabsContent value="mesos" className="pt-4">
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                {(() => {
                  const selectedMethodology = methodologies.find(
                    (m) => m.id === methodologyId,
                  );
                  return selectedMethodology ? (
                    <p className="text-xs text-muted-foreground">
                      Estructura propuesta según{" "}
                      <span className="font-medium text-foreground">
                        {selectedMethodology.name}
                      </span>
                      . Edita las fases o fechas como necesites.
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Estructura por defecto: base → específico → pico →
                      afinamiento. Selecciona una metodología en el paso 1 para
                      ajustar el reparto de fases.
                    </p>
                  );
                })()}
                {/* AI-REFINE: action buttons row */}
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleRefineAi}
                    disabled={refining || !selectedMethodologyCode || mesos.length === 0}
                    title={
                      !selectedMethodologyCode
                        ? "Selecciona una metodología primero"
                        : mesos.length === 0
                        ? "Genera los mesociclos primero"
                        : "Refinar con IA según el perfil del atleta"
                    }
                  >
                    {refining ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="size-3.5" aria-hidden="true" />
                    )}
                    {refining ? "Refinando..." : "Refinar con IA"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => applyProposal()}
                    title="Reiniciar a estructura sugerida"
                  >
                    <RotateCcw className="size-3 mr-1" aria-hidden="true" />
                    Reiniciar
                  </Button>
                </div>
              </div>
              {/* Sin fecha de evento la estructura se ancla en el fin del plan.
                  Es una SUPOSICIÓN: hay que decirla, no generar semanas sin
                  propósito en silencio. */}
              {!eventDate ? (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
                  Sin fecha de evento: la estructura se ancla en el{" "}
                  <span className="font-medium">fin del plan</span> y el
                  afinamiento cierra ese día. Si hay una carrera objetivo,
                  ponle fecha en el paso 1 y la estructura se re-anclará a ella.
                </p>
              ) : null}
              {/* AI-REFINE: result card shown above the mesocycle list */}
              {refineResult ? (
                <MesocycleRefineCard
                  result={refineResult}
                  onApply={applyRefined}
                  onDiscard={() => setRefineResult(null)}
                />
              ) : null}

              <div className="flex flex-col gap-2">
                {mesos.map((m, idx) => (
                  <div
                    key={idx}
                    /* `minmax(0,1fr)` + `min-w-0` en cada columna: sin ellos el
                       mínimo automático de los <input type=date> impide encoger
                       las tres primeras columnas y la duración + papelera se
                       salen de la tarjeta (mismo gotcha de min-width:auto que
                       breadcrumbs.tsx). `items-end` alinea la duración con los
                       inputs. */
                    className="grid grid-cols-1 items-end gap-2 rounded-md border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                        Fase
                      </Label>
                      <Select
                        value={m.phase_code}
                        onValueChange={(v) => {
                          if (v) {
                            updateMeso(idx, { phase_code: v });
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PHASE_CODES.map((p) => (
                            <SelectItem key={p} value={p}>
                              {PHASE_LABELS[p]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                        Inicio
                      </Label>
                      <Input
                        type="date"
                        value={m.start_date}
                        onChange={(e) =>
                          updateMeso(idx, { start_date: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                        Fin
                      </Label>
                      <Input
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
                          const w = mesocycleWeeks(m.start_date, m.end_date);
                          return w == null ? "—" : `${w} sem`;
                        })()}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeMeso(idx)}
                        aria-label="Eliminar mesociclo"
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
                  <p className="flex flex-wrap items-center justify-end gap-x-1.5 text-xs text-muted-foreground">
                    Total del plan
                    <span className="font-semibold whitespace-nowrap tabular-nums text-foreground">
                      {total} sem
                    </span>
                  </p>
                );
              })()}
              <Button variant="outline" size="sm" onClick={addMeso}>
                <Plus aria-hidden="true" />
                Añadir mesociclo
              </Button>
            </div>
            <div className="mt-4 flex justify-between">
              <Button variant="outline" onClick={() => setStep("basics")}>
                Atrás
              </Button>
              <Button
                onClick={() => setStep("preview")}
                disabled={!canAdvanceFromMesos()}
              >
                Siguiente
              </Button>
            </div>
          </TabsContent>

          {/* Step 3 */}
          <TabsContent value="preview" className="pt-4">
            <div className="flex flex-col gap-3">
              <div className="rounded-md border border-border bg-card p-3 text-sm">
                <p className="font-semibold text-foreground">{name}</p>
                <p className="text-xs text-muted-foreground">
                  <Calendar
                    className="mr-1 inline-block size-3"
                    aria-hidden="true"
                  />
                  <span className="font-mono tabular-nums">
                    {draftDateLabel(startDate)} - {draftDateLabel(endDate)}
                  </span>
                </p>
                {eventName ? (
                  <p className="text-xs text-muted-foreground">
                    Evento: {eventName}
                  </p>
                ) : null}
              </div>
              <ul className="flex flex-col gap-1">
                {mesos.map((m, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-foreground">
                      {phaseLabel(m.phase_code)}
                    </span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {draftDateLabel(m.start_date)} -{" "}
                      {draftDateLabel(m.end_date)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setStep("mesos")}>
                Atrás
              </Button>
              <Button onClick={handleSubmit} disabled={submitting}>
                {submitting ? (
                  <Loader2
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Crear periodización
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
