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
  deletePeriodization,
  updatePeriodization,
} from "@/app/(app)/periodization/actions";

interface EditPeriodizationDialogProps {
  id: string;
  defaultValues: {
    name: string;
    start_date: string;
    end_date: string;
    target_event: string | null;
    notes: string | null;
  };
}

export function EditPeriodizationDialog({
  id,
  defaultValues,
}: EditPeriodizationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await updatePeriodization(id, formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Cambios guardados.");
      setOpen(false);
      router.refresh();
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
        <DialogTrigger
          render={
            <Button variant="outline" size="sm">
              <Pencil aria-hidden="true" />
              Editar
            </Button>
          }
        />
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
                  defaultValue={defaultValues.start_date}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-end">Fin</Label>
                <Input
                  id="ep-end"
                  name="end_date"
                  type="date"
                  defaultValue={defaultValues.end_date}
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
                <Button type="submit" disabled={pending}>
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
