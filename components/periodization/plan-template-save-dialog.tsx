"use client";

/**
 * PlanTemplateSaveDialog — "Guardar como plantilla" (L1 de
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md: el
 * atajo de adopción desde un plan real). Función EN RESERVA (sección
 * `plantillas` de `/athletes/[id]/temporada/reserva`), junto a "Clonar a otro
 * atleta" — mismo idioma visual
 * (Button outline/sm + Dialog) que `ClonePeriodizationDialog`.
 *
 * A diferencia del clon (que produce OTRO plan real anclado a fechas), esto
 * destila el plan a su ESQUELETO relativo (bloques en semanas + semana tipo,
 * sin atleta ni fechas) vía `savePlanAsTemplate`. Nada se escribe hasta
 * confirmar. La cabecera solo monta este componente si la feature está
 * desplegada (`planTemplatesFeatureAvailable`), así que aquí no hay gating.
 */

import * as React from "react";
import { LayoutTemplate, Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { savePlanAsTemplate } from "@/app/(app)/periodization/template-actions";

interface PlanTemplateSaveDialogProps {
  periodizationId: string;
  /** Nombre del plan origen — semilla del nombre de la plantilla. */
  planName: string;
}

export function PlanTemplateSaveDialog({
  periodizationId,
  planName,
}: PlanTemplateSaveDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [name, setName] = React.useState(planName);
  const [notes, setNotes] = React.useState("");

  const canConfirm = name.trim().length > 0 && !pending;

  function handleConfirm() {
    if (!canConfirm) return;
    startTransition(async () => {
      const res = await savePlanAsTemplate(periodizationId, {
        name: name.trim(),
        notes: notes.trim() === "" ? null : notes.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { partesNoCopiadas } = res.data;
      if (partesNoCopiadas.length > 0) {
        // Una plantilla incompleta se multiplica: cada plan que salga de ella
        // nacerá igual de incompleto. Y aquí no hay plan donde persistir el
        // aviso, así que este toast es el único sitio donde se dice.
        toast.warning(
          `Plantilla «${name.trim()}» guardada, pero ${partesNoCopiadas.length} ${
            partesNoCopiadas.length === 1 ? "parte no entró" : "partes no entraron"
          }: ${partesNoCopiadas.map((p) => `${p.parte} (${p.motivo})`).join("; ")}`,
        );
      } else {
        toast.success(`Plantilla «${name.trim()}» guardada. La tienes en Periodizaciones.`);
      }
      setOpen(false);
      // El listado /periodization ya se revalidó en la action; el refresh
      // actualiza esta ruta por si el coach vuelve atrás con el router.
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) {
          setOpen(o);
          if (!o) {
            setName(planName);
            setNotes("");
          }
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <LayoutTemplate aria-hidden="true" />
            Guardar como plantilla
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Guardar plan como plantilla</DialogTitle>
          <DialogDescription>
            Destila la estructura de este plan (bloques por fase, semanas, patrón de
            carga, intención y semana tipo) a una plantilla reutilizable, sin atleta
            ni fechas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-name">Nombre de la plantilla</Label>
            <Input
              id="tpl-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="p. ej. IM base — 24 semanas"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-notes">Notas de la plantilla (opcional)</Label>
            <Textarea
              id="tpl-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Para quién es, qué asume, cuándo usarla…"
              rows={3}
            />
          </div>

          <p className="rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
            Las horas y los % de zona no viajan en la plantilla: se recalculan para
            cada atleta al aplicarla.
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
          <Button size="sm" onClick={handleConfirm} disabled={!canConfirm}>
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending ? "Guardando…" : "Guardar plantilla"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
