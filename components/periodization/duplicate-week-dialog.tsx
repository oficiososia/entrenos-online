"use client";

/**
 * DuplicateWeekDialog — "Duplicar semana" (Fase 1 autoría directa,
 * docs/specs/autoria-directa-entrenador/diagnostico.md). Vive en la cabecera
 * de cada microciclo (microcycle-grid.tsx), junto a `<GenerateWeekButton>` —
 * mismo idioma visual (Button outline/sm, h-6). Nada se escribe hasta que el
 * coach confirma "Duplicar" — igual que el resto de diálogos de
 * confirmación del módulo (ladder-fill-dialog.tsx, edit-periodization-dialog.tsx).
 */

import * as React from "react";
import { Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatShortDate } from "@/lib/periodization/utils";
import { duplicateMicrocycleAssignments } from "@/app/(app)/periodization/actions";

/** Semana del plan candidata a destino — subconjunto de MicrocycleRow (solo lo que el selector necesita). */
export interface DuplicateWeekTargetOption {
  id: string;
  week_start: string;
}

interface DuplicateWeekDialogProps {
  sourceMicrocycleId: string;
  sourceWeekStart: string;
  /** Nº de asignaciones de la semana origen — ya lo tiene el timeline (microcycle.assignments.length), evita otra query. */
  sourceAssignmentsCount: number;
  /** TODAS las semanas del plan (across mesociclos), pre-ordenadas por `week_start` — para el selector de destino. */
  allMicrocycles: DuplicateWeekTargetOption[];
}

export function DuplicateWeekDialog({
  sourceMicrocycleId,
  sourceWeekStart,
  sourceAssignmentsCount,
  allMicrocycles,
}: DuplicateWeekDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [replace, setReplace] = React.useState(false);

  // Cualquier semana del plan EXCEPTO la propia origen (duplicar una semana
  // sobre sí misma no tiene sentido de producto — la action además lo
  // rechaza como defensa de cinturón-y-tirantes).
  const targets = React.useMemo(
    () => allMicrocycles.filter((m) => m.id !== sourceMicrocycleId),
    [allMicrocycles, sourceMicrocycleId],
  );

  // Default: la semana INMEDIATAMENTE SIGUIENTE a la origen (allMicrocycles
  // ya viene ordenada por week_start) — el caso de uso más común ("repite
  // esta semana la que viene"). Si la origen es la última del plan, cae a la
  // primera semana disponible en `targets`.
  const defaultTargetId = React.useMemo(() => {
    const sourceIdx = allMicrocycles.findIndex((m) => m.id === sourceMicrocycleId);
    const next = sourceIdx >= 0 ? allMicrocycles[sourceIdx + 1] : undefined;
    return next?.id ?? targets[0]?.id ?? "";
  }, [allMicrocycles, sourceMicrocycleId, targets]);

  const [targetId, setTargetId] = React.useState(defaultTargetId);

  // Valor EFECTIVO mostrado/usado: si `targetId` (el último elegido, o el
  // default inicial) ya no aparece en `targets` -- p. ej. el default se
  // calculó en el primer render antes de que `allMicrocycles` trajera datos
  // reales -- cae al default recalculado. Se deriva en cada render en vez de
  // "resincronizar" el estado con un efecto (mismo principio que
  // https://react.dev/learn/you-might-not-need-an-effect: un valor derivable
  // de las props/estado existentes no necesita su propio estado+efecto).
  const effectiveTargetId = targets.some((t) => t.id === targetId) ? targetId : defaultTargetId;

  function handleConfirm() {
    if (!effectiveTargetId || pending) return;
    startTransition(async () => {
      const res = await duplicateMicrocycleAssignments(sourceMicrocycleId, effectiveTargetId, {
        replace,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const copied = res.data?.copied ?? 0;
      const targetWeek = allMicrocycles.find((m) => m.id === effectiveTargetId);
      toast.success(
        `${copied} entreno${copied === 1 ? "" : "s"} copiado${copied === 1 ? "" : "s"}` +
          (targetWeek ? ` a la semana del ${formatShortDate(targetWeek.week_start)}.` : "."),
      );
      setOpen(false);
      setReplace(false);
      router.refresh();
    });
  }

  // Solo hay una semana en el plan (o ninguna otra) — nada a lo que duplicar.
  if (targets.length === 0) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            disabled={sourceAssignmentsCount === 0}
            className="h-6 gap-1 px-1.5 text-[10px]"
            aria-label="Duplicar semana"
            title={
              sourceAssignmentsCount === 0
                ? "Esta semana no tiene entrenos que duplicar"
                : undefined
            }
          >
            <Copy className="size-3" aria-hidden />
            Duplicar semana
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Copia los {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"} de
            la semana del {formatShortDate(sourceWeekStart)} a otra semana del plan.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">Semana destino</span>
            <Select value={effectiveTargetId} onValueChange={(v) => setTargetId(v as string)}>
              <SelectTrigger size="sm" className="w-full">
                {/* `<Select>` (@base-ui/react) no deriva la etiqueta del
                trigger a partir de los `<SelectItem>` montados en el popup
                -- son dos caminos de render independientes (mismo gotcha que
                new-periodization-dialog.tsx con el selector de atleta): sin
                children explícitos, `<SelectValue>` cae a mostrar el `value`
                crudo (el UUID) en el estado CERRADO, aunque el popup abierto
                pinte bien las opciones. */}
                <SelectValue placeholder="Elige una semana">
                  {effectiveTargetId
                    ? (() => {
                        const target = targets.find((t) => t.id === effectiveTargetId);
                        return target ? `Semana del ${formatShortDate(target.week_start)}` : null;
                      })()
                    : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {targets.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    Semana del {formatShortDate(m.week_start)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
            <div className="flex flex-col">
              <span className="text-xs font-medium text-foreground">
                Reemplazar entrenos existentes del destino
              </span>
              <span className="text-[10px] text-muted-foreground">
                Desactivado: añade sin tocar lo que ya haya esa semana.
              </span>
            </div>
            <Switch checked={replace} onCheckedChange={setReplace} size="sm" disabled={pending} />
          </div>

          <p className="text-[11px] text-muted-foreground">
            Se copiarán {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"}.
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button size="sm" onClick={handleConfirm} disabled={pending || !effectiveTargetId}>
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending ? "Duplicando…" : "Duplicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
