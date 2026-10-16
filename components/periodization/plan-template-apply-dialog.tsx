"use client";

/**
 * PlanTemplateApplyDialog — "Aplicar a atleta" (L1 plantilla → plan real).
 * Mismo idioma que `ClonePeriodizationDialog` (selector de atleta con
 * ocultación de is_test, Dialog/Select/Input de siempre, confirmar y navegar
 * al plan nuevo), con DOS piezas propias:
 *
 *  - ANCLAJE: fecha de inicio O evento-A-al-final. Si el atleta elegido tiene
 *    un evento A futuro, se RECOMIENDA (y pre-selecciona) anclar el final del
 *    plan a ese día — la regla de oro de buildAnchoredDefaultMacro: la
 *    preparación termina en el taper el día de la carrera.
 *  - PREVIEW: los bloques resultantes (fase + semanas + fechas) calculados en
 *    cliente con `templateToPlanDraft` (módulo puro, el MISMO que ejecutará la
 *    server action — lo que se enseña es lo que se crea).
 */

import * as React from "react";
import { CalendarRange, Loader2, Play } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { formatShortDate, todayIso } from "@/lib/periodization/utils";
import {
  templateToPlanDraft,
  type TemplateAnchor,
} from "@/lib/periodization/plan-templates";
import {
  applyTemplateToAthlete,
  type PlanTemplateListItem,
} from "@/app/(app)/periodization/template-actions";
import { rutaDelPlan } from "@/lib/periodization/ruta-del-plan";

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

/** Evento A de un atleta del coach (proyección de fetchCoachAGoalEvents). */
interface AthleteAEventLite {
  athlete_id: string;
  event_date: string;
  name: string;
}

interface TrainingPhaseLite {
  id: number | string;
  code: string;
  name: string;
  color_hex?: string | null;
}

interface PlanTemplateApplyDialogProps {
  template: PlanTemplateListItem;
  /** Atletas del coach — mismo listado que `fetchCoachAthletes()`. */
  athletes: AthleteLite[];
  /** Ids `is_test` a ocultar por defecto — mismo criterio que el resto de la app. */
  testAthleteIds?: string[];
  /** Eventos A del coach (todas sus carreras A) — para recomendar el anclaje. */
  aEvents?: AthleteAEventLite[];
  /** Catálogo de fases para pintar nombre/color en la preview. */
  trainingPhases?: TrainingPhaseLite[];
}

