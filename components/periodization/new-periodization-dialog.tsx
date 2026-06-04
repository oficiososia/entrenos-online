"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, Calendar } from "lucide-react";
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
  parseDate,
  splitIntoMesocycles,
  type PhaseCode,
} from "@/lib/periodization/utils";
import { createPeriodization } from "@/app/(app)/periodization/actions";
import { EVENT_TYPE_CODES, eventTypeLabel, type EventTypeCode } from "@/lib/format";
import type { MethodologyCode, MethodologyListItem } from "@/lib/methodologies/queries";
import { MethodologyAiSuggestion } from "@/components/periodization/methodology-ai-suggestion";

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface NewPeriodizationDialogProps {
  athletes: AthleteLite[];
  methodologies?: MethodologyListItem[];
  triggerLabel?: string;
  /** When provided, the athlete select is locked to this athlete. */
  defaultAthleteId?: string;
  /** Optional small trigger (used inside the athlete profile tab). */
  triggerVariant?: "default" | "outline";
  triggerSize?: "sm" | "default";
}

interface MesoDraft {
  phase_code: PhaseCode;
  start_date: string;
  end_date: string;
  notes: string;
}

const PHASE_LABELS: Record<PhaseCode, string> = {
  base: "Base",
  especifico: "Específico",
  pico: "Pico",
  descarga: "Descarga",
  transicion: "Transición",
};

export function NewPeriodizationDialog({
  athletes,
  methodologies = [],
  triggerLabel = "Nueva periodización",
  defaultAthleteId,
  triggerVariant = "default",
  triggerSize = "default",
}: NewPeriodizationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<"basics" | "mesos" | "preview">(
    "basics",
  );
  const [submitting, setSubmitting] = React.useState(false);

  const [athleteId, setAthleteId] = React.useState<string>(
    defaultAthleteId ?? "",
  );
  const [name, setName] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [targetEvent, setTargetEvent] = React.useState("");
  const [eventType, setEventType] = React.useState<EventTypeCode | "">("");
  const [eventDate, setEventDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [methodologyId, setMethodologyId] = React.useState<string>("");
  const [mesos, setMesos] = React.useState<MesoDraft[]>([]);
  /** Tracks the (start,end) pair that mesos were generated from. */
  const [mesosSource, setMesosSource] = React.useState<string>("");

  const athletesSorted = React.useMemo(
    () =>
      [...athletes].sort((a, b) =>
        `${a.first_name} ${a.last_name}`.localeCompare(
          `${b.first_name} ${b.last_name}`,
        ),
      ),
    [athletes],
  );

  function resetForm() {
    setStep("basics");
    setSubmitting(false);
    setAthleteId(defaultAthleteId ?? "");
    setName("");
    setStartDate("");
    setEndDate("");
    setTargetEvent("");
    setEventType("");
    setEventDate("");
    setNotes("");
    setMethodologyId("");
    setMesos([]);
    setMesosSource("");
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      resetForm();
    }
    setOpen(next);
  }

  /** Generate proposed mesocycles when entering step 2 (or when dates change in step 2). */
  function ensureMesos() {
    if (!startDate || !endDate || startDate > endDate) return;
    const key = `${startDate}::${endDate}`;
    if (key === mesosSource && mesos.length > 0) return;
    const draft = splitIntoMesocycles(
      parseDate(startDate),
      parseDate(endDate),
      4,
    );
    setMesos(
      draft.map((d) => ({
        phase_code: d.phase_code,
        start_date: d.start,
        end_date: d.end,
        notes: "",
      })),
    );
    setMesosSource(key);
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
        target_event: targetEvent.trim() ? targetEvent.trim() : null,
        notes: notes.trim() ? notes.trim() : null,
        event_type: eventType === "" ? null : eventType,
        event_date: eventDate ? eventDate : null,
        methodology_id: methodologyId || null,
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
      toast.success("Periodización creada.");
      setOpen(false);
      if (res.data?.id) {
        router.push(`/periodization/${res.data.id}`);
      } else {
        router.refresh();
      }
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
          onValueChange={(v) => setStep(v as typeof step)}
          className="w-full"
        >
          <TabsList>
            <TabsTrigger value="basics">1. Básicos</TabsTrigger>
            <TabsTrigger
              value="mesos"
              disabled={!canAdvanceFromBasics()}
            >
              2. Mesociclos
            </TabsTrigger>
            <TabsTrigger
              value="preview"
              disabled={!canAdvanceFromBasics() || !canAdvanceFromMesos()}
            >
              3. Revisión
            </TabsTrigger>
          </TabsList>

          {/* Step 1 */}
          <TabsContent value="basics" className="pt-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    eventType={eventType || null}
                    eventDate={eventDate || null}
                    targetEvent={targetEvent || null}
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
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-event">Evento objetivo (opcional)</Label>
                <Input
                  id="np-event"
                  value={targetEvent}
                  onChange={(e) => setTargetEvent(e.target.value)}
                  placeholder="P. ej. Triatlón Madrid 2026-09-15"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="np-event-type">Tipo de evento</Label>
                <Select
                  value={eventType}
                  onValueChange={(v) =>
                    setEventType((v as EventTypeCode | null) ?? "")
                  }
                >
                  <SelectTrigger id="np-event-type">
                    <SelectValue placeholder="Sin especificar" />
                  </SelectTrigger>
                  <SelectContent>
                    {EVENT_TYPE_CODES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {eventTypeLabel(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="np-notes">Notas (opcional)</Label>
                <Textarea
                  id="np-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                onClick={() => setStep("mesos")}
                disabled={!canAdvanceFromBasics()}
              >
                Siguiente
              </Button>
            </div>
          </TabsContent>

          {/* Step 2 */}
          <TabsContent value="mesos" className="pt-4">
            <div className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground">
                Proponemos una división por bloques de 4 semanas. Ajusta fases
                y fechas según necesites.
              </p>
              <div className="flex flex-col gap-2">
                {mesos.map((m, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-md border border-border bg-card p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                  >
                    <div className="flex flex-col gap-1">
                      <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Fase
                      </Label>
                      <Select
                        value={m.phase_code}
                        onValueChange={(v) => {
                          if (v) {
                            updateMeso(idx, { phase_code: v as PhaseCode });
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
                    <div className="flex flex-col gap-1">
                      <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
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
                    <div className="flex flex-col gap-1">
                      <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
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
                    <div className="flex items-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeMeso(idx)}
                        aria-label="Eliminar mesociclo"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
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
                    {formatLongDate(startDate)} — {formatLongDate(endDate)}
                  </span>
                </p>
                {targetEvent ? (
                  <p className="text-xs text-muted-foreground">
                    Evento: {targetEvent}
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
                      {PHASE_LABELS[m.phase_code]}
                    </span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {formatLongDate(m.start_date)} —{" "}
                      {formatLongDate(m.end_date)}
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
