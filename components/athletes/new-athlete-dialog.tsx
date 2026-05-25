"use client";

import * as React from "react";
import { Loader2, Plus } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { createAthlete } from "@/app/(app)/athletes/actions";

import { AthleteForm } from "./athlete-form";

interface NewAthleteDialogProps {
  triggerLabel?: string;
  variant?: "default" | "outline";
  size?: "sm" | "default";
  /** Controlled open state. When set, no trigger button is rendered. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function NewAthleteDialog({
  triggerLabel = "Nuevo atleta",
  variant = "default",
  size = "default",
  open: openProp,
  onOpenChange,
}: NewAthleteDialogProps) {
  const isControlled = openProp !== undefined;
  const [openState, setOpenState] = React.useState(false);
  const open = isControlled ? openProp : openState;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setOpenState(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement | null>(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createAthlete(formData);
      // On success, the action redirects — anything else is an error.
      if (result && !result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      // If we get here without redirect, just close and reset.
      toast.success("Atleta creado");
      setOpen(false);
      formRef.current?.reset();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isControlled ? null : (
        <DialogTrigger
          render={
            <Button variant={variant} size={size}>
              <Plus aria-hidden="true" />
              {triggerLabel}
            </Button>
          }
        />
      )}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo atleta</DialogTitle>
          <DialogDescription>
            Añade un atleta a tu lista. Los niveles son opcionales y podrás
            ajustarlos más tarde desde el perfil.
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <AthleteForm
            mode="create"
            formId="new-athlete-form"
            disabled={isPending}
          />

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Creando…
                </>
              ) : (
                "Crear atleta"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