export function PlanTemplateApplyDialog({
  template,
  athletes,
  testAthleteIds = [],
  aEvents = [],
  trainingPhases = [],
}: PlanTemplateApplyDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [athleteId, setAthleteId] = React.useState("");
  const [anchorKind, setAnchorKind] = React.useState<TemplateAnchor["kind"]>("start");
  const [anchorDate, setAnchorDate] = React.useState(todayIso());

  const phaseByCode = React.useMemo(
    () => new Map(trainingPhases.map((p) => [p.code, p])),
    [trainingPhases],
  );

  // Mismo criterio de visibilidad que ClonePeriodizationDialog (sin atleta
  // origen que excluir: una plantilla no cuelga de nadie).
  const targetOptions = React.useMemo(
    () =>
      hideTestAthletes(
        athletes,
        (a) => a.id,
        new Set(testAthleteIds),
        (a) => a.id === athleteId,
      ).sort((a, b) => a.first_name.localeCompare(b.first_name)),
    [athletes, testAthleteIds, athleteId],
  );

  // Evento A FUTURO más próximo del atleta elegido (si hay varios, el primero:
  // aEvents viene ordenado por event_date ascendente desde el servidor).
  const athleteAEvent = React.useMemo(() => {
    if (!athleteId) return null;
    const today = todayIso();
    return (
      aEvents.find((e) => e.athlete_id === athleteId && e.event_date >= today) ?? null
    );
  }, [aEvents, athleteId]);

  function handleAthleteChange(id: string) {
    setAthleteId(id);
    // Recomendación de anclaje: con evento A futuro, el plan TERMINA el día de
    // la carrera (pre-seleccionado, el coach puede cambiarlo); sin evento, el
    // plan empieza hoy.
    const today = todayIso();
    const ev = aEvents.find((e) => e.athlete_id === id && e.event_date >= today) ?? null;
    if (ev) {
      setAnchorKind("event_end");
      setAnchorDate(ev.event_date);
    } else {
      setAnchorKind("start");
      setAnchorDate(today);
    }
  }

  // Preview con el MISMO módulo puro que usará la server action. Se recalcula
  // en cada cambio de ancla; los fallos tipados del dominio se muestran tal
  // cual (mensajes ya en castellano).
  const preview = React.useMemo(() => {
    if (!athleteId || anchorDate.length === 0) return null;
    return templateToPlanDraft(
      {
        name: template.name,
        notes: template.notes,
        methodology_id: template.methodology_id,
        target_event_type: template.target_event_type,
        blocks: template.blocks,
        week_pattern: template.week_pattern,
      },
      { athleteId, anchor: { kind: anchorKind, date: anchorDate } },
    );
  }, [template, athleteId, anchorKind, anchorDate]);

  const canConfirm =
    athleteId.length > 0 && anchorDate.length > 0 && preview?.ok === true && !pending;

  function handleConfirm() {
    if (!canConfirm) return;
    startTransition(async () => {
      const res = await applyTemplateToAthlete(template.id, {
        athleteId,
        anchor: { kind: anchorKind, date: anchorDate },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const athlete = targetOptions.find((a) => a.id === athleteId);
      const paraQuien = athlete
        ? `para ${athlete.first_name} ${athlete.last_name} `
        : "";
      const { partesNoCopiadas } = res.data;
      if (partesNoCopiadas.length > 0) {
        // Mismo criterio que el clon: el plan existe, pero no es la plantilla
        // entera y eso se dice aquí y en el aviso del propio plan.
        toast.warning(
          `Plan creado ${paraQuien}desde «${template.name}», pero ${partesNoCopiadas.length} ${
            partesNoCopiadas.length === 1 ? "parte no se aplicó" : "partes no se aplicaron"
          }: ${partesNoCopiadas
            .slice(0, 2)
            .map((p) => p.parte)
            .join("; ")}${partesNoCopiadas.length > 2 ? "…" : ""}. Lo tienes detallado en el aviso del plan.`,
        );
      } else {
        toast.success(`Plan creado ${paraQuien}desde «${template.name}».`);
      }
      setOpen(false);
      router.push(rutaDelPlan({ id: res.data.id, athleteId }));
    });
  }

  // Sin atletas visibles NO se esconde la acción: desactivada y explicando por
  // qué (mismo criterio que ClonePeriodizationDialog).
  if (targetOptions.length === 0) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        title={
          athletes.length > 0
            ? "Tus atletas están marcados como de prueba. Añade ?testAthletes=1 a la URL para poder elegirlos."
            : "Necesitas un atleta para aplicar esta plantilla."
        }
      >
        <Play aria-hidden="true" />
        Aplicar
      </Button>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) {
          setOpen(o);
          if (!o) {
            setAthleteId("");
            setAnchorKind("start");
            setAnchorDate(todayIso());
          }
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Play aria-hidden="true" />
            Aplicar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aplicar «{template.name}» a un atleta</DialogTitle>
          <DialogDescription>
            Crea un plan real con la estructura de la plantilla ({template.blocks.length}{" "}
            bloques, {template.total_weeks} semanas), anclado a la fecha que elijas. Las
            horas y los % de zona se calculan para el nivel del atleta.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-apply-athlete">Atleta</Label>
            <Select value={athleteId} onValueChange={(v) => handleAthleteChange((v as string) ?? "")}>
              <SelectTrigger id="tpl-apply-athlete" className="w-full">
                <SelectValue placeholder="Selecciona un atleta">
                  {athleteId
                    ? (() => {
                        const a = targetOptions.find((x) => x.id === athleteId);
                        return a ? `${a.first_name} ${a.last_name}` : null;
                      })()
                    : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {targetOptions.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.first_name} {a.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-apply-anchor">Anclaje</Label>
            <Select
              value={anchorKind}
              onValueChange={(v) => setAnchorKind((v as TemplateAnchor["kind"]) ?? "start")}
            >
              <SelectTrigger id="tpl-apply-anchor" className="w-full">
                <SelectValue>
                  {anchorKind === "event_end"
                    ? "Termina en la fecha (día del evento A)"
                    : "Empieza en la fecha"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="start">Empieza en la fecha</SelectItem>
                <SelectItem value="event_end">
                  Termina en la fecha (día del evento A)
                </SelectItem>
              </SelectContent>
            </Select>
            {athleteAEvent ? (
              <p className="text-xs text-muted-foreground">
                Recomendado: terminar en{" "}
                <span className="font-medium text-foreground">{athleteAEvent.name}</span> (
                {formatShortDate(athleteAEvent.event_date)}) — el taper acaba el día de la
                carrera.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-apply-date">
              {anchorKind === "event_end" ? "Fecha final (evento)" : "Fecha de inicio"}
            </Label>
            <Input
              id="tpl-apply-date"
              type="date"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              required
            />
          </div>

          {/* Preview de los bloques resultantes: lo que se enseña es lo que se
              crea (mismo módulo puro que la server action). */}
          {preview ? (
            preview.ok ? (
              <div className="flex flex-col gap-1 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2">
                <p className="flex items-center gap-1 text-xs font-medium text-foreground">
                  <CalendarRange className="size-3" aria-hidden="true" />
                  {formatShortDate(preview.draft.start_date)} —{" "}
                  {formatShortDate(preview.draft.end_date)} · {preview.draft.total_weeks}{" "}
                  semanas
                </p>
                <ul className="flex flex-col gap-0.5">
                  {preview.draft.mesocycles.map((m) => {
                    const phase = phaseByCode.get(m.phase_code);
                    return (
                      <li
                        key={m.order_index}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground"
                      >
                        <span
                          className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
                          style={
                            phase?.color_hex ? { backgroundColor: phase.color_hex } : undefined
                          }
                          aria-hidden="true"
                        />
                        <span className="text-foreground">{phase?.name ?? m.phase_code}</span>
                        <span className="font-mono tabular-nums">
                          {template.blocks[m.order_index]?.weeks ?? "—"} sem
                        </span>
                        <span className="ml-auto font-mono tabular-nums">
                          {formatShortDate(m.start_date)} — {formatShortDate(m.end_date)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
                {preview.message}
              </p>
            )
          ) : (
            <p className="text-xs text-muted-foreground">
              Elige un atleta para ver los bloques resultantes.
            </p>
          )}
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
            {pending ? "Creando plan…" : "Crear plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
