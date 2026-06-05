"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
  deletePeriodization,
  updatePeriodization,
} from "@/app/(app)/periodization/actions";
import {
  EVENT_TYPE_CODES,
  eventTypeLabel,
  type EventTypeCode,
} from "@/lib/format";
import type { MethodologyListItem } from "@/lib/methodologies/queries";

interface EditPeriodizationDialogProps {
  id: string;
  defaultValues: {
    name: string;
    start_date: string;
    end_date: string;
    target_event: string | null;
    notes: string | null;
    event_type: string | null;
    event_date: string | null;
    methodology_id?: string | null;
  };
  methodologies?: MethodologyListItem[];
  /** Controlled open state. When provided, the dialog is fully controlled. */
  open?: boolean;
  /** Called when the dialog requests an open/close change. */
  onOpenChange?: (open: boolean) => void;
}

export function EditPeriodizationDialog({
  id,
  defaultValues,
  methodologies = [],
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: EditPeriodizationDialogProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = React.useState(false);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = React.useCallback(
    (v: boolean) => {
      if (isControlled) {
        controlledOnOpenChange?.(v);
      } else {
        setInternalOpen(v);
      }
    },
    [isControlled, controlledOnOpenChange],
  );
  const [pending, startTransition] = React.useTransition();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [eventType, setEventType] = React.useState<EventTypeCode | "">(
    (defaultValues.event_type as EventTypeCode | null) ?? "",
  );
  const [startDate, setStartDate] = React.useState(defaultValues.start_date);
  const [endDate, setEndDate] = React.useState(defaultValues.end_date);
  const [eventDate, setEventDate] = React.useState(
    defaultValues.event_date ?? "",
  );
  const [methodologyId, setMethodologyId] = React.useState<string>(
    defaultValues.methodology_id ?? "",
  );

  const eventDateOutOfRange =
    !!eventDate && (eventDate < startDate || eventDate > endDate);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (eventDateOutOfRange) {
      toast.error(
        "La fecha del evento debe estar dentro del rango de la periodización.",
      );
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await updatePeriodization(id, formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Cambios guardados.");
      router.refresh();
      setOpen(false);
    });
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await deletePeriodization(id);
      if (res && !res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Periodización eliminada.");
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {!isControlled ? (
          <DialogTrigger
            render={
              <Button variant="outline" size="sm">
                <Pencil aria-hidden="true" />
                Editar
              </Button>
            }
          />
        ) : null}
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar periodización</DialogTitle>
            <DialogDescription>
              Actualiza los datos básicos del plan. Los mesociclos no se
              modifican desde aquí.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-name">Nombre</Label>
              <Input
                id="ep-name"
                name="name"
                defaultValue={defaultValues.name}
                required
                maxLength={120}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-start">Inicio</Label>
                <Input
                  id="ep-start"
                  name="start_date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-end">Fin</Label>
                <Input
                  id="ep-end"
                  name="end_date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-event">Evento objetivo</Label>
              <Input
                id="ep-event"
                name="target_event"
                defaultValue={defaultValues.target_event ?? ""}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-type">Tipo de evento</Label>
                <Select
                  value={eventType}
                  onValueChange={(v) =>
                    setEventType((v as EventTypeCode | null) ?? "")
                  }
                >
                  <SelectTrigger id="ep-event-type">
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
                {/* Espejo oculto para FormData. */}
                <input
                  type="hidden"
                  name="event_type"
                  value={eventType}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-date">Fecha del evento</Label>
                <Input
                  id="ep-event-date"
                  name="event_date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  min={startDate || undefined}
                  max={endDate || undefined}
                />
                {eventDateOutOfRange ? (
                  <span className="text-xs text-destructive">
                    La fecha debe estar dentro del rango.
                  </span>
                ) : null}
              </div>
            </div>
            {methodologies.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-methodology">Metodología</Label>
                <Select
                  value={methodologyId || "__none__"}
                  onValueChange={(v) =>
                    setMethodologyId(v === "__none__" ? "" : (v ?? ""))
                  }
                >
                  <SelectTrigger id="ep-methodology">
                    <SelectValue placeholder="Sin metodología">
                      {methodologyId
                        ? (methodologies.find((m) => m.id === methodologyId)?.name ?? methodologyId)
                        : "Sin metodología"}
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
                {/* Hidden input so FormData contains methodology_id */}
                <input
                  type="hidden"
                  name="methodology_id"
                  value={methodologyId || "__none__"}
                />
              </div>
            ) : (
              /* Always send methodology_id (even if empty) so updatePeriodization reads it */
              <input type="hidden" name="methodology_id" value={methodologyId || "__none__"} />
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-notes">Notas</Label>
              <Textarea
                id="ep-notes"
                name="notes"
                defaultValue={defaultValues.notes ?? ""}
                rows={2}
              />
            </div>
            <DialogFooter className="mt-2 flex-row items-center">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDelete(true)}
                disabled={pending}
              >
                <Trash2 aria-hidden="true" />
                Eliminar
              </Button>
              <div className="ml-auto flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={pending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={pending || eventDateOutOfRange}>
                  {pending ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  Guardar
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta periodización?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrarán también todos sus mesociclos, microciclos y
              asignaciones. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 aria-hidden="true" />
              )}
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
